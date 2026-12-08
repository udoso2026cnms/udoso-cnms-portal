import { collection, getDocs } from 'firebase/firestore';
import JSZip from 'jszip';
import { db } from './firebase';
import { buildReportDocxBlob, buildReportPdfBlob } from './reportExporters';
import {
  blocksToPlainText,
  blocksToSafeHtml,
  deserializeBlocksFromFirestore,
} from './richDocUtils';
import type {
  BrandingConfig,
  CongratsPoster,
  DailyActivityLog,
  DirectiveAnnouncement,
  LeaderProfile,
  MergedReport,
  MonthlyReport,
  OfficeId,
  OfficeUnit,
  OfficialAnnouncementDoc,
} from '../types/udoso';

export interface ArchiveIncludeTypes {
  monthlyReports: boolean;
  mergedReports: boolean;
  activityLogs: boolean;
  directives: boolean;
  officialAnnouncements: boolean;
  congratsPosters: boolean;
}

export interface ExportArchiveParams {
  offices: OfficeUnit[];
  leaders: LeaderProfile[];
  branding: BrandingConfig;
  selectedOfficeIds: OfficeId[];
  selectedMonthKeys: string[];
  includeTypes: ArchiveIncludeTypes;
  onProgress?: (label: string, pct: number) => void;
}

function sanitizeFilename(input: string, maxLen = 48): string {
  return (
    input
      .trim()
      .replace(/[^a-zA-Z0-9_\-\s]/g, '')
      .replace(/\s+/g, '_')
      .slice(0, maxLen) || 'nyaraka'
  );
}

function decodeDataUrl(dataUrl: string): { ext: string; bytes: Uint8Array } | null {
  try {
    const commaIdx = dataUrl.indexOf(',');
    if (commaIdx === -1) return null;
    const header = dataUrl.slice(0, commaIdx);
    const base64 = dataUrl.slice(commaIdx + 1);
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    let ext = 'bin';
    if (header.includes('pdf')) ext = 'pdf';
    else if (header.includes('png')) ext = 'png';
    else if (header.includes('jpeg') || header.includes('jpg')) ext = 'jpg';
    else if (header.includes('webp')) ext = 'webp';
    return { ext, bytes };
  } catch {
    return null;
  }
}

function escapeCsvCell(val: string): string {
  const s = (val || '').replace(/"/g, '""');
  return `"${s}"`;
}

function yieldFrame(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export async function exportHandoverArchiveZip(
  params: ExportArchiveParams,
): Promise<{ totalFiles: number; zipName: string }> {
  const {
    offices,
    leaders,
    branding,
    selectedOfficeIds,
    selectedMonthKeys,
    includeTypes,
    onProgress,
  } = params;

  const targetOfficeSet = new Set<string>(
    selectedOfficeIds.length > 0 ? selectedOfficeIds : offices.map((o) => o.id),
  );
  const filterByMonth = selectedMonthKeys.length > 0;
  const targetMonthSet = new Set<string>(selectedMonthKeys);

  onProgress?.('Inakusanya kumbukumbu kutoka hifadhi kuu...', 8);

  const [
    monthlySnap,
    mergedSnap,
    logsSnap,
    directivesSnap,
    studioSnap,
    postersSnap,
  ] = await Promise.all([
    includeTypes.monthlyReports
      ? getDocs(collection(db, 'monthlyReports'))
      : Promise.resolve(null),
    includeTypes.mergedReports
      ? getDocs(collection(db, 'mergedReports'))
      : Promise.resolve(null),
    includeTypes.activityLogs
      ? getDocs(collection(db, 'activityLogs'))
      : Promise.resolve(null),
    includeTypes.directives
      ? getDocs(collection(db, 'directives'))
      : Promise.resolve(null),
    includeTypes.officialAnnouncements
      ? getDocs(collection(db, 'officialAnnouncements'))
      : Promise.resolve(null),
    includeTypes.congratsPosters
      ? getDocs(collection(db, 'congratsPosters'))
      : Promise.resolve(null),
  ]);

  const monthlyReports = (monthlySnap?.docs.map((d) => d.data() as MonthlyReport) || [])
    .filter(
      (r) =>
        targetOfficeSet.has(r.officeId) &&
        (!filterByMonth || targetMonthSet.has(r.monthKey)),
    )
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey) || a.officeOrder - b.officeOrder);

  const mergedReports = (mergedSnap?.docs.map((d) => d.data() as MergedReport) || [])
    .filter((m) => !filterByMonth || targetMonthSet.has(m.monthKey))
    .sort((a, b) => a.monthKey.localeCompare(b.monthKey));

  const activityLogs = (logsSnap?.docs.map((d) => d.data() as DailyActivityLog) || [])
    .filter(
      (l) =>
        targetOfficeSet.has(l.officeId) &&
        (!filterByMonth || targetMonthSet.has(l.monthKey)),
    )
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey));

  const directives = (directivesSnap?.docs.map((d) => d.data() as DirectiveAnnouncement) || [])
    .filter((d) => {
      const monthMatch = !filterByMonth || targetMonthSet.has(d.id.replace('dir_', '').slice(0, 7));
      if (!monthMatch && filterByMonth) {
        // Fallback: directives use epoch ms in id `dir_${Date.now()}`
        const tsNum = Number(d.id.replace('dir_', ''));
        if (!Number.isNaN(tsNum) && tsNum > 0) {
          const dt = new Date(tsNum);
          const mk = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
          if (!targetMonthSet.has(mk)) return false;
        }
      }
      if (d.scope === 'all') return selectedOfficeIds.length === 0 || selectedOfficeIds.length === offices.length;
      return targetOfficeSet.has(d.targetOfficeId) || targetOfficeSet.has(d.createdByOfficeId);
    });

  const studioDocs = (
    studioSnap?.docs.map((d) => {
      const raw = d.data() as OfficialAnnouncementDoc;
      return {
        ...raw,
        blocks: deserializeBlocksFromFirestore(raw.blocks),
      };
    }) || []
  ).filter((docItem) => targetOfficeSet.has(docItem.officeId));

  const posters = (postersSnap?.docs.map((d) => d.data() as CongratsPoster) || [])
    .filter((p) => targetOfficeSet.has(p.officeId));

  const zip = new JSZip();
  const rootFolderName = `UDOSO_CNMS_Kumbukumbu_${branding.academicYear.replace('/', '-')}`;
  const root = zip.folder(rootFolderName) || zip;

  let fileCount = 0;

  // 1. Merged Reports (PDF + DOCX)
  if (includeTypes.mergedReports && mergedReports.length > 0) {
    const mergedFolder = root.folder('01_RIPOTI_KUU_MERGED');
    for (let i = 0; i < mergedReports.length; i += 1) {
      const mr = mergedReports[i];
      onProgress?.(
        `Inatengeneza Ripoti Kuu (${mr.monthLabelSw})...`,
        15 + Math.round(((i + 1) / mergedReports.length) * 20),
      );
      const filteredSections =
        selectedOfficeIds.length > 0 && selectedOfficeIds.length < offices.length
          ? mr.sections.filter((s) => targetOfficeSet.has(s.officeId))
          : mr.sections;

      if (filteredSections.length > 0 && mergedFolder) {
        const exportPayload = {
          officeHeaderLine: 'OFISI YA GAVANA CNMS',
          heading: mr.heading,
          sections: filteredSections,
          signatories: [
            {
              fullName: mr.preparedByName || 'MICHAEL FABIAN JIBULIKA',
              title: mr.preparedByTitle || 'KATIBU MKUU MTENDAJI',
            },
          ],
          academicYear: branding.academicYear,
          branding,
          fileNameBase: `${mr.monthKey}_Ripoti_Kuu_UDOSO_CNMS`,
          isMerged: true,
        };
        const pdfBlob = buildReportPdfBlob(exportPayload);
        mergedFolder.file(`${mr.monthKey}_Ripoti_Kuu_UDOSO_CNMS.pdf`, pdfBlob);
        const docxBlob = await buildReportDocxBlob(exportPayload);
        mergedFolder.file(`${mr.monthKey}_Ripoti_Kuu_UDOSO_CNMS.docx`, docxBlob);
        fileCount += 2;
        await yieldFrame();
      }
    }
  }

  // 2. Per-Office Folders (Monthly Reports PDF/DOCX, Daily Logs CSV/JSON, Studio Announcements, Posters, Office Directives)
  const officesFolder = root.folder('02_OFISI_NA_SEKRETARIETI');
  const selectedOffices = offices.filter((o) => targetOfficeSet.has(o.id));

  for (let oIdx = 0; oIdx < selectedOffices.length; oIdx += 1) {
    const office = selectedOffices[oIdx];
    const officeFolder = officesFolder?.folder(`${office.order}_${office.id}`);
    if (!officeFolder) continue;

    onProgress?.(
      `Inakusanya nyaraka za ${office.shortName}...`,
      38 + Math.round(((oIdx + 1) / Math.max(selectedOffices.length, 1)) * 42),
    );

    const offReports = monthlyReports.filter((r) => r.officeId === office.id);
    for (const rep of offReports) {
      const exportPayload = {
        officeHeaderLine: office.name,
        heading: rep.heading,
        sections: [
          {
            officeId: rep.officeId,
            officeOrder: rep.officeOrder,
            sectionTitle: rep.officeName,
            rows: rep.rows,
          },
        ],
        signatories: rep.preparedByLeaders || [],
        academicYear: branding.academicYear,
        branding,
        fileNameBase: `Ripoti_${office.id}_${rep.monthKey}`,
        isMerged: false,
      };
      officeFolder.file(`Ripoti_${rep.monthKey}.pdf`, buildReportPdfBlob(exportPayload));
      officeFolder.file(`Ripoti_${rep.monthKey}.docx`, await buildReportDocxBlob(exportPayload));
      fileCount += 2;
      await yieldFrame();
    }

    const offLogs = activityLogs.filter((l) => l.officeId === office.id);
    if (offLogs.length > 0) {
      const csvLines = [
        ['Mwezi', 'Tarehe', 'Tukio', 'Utekelezaji', 'Hatua', 'Aliyerekodi'].map(escapeCsvCell).join(','),
        ...offLogs.map((l) =>
          [
            l.monthKey,
            l.displayDate,
            l.isNoActivity ? 'Hakuna tukio' : l.tukio,
            l.utekelezaji,
            l.hatua,
            l.createdByName,
          ]
            .map(escapeCsvCell)
            .join(','),
        ),
      ];
      // UTF-8 BOM for clean Swahili characters in Excel
      officeFolder.file(`Kumbukumbu_za_Siku.csv`, `\uFEFF${csvLines.join('\n')}`);
      officeFolder.file(`Kumbukumbu_za_Siku.json`, JSON.stringify(offLogs, null, 2));
      fileCount += 2;
    }

    const offStudio = studioDocs.filter((d) => d.officeId === office.id);
    if (offStudio.length > 0) {
      const stFolder = officeFolder.folder('Matangazo_Rasmi_Studio');
      offStudio.forEach((docItem) => {
        const slug = sanitizeFilename(`${docItem.dateText}_${docItem.title}`);
        const plain = [
          'CHUO KIKUU CHA DODOMA',
          'SERIKALI YA WANAFUNZI (UDOSO)',
          docItem.officeName,
          `Tarehe: ${docItem.dateText}`,
          `Kichwa: ${docItem.title}`,
          '',
          blocksToPlainText(docItem.blocks),
        ].join('\n');
        stFolder?.file(`${slug}.txt`, plain);
        stFolder?.file(
          `${slug}.html`,
          `<!doctype html><html lang="sw"><head><meta charset="utf-8"><title>${docItem.title}</title></head><body style="font-family:'Times New Roman',serif;max-width:760px;margin:32px auto;line-height:1.5;"><h2>${docItem.officeName}</h2><p><strong>${docItem.dateText}</strong></p><h3>${docItem.title}</h3>${blocksToSafeHtml(docItem.blocks)}</body></html>`,
        );
        fileCount += 2;
      });
    }

    const offDirectives = directives.filter(
      (d) =>
        d.scope !== 'all' &&
        (d.targetOfficeId === office.id || d.createdByOfficeId === office.id),
    );
    if (offDirectives.length > 0) {
      const dirFolder = officeFolder.folder('Matangazo_na_Maelekezo');
      offDirectives.forEach((d) => {
        const slug = sanitizeFilename(d.title);
        dirFolder?.file(
          `${slug}_${d.id}.txt`,
          `Kichwa: ${d.title}\nWalengwa: ${d.scope}\nMwandishi: ${d.createdByName}\n\n${d.summary}`,
        );
        fileCount += 1;
        if (d.attachmentDataUrl) {
          const decoded = decodeDataUrl(d.attachmentDataUrl);
          if (decoded) {
            const attName = d.attachmentName
              ? sanitizeFilename(d.attachmentName, 60)
              : `${slug}.${decoded.ext}`;
            const finalAttName = attName.includes('.') ? attName : `${attName}.${decoded.ext}`;
            dirFolder?.file(finalAttName, decoded.bytes);
            fileCount += 1;
          }
        }
      });
    }

    const offPosters = posters.filter((p) => p.officeId === office.id);
    if (offPosters.length > 0) {
      const pFolder = officeFolder.folder('Kadi_za_Pongezi');
      offPosters.forEach((p) => {
        const slug = sanitizeFilename(`${p.occasionType}_${p.recipientName}`);
        pFolder?.file(
          `${slug}_${p.id}.txt`,
          `${p.headline}\nMhusika: ${p.recipientName} (${p.recipientRole})\n\n${p.message}`,
        );
        fileCount += 1;
        if (p.photoDataUrl) {
          const decoded = decodeDataUrl(p.photoDataUrl);
          if (decoded) {
            pFolder?.file(`${slug}_picha.${decoded.ext}`, decoded.bytes);
            fileCount += 1;
          }
        }
      });
    }
  }

  // 3. Shared "All 13 Leaders" Directives
  const globalDirectives = directives.filter((d) => d.scope === 'all');
  if (globalDirectives.length > 0) {
    const globalDirFolder = root.folder('03_MATANGAZO_YA_VIONGOZI_WOTE');
    globalDirectives.forEach((d) => {
      const slug = sanitizeFilename(d.title);
      globalDirFolder?.file(
        `${slug}_${d.id}.txt`,
        `Kichwa: ${d.title}\nKutoka kwa: ${d.createdByName}\nMwaka 1 CRs: ${d.waYear1Shared ? `Imetumwa (${d.waYear1SharedBy})` : 'Bado'}\nMwaka 2 CRs: ${d.waYear2Shared ? `Imetumwa (${d.waYear2SharedBy})` : 'Bado'}\nMwaka 3 CRs: ${d.waYear3Shared ? `Imetumwa (${d.waYear3SharedBy})` : 'Bado'}\n\n${d.summary}`,
      );
      fileCount += 1;
      if (d.attachmentDataUrl) {
        const decoded = decodeDataUrl(d.attachmentDataUrl);
        if (decoded) {
          const attName = d.attachmentName
            ? sanitizeFilename(d.attachmentName, 60)
            : `${slug}.${decoded.ext}`;
          const finalAttName = attName.includes('.') ? attName : `${attName}.${decoded.ext}`;
          globalDirFolder?.file(finalAttName, decoded.bytes);
          fileCount += 1;
        }
      }
    });
  }

  // 4. Handover README & Full JSON Backup
  onProgress?.('Inaandaa muhtasari wa makabidhiano na JSON backup...', 86);
  const summaryLines = [
    '====================================================================',
    '  CHUO KIKUU CHA DODOMA (UDOM) - SERIKALI YA WANAFUNZI (UDOSO)',
    `  MFUMO WA KUMBUKUMBU NA MAKABIDHIANO - UDOSO CNMS (${branding.academicYear})`,
    '====================================================================',
    `Tarehe ya Kupakua: ${new Date().toLocaleString('sw-TZ')}`,
    `Idadi ya Ofisi Zilizojumuishwa: ${selectedOffices.length}`,
    `Miezi Iliyochaguliwa: ${selectedMonthKeys.length > 0 ? selectedMonthKeys.join(', ') : 'Yote'}`,
    '',
    'MUHTASARI WA NYARAKA:',
    `- Ripoti Kuu Zilizounganishwa (Merged): ${mergedReports.length}`,
    `- Ripoti za Ofisi/Sekretarieti: ${monthlyReports.length}`,
    `- Kumbukumbu za Matukio ya Kila Siku: ${activityLogs.length}`,
    `- Matangazo & Maelekezo (CRs): ${directives.length}`,
    `- Matangazo Rasmi (Studio): ${studioDocs.length}`,
    `- Kadi za Pongezi & Birthday: ${posters.length}`,
    '',
    'ORODHA YA VIONGOZI WA UDOSO-CNMS:',
    ...leaders.map((l, idx) => `${idx + 1}. ${l.fullName} — ${l.title} (${l.officeName})`),
    '',
    'Imeandaliwa na Katibu Mkuu Mtendaji (Admin) - UDOSO CNMS.',
  ];
  root.file('00_MUHTASARI_WA_MAKABIDHIANO.txt', summaryLines.join('\n'));
  root.file(
    '00_BACKUP_KAMILI_DATA.json',
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        academicYear: branding.academicYear,
        offices: selectedOffices,
        leaders,
        mergedReports,
        monthlyReports,
        activityLogs,
        directives,
        officialAnnouncements: studioDocs,
        congratsPosters: posters,
      },
      null,
      2,
    ),
  );
  fileCount += 2;

  onProgress?.('Inafunga faili la ZIP (.zip)...', 94);
  const zipBlob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const scopeSlug =
    selectedOfficeIds.length === 1
      ? selectedOfficeIds[0]
      : selectedOfficeIds.length > 1 && selectedOfficeIds.length < offices.length
        ? `${selectedOfficeIds.length}_ofisi`
        : 'kazi_zote';
  const monthSlug =
    selectedMonthKeys.length === 1
      ? selectedMonthKeys[0]
      : selectedMonthKeys.length > 1
        ? `${selectedMonthKeys.length}_miezi`
        : 'miezi_yote';
  const todayIso = new Date().toISOString().slice(0, 10);
  const zipName = `UDOSO_CNMS_${scopeSlug}_${monthSlug}_${todayIso}.zip`;

  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = zipName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);

  onProgress?.('Imekamilika!', 100);
  return { totalFiles: fileCount, zipName };
}
