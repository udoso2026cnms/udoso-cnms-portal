import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  INITIAL_LEADERS,
  INITIAL_OFFICES,
} from '../data/cnmsConstants';
import {
  HISTORICAL_REPORT_MONTHS,
  convertDisplayDateToIso,
} from '../data/historicalReports2026';
import type { EmailBinding, OfficeId, ReportSignatoryInfo } from '../types/udoso';
import { db, handleFirestoreError, OperationType } from './firebase';
import { buildOfficeContactsQrText, generateQrDataUrl } from './qrContacts';

interface BatchOp {
  ref: ReturnType<typeof doc>;
  data: Record<string, unknown>;
}

async function commitInChunks(ops: BatchOp[]): Promise<void> {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const chunk = ops.slice(i, i + CHUNK_SIZE);
    const batch = writeBatch(db);
    for (const op of chunk) {
      batch.set(op.ref, op.data, { merge: true });
    }
    await batch.commit();
  }
}

export async function migrateOfficeNamesToCnms(): Promise<void> {
  try {
    const ops: BatchOp[] = [];
    const officesSnap = await getDocs(
      query(collection(db, 'offices'), where('order', '>=', 1)),
    );
    const existingOffices = new Map(officesSnap.docs.map((d) => [d.id, d.data()]));

    for (const office of INITIAL_OFFICES) {
      const existing = existingOffices.get(office.id);
      if (!existing || existing.name !== office.name || existing.shortName !== office.shortName) {
        ops.push({
          ref: doc(db, 'offices', office.id),
          data: {
            ...office,
            qrContactText: (existing?.qrContactText as string) || office.qrContactText || '',
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    const leadersSnap = await getDocs(
      query(collection(db, 'leaders'), where('active', '==', true)),
    );
    const existingLeaders = new Map(leadersSnap.docs.map((d) => [d.id, d.data()]));
    for (const item of INITIAL_LEADERS) {
      const { defaultEmail: _e, defaultPhone: _p, ...pub } = item;
      const existing = existingLeaders.get(item.id);
      if (!existing || existing.officeName !== pub.officeName) {
        ops.push({
          ref: doc(db, 'leaders', item.id),
          data: {
            ...pub,
            updatedAt: serverTimestamp(),
          },
        });
      }
    }

    if (ops.length > 0) {
      await commitInChunks(ops);
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'migrateOfficeNamesToCnms');
  }
}

export async function ensureGavanaQrAsset(adminUid: string): Promise<void> {
  try {
    const assetSnaps = await Promise.all(
      INITIAL_OFFICES.map((o) => getDoc(doc(db, 'officeAssets', o.id)).catch(() => null)),
    );
    const missingOffices = INITIAL_OFFICES.filter((_, idx) => {
      const snap = assetSnaps[idx];
      return !snap || !snap.exists() || !snap.data()?.qrBarcodeDataUrl;
    });

    if (missingOffices.length === 0) return;

    const contacts: Record<string, { email: string; phone: string }> = {};
    for (const item of INITIAL_LEADERS) {
      contacts[item.id] = {
        email: item.defaultEmail || '',
        phone: item.defaultPhone || '',
      };
    }

    await Promise.all(
      INITIAL_LEADERS.map(async (item) => {
        const cSnap = await getDoc(doc(db, 'leaders', item.id, 'private', 'contact')).catch(
          () => null,
        );
        if (cSnap && cSnap.exists()) {
          const d = cSnap.data();
          contacts[item.id] = {
            email: String(d.email || contacts[item.id].email || ''),
            phone: String(d.phone || contacts[item.id].phone || ''),
          };
        }
      }),
    );

    const leaderProfiles = INITIAL_LEADERS.map(
      ({ defaultEmail: _e, defaultPhone: _p, ...rest }) => rest,
    );
    const batch = writeBatch(db);

    for (const office of missingOffices) {
      const idx = INITIAL_OFFICES.findIndex((o) => o.id === office.id);
      const existingSnap = assetSnaps[idx];
      const existingAsset =
        existingSnap && existingSnap.exists() ? existingSnap.data() : null;
      const qrText = buildOfficeContactsQrText(
        office,
        leaderProfiles,
        contacts,
        '2026/2027',
      );
      const qrDataUrl = await generateQrDataUrl(qrText);

      batch.set(
        doc(db, 'officeAssets', office.id),
        {
          officeId: office.id,
          stampDataUrl: (existingAsset?.stampDataUrl as string) || '',
          qrBarcodeDataUrl: qrDataUrl,
          updatedByUid: adminUid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
    }

    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'officeAssets');
  }
}

export async function seedHistoricalReports2026(params: {
  adminUid: string;
  adminEmail: string;
  forceSync?: boolean;
}): Promise<number> {
  const { adminUid, adminEmail, forceSync = false } = params;
  const cleanAdminEmail = (adminEmail || BOOTSTRAP_ADMIN_EMAIL).trim().toLowerCase();

  try {
    const [octSnap, novSnap, octElimuSnap, novElimuSnap, octKatibaSnap, novKatibaSnap] =
      await Promise.all([
        getDoc(doc(db, 'mergedReports', '2026-10')),
        getDoc(doc(db, 'mergedReports', '2026-11')),
        getDoc(doc(db, 'monthlyReports', '2026-10__elimu_uvumbuzi')),
        getDoc(doc(db, 'monthlyReports', '2026-11__elimu_uvumbuzi')),
        getDoc(doc(db, 'monthlyReports', '2026-10__katiba_sheria')),
        getDoc(doc(db, 'monthlyReports', '2026-11__katiba_sheria')),
      ]);

    const novSections = novSnap.exists()
      ? (novSnap.data()?.sections as Array<{ rows?: Array<{ tarehe?: string }> }> | undefined)
      : undefined;
    const isLatestNovText = novSections?.[2]?.rows?.[2]?.tarehe === '03–09/11/2026';

    // Load active email bindings and existing historical docs so merge updates never mutate immutable createdAt/creator fields
    const bindingsSnap = await getDocs(collection(db, 'emailDirectory'));
    const bindings: EmailBinding[] = bindingsSnap.docs.map((d) => d.data() as EmailBinding);

    const getAllowedForOffice = (officeId: OfficeId): string[] => {
      const set = new Set<string>([BOOTSTRAP_ADMIN_EMAIL.toLowerCase(), cleanAdminEmail]);
      for (const b of bindings) {
        if (b.active && (b.role === 'admin' || b.officeId === officeId)) {
          const e = b.emailLower.trim().toLowerCase();
          if (e) set.add(e);
        }
      }
      return Array.from(set).slice(0, 20);
    };

    const hasAllExpectedEmails = (snap: typeof octElimuSnap, officeId: OfficeId): boolean => {
      if (!snap.exists()) return false;
      const data = snap.data();
      const allowed = Array.isArray(data?.allowedEmails) ? (data.allowedEmails as string[]) : [];
      const expected = getAllowedForOffice(officeId);
      return expected.every((e) => allowed.includes(e));
    };

    if (
      !forceSync &&
      octSnap.exists() &&
      novSnap.exists() &&
      isLatestNovText &&
      hasAllExpectedEmails(octElimuSnap, 'elimu_uvumbuzi') &&
      hasAllExpectedEmails(novElimuSnap, 'elimu_uvumbuzi') &&
      hasAllExpectedEmails(octKatibaSnap, 'katiba_sheria') &&
      hasAllExpectedEmails(novKatibaSnap, 'katiba_sheria')
    ) {
      return 0;
    }

    const [existingLogsSnap, existingReportsSnap] = await Promise.all([
      getDocs(collection(db, 'activityLogs')).catch(() => null),
      getDocs(collection(db, 'monthlyReports')).catch(() => null),
    ]);

    const existingLogs = new Map<string, Record<string, unknown>>();
    existingLogsSnap?.docs.forEach((d) => {
      existingLogs.set(d.id, d.data() as Record<string, unknown>);
    });

    const existingReports = new Map<string, Record<string, unknown>>();
    existingReportsSnap?.docs.forEach((d) => {
      existingReports.set(d.id, d.data() as Record<string, unknown>);
    });

    const existingMerged = new Map<string, Record<string, unknown>>();
    if (octSnap.exists()) {
      existingMerged.set('2026-10', octSnap.data() as Record<string, unknown>);
    }
    if (novSnap.exists()) {
      existingMerged.set('2026-11', novSnap.data() as Record<string, unknown>);
    }

    const getOfficeSignatories = (officeId: OfficeId): ReportSignatoryInfo[] => {
      if (officeId === 'ofisi_ya_gavana') {
        return [
          {
            fullName: 'Michael Fabian Jibulika',
            title: 'Katibu Mkuu Mtendaji',
          },
        ];
      }
      return INITIAL_LEADERS.filter((l) => l.officeId === officeId)
        .slice(0, 5)
        .map((l) => ({ fullName: l.fullName, title: l.title }));
    };

    const ops: BatchOp[] = [];

    for (const month of HISTORICAL_REPORT_MONTHS) {
      const nonEmptySections = month.sections.filter((s) => s.rows && s.rows.length > 0);
      for (const sec of nonEmptySections) {
        const allowedEmails = getAllowedForOffice(sec.officeId);
        const monthTag = month.monthKey.replace('-', '_');

        for (const row of sec.rows) {
          const logId = `hist_${monthTag}_${sec.officeId}_${row.sn}`;
          const dateKey = convertDisplayDateToIso(row.tarehe, month.monthKey);
          const prevLog = existingLogs.get(logId);

          const logPayload: Record<string, unknown> = {
            id: logId,
            officeId: sec.officeId,
            monthKey: month.monthKey,
            dateKey,
            displayDate: row.tarehe.slice(0, 40),
            isNoActivity: false,
            tukio: row.tukio.slice(0, 600),
            utekelezaji: row.utekelezaji.slice(0, 3500),
            hatua: (row.hatua || 'Kwa taarifa').slice(0, 300),
            createdByName: 'Michael Fabian Jibulika',
            allowedEmails,
            updatedAt: serverTimestamp(),
          };

          if (!prevLog) {
            logPayload.createdByUid = adminUid;
            logPayload.createdByEmail = cleanAdminEmail;
            logPayload.createdAt = serverTimestamp();
          } else {
            if (!prevLog.createdByUid) logPayload.createdByUid = adminUid;
            if (!prevLog.createdByEmail) logPayload.createdByEmail = cleanAdminEmail;
            if (!prevLog.createdAt) logPayload.createdAt = serverTimestamp();
          }

          ops.push({
            ref: doc(db, 'activityLogs', logId),
            data: logPayload,
          });
        }

        const reportId = `${month.monthKey}__${sec.officeId}`;
        const prevReport = existingReports.get(reportId);

        const reportPayload: Record<string, unknown> = {
          id: reportId,
          monthKey: month.monthKey,
          monthLabelSw: month.monthLabelSw,
          officeId: sec.officeId,
          officeName: sec.sectionTitle,
          officeOrder: sec.officeOrder,
          heading: `RIPOTI YA UTEKELEZAJI WA SHUGHULI ZA ${sec.sectionTitle} KWA MWEZI ${month.monthLabelSw}.`,
          rows: sec.rows,
          preparedByLeaders: getOfficeSignatories(sec.officeId),
          status: 'merged',
          submittedByUid: adminUid,
          submittedByEmail: cleanAdminEmail,
          submittedByName: 'Michael Fabian Jibulika',
          allowedEmails,
          updatedAt: serverTimestamp(),
        };

        if (!prevReport || !prevReport.createdAt) {
          reportPayload.createdAt = serverTimestamp();
        }

        ops.push({
          ref: doc(db, 'monthlyReports', reportId),
          data: reportPayload,
        });
      }

      const prevMerged = existingMerged.get(month.monthKey);
      const mergedPayload: Record<string, unknown> = {
        id: month.monthKey,
        monthKey: month.monthKey,
        monthLabelSw: month.monthLabelSw,
        heading: month.mergedHeading,
        sections: nonEmptySections,
        preparedByName: 'MICHAEL FABIAN JIBULIKA',
        preparedByTitle: 'KATIBU MKUU MTENDAJI',
        mergedByUid: adminUid,
        updatedAt: serverTimestamp(),
      };

      if (!prevMerged || !prevMerged.createdAt) {
        mergedPayload.createdAt = serverTimestamp();
      }

      ops.push({
        ref: doc(db, 'mergedReports', month.monthKey),
        data: mergedPayload,
      });
    }

    await commitInChunks(ops);
    return ops.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seedHistoricalReports2026');
    return 0;
  }
}
