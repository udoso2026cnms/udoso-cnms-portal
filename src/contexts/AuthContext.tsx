import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_BRANDING,
  INITIAL_LEADERS,
  INITIAL_OFFICES,
} from '../data/cnmsConstants';
import {
  auth,
  db,
  emailToSlug,
  googleProvider,
  handleFirestoreError,
  OperationType,
  safePopupResolver,
  testConnection,
} from '../lib/firebase';
import {
  ensureGavanaQrAsset,
  migrateOfficeNamesToCnms,
  seedHistoricalReports2026,
} from '../lib/historicalSeeder';
import {
  EXTRACTED_ASSETS_VERSION,
  ensureExtractedSignStampsSynced,
  ensureOwnExtractedAssetIfMissing,
} from '../lib/signatureStampSeeder';
import { seedRecommendationLetterForAdmin } from '../lib/announcementSeeder';
import type {
  AccessRequest,
  BrandingConfig,
  EmailBinding,
  LeaderProfile,
  LeaderSignatureAsset,
  OfficeAccess,
  OfficeAsset,
  OfficeId,
  OfficeUnit,
  UserAccount,
} from '../types/udoso';

interface AuthContextValue {
  firebaseUser: User | null;
  authReady: boolean;
  loadingAccount: boolean;
  userAccount: UserAccount | null;
  accessRequest: AccessRequest | null;
  branding: BrandingConfig;
  offices: OfficeUnit[];
  officeAssets: Record<string, OfficeAsset>;
  leaders: LeaderProfile[];
  leaderSignatures: Record<string, LeaderSignatureAsset>;
  emailBindings: EmailBinding[];
  isAdmin: boolean;
  effectiveOfficeId: OfficeId;
  previewOfficeId: OfficeId | null;
  setPreviewOfficeId: (officeId: OfficeId | null) => void;
  authError: string | null;
  signingIn: boolean;
  signInWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  submitAccessRequest: (leaderId: string) => Promise<void>;
  refreshAssets: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [userAccount, setUserAccount] = useState<UserAccount | null>(null);
  const [accessRequest, setAccessRequest] = useState<AccessRequest | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);
  const signInInFlightRef = useRef<Promise<void> | null>(null);

  const [branding, setBranding] = useState<BrandingConfig>({
    ...DEFAULT_BRANDING,
    updatedByUid: '',
  });
  const [offices, setOffices] = useState<OfficeUnit[]>(
    INITIAL_OFFICES.map((o) => ({ ...o })),
  );
  const [officeAssets, setOfficeAssets] = useState<Record<string, OfficeAsset>>({});
  const [leaders, setLeaders] = useState<LeaderProfile[]>(
    INITIAL_LEADERS.map(({ defaultEmail: _e, defaultPhone: _p, ...rest }) => rest),
  );
  const [leaderSignatures, setLeaderSignatures] = useState<Record<string, LeaderSignatureAsset>>({});
  const [emailBindings, setEmailBindings] = useState<EmailBinding[]>([]);
  const [officeAccessEmails, setOfficeAccessEmails] = useState<string[]>([]);
  const [previewOfficeId, setPreviewOfficeId] = useState<OfficeId | null>(null);
  const [assetSyncTick, setAssetSyncTick] = useState(0);
  const seedInFlightRef = useRef<Promise<void> | null>(null);
  const assetsLoadInFlightRef = useRef<Promise<void> | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void testConnection();
    }, 1500);
    return () => window.clearTimeout(timer);
  }, []);

  // Guard against known Firebase Auth v13 PopupOperation.onAuthEvent race ("Pending promise was never set")
  useEffect(() => {
    const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      const msg =
        reason instanceof Error
          ? reason.message
          : typeof reason === 'string'
            ? reason
            : '';
      if (msg.includes('Pending promise was never set')) {
        event.preventDefault();
        signInInFlightRef.current = null;
        setSigningIn(false);
        if (!auth.currentUser) {
          setAuthError(
            'Dirisha la kuingia na Google liliingiliana au kufungwa mapema. Tafadhali bofya tena kuingia.',
          );
        }
      }
    };
    window.addEventListener('unhandledrejection', handleUnhandledRejection);
    return () => window.removeEventListener('unhandledrejection', handleUnhandledRejection);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setAuthError(null);

      if (!user) {
        setUserAccount(null);
        setAccessRequest(null);
        setPreviewOfficeId(null);
        setEmailBindings([]);
        setOfficeAccessEmails([]);
        setOfficeAssets({});
        setLeaderSignatures({});
        setLoadingAccount(false);
        setAuthReady(true);
        return;
      }

      setLoadingAccount(true);
      try {
        await resolveUserSession(user);
      } catch (err) {
        console.error('Error resolving user session:', err);
        setAuthError(err instanceof Error ? err.message : 'Imeshindwa kuthibitisha akaunti.');
      } finally {
        setLoadingAccount(false);
        setAuthReady(true);
      }
    });

    return () => unsub();
  }, []);

  const resolveUserSession = async (user: User): Promise<void> => {
    const emailLower = (user.email || '').trim().toLowerCase();
    if (!emailLower || !user.emailVerified) {
      setUserAccount(null);
      setAuthError('Tafadhali tumia akaunti ya Google iliyothibitishwa (Verified Email).');
      return;
    }

    const uid = user.uid;
    const isBootstrap = emailLower === BOOTSTRAP_ADMIN_EMAIL;
    const accountRef = doc(db, 'userAccounts', uid);
    const slug = emailToSlug(emailLower);

    let existingAccountSnap;
    try {
      existingAccountSnap = await getDoc(accountRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `userAccounts/${uid}`);
    }

    // Bootstrap Admin auto-setup / login
    if (isBootstrap) {
      if (existingAccountSnap && existingAccountSnap.exists()) {
        const acc = existingAccountSnap.data() as UserAccount;
        setUserAccount(acc);
        // Run background seed maintenance without blocking initial dashboard render
        void ensureInitialSeed(uid, emailLower);
        return;
      }

      const adminAcc: Record<string, unknown> = {
        uid,
        emailLower,
        emailSlug: slug,
        leaderId: 'michael_jibulika',
        officeId: 'ofisi_ya_gavana',
        role: 'admin',
        fullName: 'Michael Fabian Jibulika',
        title: 'Katibu Mkuu Mtendaji',
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(accountRef, adminAcc);
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `userAccounts/${uid}`);
      }
      await ensureInitialSeed(uid, emailLower, true);
      setUserAccount({
        ...(adminAcc as unknown as UserAccount),
      });
      return;
    }

    // Strict 1-email-per-leader verification against Admin-managed emailDirectory/{emailSlug}
    const bindingRef = doc(db, 'emailDirectory', slug);
    let bindingSnap;
    try {
      bindingSnap = await getDoc(bindingRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `emailDirectory/${slug}`);
    }

    if (!bindingSnap || !bindingSnap.exists()) {
      setUserAccount(null);
      setAccessRequest(null);
      setAuthError(
        `Ufikiaji umekataliwa: Barua pepe "${emailLower}" haijaruhusiwa kuingia. Kila kiongozi anaruhusiwa kutumia barua pepe MOJA tu iliyowekwa na Katibu Mkuu Mtendaji (Admin).`,
      );
      return;
    }

    const binding = bindingSnap.data() as EmailBinding;
    if (!binding.active) {
      setUserAccount(null);
      setAuthError('Akaunti yako imesitishwa kwa sasa. Wasiliana na Katibu Mkuu Mtendaji.');
      return;
    }

    const existingAcc = existingAccountSnap?.exists()
      ? (existingAccountSnap.data() as UserAccount)
      : null;

    if (
      existingAcc &&
      existingAcc.emailLower === emailLower &&
      existingAcc.leaderId === binding.leaderId &&
      existingAcc.officeId === binding.officeId &&
      existingAcc.role === binding.role &&
      existingAcc.active === binding.active
    ) {
      setUserAccount(existingAcc);
      if (existingAcc.role === 'admin') {
        void ensureInitialSeed(uid, emailLower);
      }
      return;
    }

    const syncedAcc: Record<string, unknown> = {
      uid,
      emailLower,
      emailSlug: slug,
      leaderId: binding.leaderId,
      officeId: binding.officeId,
      role: binding.role,
      fullName: binding.fullName,
      title: binding.title,
      active: binding.active,
      createdAt: existingAcc?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(accountRef, syncedAcc);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `userAccounts/${uid}`);
    }
    setUserAccount({ ...(syncedAcc as unknown as UserAccount) });
    if (binding.role === 'admin') {
      void ensureInitialSeed(uid, emailLower);
    }
  };

  const ensureInitialSeed = async (
    adminUid: string,
    adminEmail: string,
    forceRun = false,
  ): Promise<void> => {
    const sessionKey = `udoso_seed_verified_${EXTRACTED_ASSETS_VERSION}_${adminUid}`;
    if (!forceRun) {
      try {
        if (sessionStorage.getItem(sessionKey) === '1') {
          return;
        }
      } catch {
        // ignore storage errors
      }
    }
    if (seedInFlightRef.current) {
      return seedInFlightRef.current;
    }

    const run = (async () => {
      try {
        const [brandingSnap, officesSnap, leadersSnap] = await Promise.all([
          getDoc(doc(db, 'settings', 'branding')),
          getDocs(query(collection(db, 'offices'), where('order', '>=', 1))),
          getDocs(query(collection(db, 'leaders'), where('active', '==', true))),
        ]);

        const tasks: Promise<unknown>[] = [];

        if (!brandingSnap.exists()) {
          tasks.push(
            setDoc(doc(db, 'settings', 'branding'), {
              ...DEFAULT_BRANDING,
              updatedByUid: adminUid,
              updatedAt: serverTimestamp(),
            }),
          );
        }

        if (officesSnap.empty) {
          const batch = writeBatch(db);
          for (const office of INITIAL_OFFICES) {
            batch.set(doc(db, 'offices', office.id), {
              ...office,
              updatedAt: serverTimestamp(),
            });
          }
          tasks.push(batch.commit());
        } else {
          tasks.push(migrateOfficeNamesToCnms());
        }

        if (leadersSnap.empty) {
          const batch = writeBatch(db);
          for (const item of INITIAL_LEADERS) {
            const { defaultEmail, defaultPhone, ...pub } = item;
            batch.set(doc(db, 'leaders', item.id), {
              ...pub,
              updatedAt: serverTimestamp(),
            });
            batch.set(doc(db, 'leaders', item.id, 'private', 'contact'), {
              email: defaultEmail,
              phone: defaultPhone,
              boundUid: item.id === 'michael_jibulika' ? adminUid : '',
              updatedAt: serverTimestamp(),
            });
            if (defaultEmail) {
              const slug = emailToSlug(defaultEmail);
              batch.set(doc(db, 'emailDirectory', slug), {
                emailLower: defaultEmail.toLowerCase(),
                leaderId: item.id,
                officeId: item.officeId,
                role: item.isAdminRole ? 'admin' : 'leader',
                fullName: item.fullName,
                title: item.title,
                active: true,
                updatedAt: serverTimestamp(),
              });
            }
          }
          tasks.push(batch.commit());
        } else {
          const adminLeader = INITIAL_LEADERS.find((l) => l.id === 'michael_jibulika');
          if (adminLeader) {
            tasks.push(
              (async () => {
                const contactRef = doc(db, 'leaders', 'michael_jibulika', 'private', 'contact');
                const contactSnap = await getDoc(contactRef);
                const existingEmail = contactSnap.exists()
                  ? String(contactSnap.data().email || '').trim().toLowerCase()
                  : '';
                if (!contactSnap.exists() || existingEmail !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
                  await setDoc(contactRef, {
                    email: BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
                    phone: contactSnap.exists()
                      ? String(contactSnap.data().phone || adminLeader.defaultPhone)
                      : adminLeader.defaultPhone,
                    boundUid: adminUid,
                    updatedAt: serverTimestamp(),
                  });
                }
                const newAdminSlug = emailToSlug(BOOTSTRAP_ADMIN_EMAIL);
                const newBindingRef = doc(db, 'emailDirectory', newAdminSlug);
                const newBindingSnap = await getDoc(newBindingRef);
                if (!newBindingSnap.exists()) {
                  await setDoc(newBindingRef, {
                    emailLower: BOOTSTRAP_ADMIN_EMAIL.toLowerCase(),
                    leaderId: adminLeader.id,
                    officeId: adminLeader.officeId,
                    role: 'admin',
                    fullName: adminLeader.fullName,
                    title: adminLeader.title,
                    active: true,
                    updatedAt: serverTimestamp(),
                  });
                }
                if (existingEmail && existingEmail !== BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
                  await deleteDoc(doc(db, 'emailDirectory', emailToSlug(existingEmail))).catch(() => {});
                }
              })(),
            );
          }
        }

        await Promise.all([
          ...tasks,
          ensureGavanaQrAsset(adminUid),
          ensureExtractedSignStampsSynced(adminUid),
          seedHistoricalReports2026({ adminUid, adminEmail }),
          seedRecommendationLetterForAdmin({ adminUid, adminEmail }),
        ]);

        // Ensure scoped officeAccess/{officeId} exists for all 8 offices
        const [allBindingsSnap, existingOfficeAccessSnap] = await Promise.all([
          getDocs(collection(db, 'emailDirectory')).catch(() => null),
          getDocs(collection(db, 'officeAccess')).catch(() => null),
        ]);

        if (
          allBindingsSnap &&
          (!existingOfficeAccessSnap || existingOfficeAccessSnap.size < INITIAL_OFFICES.length)
        ) {
          const allBindings = allBindingsSnap.docs.map((d) => d.data() as EmailBinding);
          const batch = writeBatch(db);
          for (const office of INITIAL_OFFICES) {
            const set = new Set<string>([BOOTSTRAP_ADMIN_EMAIL.toLowerCase(), adminEmail]);
            for (const b of allBindings) {
              if (b.active && (b.role === 'admin' || b.officeId === office.id)) {
                const e = b.emailLower.trim().toLowerCase();
                if (e) set.add(e);
              }
            }
            batch.set(doc(db, 'officeAccess', office.id), {
              officeId: office.id,
              memberEmails: Array.from(set).slice(0, 20),
              updatedAt: serverTimestamp(),
            });
          }
          await batch.commit();
        }

        try {
          sessionStorage.setItem(sessionKey, '1');
        } catch {
          // ignore
        }
        setAssetSyncTick((t) => t + 1);
      } catch (err) {
        console.warn('Background seed notice:', err);
      } finally {
        seedInFlightRef.current = null;
      }
    })();

    seedInFlightRef.current = run;
    return run;
  };

  // Subscribe to governance directories & branding once userAccount is active
  useEffect(() => {
    if (!authReady || !firebaseUser || !userAccount?.active) return;

    const unsubs: (() => void)[] = [];

    unsubs.push(
      onSnapshot(
        query(collection(db, 'offices'), where('order', '>=', 1)),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs
              .map((d) => d.data() as OfficeUnit)
              .sort((a, b) => a.order - b.order);
            setOffices(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'offices'),
      ),
    );

    unsubs.push(
      onSnapshot(
        query(collection(db, 'leaders'), where('active', '==', true)),
        (snap) => {
          if (!snap.empty) {
            const list = snap.docs
              .map((d) => d.data() as LeaderProfile)
              .sort((a, b) => a.order - b.order);
            setLeaders(list);
          }
        },
        (err) => handleFirestoreError(err, OperationType.LIST, 'leaders'),
      ),
    );

    unsubs.push(
      onSnapshot(
        doc(db, 'settings', 'branding'),
        (snap) => {
          if (snap.exists()) {
            setBranding(snap.data() as BrandingConfig);
          }
        },
        (err) => handleFirestoreError(err, OperationType.GET, 'settings/branding'),
      ),
    );

    if (userAccount.role === 'admin') {
      unsubs.push(
        onSnapshot(
          collection(db, 'emailDirectory'),
          (snap) => {
            setEmailBindings(snap.docs.map((d) => d.data() as EmailBinding));
          },
          (err) => handleFirestoreError(err, OperationType.LIST, 'emailDirectory'),
        ),
      );
    } else {
      unsubs.push(
        onSnapshot(
          doc(db, 'officeAccess', userAccount.officeId),
          (snap) => {
            if (snap.exists()) {
              const data = snap.data() as OfficeAccess;
              setOfficeAccessEmails(Array.isArray(data.memberEmails) ? data.memberEmails : []);
            } else {
              setOfficeAccessEmails([]);
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `officeAccess/${userAccount.officeId}`),
        ),
      );
    }

    return () => {
      unsubs.forEach((u) => u());
    };
  }, [authReady, firebaseUser, userAccount?.active, userAccount?.role, userAccount?.officeId]);

  const loadAllAssetsOnce = async (): Promise<void> => {
    if (!firebaseUser || !userAccount?.active) return;
    if (assetsLoadInFlightRef.current) {
      return assetsLoadInFlightRef.current;
    }
    const task = (async () => {
      try {
        const [officeSnaps, leaderSnaps] = await Promise.all([
          Promise.all(offices.map((o) => getDoc(doc(db, 'officeAssets', o.id)).catch(() => null))),
          Promise.all(leaders.map((l) => getDoc(doc(db, 'leaderAssets', l.id)).catch(() => null))),
        ]);
        const nextOffice: Record<string, OfficeAsset> = {};
        officeSnaps.forEach((snap) => {
          if (snap && snap.exists()) {
            const data = snap.data() as OfficeAsset;
            nextOffice[data.officeId] = data;
          }
        });
        setOfficeAssets(nextOffice);

        const nextLeader: Record<string, LeaderSignatureAsset> = {};
        leaderSnaps.forEach((snap) => {
          if (snap && snap.exists()) {
            const data = snap.data() as LeaderSignatureAsset;
            nextLeader[data.leaderId] = data;
          }
        });
        setLeaderSignatures(nextLeader);
      } catch (err) {
        console.warn('Asset preload warning:', err);
      } finally {
        assetsLoadInFlightRef.current = null;
      }
    })();
    assetsLoadInFlightRef.current = task;
    return task;
  };

  // Load cached assets once + keep live listeners ONLY for active office & current user
  useEffect(() => {
    if (!authReady || !firebaseUser || !userAccount?.active) return;
    void loadAllAssetsOnce();
    if (userAccount.role !== 'admin') {
      void ensureOwnExtractedAssetIfMissing({
        uid: firebaseUser.uid,
        leaderId: userAccount.leaderId,
        officeId: userAccount.officeId,
      }).then((changed) => {
        if (changed) void loadAllAssetsOnce();
      });
    }

    const activeOffice =
      userAccount.role === 'admin' && previewOfficeId ? previewOfficeId : userAccount.officeId;

    const unsubOffice = onSnapshot(
      doc(db, 'officeAssets', activeOffice),
      (snap) => {
        setOfficeAssets((prev) => {
          if (snap.exists()) {
            return { ...prev, [activeOffice]: snap.data() as OfficeAsset };
          }
          return prev;
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `officeAssets/${activeOffice}`),
    );

    const unsubLeader = onSnapshot(
      doc(db, 'leaderAssets', userAccount.leaderId),
      (snap) => {
        setLeaderSignatures((prev) => {
          if (snap.exists()) {
            return { ...prev, [userAccount.leaderId]: snap.data() as LeaderSignatureAsset };
          }
          return prev;
        });
      },
      (err) => handleFirestoreError(err, OperationType.GET, `leaderAssets/${userAccount.leaderId}`),
    );

    return () => {
      unsubOffice();
      unsubLeader();
    };
  }, [
    authReady,
    firebaseUser,
    userAccount?.active,
    userAccount?.role,
    userAccount?.officeId,
    userAccount?.leaderId,
    previewOfficeId,
    offices.length,
    leaders.length,
    assetSyncTick,
  ]);

  const signInWithGoogle = async (): Promise<void> => {
    if (signInInFlightRef.current) {
      return signInInFlightRef.current;
    }

    setAuthError(null);
    setSigningIn(true);

    const run = (async () => {
      try {
        await auth.authStateReady();
        await signInWithPopup(auth, googleProvider, safePopupResolver);
      } catch (err: unknown) {
        const code =
          typeof err === 'object' && err !== null && 'code' in err
            ? String((err as { code?: unknown }).code)
            : '';
        const msg = err instanceof Error ? err.message : String(err);

        if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
          if (!auth.currentUser) {
            setAuthError(
              'Dirisha la Google Sign-In lilifungwa kabla ya kukamilika. Tafadhali jaribu tena.',
            );
          }
        } else if (code === 'auth/popup-blocked') {
          setAuthError(
            'Kivinjari kimezuia dirisha la Google (Popup Blocked). Tafadhali ruhusu popups kisha ujaribu tena.',
          );
        } else if (msg.includes('Pending promise was never set')) {
          if (!auth.currentUser) {
            setAuthError(
              'Muunganisho wa dirisha la Google uliingiliana. Tafadhali bofya tena kuingia.',
            );
          }
        } else {
          if (!auth.currentUser) {
            setAuthError(msg || 'Imeshindwa kufungua dirisha la Google Sign-In.');
          }
        }
      } finally {
        signInInFlightRef.current = null;
        setSigningIn(false);
      }
    })();

    signInInFlightRef.current = run;
    return run;
  };

  const logout = async (): Promise<void> => {
    await signOut(auth);
  };

  const submitAccessRequest = async (leaderId: string): Promise<void> => {
    if (!firebaseUser || !firebaseUser.email) return;
    const uid = firebaseUser.uid;
    const reqData: Record<string, unknown> = {
      uid,
      emailLower: firebaseUser.email.trim().toLowerCase(),
      requestedLeaderId: leaderId,
      displayName: firebaseUser.displayName || firebaseUser.email,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    try {
      await setDoc(doc(db, 'accessRequests', uid), reqData);
      setAccessRequest(reqData as unknown as AccessRequest);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `accessRequests/${uid}`);
    }
  };

  const isAdmin = userAccount?.role === 'admin';
  const effectiveOfficeId: OfficeId = useMemo(() => {
    if (isAdmin && previewOfficeId) return previewOfficeId;
    return userAccount?.officeId ?? 'ofisi_ya_gavana';
  }, [isAdmin, previewOfficeId, userAccount?.officeId]);

  const effectiveEmailBindings: EmailBinding[] = useMemo(() => {
    if (isAdmin) return emailBindings;
    if (!userAccount) return [];
    return officeAccessEmails
      .filter((e) => typeof e === 'string' && e.trim().length > 0)
      .map((emailLower) => ({
        emailLower: emailLower.trim().toLowerCase(),
        leaderId: '',
        officeId: userAccount.officeId,
        role: 'leader' as const,
        fullName: '',
        title: '',
        active: true,
      }));
  }, [isAdmin, emailBindings, userAccount, officeAccessEmails]);

  const value: AuthContextValue = {
    firebaseUser,
    authReady,
    loadingAccount,
    userAccount,
    accessRequest,
    branding,
    offices,
    officeAssets,
    leaders,
    leaderSignatures,
    emailBindings: effectiveEmailBindings,
    isAdmin,
    effectiveOfficeId,
    previewOfficeId,
    setPreviewOfficeId,
    authError,
    signingIn,
    signInWithGoogle,
    logout,
    submitAccessRequest,
    refreshAssets: loadAllAssetsOnce,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth lazima itumike ndani ya AuthProvider.');
  }
  return ctx;
}
