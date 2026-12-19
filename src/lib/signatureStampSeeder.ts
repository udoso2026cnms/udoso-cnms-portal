import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { OfficeId } from '../types/udoso';
import { db, handleFirestoreError, OperationType } from './firebase';

export const EXTRACTED_ASSETS_VERSION = '2026_12_19_v6';

export const EXTRACTED_LEADER_SIGNATURE_IDS = [
  'paul_mashini',
  'judemarry_methodius',
  'michael_jibulika',
  'neema_katoto',
  'japhet_lukas',
  'muzna_shomary',
  'sabato_magendo',
  'dalin_mabuyu',
  'bathromeo_kanyungu',
  'pasicali_alex',
  'razack_nkondi',
] as const;

export const EXTRACTED_OFFICE_STAMP_IDS: readonly OfficeId[] = [
  'fedha_mikopo',
  'katiba_sheria',
  'elimu_uvumbuzi',
  'michezo_habari',
  'makazi_mazingira',
  'ulinzi_usafirishaji',
] as const;

function buildAssetUrl(relativePath: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${relativePath.replace(/^\/+/, '')}`;
}

async function fetchPngAsDataUrl(relativePath: string): Promise<string> {
  const url = buildAssetUrl(relativePath);
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) {
    throw new Error(`Imeshindwa kupakia faili la picha (${relativePath}): ${res.status}`);
  }
  const blob = await res.blob();
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error(`Imeshindwa kubadilisha ${relativePath} kuwa Data URL.`));
      }
    };
    reader.onerror = () => reject(new Error(`Hitilafu kusoma ${relativePath}.`));
    reader.readAsDataURL(blob);
  });

  if (dataUrl.length > 215_000) {
    throw new Error(`Faili ${relativePath} limezidi ukubwa unaoruhusiwa (${dataUrl.length}).`);
  }
  return dataUrl;
}

/**
 * Uploads all 11 clean transparent leader signatures & 6 straightened transparent secretariat stamps
 * directly to Firestore once (idempotent via settings/extractedAssetsMeta), preserving existing photos and QR barcodes.
 */
export async function ensureExtractedSignStampsSynced(
  adminUid: string,
  options: { force?: boolean } = {},
): Promise<{ updated: boolean; signatureCount: number; stampCount: number }> {
  const { force = false } = options;
  if (!adminUid) {
    return { updated: false, signatureCount: 0, stampCount: 0 };
  }

  try {
    const metaRef = doc(db, 'settings', 'extractedAssetsMeta');
    if (!force) {
      const metaSnap = await getDoc(metaRef).catch(() => null);
      if (metaSnap?.exists() && metaSnap.data()?.version === EXTRACTED_ASSETS_VERSION) {
        return { updated: false, signatureCount: 0, stampCount: 0 };
      }
    }

    const [sigEntries, stampEntries] = await Promise.all([
      Promise.all(
        EXTRACTED_LEADER_SIGNATURE_IDS.map(async (leaderId) => {
          const dataUrl = await fetchPngAsDataUrl(`assets/signatures/${leaderId}.png`);
          return [leaderId, dataUrl] as const;
        }),
      ),
      Promise.all(
        EXTRACTED_OFFICE_STAMP_IDS.map(async (officeId) => {
          const dataUrl = await fetchPngAsDataUrl(`assets/stamps/${officeId}.png`);
          return [officeId, dataUrl] as const;
        }),
      ),
    ]);

    const batch = writeBatch(db);

    for (const [leaderId, signatureDataUrl] of sigEntries) {
      batch.set(
        doc(db, 'leaderAssets', leaderId),
        {
          leaderId,
          signatureDataUrl,
          updatedByUid: adminUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }

    for (const [officeId, stampDataUrl] of stampEntries) {
      batch.set(
        doc(db, 'officeAssets', officeId),
        {
          officeId,
          stampDataUrl,
          updatedByUid: adminUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }

    batch.set(metaRef, {
      version: EXTRACTED_ASSETS_VERSION,
      syncedByUid: adminUid,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();
    return {
      updated: true,
      signatureCount: sigEntries.length,
      stampCount: stampEntries.length,
    };
  } catch (err) {
    if (force) {
      handleFirestoreError(err, OperationType.WRITE, 'extractedSignStamps');
    } else {
      console.warn('Auto-sync of extracted signatures/stamps warning:', err);
    }
    return { updated: false, signatureCount: 0, stampCount: 0 };
  }
}

/**
 * Safety fallback for a non-admin active leader signing in before Admin has synced:
 * populates ONLY their own missing signature or office stamp without overwriting anything already saved.
 */
export async function ensureOwnExtractedAssetIfMissing(params: {
  uid: string;
  leaderId: string;
  officeId: OfficeId;
}): Promise<boolean> {
  const { uid, leaderId, officeId } = params;
  if (!uid) return false;
  let changed = false;

  if ((EXTRACTED_LEADER_SIGNATURE_IDS as readonly string[]).includes(leaderId)) {
    try {
      const ref = doc(db, 'leaderAssets', leaderId);
      const snap = await getDoc(ref);
      const existingSig = snap.exists() ? String(snap.data()?.signatureDataUrl || '') : '';
      if (!existingSig) {
        const signatureDataUrl = await fetchPngAsDataUrl(`assets/signatures/${leaderId}.png`);
        if (snap.exists()) {
          await updateDoc(ref, {
            signatureDataUrl,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            leaderId,
            signatureDataUrl,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        }
        changed = true;
      }
    } catch {
      // Non-fatal fallback
    }
  }

  if ((EXTRACTED_OFFICE_STAMP_IDS as readonly OfficeId[]).includes(officeId)) {
    try {
      const ref = doc(db, 'officeAssets', officeId);
      const snap = await getDoc(ref);
      const existingStamp = snap.exists() ? String(snap.data()?.stampDataUrl || '') : '';
      if (!existingStamp) {
        const stampDataUrl = await fetchPngAsDataUrl(`assets/stamps/${officeId}.png`);
        if (snap.exists()) {
          await updateDoc(ref, {
            stampDataUrl,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        } else {
          await setDoc(ref, {
            officeId,
            stampDataUrl,
            updatedByUid: uid,
            updatedAt: serverTimestamp(),
          });
        }
        changed = true;
      }
    } catch {
      // Non-fatal fallback
    }
  }

  return changed;
}
