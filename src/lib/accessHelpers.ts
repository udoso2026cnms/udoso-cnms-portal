import { collection, doc, getDocs, serverTimestamp, setDoc, writeBatch } from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL } from '../data/cnmsConstants';
import { db, handleFirestoreError, OperationType } from './firebase';
import type { EmailBinding, OfficeId } from '../types/udoso';

export function computeAllowedEmails(params: {
  scope: 'personal' | 'office' | 'all';
  targetOfficeId: string;
  targetLeaderId: string;
  creatorEmail: string;
  emailBindings: EmailBinding[];
}): string[] {
  const set = new Set<string>();
  set.add(BOOTSTRAP_ADMIN_EMAIL.toLowerCase());
  if (params.creatorEmail) {
    set.add(params.creatorEmail.trim().toLowerCase());
  }

  for (const binding of params.emailBindings) {
    if (!binding.active) continue;
    const email = binding.emailLower.trim().toLowerCase();
    if (!email) continue;
    if (binding.role === 'admin') {
      set.add(email);
      continue;
    }
    if (params.scope === 'all') {
      set.add(email);
    } else if (params.scope === 'office' && binding.officeId === params.targetOfficeId) {
      set.add(email);
    } else if (params.scope === 'personal' && binding.leaderId === params.targetLeaderId) {
      set.add(email);
    }
  }

  return Array.from(set).slice(0, 20);
}

export function computeOfficeAllowedEmails(
  officeId: OfficeId,
  creatorEmail: string,
  emailBindings: EmailBinding[],
): string[] {
  return computeAllowedEmails({
    scope: 'office',
    targetOfficeId: officeId,
    targetLeaderId: '',
    creatorEmail,
    emailBindings,
  });
}

export async function syncOfficeAccessDoc(
  officeId: OfficeId,
  bindings?: EmailBinding[],
): Promise<void> {
  try {
    let sourceBindings = bindings;
    if (!sourceBindings) {
      const snap = await getDocs(collection(db, 'emailDirectory'));
      sourceBindings = snap.docs.map((d) => d.data() as EmailBinding);
    }
    const memberEmails = computeOfficeAllowedEmails(officeId, '', sourceBindings);
    await setDoc(doc(db, 'officeAccess', officeId), {
      officeId,
      memberEmails,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `officeAccess/${officeId}`);
  }
}

/**
 * When Admin binds or updates a leader's Google email, sync that email onto existing
 * office-scoped and all-leader documents so the leader immediately sees historical items.
 */
export async function syncLeaderEmailAcrossDocs(
  emailLower: string,
  officeId: OfficeId,
): Promise<void> {
  const cleanEmail = emailLower.trim().toLowerCase();
  if (!cleanEmail) return;

  const collectionsToSync: Array<{
    name: string;
    matchFn: (data: Record<string, unknown>) => boolean;
  }> = [
    {
      name: 'directives',
      matchFn: (d) =>
        d.scope === 'all' || (d.scope === 'office' && d.targetOfficeId === officeId),
    },
    {
      name: 'officialAnnouncements',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'activityLogs',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'monthlyReports',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'congratsPosters',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'meetings',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'meetingMinutes',
      matchFn: (d) => d.officeId === officeId,
    },
    {
      name: 'reportDownloadRequests',
      matchFn: (d) => d.officeId === officeId,
    },
  ];

  try {
    let batch = writeBatch(db);
    let opsInBatch = 0;
    for (const colInfo of collectionsToSync) {
      const snap = await getDocs(collection(db, colInfo.name));
      for (const docSnap of snap.docs) {
        const data = docSnap.data();
        if (!colInfo.matchFn(data)) continue;
        const currentList = Array.isArray(data.allowedEmails)
          ? (data.allowedEmails as string[])
          : [];
        if (!currentList.includes(cleanEmail) && currentList.length < 20) {
          batch.update(doc(db, colInfo.name, docSnap.id), {
            allowedEmails: [...currentList, cleanEmail],
            updatedAt: serverTimestamp(),
          });
          opsInBatch += 1;
          if (opsInBatch >= 380) {
            await batch.commit();
            batch = writeBatch(db);
            opsInBatch = 0;
          }
        }
      }
    }
    if (opsInBatch > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'syncLeaderEmailAcrossDocs');
  }
}

export async function removeLeaderEmailFromDocs(
  oldEmailLower: string,
  officeId: OfficeId,
): Promise<void> {
  const cleanEmail = oldEmailLower.trim().toLowerCase();
  if (!cleanEmail || cleanEmail === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) return;

  const collectionsToClean = [
    'directives',
    'officialAnnouncements',
    'activityLogs',
    'monthlyReports',
    'congratsPosters',
    'meetings',
    'meetingMinutes',
    'reportDownloadRequests',
  ];

  try {
    let batch = writeBatch(db);
    let opsInBatch = 0;
    for (const colName of collectionsToClean) {
      const snap = await getDocs(collection(db, colName));
      for (const docSnap of snap.docs) {
        const data = docSnap.data();
        if (colName !== 'directives' && data.officeId && data.officeId !== officeId) {
          continue;
        }
        const currentList = Array.isArray(data.allowedEmails)
          ? (data.allowedEmails as string[])
          : [];
        if (currentList.includes(cleanEmail)) {
          batch.update(doc(db, colName, docSnap.id), {
            allowedEmails: currentList.filter((e) => e !== cleanEmail),
            updatedAt: serverTimestamp(),
          });
          opsInBatch += 1;
          if (opsInBatch >= 380) {
            await batch.commit();
            batch = writeBatch(db);
            opsInBatch = 0;
          }
        }
      }
    }
    if (opsInBatch > 0) {
      await batch.commit();
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'removeLeaderEmailFromDocs');
  }
}
