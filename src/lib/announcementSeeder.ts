import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL, OFFICE_ANNOUNCEMENT_THEMES } from '../data/cnmsConstants';
import {
  INITIAL_RECOMMENDATION_LETTER,
  RECOMMENDATION_LETTER_ID,
} from '../data/initialRecommendationLetter';
import {
  INITIAL_REGISTRATION_NOTICE,
  REGISTRATION_NOTICE_ID,
} from '../data/initialRegistrationNotice';
import {
  INITIAL_WATUMISHI_MEETING_NOTICE,
  WATUMISHI_MEETING_NOTICE_ID,
} from '../data/initialWatumishiMeetingNotice';
import {
  INITIAL_WATUMISHI_MEETING_GUIDE,
  WATUMISHI_GUIDE_DOC_ID,
} from '../data/watumishiMeetingKit';
import { db } from './firebase';
import { serializeBlocksForFirestore } from './richDocUtils';

export interface SeedRecommendationResult {
  ok: boolean;
  seeded: boolean;
  error?: string;
}

let inFlightPromise: Promise<SeedRecommendationResult> | null = null;

/**
 * Idempotently seeds the official Governor's Office recommendation letter
 * strictly inside the Katibu Mkuu Mtendaji (Admin) account (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
 * No other leader can view this confidential letter unless Admin explicitly shares it.
 */
export async function seedRecommendationLetterForAdmin(params: {
  adminUid: string;
  adminEmail: string;
  forceOverwrite?: boolean;
}): Promise<SeedRecommendationResult> {
  if (inFlightPromise && !params.forceOverwrite) {
    return inFlightPromise;
  }

  const run = async (): Promise<SeedRecommendationResult> => {
    const cleanEmail = (params.adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
    const ref = doc(db, 'officialAnnouncements', RECOMMENDATION_LETTER_ID);
    const gavanaDefaultThemeId =
      OFFICE_ANNOUNCEMENT_THEMES.ofisi_ya_gavana?.[0]?.id ||
      INITIAL_RECOMMENDATION_LETTER.themeId;

    try {
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists() && !params.forceOverwrite) {
        const serializedExisting = JSON.stringify(snap.data() || {});
        if (serializedExisting.includes('BATHROMEO W. KANYUNGU')) {
          return { ok: true, seeded: false };
        }
      }

      const payload = {
        ...INITIAL_RECOMMENDATION_LETTER,
        themeId: gavanaDefaultThemeId,
        blocks: serializeBlocksForFirestore(INITIAL_RECOMMENDATION_LETTER.blocks),
        createdByUid: snap?.exists()
          ? String(snap.data()?.createdByUid || params.adminUid)
          : params.adminUid,
        createdByEmail: snap?.exists()
          ? String(snap.data()?.createdByEmail || cleanEmail)
          : cleanEmail,
        createdByName: snap?.exists()
          ? String(snap.data()?.createdByName || 'Michael Fabian Jibulika')
          : 'Michael Fabian Jibulika',
        // Strictly confidential to Katibu Mkuu Mtendaji (Admin) account only!
        allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        createdAt: snap?.exists() ? snap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload);
      return { ok: true, seeded: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to seed recommendation letter:', msg);
      return { ok: false, seeded: false, error: msg };
    }
  };

  const promise = run().finally(() => {
    if (inFlightPromise === promise) {
      inFlightPromise = null;
    }
  });

  if (!params.forceOverwrite) {
    inFlightPromise = promise;
  }

  return promise;
}

let regInFlightPromise: Promise<SeedRecommendationResult> | null = null;

/**
 * Idempotently seeds the urgent CNMS registration notice issued by Katibu Mkuu Mtendaji
 * strictly inside the Admin account (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
 */
export async function seedRegistrationNoticeForAdmin(params: {
  adminUid: string;
  adminEmail: string;
  forceOverwrite?: boolean;
}): Promise<SeedRecommendationResult> {
  if (regInFlightPromise && !params.forceOverwrite) {
    return regInFlightPromise;
  }

  const run = async (): Promise<SeedRecommendationResult> => {
    const cleanEmail = (params.adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
    const ref = doc(db, 'officialAnnouncements', REGISTRATION_NOTICE_ID);

    try {
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists() && !params.forceOverwrite) {
        const raw = JSON.stringify(snap.data() || {});
        const isStale =
          raw.includes('UDOSO/CNMS/KMM/2026') ||
          raw.includes('#991B1B') ||
          raw.includes('#1E3A8A') ||
          !raw.includes('mpaka sasa hivi');
        if (!isStale) {
          return { ok: true, seeded: false };
        }
      }

      const payload = {
        ...INITIAL_REGISTRATION_NOTICE,
        themeId: INITIAL_REGISTRATION_NOTICE.themeId,
        blocks: serializeBlocksForFirestore(INITIAL_REGISTRATION_NOTICE.blocks),
        createdByUid: snap?.exists()
          ? String(snap.data()?.createdByUid || params.adminUid)
          : params.adminUid,
        createdByEmail: snap?.exists()
          ? String(snap.data()?.createdByEmail || cleanEmail)
          : cleanEmail,
        createdByName: snap?.exists()
          ? String(snap.data()?.createdByName || 'Michael Fabian Jibulika')
          : 'Michael Fabian Jibulika',
        // Strictly inside Katibu Mkuu Mtendaji (Admin) account only!
        allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        createdAt: snap?.exists() ? snap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload);
      return { ok: true, seeded: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to seed registration notice:', msg);
      return { ok: false, seeded: false, error: msg };
    }
  };

  const promise = run().finally(() => {
    if (regInFlightPromise === promise) {
      regInFlightPromise = null;
    }
  });

  if (!params.forceOverwrite) {
    regInFlightPromise = promise;
  }

  return promise;
}

let wtmInFlightPromise: Promise<SeedRecommendationResult> | null = null;

/**
 * Idempotently seeds the Watumishi meeting & sports contribution notice
 * strictly inside the Katibu Mkuu Mtendaji (Admin) account (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
 */
export async function seedWatumishiMeetingNoticeForAdmin(params: {
  adminUid: string;
  adminEmail: string;
  forceOverwrite?: boolean;
}): Promise<SeedRecommendationResult> {
  if (wtmInFlightPromise && !params.forceOverwrite) {
    return wtmInFlightPromise;
  }

  const run = async (): Promise<SeedRecommendationResult> => {
    const cleanEmail = (params.adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
    const ref = doc(db, 'officialAnnouncements', WATUMISHI_MEETING_NOTICE_ID);

    try {
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists() && !params.forceOverwrite) {
        const raw = JSON.stringify(snap.data() || {});
        if (raw.includes('05/01/2027') && raw.includes('0774303194')) {
          return { ok: true, seeded: false };
        }
      }

      const payload = {
        ...INITIAL_WATUMISHI_MEETING_NOTICE,
        themeId: INITIAL_WATUMISHI_MEETING_NOTICE.themeId,
        blocks: serializeBlocksForFirestore(INITIAL_WATUMISHI_MEETING_NOTICE.blocks),
        createdByUid: snap?.exists()
          ? String(snap.data()?.createdByUid || params.adminUid)
          : params.adminUid,
        createdByEmail: snap?.exists()
          ? String(snap.data()?.createdByEmail || cleanEmail)
          : cleanEmail,
        createdByName: snap?.exists()
          ? String(snap.data()?.createdByName || 'Michael Fabian Jibulika')
          : 'Michael Fabian Jibulika',
        allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        createdAt: snap?.exists() ? snap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload);
      return { ok: true, seeded: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to seed watumishi meeting notice:', msg);
      return { ok: false, seeded: false, error: msg };
    }
  };

  const promise = run().finally(() => {
    if (wtmInFlightPromise === promise) {
      wtmInFlightPromise = null;
    }
  });

  if (!params.forceOverwrite) {
    wtmInFlightPromise = promise;
  }

  return promise;
}

let wtmGuideInFlightPromise: Promise<SeedRecommendationResult> | null = null;

/**
 * Idempotently seeds the private Chairperson talking points & financial briefing
 * strictly inside the Katibu Mkuu Mtendaji (Admin) account (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
 */
export async function seedWatumishiMeetingGuideForAdmin(params: {
  adminUid: string;
  adminEmail: string;
  forceOverwrite?: boolean;
}): Promise<SeedRecommendationResult> {
  if (wtmGuideInFlightPromise && !params.forceOverwrite) {
    return wtmGuideInFlightPromise;
  }

  const run = async (): Promise<SeedRecommendationResult> => {
    const cleanEmail = (params.adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
    const ref = doc(db, 'officialAnnouncements', WATUMISHI_GUIDE_DOC_ID);

    try {
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists() && !params.forceOverwrite) {
        return { ok: true, seeded: false };
      }

      const payload = {
        ...INITIAL_WATUMISHI_MEETING_GUIDE,
        themeId: INITIAL_WATUMISHI_MEETING_GUIDE.themeId,
        blocks: serializeBlocksForFirestore(INITIAL_WATUMISHI_MEETING_GUIDE.blocks),
        createdByUid: snap?.exists()
          ? String(snap.data()?.createdByUid || params.adminUid)
          : params.adminUid,
        createdByEmail: snap?.exists()
          ? String(snap.data()?.createdByEmail || cleanEmail)
          : cleanEmail,
        createdByName: snap?.exists()
          ? String(snap.data()?.createdByName || 'Michael Fabian Jibulika')
          : 'Michael Fabian Jibulika',
        allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        createdAt: snap?.exists() ? snap.data()?.createdAt || serverTimestamp() : serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload);
      return { ok: true, seeded: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('Failed to seed watumishi meeting guide:', msg);
      return { ok: false, seeded: false, error: msg };
    }
  };

  const promise = run().finally(() => {
    if (wtmGuideInFlightPromise === promise) {
      wtmGuideInFlightPromise = null;
    }
  });

  if (!params.forceOverwrite) {
    wtmGuideInFlightPromise = promise;
  }

  return promise;
}


