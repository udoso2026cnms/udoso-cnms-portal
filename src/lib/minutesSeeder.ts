import { deleteDoc, doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { BOOTSTRAP_ADMIN_EMAIL, DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import { INITIAL_GOVERNOR_MINUTES } from '../data/initialGovernorMinutes';
import type { EmailBinding } from '../types/udoso';
import { computeAllowedEmails } from './accessHelpers';
import { db, handleFirestoreError, OperationType } from './firebase';
import { serializeBlocksForFirestore } from './richDocUtils';

let inFlightSeedPromise: Promise<number> | null = null;

async function runSeedInitialGovernorMinutes(params: {
  adminUid: string;
  adminEmail: string;
  emailBindings?: EmailBinding[];
  forceOverwrite?: boolean;
}): Promise<number> {
  const { adminUid, adminEmail, emailBindings = [], forceOverwrite = false } = params;
  const cleanEmail = (adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();
  const allowedEmails = computeAllowedEmails({
    scope: 'office',
    targetOfficeId: 'ofisi_ya_gavana',
    targetLeaderId: '',
    creatorEmail: cleanEmail,
    emailBindings,
  });

  let writtenCount = 0;
  let firstError: unknown = null;

  for (const seed of INITIAL_GOVERNOR_MINUTES) {
    try {
      const ref = doc(db, 'meetingMinutes', seed.id);
      const snap = await getDoc(ref).catch(() => null);
      const existingData = snap && snap.exists() ? snap.data() : null;
      const existingBlocks = Array.isArray(existingData?.blocks) ? existingData.blocks : [];
      const existingJson = existingData ? JSON.stringify(existingBlocks) : '';
      const hasOldPlaceholder = existingJson.includes('wakati wa utumaji');
      const needsBarazaStructureUpgrade =
        !existingJson.includes('DONDOO NA 1') || !existingJson.includes('WALIOHUDHURIA');
      const hasImmutableFields = Boolean(
        existingData &&
          existingData.createdAt &&
          typeof existingData.createdByUid === 'string' &&
          existingData.createdByUid.length > 0 &&
          typeof existingData.createdByEmail === 'string' &&
          existingData.createdByEmail.length > 0 &&
          typeof existingData.createdByName === 'string' &&
          existingData.createdByName.length >= 2,
      );
      const isIncomplete =
        !existingData ||
        !hasImmutableFields ||
        existingBlocks.length < Math.floor(seed.blocks.length * 0.85) ||
        existingData.officeId !== 'ofisi_ya_gavana' ||
        !existingData.meetingDateIso;

      if (
        !forceOverwrite &&
        existingData &&
        !hasOldPlaceholder &&
        !needsBarazaStructureUpgrade &&
        !isIncomplete
      ) {
        continue;
      }

      const mutablePayload: Record<string, unknown> = {
        id: seed.id,
        officeId: 'ofisi_ya_gavana',
        officeName: 'OFISI YA GAVANA CNMS',
        meetingDateIso: seed.meetingDateIso,
        meetingDateLabel: seed.meetingDateLabel,
        meetingTime: seed.meetingTime,
        venue: seed.venue,
        chairperson: seed.chairperson,
        secretaryCoordinator: seed.secretaryCoordinator,
        participantsSummary: seed.participantsSummary,
        title: seed.title,
        blocks: serializeBlocksForFirestore(seed.blocks),
        bodyFontFamily: 'Times New Roman',
        bodyLineHeight: 1.5,
        headerBarColors: [...DEFAULT_HEADER_BAR_COLORS],
        headerBarHeightPx: 3,
        headerBarWidthPct: 92,
        signatoryLeaderIds: seed.signatoryLeaderIds,
        signOffDateText: seed.signOffDateText,
        signOffDateColor: seed.signOffDateColor,
        includeSignOffDateInk: seed.includeSignOffDateInk,
        includeStamp: seed.includeStamp,
        includeQr: seed.includeQr,
        stampPlacement: 'beside_signature',
        stampRotation: 0,
        stampSizePx: 158,
        signatureRotation: 0,
        signatureSizePx: 42,
        stampOffsetX: 0,
        stampOffsetY: 0,
        stampDateEnabled: false,
        stampDateText: '',
        stampDateColor: 'blue',
        footerLine1Override: '',
        footerLine2Override: '',
        footerContactOverride: '',
        status: seed.status,
        allowedEmails,
        updatedAt: serverTimestamp(),
      };

      const createPayload: Record<string, unknown> = {
        ...mutablePayload,
        createdByUid: adminUid,
        createdByEmail: cleanEmail,
        createdByName: 'Michael Fabian Jibulika',
        createdAt: serverTimestamp(),
      };

      if (existingData && hasImmutableFields) {
        try {
          await updateDoc(ref, mutablePayload);
        } catch {
          await deleteDoc(ref);
          await setDoc(ref, createPayload);
        }
      } else {
        if (existingData) {
          await deleteDoc(ref).catch(() => {});
        }
        await setDoc(ref, createPayload);
      }
      writtenCount += 1;
    } catch (err) {
      if (!firstError) {
        firstError = err;
      }
    }
  }

  if (firstError) {
    handleFirestoreError(firstError, OperationType.WRITE, 'meetingMinutes');
  }

  return writtenCount;
}

/**
 * Idempotently seeds the initial 2 Governor's Office minutes if they do not exist yet,
 * OR upgrades them if they still hold a truncated/incomplete version.
 * Serializes concurrent calls to avoid duplicate writes between AuthContext and MeetingMinutesView.
 */
export async function seedInitialGovernorMinutes(params: {
  adminUid: string;
  adminEmail: string;
  emailBindings?: EmailBinding[];
  forceOverwrite?: boolean;
}): Promise<number> {
  if (inFlightSeedPromise) {
    try {
      const prev = await inFlightSeedPromise;
      if (!params.forceOverwrite) {
        return prev;
      }
    } catch {
      // allow retry on failure
    }
  }

  const run = runSeedInitialGovernorMinutes(params).finally(() => {
    if (inFlightSeedPromise === run) {
      inFlightSeedPromise = null;
    }
  });
  inFlightSeedPromise = run;
  return run;
}
