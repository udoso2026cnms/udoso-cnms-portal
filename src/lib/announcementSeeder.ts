import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL, OFFICE_ANNOUNCEMENT_THEMES } from '../data/cnmsConstants';
import {
  INITIAL_RECOMMENDATION_LETTER,
  RECOMMENDATION_LETTER_ID,
} from '../data/initialRecommendationLetter';
import { db, handleFirestoreError, OperationType } from './firebase';
import { serializeBlocksForFirestore } from './richDocUtils';

let inFlightPromise: Promise<boolean> | null = null;

/**
 * Idempotently seeds the official Governor's Office recommendation letter
 * strictly inside the Katibu Mkuu Mtendaji (Admin) account (`allowedEmails: [BOOTSTRAP_ADMIN_EMAIL]`).
 * No other leader can view this confidential letter unless Admin explicitly shares it.
 */
export async function seedRecommendationLetterForAdmin(params: {
  adminUid: string;
  adminEmail: string;
  forceOverwrite?: boolean;
}): Promise<boolean> {
  if (inFlightPromise && !params.forceOverwrite) {
    return inFlightPromise;
  }

  const run = async (): Promise<boolean> => {
    const cleanEmail = (params.adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
    const ref = doc(db, 'officialAnnouncements', RECOMMENDATION_LETTER_ID);
    const gavanaDefaultThemeId =
      OFFICE_ANNOUNCEMENT_THEMES.ofisi_ya_gavana?.[0]?.id ||
      INITIAL_RECOMMENDATION_LETTER.themeId;

    try {
      const snap = await getDoc(ref).catch(() => null);
      if (snap?.exists() && !params.forceOverwrite) {
        return false;
      }

      const payload = {
        ...INITIAL_RECOMMENDATION_LETTER,
        themeId: gavanaDefaultThemeId,
        blocks: serializeBlocksForFirestore(INITIAL_RECOMMENDATION_LETTER.blocks),
        createdByUid: params.adminUid,
        createdByEmail: cleanEmail,
        createdByName: 'Michael Fabian Jibulika',
        // Strictly confidential to Katibu Mkuu Mtendaji (Admin) account only!
        allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      await setDoc(ref, payload);
      return true;
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `officialAnnouncements/${RECOMMENDATION_LETTER_ID}`,
      );
      return false;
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
