import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Eraser,
  Link2,
  Plus,
  QrCode,
  Save,
  Sparkles,
  Stamp,
  Trash2,
  Upload,
  UserCheck,
  Users,
} from 'lucide-react';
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
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  clearVoiceBackendUnreachable,
  DEFAULT_LIVE_AI_BACKEND_URL,
  normalizeVoiceApiBaseUrl,
} from '../lib/voiceGuideClient';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_HEADER_BAR_COLORS,
  HEADER_BAR_PRESETS,
  OFFICIAL_HEADER_BAR_SEGMENTS,
} from '../data/cnmsConstants';
import {
  removeLeaderEmailFromDocs,
  syncLeaderEmailAcrossDocs,
  syncOfficeAccessDoc,
} from '../lib/accessHelpers';
import { db, emailToSlug, handleFirestoreError, OperationType } from '../lib/firebase';
import { seedHistoricalReports2026 } from '../lib/historicalSeeder';
import { ensureExtractedSignStampsSynced } from '../lib/signatureStampSeeder';
import {
  compressImageToDataUrl,
  processInkAssetToTransparentPng,
  type InkStyle,
} from '../lib/imageUtils';
import { buildOfficeContactsQrText, generateQrDataUrl } from '../lib/qrContacts';
import {
  DEFAULT_PUBLIC_PORTAL_URL,
  normalizePortalBaseUrl,
} from '../lib/portalUrl';
import { normalizeGroupUrl } from '../lib/whatsappDispatch';
import type {
  AccessRequest,
  LeaderPrivateContact,
  WhatsAppGroupLinkItem,
  WhatsAppGroupsConfig,
} from '../types/udoso';
import { AdminArchiveManager } from './AdminArchiveManager';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

export const AdminVaultView: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    officeAssets,
    leaders,
    leaderSignatures,
    emailBindings,
    isAdmin,
    refreshAssets,
  } = useAuth();

  const [footerLine1, setFooterLine1] = useState(branding.footerLine1);
  const [footerLine2, setFooterLine2] = useState(branding.footerLine2);
  const [footerContact, setFooterContact] = useState(branding.footerContact);
  const [academicYear, setAcademicYear] = useState(branding.academicYear);
  const [publicPortalUrl, setPublicPortalUrl] = useState(
    branding.publicPortalUrl || DEFAULT_PUBLIC_PORTAL_URL,
  );
  const [voiceApiBaseUrl, setVoiceApiBaseUrl] = useState(branding.voiceApiBaseUrl || '');
  const [testingVoiceUrl, setTestingVoiceUrl] = useState(false);
  const [voiceUrlTestResult, setVoiceUrlTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [udomLogo, setUdomLogo] = useState(branding.udomLogoDataUrl || '');
  const [udosoLogo, setUdosoLogo] = useState(branding.udosoLogoDataUrl || '');
  const [headerBarColors, setHeaderBarColors] = useState<string[]>(
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : [...DEFAULT_HEADER_BAR_COLORS],
  );
  const [headerBarHeightPx, setHeaderBarHeightPx] = useState<number>(
    branding.headerBarHeightPx ?? 3,
  );
  const [headerBarWidthPct, setHeaderBarWidthPct] = useState<number>(
    branding.headerBarWidthPct ?? 92,
  );
  const [savingBranding, setSavingBranding] = useState(false);
  const [brandingFeedback, setBrandingFeedback] = useState<string | null>(null);

  const [privateContacts, setPrivateContacts] = useState<Record<string, LeaderPrivateContact>>({});
  const [leaderEdits, setLeaderEdits] = useState<
    Record<string, { email: string; phone: string }>
  >({});
  const [savingLeaderId, setSavingLeaderId] = useState<string | null>(null);
  const [savingOfficeId, setSavingOfficeId] = useState<string | null>(null);
  const [syncingExtractedAssets, setSyncingExtractedAssets] = useState(false);
  const [syncingReports, setSyncingReports] = useState(false);
  const [accessRequests, setAccessRequests] = useState<AccessRequest[]>([]);
  const [activeSubTab, setActiveSubTab] = useState<
    'logos' | 'leaders' | 'offices' | 'whatsapp' | 'archive' | 'cleanup' | 'requests'
  >('leaders');
  const [signatureInkStyle, setSignatureInkStyle] = useState<InkStyle>('original');
  const [stampSensitivity, setStampSensitivity] = useState<number>(58);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // WhatsApp Group Links config state
  const [waLeadersGroupName, setWaLeadersGroupName] = useState(
    'Group la Viongozi Wote (UDOSO-CNMS)',
  );
  const [waLeadersGroupUrl, setWaLeadersGroupUrl] = useState('');
  const [waYear1Name, setWaYear1Name] = useState('Group la CRs Mwaka wa Kwanza');
  const [waYear1Url, setWaYear1Url] = useState('');
  const [waYear2Name, setWaYear2Name] = useState('Group la CRs Mwaka wa Pili');
  const [waYear2Url, setWaYear2Url] = useState('');
  const [waYear3Name, setWaYear3Name] = useState('Group la CRs Mwaka wa Tatu');
  const [waYear3Url, setWaYear3Url] = useState('');
  const [waExtraGroups, setWaExtraGroups] = useState<WhatsAppGroupLinkItem[]>([]);
  const [savingWaGroups, setSavingWaGroups] = useState(false);
  const [waInlineMessage, setWaInlineMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setFooterLine1(branding.footerLine1);
    setFooterLine2(branding.footerLine2);
    setFooterContact(branding.footerContact);
    setAcademicYear(branding.academicYear);
    setPublicPortalUrl(branding.publicPortalUrl || DEFAULT_PUBLIC_PORTAL_URL);
    setVoiceApiBaseUrl(branding.voiceApiBaseUrl || '');
    setUdomLogo(branding.udomLogoDataUrl || '');
    setUdosoLogo(branding.udosoLogoDataUrl || '');
    if (branding.headerBarColors && branding.headerBarColors.length === 5) {
      setHeaderBarColors(branding.headerBarColors);
    }
    if (typeof branding.headerBarHeightPx === 'number') {
      setHeaderBarHeightPx(branding.headerBarHeightPx);
    }
    if (typeof branding.headerBarWidthPct === 'number') {
      setHeaderBarWidthPct(branding.headerBarWidthPct);
    }
  }, [branding]);

  useEffect(() => {
    if (!isAdmin) return;
    const loadContacts = async () => {
      const map: Record<string, LeaderPrivateContact> = {};
      const edits: Record<string, { email: string; phone: string }> = {};
      for (const l of leaders) {
        try {
          const snap = await getDoc(doc(db, 'leaders', l.id, 'private', 'contact'));
          if (snap.exists()) {
            const c = snap.data() as LeaderPrivateContact;
            map[l.id] = c;
            edits[l.id] = { email: c.email || '', phone: c.phone || '' };
          } else {
            edits[l.id] = { email: '', phone: '' };
          }
        } catch {
          edits[l.id] = { email: '', phone: '' };
        }
      }
      setPrivateContacts(map);
      setLeaderEdits(edits);
    };
    void loadContacts();
  }, [isAdmin, leaders]);

  useEffect(() => {
    if (!isAdmin) return;
    const unsub = onSnapshot(
      collection(db, 'accessRequests'),
      (snap) => {
        setAccessRequests(snap.docs.map((d) => d.data() as AccessRequest));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'accessRequests'),
    );
    const unsubWa = onSnapshot(
      doc(db, 'settings', 'whatsappGroups'),
      (snap) => {
        if (!snap.exists()) return;
        const cfg = snap.data() as WhatsAppGroupsConfig;
        if (cfg.leadersGroupName) setWaLeadersGroupName(cfg.leadersGroupName);
        setWaLeadersGroupUrl(cfg.leadersGroupUrl || '');
        if (cfg.year1Name) setWaYear1Name(cfg.year1Name);
        setWaYear1Url(cfg.year1Url || '');
        if (cfg.year2Name) setWaYear2Name(cfg.year2Name);
        setWaYear2Url(cfg.year2Url || '');
        if (cfg.year3Name) setWaYear3Name(cfg.year3Name);
        setWaYear3Url(cfg.year3Url || '');
        setWaExtraGroups(Array.isArray(cfg.extraGroups) ? cfg.extraGroups : []);
      },
      () => {},
    );
    return () => {
      unsub();
      unsubWa();
    };
  }, [isAdmin]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
        Sehemu hii ni maalumu kwa Admin (Katibu Mkuu Mtendaji) pekee.
      </div>
    );
  }

  const regenerateOfficeContactsQr = async (
    officeId: string,
    updatedContacts: Record<string, LeaderPrivateContact>,
  ) => {
    if (!firebaseUser) return;
    const targetOffice = offices.find((o) => o.id === officeId);
    if (!targetOffice) return;
    const qrText = buildOfficeContactsQrText(
      targetOffice,
      leaders,
      updatedContacts,
      branding.academicYear,
    );
    const qrDataUrl = await generateQrDataUrl(qrText);
    const existingAsset = officeAssets[officeId];
    await setDoc(doc(db, 'officeAssets', officeId), {
      officeId,
      stampDataUrl: existingAsset?.stampDataUrl || '',
      qrBarcodeDataUrl: qrDataUrl,
      updatedByUid: firebaseUser.uid,
      updatedAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'offices', officeId), {
      qrContactText: qrText.slice(0, 300),
      updatedAt: serverTimestamp(),
    }).catch(() => {});
  };

  const handleSaveBranding = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingBranding(true);
    setBrandingFeedback(null);
    setErrorMessage(null);
    try {
      const cleanedPublicUrl =
        normalizePortalBaseUrl(publicPortalUrl) || DEFAULT_PUBLIC_PORTAL_URL;
      const cleanedVoiceApiUrl = voiceApiBaseUrl.trim().replace(/\/+$/, '');
      const payload: Record<string, unknown> = {
        footerLine1: footerLine1.trim(),
        footerLine2: footerLine2.trim(),
        footerContact: footerContact.trim(),
        academicYear: academicYear.trim() || '2026/2027',
        publicPortalUrl: cleanedPublicUrl,
        voiceApiBaseUrl: cleanedVoiceApiUrl,
        headerBarColors:
          headerBarColors.length === 5 ? headerBarColors : [...DEFAULT_HEADER_BAR_COLORS],
        headerBarHeightPx: Math.max(1, Math.min(12, Math.round(headerBarHeightPx || 3))),
        headerBarWidthPct: Math.max(40, Math.min(100, Math.round(headerBarWidthPct || 92))),
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (udomLogo) payload.udomLogoDataUrl = udomLogo;
      if (udosoLogo) payload.udosoLogoDataUrl = udosoLogo;
      await setDoc(doc(db, 'settings', 'branding'), payload, { merge: true });
      setPublicPortalUrl(cleanedPublicUrl);
      setVoiceApiBaseUrl(cleanedVoiceApiUrl);
      setBrandingFeedback('Nembo, mstari wa kichwa, link ya umma na taarifa za footer zimehifadhiwa rasmi.');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Imeshindwa kuhifadhi mipangilio ya nembo.',
      );
    } finally {
      setSavingBranding(false);
    }
  };

  const handleUploadLogo = async (
    target: 'udom' | 'udoso',
    file: File | undefined,
  ) => {
    if (!file) return;
    setErrorMessage(null);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDim: 420,
        maxBytes: 180_000,
        preserveAlpha: true,
      });
      if (target === 'udom') setUdomLogo(dataUrl);
      else setUdosoLogo(dataUrl);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Imeshindwa kuchakata picha ya nembo.');
    }
  };

  const handleUploadSignature = async (
    leaderId: string,
    fileOrUrl: File | string | undefined,
    overrideInk?: InkStyle,
  ) => {
    if (!fileOrUrl || !firebaseUser) return;
    setSavingLeaderId(leaderId);
    setErrorMessage(null);
    try {
      const sigUrl = await processInkAssetToTransparentPng(fileOrUrl, {
        maxDim: 540,
        maxBytes: 155_000,
        sensitivity: 56,
        inkStyle: overrideInk ?? signatureInkStyle,
        isStamp: false,
      });
      await setDoc(
        doc(db, 'leaderAssets', leaderId),
        {
          leaderId,
          signatureDataUrl: sigUrl,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      await refreshAssets();
      setStatusMessage(
        'Sahihi imetolewa background (transparent) na kuhifadhiwa — itaonekana kama imesainiwa moja kwa moja kwenye karatasi.',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Imeshindwa kuchakata au kuhifadhi sahihi.',
      );
    } finally {
      setSavingLeaderId(null);
    }
  };

  const revokeOldEmailAccess = async (oldEmail: string, boundUid?: string) => {
    if (!oldEmail || oldEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) return;
    const oldSlug = emailToSlug(oldEmail);
    await deleteDoc(doc(db, 'emailDirectory', oldSlug)).catch(() => {});

    if (boundUid && boundUid !== firebaseUser?.uid) {
      await deleteDoc(doc(db, 'userAccounts', boundUid)).catch(() => {});
    }

    // Also revoke any userAccounts doc linked to that old email
    const accSnap = await getDocs(
      query(collection(db, 'userAccounts'), where('emailLower', '==', oldEmail)),
    ).catch(() => null);
    if (accSnap) {
      for (const accDoc of accSnap.docs) {
        if (accDoc.id !== firebaseUser?.uid) {
          await deleteDoc(doc(db, 'userAccounts', accDoc.id)).catch(() => {});
        }
      }
    }
  };

  const handleSaveLeaderContact = async (leaderId: string) => {
    const leader = leaders.find((l) => l.id === leaderId);
    if (!leader) return;
    const edit = leaderEdits[leaderId] || { email: '', phone: '' };
    const cleanEmail = edit.email.trim().toLowerCase();
    const prevEmail = (privateContacts[leaderId]?.email || '').trim().toLowerCase();
    const prevBoundUid = privateContacts[leaderId]?.boundUid || '';

    setErrorMessage(null);
    setStatusMessage(null);

    // Enforce strict 1-email-per-leader uniqueness
    if (cleanEmail) {
      const duplicateBinding = emailBindings.find(
        (b) => b.emailLower === cleanEmail && b.leaderId !== leaderId,
      );
      if (duplicateBinding) {
        setErrorMessage(
          `Barua pepe "${cleanEmail}" tayari imeshatolewa kwa ${duplicateBinding.fullName}. Kila kiongozi anapaswa kuwa na barua pepe yake pekee.`,
        );
        return;
      }
    }

    setSavingLeaderId(leaderId);
    try {
      const emailChanged = prevEmail !== cleanEmail;
      if (prevEmail && emailChanged) {
        await revokeOldEmailAccess(prevEmail, prevBoundUid);
        await removeLeaderEmailFromDocs(prevEmail, leader.officeId);
      }

      const nextBoundUid = emailChanged ? '' : prevBoundUid;
      await setDoc(doc(db, 'leaders', leaderId, 'private', 'contact'), {
        email: cleanEmail,
        phone: edit.phone.trim(),
        boundUid: nextBoundUid,
        updatedAt: serverTimestamp(),
      });

      if (cleanEmail) {
        const slug = emailToSlug(cleanEmail);
        await setDoc(doc(db, 'emailDirectory', slug), {
          emailLower: cleanEmail,
          leaderId: leader.id,
          officeId: leader.officeId,
          role: leader.isAdminRole ? 'admin' : 'leader',
          fullName: leader.fullName,
          title: leader.title,
          active: true,
          updatedAt: serverTimestamp(),
        });
        await syncLeaderEmailAcrossDocs(cleanEmail, leader.officeId);
      }

      const nextContacts: Record<string, LeaderPrivateContact> = {
        ...privateContacts,
        [leaderId]: {
          email: cleanEmail,
          phone: edit.phone.trim(),
          boundUid: nextBoundUid,
        },
      };
      setPrivateContacts(nextContacts);

      await syncOfficeAccessDoc(leader.officeId);

      // Automatically refresh the office contact QR code when any leader's contacts change
      await regenerateOfficeContactsQr(leader.officeId, nextContacts);
      await refreshAssets();

      setStatusMessage(
        cleanEmail
          ? `Taarifa za ${leader.fullName} zimehifadhiwa. Sasa anaweza kuingia kwa barua pepe "${cleanEmail}" pekee.`
          : `Barua pepe ya ${leader.fullName} imeondolewa — hataweza kuingia mpaka iwekwe mpya.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leaders/${leaderId}/private/contact`);
    } finally {
      setSavingLeaderId(null);
    }
  };

  const handleUploadOfficeAsset = async (
    officeId: string,
    kind: 'stamp' | 'qr',
    fileOrUrl: File | string | undefined,
    customSensitivity?: number,
  ) => {
    if (!fileOrUrl || !firebaseUser) return;
    setSavingOfficeId(officeId);
    setErrorMessage(null);
    try {
      const dataUrl =
        kind === 'stamp'
          ? await processInkAssetToTransparentPng(fileOrUrl, {
              maxDim: 540,
              maxBytes: 165_000,
              sensitivity: customSensitivity ?? stampSensitivity,
              inkStyle: 'original',
              isStamp: true,
            })
          : typeof fileOrUrl === 'string'
            ? fileOrUrl
            : await compressImageToDataUrl(fileOrUrl, {
                maxDim: 480,
                maxBytes: 170_000,
                preserveAlpha: false,
              });
      const existingAsset = officeAssets[officeId];
      await setDoc(doc(db, 'officeAssets', officeId), {
        officeId,
        stampDataUrl: kind === 'stamp' ? dataUrl : existingAsset?.stampDataUrl || '',
        qrBarcodeDataUrl: kind === 'qr' ? dataUrl : existingAsset?.qrBarcodeDataUrl || '',
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await refreshAssets();
      setStatusMessage(
        kind === 'stamp'
          ? 'Muhuri wa ofisi umetolewa background (transparent) na kuhifadhiwa.'
          : 'QR Barcode ya ofisi imehifadhiwa.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `officeAssets/${officeId}`);
    } finally {
      setSavingOfficeId(null);
    }
  };

  const handleAutoGenerateQr = async (officeId: string) => {
    if (!firebaseUser) return;
    const office = offices.find((o) => o.id === officeId);
    if (!office) return;
    setSavingOfficeId(officeId);
    setErrorMessage(null);
    try {
      const text = buildOfficeContactsQrText(
        office,
        leaders,
        privateContacts,
        branding.academicYear,
      );
      const qrDataUrl = await generateQrDataUrl(text);
      const existingAsset = officeAssets[officeId];
      await setDoc(doc(db, 'officeAssets', officeId), {
        officeId,
        stampDataUrl: existingAsset?.stampDataUrl || '',
        qrBarcodeDataUrl: qrDataUrl,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });
      await refreshAssets();
      setStatusMessage(
        officeId === 'ofisi_ya_gavana'
          ? 'QR Code yenye mawasiliano ya Gavana, Naibu Gavana na Katibu Mkuu Mtendaji imetengenezwa!'
          : `QR Code ya mawasiliano kwa ${office.shortName} imetengenezwa na kuhifadhiwa.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `officeAssets/${officeId}`);
    } finally {
      setSavingOfficeId(null);
    }
  };

  const handleSyncExtractedAssets = async () => {
    if (!firebaseUser) return;
    setSyncingExtractedAssets(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const res = await ensureExtractedSignStampsSynced(firebaseUser.uid, { force: true });
      await refreshAssets();
      setStatusMessage(
        `Sahihi ${res.signatureCount} za viongozi na mihuri ${res.stampCount} ya sekretarieti (transparent) vimepakiwa kikamilifu kwenye mfumo.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kupakia sahihi na mihuri iliyotayarishwa.',
      );
    } finally {
      setSyncingExtractedAssets(false);
    }
  };

  const handleUpdateQrText = async (officeId: string, qrContactText: string) => {
    const office = offices.find((o) => o.id === officeId);
    if (!office) return;
    try {
      await updateDoc(doc(db, 'offices', officeId), {
        qrContactText,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `offices/${officeId}`);
    }
  };

  const handleResyncHistoricalReports = async () => {
    if (!firebaseUser || !userAccount) return;
    setSyncingReports(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const ops = await seedHistoricalReports2026({
        adminUid: firebaseUser.uid,
        adminEmail: userAccount.emailLower,
        forceSync: true,
      });
      setStatusMessage(
        `Ripoti zote za Oktoba 2026 na Novemba 2026 kwa sekretarieti zote 8 (kumbukumbu ${ops}) zimepakiwa na kusawazishwa kikamilifu.`,
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Imeshindwa kusawazisha ripoti za kihistoria.',
      );
    } finally {
      setSyncingReports(false);
    }
  };

  const handleSaveWhatsAppGroups = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setSavingWaGroups(true);
    setErrorMessage(null);
    setStatusMessage(null);
    setWaInlineMessage(null);

    const normLeaders = normalizeGroupUrl(waLeadersGroupUrl);
    const normYear1 = normalizeGroupUrl(waYear1Url);
    const normYear2 = normalizeGroupUrl(waYear2Url);
    const normYear3 = normalizeGroupUrl(waYear3Url);

    if (
      normLeaders === null ||
      normYear1 === null ||
      normYear2 === null ||
      normYear3 === null
    ) {
      const msg =
        'Link moja au zaidi ya WhatsApp si sahihi. Hakikisha umenakili link halisi kama https://chat.whatsapp.com/...';
      setErrorMessage(msg);
      setWaInlineMessage({ type: 'error', text: msg });
      setSavingWaGroups(false);
      return;
    }

    const cleanedExtras: WhatsAppGroupLinkItem[] = [];
    for (let idx = 0; idx < waExtraGroups.length; idx += 1) {
      const g = waExtraGroups[idx];
      if (!g.label.trim() && !g.url.trim()) continue;
      if (g.label.trim().length < 2) {
        const msg = `Tafadhali weka jina sahihi kwa Group la Ziada #${idx + 1}.`;
        setErrorMessage(msg);
        setWaInlineMessage({ type: 'error', text: msg });
        setSavingWaGroups(false);
        return;
      }
      const normExtra = normalizeGroupUrl(g.url);
      if (!normExtra) {
        const msg = `Link ya "${g.label.trim()}" si sahihi. Weka link halisi (mfano https://chat.whatsapp.com/...).`;
        setErrorMessage(msg);
        setWaInlineMessage({ type: 'error', text: msg });
        setSavingWaGroups(false);
        return;
      }
      cleanedExtras.push({
        id: g.id || `grp_${idx + 1}`,
        label: g.label.trim().slice(0, 80),
        url: normExtra.slice(0, 280),
      });
      if (cleanedExtras.length >= 6) break;
    }

    try {
      await setDoc(doc(db, 'settings', 'whatsappGroups'), {
        leadersGroupName:
          waLeadersGroupName.trim().slice(0, 100) || 'Group la Viongozi Wote (UDOSO-CNMS)',
        leadersGroupUrl: normLeaders,
        year1Name: (waYear1Name.trim() || 'Group la CRs Mwaka wa Kwanza').slice(0, 100),
        year1Url: normYear1,
        year2Name: (waYear2Name.trim() || 'Group la CRs Mwaka wa Pili').slice(0, 100),
        year2Url: normYear2,
        year3Name: (waYear3Name.trim() || 'Group la CRs Mwaka wa Tatu').slice(0, 100),
        year3Url: normYear3,
        extraGroups: cleanedExtras,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      });

      setWaLeadersGroupUrl(normLeaders);
      setWaYear1Url(normYear1);
      setWaYear2Url(normYear2);
      setWaYear3Url(normYear3);
      setWaExtraGroups(cleanedExtras);

      const okMsg =
        'Link zote za WhatsApp (Group la Viongozi Wote, Mwaka 1, 2, 3 na magroup ya ziada) zimehifadhiwa kikamilifu.';
      setStatusMessage(okMsg);
      setWaInlineMessage({ type: 'success', text: okMsg });
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Imeshindwa kuhifadhi link za WhatsApp.';
      setErrorMessage(msg);
      setWaInlineMessage({ type: 'error', text: msg });
    } finally {
      setSavingWaGroups(false);
    }
  };

  const handleApproveRequest = async (req: AccessRequest) => {
    const leader = leaders.find((l) => l.id === req.requestedLeaderId);
    if (!leader) return;
    setSavingLeaderId(leader.id);
    try {
      const cleanEmail = req.emailLower.trim().toLowerCase();
      const prevEmail = (privateContacts[leader.id]?.email || '').trim().toLowerCase();
      if (prevEmail && prevEmail !== cleanEmail) {
        await revokeOldEmailAccess(prevEmail, privateContacts[leader.id]?.boundUid);
        await removeLeaderEmailFromDocs(prevEmail, leader.officeId);
      }
      const slug = emailToSlug(cleanEmail);
      await setDoc(doc(db, 'emailDirectory', slug), {
        emailLower: cleanEmail,
        leaderId: leader.id,
        officeId: leader.officeId,
        role: leader.isAdminRole ? 'admin' : 'leader',
        fullName: leader.fullName,
        title: leader.title,
        active: true,
        updatedAt: serverTimestamp(),
      });
      await setDoc(doc(db, 'leaders', leader.id, 'private', 'contact'), {
        email: cleanEmail,
        phone: privateContacts[leader.id]?.phone || '',
        boundUid: req.uid,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'accessRequests', req.uid), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      await syncLeaderEmailAcrossDocs(cleanEmail, leader.officeId);
      await syncOfficeAccessDoc(leader.officeId);
      setLeaderEdits((prev) => ({
        ...prev,
        [leader.id]: {
          email: cleanEmail,
          phone: prev[leader.id]?.phone || '',
        },
      }));
      setStatusMessage(`${leader.fullName} (${cleanEmail}) ameidhinishwa kuingia.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `accessRequests/${req.uid}`);
    } finally {
      setSavingLeaderId(null);
    }
  };

  const pendingRequests = accessRequests.filter((r) => r.status === 'pending');

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Hifadhi Kuu ya Admin (Katibu Mkuu Mtendaji)
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Weka barua pepe MOJA pekee kwa kila kiongozi, pakia nembo za UDOM &amp; UDOSO, sahihi, mihuri, QR code ya Ofisi ya Gavana CNMS, na ripoti za Oktoba–Novemba 2026.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={syncingReports}
            onClick={() => void handleResyncHistoricalReports()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 disabled:opacity-50 whitespace-nowrap"
          >
            <Database className="w-3.5 h-3.5" />
            {syncingReports ? 'Inapakia Ripoti...' : 'Sawazisha Ripoti za Okt & Nov 2026'}
          </button>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg max-w-full">
            <button
              type="button"
              onClick={() => setActiveSubTab('leaders')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'leaders'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Viongozi 13 &amp; Email Lock
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('logos')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'logos'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Nembo &amp; Footer
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('offices')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'offices'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Mihuri ya Ofisi (8) &amp; QR
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('whatsapp')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'whatsapp'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Magroup ya WhatsApp
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('archive')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'archive'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Pakua Kazi Zote (.zip)
            </button>
            <button
              type="button"
              onClick={() => setActiveSubTab('cleanup')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                activeSubTab === 'cleanup'
                  ? 'bg-white text-red-700 shadow-sm'
                  : 'text-red-700/80 hover:text-red-800'
              }`}
            >
              Futa Kumbukumbu
            </button>
            {pendingRequests.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveSubTab('requests')}
                className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                  activeSubTab === 'requests'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Maombi ({pendingRequests.length})
              </button>
            )}
          </div>
        </div>
      </div>

      {statusMessage && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {errorMessage && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMessage}
        </div>
      )}

      {activeSubTab === 'logos' && (
        <form
          onSubmit={handleSaveBranding}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Nembo ya Chuo Kikuu cha Dodoma (Kushoto · Duara)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Itatumika moja kwa moja kwenye ripoti zote na matangazo yote.
                  </p>
                </div>
                <div className="p-1.5 bg-white border border-slate-200 rounded-full shrink-0">
                  <UdomEmblem dataUrl={udomLogo} alt="UDOM" size={82} />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Pakia Nembo ya UDOM
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadLogo('udom', e.target.files?.[0])}
                />
              </label>
            </div>

            <div className="border border-slate-200 rounded-lg p-5 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Nembo ya Serikali ya Wanafunzi UDOSO (Kulia · Square)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Umbo la mraba (square) linalokaa kulia mwa kichwa cha barua, ripoti na matangazo.
                  </p>
                </div>
                <div className="p-1.5 bg-white border border-slate-200 rounded-lg shrink-0">
                  <UdosoEmblem dataUrl={udosoLogo} alt="UDOSO" size={88} />
                </div>
              </div>
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                Pakia Nembo ya UDOSO
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => void handleUploadLogo('udoso', e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mstari wa 1 wa Footer ya Barua/Matangazo
              </label>
              <input
                type="text"
                value={footerLine1}
                onChange={(e) => setFooterLine1(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mstari wa 2 wa Footer (Ndaki/Jengo)
              </label>
              <input
                type="text"
                value={footerLine2}
                onChange={(e) => setFooterLine2(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mawasiliano ya Footer (Simu &amp; Barua Pepe)
              </label>
              <input
                type="text"
                value={footerContact}
                onChange={(e) => setFooterContact(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mwaka wa Masomo (Mfano: 2026/2027)
              </label>
              <input
                type="text"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link Kuu ya Portal ya Umma (GitHub Pages / Domain ya QR Codes za Vikao)
              </label>
              <input
                type="url"
                value={publicPortalUrl}
                onChange={(e) => setPublicPortalUrl(e.target.value)}
                placeholder="https://udoso2026cnms.github.io/udoso-cnms-portal/"
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                QR Codes zote za Vikao na Live Presentation zitatumia anuani hii ya umma ili wanafunzi na viongozi wafungue moja kwa moja bila kuhitaji ruhusa ya ziada.
              </p>
            </div>
            <div className="md:col-span-2 space-y-2">
              <label className="block text-xs font-semibold text-slate-700">
                Anuani ya Seva ya Sauti ya AI / Live (Inahitajika Kwa GitHub Pages)
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="url"
                  value={voiceApiBaseUrl}
                  onChange={(e) => {
                    setVoiceApiBaseUrl(e.target.value);
                    setVoiceUrlTestResult(null);
                  }}
                  placeholder={DEFAULT_LIVE_AI_BACKEND_URL}
                  className="flex-1 px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                />
                <button
                  type="button"
                  disabled={testingVoiceUrl}
                  onClick={async () => {
                    setTestingVoiceUrl(true);
                    setVoiceUrlTestResult(null);
                    const target =
                      normalizeVoiceApiBaseUrl(voiceApiBaseUrl) || DEFAULT_LIVE_AI_BACKEND_URL;
                    try {
                      const ctrl = new AbortController();
                      const timer = window.setTimeout(() => ctrl.abort(), 7000);
                      const res = await fetch(`${target}/api/health`, { signal: ctrl.signal });
                      window.clearTimeout(timer);
                      if (res.ok) {
                        const data = (await res.json().catch(() => ({}))) as {
                          geminiVoiceConfigured?: boolean;
                        };
                        clearVoiceBackendUnreachable();
                        setVoiceUrlTestResult({
                          ok: true,
                          message: data.geminiVoiceConfigured
                            ? `Imeunganishwa vizuri (${target})! Sauti halisi ya Kiswahili na Live zipo hewani.`
                            : `Seva imepatikana (${target}), lakini GEMINI_API_KEY haijawekwa kwenye mipangilio ya seva hiyo.`,
                        });
                      } else {
                        setVoiceUrlTestResult({
                          ok: false,
                          message: `Imeshindikana (${res.status}) kwenye ${target}. Hakikisha seva ya GitHub (mf. Render) iko hewani na link iko sahihi.`,
                        });
                      }
                    } catch {
                      setVoiceUrlTestResult({
                        ok: false,
                        message: `Seva haikujibu kwenye ${target}. Hakikisha seva yako iko hewani na link iko sahihi.`,
                      });
                    } finally {
                      setTestingVoiceUrl(false);
                    }
                  }}
                  className="px-3.5 py-2 text-xs font-bold rounded-lg bg-[#0B1F3A] hover:bg-[#1D4ED8] text-white shrink-0 disabled:opacity-50 cursor-pointer"
                >
                  {testingVoiceUrl ? 'Inajaribu...' : 'Jaribu Seva'}
                </button>
              </div>
              {voiceUrlTestResult && (
                <div
                  className={`rounded-lg px-3 py-2 text-xs font-semibold border ${
                    voiceUrlTestResult.ok
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      : 'bg-red-50 border-red-300 text-red-900'
                  }`}
                >
                  {voiceUrlTestResult.message}
                </div>
              )}
              <p className="text-[11px] text-slate-600 leading-relaxed">
                GitHub Pages inahifadhi kurasa pekee — haiwezi kuendesha seva ya sauti ya AI. Unganisha repo yako ya GitHub kwenye huduma ya bure kama <strong>Render.com</strong> (tumia faili la <code>render.yaml</code> tuliloweka), weka <strong>GEMINI_API_KEY</strong>, kisha bandika link yake hapa, bonyeza <strong>Jaribu Seva</strong>, na uhifadhi.
              </p>
            </div>
          </div>

          {/* Editable 5-Segment Top Divider Bar */}
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-slate-900">
                  Mstari wa Kichwa cha Nyaraka (Rangi 5 &amp; Ukubwa)
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Hariri rangi za mstari unaotenganisha kichwa cha habari na barua/ripoti, unene wake, na upana wake.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setHeaderBarColors([...DEFAULT_HEADER_BAR_COLORS]);
                  setHeaderBarHeightPx(3);
                  setHeaderBarWidthPct(92);
                }}
                className="text-xs font-medium text-blue-900 hover:underline"
              >
                Rejesha Chaguo Msingi
              </button>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-4">
              <div className="bg-white border border-slate-200 rounded-md p-4">
                <p className="text-[11px] text-slate-500 text-center mb-2">
                  Mwonekano wa Mstari ({headerBarHeightPx}px · Upana {headerBarWidthPct}%)
                </p>
                <OfficialHeaderBar
                  colors={headerBarColors}
                  heightPx={headerBarHeightPx}
                  widthPct={headerBarWidthPct}
                />
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                {OFFICIAL_HEADER_BAR_SEGMENTS.map((seg, idx) => (
                  <label
                    key={idx}
                    className="flex flex-col gap-1.5 p-2.5 bg-white border border-slate-200 rounded-lg cursor-pointer"
                  >
                    <span className="text-[11px] font-medium text-slate-700 truncate">
                      {seg.label}
                    </span>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={headerBarColors[idx] || seg.color}
                        onChange={(e) => {
                          const next = [...headerBarColors];
                          next[idx] = e.target.value.toUpperCase();
                          setHeaderBarColors(next);
                        }}
                        className="w-7 h-7 rounded border border-slate-200 cursor-pointer shrink-0"
                      />
                      <span className="text-[11px] font-mono-tabular text-slate-600">
                        {headerBarColors[idx] || seg.color}
                      </span>
                    </div>
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600">
                  Mchanganyiko wa Haraka:
                </span>
                {HEADER_BAR_PRESETS.map((preset) => (
                  <button
                    key={preset.name}
                    type="button"
                    onClick={() => setHeaderBarColors([...preset.colors])}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-md hover:border-slate-400"
                  >
                    <span
                      className="w-3 h-3 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.colors[0] }}
                    />
                    <span
                      className="w-3 h-3 rounded-full border border-black/10"
                      style={{ backgroundColor: preset.colors[2] }}
                    />
                    {preset.name}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                    <span>Unene wa Mstari</span>
                    <span className="font-mono-tabular">{headerBarHeightPx}px</span>
                  </div>
                  <input
                    type="range"
                    min={2}
                    max={8}
                    value={headerBarHeightPx}
                    onChange={(e) => setHeaderBarHeightPx(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1">
                    <span>Upana wa Mstari</span>
                    <span className="font-mono-tabular">{headerBarWidthPct}%</span>
                  </div>
                  <input
                    type="range"
                    min={55}
                    max={100}
                    value={headerBarWidthPct}
                    onChange={(e) => setHeaderBarWidthPct(Number(e.target.value))}
                    className="w-full accent-blue-600"
                  />
                </div>
              </div>
            </div>
          </div>

          {brandingFeedback && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
              {brandingFeedback}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingBranding}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {savingBranding ? 'Inahifadhi...' : 'Hifadhi Nembo na Footer'}
            </button>
          </div>
        </form>
      )}

      {activeSubTab === 'leaders' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-blue-900" />
                <h2 className="text-sm font-semibold text-slate-900">
                  Viongozi 13 wa UDOSO-CNMS · Udhibiti wa Barua Pepe Moja &amp; Sahihi
                </h2>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Sahihi inayopakiwa huondolewa background ya karatasi moja kwa moja (transparent PNG) ili ionekane imesainiwa halisi kwenye barua.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingExtractedAssets}
                onClick={() => void handleSyncExtractedAssets()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-lg disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {syncingExtractedAssets ? 'Inapakia...' : 'Pakia Sahihi 8 & Mihuri 6'}
              </button>
              <span className="text-[11px] font-medium text-slate-500">Rangi ya Wino wa Sahihi:</span>
              <select
                value={signatureInkStyle}
                onChange={(e) => setSignatureInkStyle(e.target.value as InkStyle)}
                className="px-2.5 py-1 text-xs border border-slate-300 rounded-lg bg-white text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-900"
              >
                <option value="original">Rangi Halisi ya Picha</option>
                <option value="royal_blue">Wino wa Bluu Rasmi</option>
                <option value="classic_black">Wino Mweusi Rasmi</option>
              </select>
              <span className="text-xs font-mono-tabular text-slate-500">
                {emailBindings.length} akaunti
              </span>
            </div>
          </div>

          <div className="divide-y divide-slate-200">
            {leaders.map((leader, idx) => {
              const edit = leaderEdits[leader.id] || { email: '', phone: '' };
              const sigUrl = leaderSignatures[leader.id]?.signatureDataUrl;
              const isSaving = savingLeaderId === leader.id;

              return (
                <div
                  key={leader.id}
                  className="p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 items-center"
                >
                  <div className="lg:col-span-4 space-y-0.5">
                    <p className="text-xs font-mono-tabular text-slate-500">
                      #{String(idx + 1).padStart(2, '0')} · {leader.officeName}
                    </p>
                    <p className="text-sm font-semibold text-slate-900">{leader.fullName}</p>
                    <p className="text-xs text-slate-600">{leader.title}</p>
                  </div>

                  <div className="lg:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Google Email Moja (Kwa Login)
                    </label>
                    <input
                      type="email"
                      placeholder="jina@gmail.com"
                      value={edit.email}
                      disabled={leader.id === 'michael_jibulika'}
                      onChange={(e) =>
                        setLeaderEdits((prev) => ({
                          ...prev,
                          [leader.id]: { ...edit, email: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900 disabled:bg-slate-50"
                    />
                  </div>

                  <div className="lg:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Namba ya Simu
                    </label>
                    <input
                      type="text"
                      placeholder="07..."
                      value={edit.phone}
                      onChange={(e) =>
                        setLeaderEdits((prev) => ({
                          ...prev,
                          [leader.id]: { ...edit, phone: e.target.value },
                        }))
                      }
                      className="w-full px-3 py-1.5 text-xs font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                    />
                  </div>

                  <div className="lg:col-span-3 flex items-center justify-end gap-2">
                    {sigUrl && (
                      <div className="relative group flex items-center gap-1">
                        <img
                          src={sigUrl}
                          alt={`Sahihi ya ${leader.fullName}`}
                          referrerPolicy="no-referrer"
                          className="h-9 w-20 object-contain border border-slate-200 rounded bg-white p-0.5 mix-blend-multiply"
                        />
                        <button
                          type="button"
                          title="Safisha background ya sahihi hii tena"
                          onClick={() => void handleUploadSignature(leader.id, sigUrl)}
                          className="p-1 text-slate-500 hover:text-blue-900 border border-slate-200 rounded bg-white"
                        >
                          <Sparkles className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                    <label className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer whitespace-nowrap">
                      <Upload className="w-3.5 h-3.5" />
                      {sigUrl ? 'Badili Sahihi' : 'Pakia Sahihi'}
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) =>
                          void handleUploadSignature(leader.id, e.target.files?.[0])
                        }
                      />
                    </label>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSaveLeaderContact(leader.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50 whitespace-nowrap"
                    >
                      <Save className="w-3.5 h-3.5" />
                      {isSaving ? '...' : 'Hifadhi'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeSubTab === 'offices' && (
        <div className="space-y-4">
          <div className="bg-blue-50 border border-blue-200 rounded-xl px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-blue-950">
              <p className="font-semibold">
                Mihuri ya Ofisi ya Gavana CNMS &amp; Sekretarieti Zote 7 (Bila Background)
              </p>
              <p className="text-blue-800 mt-0.5">
                Ukishapakia picha ya muhuri uliopigwa kwenye karatasi, mfumo huondoa rangi ya karatasi kiotomatiki (transparent) ili uonekane umegongwa halisi kwenye tangazo la soft copy.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={syncingExtractedAssets}
                onClick={() => void handleSyncExtractedAssets()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" />
                {syncingExtractedAssets ? 'Inapakia...' : 'Pakia / Rejesha Mihuri 6 & Sahihi 8'}
              </button>
              <span className="text-[11px] font-semibold text-blue-900 whitespace-nowrap">
                Ukali wa Kuondoa Karatasi:
              </span>
              <input
                type="range"
                min={35}
                max={82}
                value={stampSensitivity}
                onChange={(e) => setStampSensitivity(Number(e.target.value))}
                className="w-24 accent-blue-900"
              />
              <span className="text-[11px] font-mono-tabular text-blue-900 w-7">
                {stampSensitivity}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {offices.map((office) => {
              const asset = officeAssets[office.id];
              const isSaving = savingOfficeId === office.id;
              return (
                <div
                  key={office.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div>
                    <p className="text-xs font-mono-tabular text-slate-500">
                      Kitengo #{office.order}
                    </p>
                    <h3 className="text-sm font-bold text-slate-900 mt-0.5">{office.name}</h3>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
                      <div className="flex items-center justify-between gap-1 text-xs font-semibold text-slate-700">
                        <span className="inline-flex items-center gap-1.5">
                          <Stamp className="w-3.5 h-3.5 text-blue-900" />
                          Muhuri wa Ofisi
                        </span>
                        {asset?.stampDataUrl && (
                          <span className="text-[10px] font-medium text-emerald-700">
                            Transparent
                          </span>
                        )}
                      </div>
                      <div
                        className="h-24 flex items-center justify-center rounded border border-dashed border-slate-200 p-1"
                        style={{
                          backgroundImage:
                            'linear-gradient(45deg, #f8fafc 25%, transparent 25%), linear-gradient(-45deg, #f8fafc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f8fafc 75%), linear-gradient(-45deg, transparent 75%, #f8fafc 75%)',
                          backgroundSize: '12px 12px',
                          backgroundPosition: '0 0, 0 6px, 6px -6px, -6px 0',
                        }}
                      >
                        {asset?.stampDataUrl ? (
                          <img
                            src={asset.stampDataUrl}
                            alt={`Muhuri ${office.shortName}`}
                            referrerPolicy="no-referrer"
                            className="max-h-20 object-contain mix-blend-multiply"
                          />
                        ) : (
                          <span className="text-[11px] text-slate-400">Bado haujapakiwa</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5">
                        <label className="flex-1 inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          {asset?.stampDataUrl ? 'Badili' : 'Pakia Muhuri'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) =>
                              void handleUploadOfficeAsset(office.id, 'stamp', e.target.files?.[0])
                            }
                          />
                        </label>
                        {asset?.stampDataUrl && (
                          <button
                            type="button"
                            disabled={isSaving}
                            title="Safisha background ya muhuri huu zaidi"
                            onClick={() =>
                              void handleUploadOfficeAsset(
                                office.id,
                                'stamp',
                                asset.stampDataUrl,
                                Math.min(82, stampSensitivity + 8),
                              )
                            }
                            className="p-1.5 text-xs text-slate-600 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50"
                          >
                            <Eraser className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                  <div className="border border-slate-200 rounded-lg p-3 space-y-2.5">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                      <QrCode className="w-3.5 h-3.5 text-blue-900" />
                      {office.id === 'ofisi_ya_gavana'
                        ? 'QR ya Gavana, Naibu & Katibu'
                        : 'Barcode / QR Mawasiliano'}
                    </div>
                    <div className="h-20 flex items-center justify-center bg-slate-50 rounded border border-dashed border-slate-200">
                      {asset?.qrBarcodeDataUrl ? (
                        <img
                          src={asset.qrBarcodeDataUrl}
                          alt={`QR ${office.shortName}`}
                          referrerPolicy="no-referrer"
                          className="max-h-16 object-contain"
                        />
                      ) : (
                        <span className="text-[11px] text-slate-400">Bado haijapakiwa</span>
                      )}
                    </div>
                    <div className="flex gap-1.5">
                      <label className="flex-1 inline-flex items-center justify-center gap-1 px-2 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                        <Upload className="w-3 h-3" />
                        Pakia
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) =>
                            void handleUploadOfficeAsset(office.id, 'qr', e.target.files?.[0])
                          }
                        />
                      </label>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleAutoGenerateQr(office.id)}
                        className="px-2.5 py-1.5 text-[11px] font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 disabled:opacity-50"
                      >
                        Tengeneza QR
                      </button>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Maelezo ya Mawasiliano ndani ya QR (ukibofya Tengeneza QR)
                  </label>
                  <input
                    type="text"
                    defaultValue={office.qrContactText || ''}
                    onBlur={(e) => void handleUpdateQrText(office.id, e.target.value)}
                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  />
                </div>
              </div>
            );
          })}
          </div>
        </div>
      )}

      {activeSubTab === 'whatsapp' && (
        <form
          onSubmit={handleSaveWhatsAppGroups}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
            <div>
              <div className="flex items-center gap-2">
                <Link2 className="w-4 h-4 text-emerald-700" />
                <h2 className="text-sm font-bold text-slate-900">
                  Link za Magroup ya WhatsApp (Viongozi Wote, CRs Mwaka 1–3 &amp; Mengi Zaidi)
                </h2>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Bandika link rasmi ya mwaliko (<span className="font-mono-tabular">https://chat.whatsapp.com/...</span>) kwa Group la Viongozi na magroup ya CRs ili kutuma matangazo, taarifa za vikao na vikumbusho vya ripoti kwa haraka na bure.
              </p>
            </div>
          </div>

          {/* Primary Leaders Notification & Reminder Group */}
          <div className="border-2 border-emerald-200 bg-emerald-50/50 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-emerald-950">
                  Group Maalumu la Viongozi Wote (Arifa &amp; Vikumbusho vya Ripoti za Siku)
                </p>
                <p className="text-[11px] text-emerald-900 mt-0.5">
                  Link hii itatumika na Katibu Mkuu / Viongozi kutuma kikumbusho cha kila siku kwa viongozi ambao bado hawajaandika ripoti ya siku, pamoja na arifa fupi tangazo au kikao kipya kinapopakiwa.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Jina la Group la Viongozi
                </label>
                <input
                  type="text"
                  maxLength={100}
                  value={waLeadersGroupName}
                  onChange={(e) => setWaLeadersGroupName(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-700 mb-1">
                  Link ya Group la Viongozi (WhatsApp Invite URL)
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={300}
                  placeholder="https://chat.whatsapp.com/..."
                  value={waLeadersGroupUrl}
                  onChange={(e) => setWaLeadersGroupUrl(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold text-slate-900">1. Mwaka wa Kwanza</p>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jina la Group
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={waYear1Name}
                  onChange={(e) => setWaYear1Name(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Link ya Group la WhatsApp
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={300}
                  placeholder="https://chat.whatsapp.com/..."
                  value={waYear1Url}
                  onChange={(e) => setWaYear1Url(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold text-slate-900">2. Mwaka wa Pili</p>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jina la Group
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={waYear2Name}
                  onChange={(e) => setWaYear2Name(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Link ya Group la WhatsApp
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={300}
                  placeholder="https://chat.whatsapp.com/..."
                  value={waYear2Url}
                  onChange={(e) => setWaYear2Url(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>

            <div className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50">
              <p className="text-xs font-bold text-slate-900">3. Mwaka wa Tatu</p>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Jina la Group
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={waYear3Name}
                  onChange={(e) => setWaYear3Name(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Link ya Group la WhatsApp
                </label>
                <input
                  type="text"
                  inputMode="url"
                  maxLength={300}
                  placeholder="https://chat.whatsapp.com/..."
                  value={waYear3Url}
                  onChange={(e) => setWaYear3Url(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-xs font-bold text-slate-900">
                  Magroup ya Ziada (Hiari — mfano Wabunge USRC, Mwaka wa 4)
                </h3>
                <p className="text-[11px] text-slate-500">
                  Unaweza kuongeza hadi magroup 6 mengine ya WhatsApp yakiwa tayari kwa kuchaguliwa wakati wa kutuma tangazo.
                </p>
              </div>
              {waExtraGroups.length < 6 && (
                <button
                  type="button"
                  onClick={() =>
                    setWaExtraGroups((prev) => [
                      ...prev,
                      { id: `extra_${Date.now()}`, label: '', url: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Ongeza Group
                </button>
              )}
            </div>

            {waExtraGroups.map((grp, idx) => (
              <div
                key={grp.id || idx}
                className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end border border-slate-200 rounded-lg p-3"
              >
                <div className="md:col-span-5">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Jina la Group
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    placeholder="Mfano: Group la Wabunge / CRs Wote"
                    value={grp.label}
                    onChange={(e) =>
                      setWaExtraGroups((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, label: e.target.value } : item,
                        ),
                      )
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-6">
                  <label className="block text-[11px] font-medium text-slate-600 mb-1">
                    Link ya Group (URL)
                  </label>
                  <input
                    type="text"
                    inputMode="url"
                    maxLength={280}
                    placeholder="https://chat.whatsapp.com/..."
                    value={grp.url}
                    onChange={(e) =>
                      setWaExtraGroups((prev) =>
                        prev.map((item, i) =>
                          i === idx ? { ...item, url: e.target.value } : item,
                        ),
                      )
                    }
                    className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="md:col-span-1 flex justify-end">
                  <button
                    type="button"
                    onClick={() =>
                      setWaExtraGroups((prev) => prev.filter((_, i) => i !== idx))
                    }
                    className="p-2 text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg"
                    title="Ondoa group"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          {waInlineMessage && (
            <div
              className={`flex items-center gap-2 text-xs rounded-lg px-4 py-3 border ${
                waInlineMessage.type === 'success'
                  ? 'text-emerald-800 bg-emerald-50 border-emerald-200'
                  : 'text-red-700 bg-red-50 border-red-200'
              }`}
            >
              {waInlineMessage.type === 'success' && (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              )}
              <span>{waInlineMessage.text}</span>
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingWaGroups}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-60"
            >
              <Save className="w-4 h-4" />
              {savingWaGroups ? 'Inahifadhi...' : 'Hifadhi Link za Magroup'}
            </button>
          </div>
        </form>
      )}

      {activeSubTab === 'archive' && <AdminArchiveManager mode="export" />}

      {activeSubTab === 'cleanup' && <AdminArchiveManager mode="cleanup" />}

      {activeSubTab === 'requests' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Maombi ya Kuingia Kutoka kwa Viongozi
            </h2>
          </div>

          {pendingRequests.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              Hakuna maombi mapya yanayosubiri idhini kwa sasa.
            </div>
          ) : (
            <div className="divide-y divide-slate-200">
              {pendingRequests.map((req) => {
                const leader = leaders.find((l) => l.id === req.requestedLeaderId);
                return (
                  <div
                    key={req.uid}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {leader?.fullName || req.requestedLeaderId}
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {leader?.title} · Barua pepe iliyotumwa:{' '}
                        <span className="font-mono-tabular text-slate-900">{req.emailLower}</span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleApproveRequest(req)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg whitespace-nowrap"
                    >
                      <UserCheck className="w-4 h-4" />
                      Idhinisha &amp; Unganisha
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
