import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  CheckCircle2,
  ClipboardPaste,
  Download,
  FileArchive,
  FilePlus2,
  FileText,
  Indent,
  Italic,
  List,
  ListOrdered,
  Minus,
  Outdent,
  PenTool,
  Redo2,
  RemoveFormatting,
  Save,
  ScrollText,
  SlidersHorizontal,
  Stamp,
  Strikethrough,
  Table2,
  Trash2,
  Underline,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_HEADER_BAR_COLORS,
  HEADER_BAR_PRESETS,
  OFFICIAL_HEADER_BAR_SEGMENTS,
} from '../data/cnmsConstants';
import { computeAllowedEmails } from '../lib/accessHelpers';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  buildHandwrittenDateSvgDataUrl,
  isoDateToDisplayDate,
  officeStampHasDateLine,
  type StampDateInkColor,
} from '../lib/handwrittenDate';
import { processInkAssetToTransparentPng } from '../lib/imageUtils';
import {
  appendMinutesElementsToPdf,
  buildMinutesDocxBlob,
  buildMinutesPdfBlobFromElements,
  exportMinutesToDocx,
  exportMinutesToPdfFromElements,
} from '../lib/minutesDocxExport';
import {
  paginateMinuteBlocks,
  parseMarkdownToMinuteDraft,
} from '../lib/minutesMarkdownParser';
import { seedInitialGovernorMinutes } from '../lib/minutesSeeder';
import { buildGavanaContactsQrText, generateQrDataUrl } from '../lib/qrContacts';
import {
  blocksToSafeHtml,
  deserializeBlocksFromFirestore,
  parseRichHtmlToBlocks,
  sanitizePastedHtml,
  serializeBlocksForFirestore,
} from '../lib/richDocUtils';
import type {
  MeetingMinuteDoc,
  OfficeId,
  RichDocBlock,
  RichTextSegment,
  StampPlacement,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';
import { SignaturePadModal } from './SignaturePadModal';

const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

const FONT_FAMILIES = [
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Calibri', value: 'Calibri' },
  { label: 'Arial', value: 'Arial' },
  { label: 'Verdana', value: 'Verdana' },
];

const FONT_SIZES_PT = [10, 11, 12, 13, 14, 16, 18];

const DEFAULT_MINUTE_BODY_HTML = `<h1 style="text-align:left;font-size:16pt;font-weight:bold;">WALIOHUDHURIA:</h1><h2 style="text-align:left;font-size:13pt;font-weight:bold;">a) Wajumbe</h2><ol><li>Bw. / Bi. .................... - Mwenyekiti (Gavana / Kiongozi wa Ofisi)</li><li>Bw. / Bi. .................... - Makamu Mwenyekiti (Naibu Gavana)</li><li>Bw. / Bi. .................... - Katibu (Katibu Mkuu Mtendaji / Katibu wa Ofisi)</li><li>Bw. / Bi. .................... - Mjumbe (Wadhifa wa Mjumbe)</li><li>Bw. / Bi. .................... - Mualikwa (Mbunge wa Block / Mwakilishi wa Darasa)</li></ol><h2 style="text-align:left;font-size:13pt;font-weight:bold;">b) Udhuru</h2><p style="text-align:justify;">Hakuna (au orodhesha namba zinazofuata kwa wajumbe waliotoa udhuru).</p><hr /><h1 style="text-align:left;font-size:16pt;font-weight:bold;">DONDOO NA 1: UTANGULIZI</h1><p style="text-align:justify;"><strong>1.1</strong> Mwenyekiti alifungua kikao mnamo saa 00:00 baada ya kuthibitisha akidi ya kikao.</p><p style="text-align:justify;"><strong>1.2</strong> Mwenyekiti ALIWAPONGEZA wajumbe kwa mahudhurio na utayari wao wa kushiriki kikao hiki.</p><p style="text-align:justify;"><strong>1.3</strong> Mwenyekiti ALIELEZA madhumuni na ajenda kuu za kikao cha siku.</p><h1 style="text-align:left;font-size:16pt;font-weight:bold;">DONDOO NA 2: MADA KUU YA KIKAO</h1><p style="text-align:justify;"><strong>2.1 ILIELEZWA</strong> taarifa ya utekelezaji na hoja zilizowasilishwa mezani.</p><p style="text-align:justify;"><strong>2.2 Neno kutoka kwa Mwenyekiti:</strong> Mwenyekiti ALIWAPONGEZA wajumbe kwa michango yao.</p><p style="text-align:justify;"><strong>2.3 Mwenyekiti ALIELEZA</strong> kuwa masuala yote yaliyojadiliwa yatafuatiliwa kwa karibu.</p><p style="text-align:justify;"><strong>2.4 Mwenyekiti kupitia kikao hiki ALIELEKEZA</strong> kuwa maazimio yaliyofikiwa yatekelezwe kwa wakati.</p><h1 style="text-align:left;font-size:16pt;font-weight:bold;">DONDOO NA 3: KUFUNGA KIKAO</h1><p style="text-align:justify;"><strong>3.1</strong> Mwenyekiti ALIWASHUKURU wajumbe kwa kikao kizuri na aliwapongeza wajumbe kwa michango yao na ALIAHIRISHA kikao hadi wakati mwingine.</p>`;

const RenderSegments: React.FC<{ segments?: RichTextSegment[] }> = ({ segments = [] }) => (
  <>
    {segments.map((seg, idx) => {
      let node: React.ReactNode = seg.text;
      if (seg.sub) node = <sub>{node}</sub>;
      if (seg.sup) node = <sup>{node}</sup>;
      if (seg.strike) node = <s>{node}</s>;
      if (seg.underline) node = <u>{node}</u>;
      if (seg.italic) node = <em>{node}</em>;
      if (seg.bold) node = <strong>{node}</strong>;

      const hasInlineStyle =
        seg.color || seg.bgColor || seg.fontSizePt || seg.fontFamily;
      if (hasInlineStyle) {
        node = (
          <span
            style={{
              color: seg.color || undefined,
              backgroundColor: seg.bgColor || undefined,
              fontSize: seg.fontSizePt ? `${seg.fontSizePt}pt` : undefined,
              fontFamily: seg.fontFamily || undefined,
              padding: seg.bgColor ? '0 2px' : undefined,
              borderRadius: seg.bgColor ? '2px' : undefined,
            }}
          >
            {node}
          </span>
        );
      }
      return <React.Fragment key={idx}>{node}</React.Fragment>;
    })}
  </>
);

function renderFooterContactText(contactText: string): React.ReactNode {
  const m = contactText.match(/([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/);
  if (!m || m.index === undefined) return contactText;
  const idx = m.index;
  return (
    <>
      {contactText.slice(0, idx)}
      <span style={{ color: '#0284C7', textDecoration: 'underline' }}>{m[1]}</span>
      {contactText.slice(idx + m[1].length)}
    </>
  );
}

function getTodayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatSwahiliDateLabel(iso: string): string {
  const months: Record<string, string> = {
    '01': 'Januari',
    '02': 'Februari',
    '03': 'Machi',
    '04': 'Aprili',
    '05': 'Mei',
    '06': 'Juni',
    '07': 'Julai',
    '08': 'Agosti',
    '09': 'Septemba',
    '10': 'Oktoba',
    '11': 'Novemba',
    '12': 'Desemba',
  };
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${Number(parts[2])} ${months[parts[1]] || parts[1]} ${parts[0]}`;
}

function tryInferIsoFromLabel(label: string): string {
  const clean = label.trim().toLowerCase();
  const monthMap: Record<string, string> = {
    januari: '01',
    februari: '02',
    machi: '03',
    aprili: '04',
    mei: '05',
    juni: '06',
    julai: '07',
    agosti: '08',
    septemba: '09',
    oktoba: '10',
    novemba: '11',
    desemba: '12',
    january: '01',
    february: '02',
    march: '03',
    april: '04',
    may: '05',
    june: '06',
    july: '07',
    august: '08',
    september: '09',
    october: '10',
    november: '11',
    december: '12',
  };
  const m = clean.match(/(\d{1,2})\s+([a-z]+)\s+(\d{4})/);
  if (m && monthMap[m[2]]) {
    return `${m[3]}-${monthMap[m[2]]}-${m[1].padStart(2, '0')}`;
  }
  const slash = clean.match(/(\d{2})[/\-](\d{2})[/\-](\d{4})/);
  if (slash) {
    return `${slash[3]}-${slash[2]}-${slash[1]}`;
  }
  return '';
}

function getDefaultSignatoriesForOffice(
  officeId: OfficeId,
  allLeaders: Array<{ id: string; officeId: OfficeId }>,
): string[] {
  if (officeId === 'ofisi_ya_gavana') {
    const prefs = ['michael_jibulika', 'paul_mashini'].filter((id) =>
      allLeaders.some((l) => l.id === id),
    );
    if (prefs.length > 0) return prefs;
  }
  return allLeaders
    .filter((l) => l.officeId === officeId)
    .slice(0, 2)
    .map((l) => l.id);
}

export const MeetingMinutesView: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    officeAssets,
    leaders,
    leaderSignatures,
    emailBindings,
    effectiveOfficeId,
    isAdmin,
  } = useAuth();

  const currentOffice = useMemo(
    () => offices.find((o) => o.id === effectiveOfficeId) || offices[0],
    [offices, effectiveOfficeId],
  );

  const orderedLeadersForSelector = useMemo(() => {
    const own = leaders.filter((l) => l.officeId === effectiveOfficeId);
    const others = leaders.filter((l) => l.officeId !== effectiveOfficeId);
    return [...own, ...others];
  }, [leaders, effectiveOfficeId]);

  const [savedMinutes, setSavedMinutes] = useState<MeetingMinuteDoc[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [activeMinuteId, setActiveMinuteId] = useState<string | null>(null);

  // Document State
  const [title, setTitle] = useState(
    'MUHTASARI WA KIKAO RASMI CHA OFISI',
  );
  const [meetingDateIso, setMeetingDateIso] = useState<string>(getTodayIso);
  const [meetingDateLabel, setMeetingDateLabel] = useState<string>(() =>
    formatSwahiliDateLabel(getTodayIso()),
  );
  const [meetingTime, setMeetingTime] = useState('');
  const [venue, setVenue] = useState('');
  const [chairperson, setChairperson] = useState('');
  const [secretaryCoordinator, setSecretaryCoordinator] = useState('');
  const [participantsSummary, setParticipantsSummary] = useState('');
  const [status, setStatus] = useState<'draft' | 'final'>('draft');

  const [blocks, setBlocks] = useState<RichDocBlock[]>(() =>
    parseRichHtmlToBlocks(DEFAULT_MINUTE_BODY_HTML),
  );
  const [bodyFontFamily, setBodyFontFamily] = useState('Times New Roman');
  const [bodyLineHeight, setBodyLineHeight] = useState<number>(1.5);
  const [selectedFontSizePt, setSelectedFontSizePt] = useState<number>(12);
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [tableRowsCount, setTableRowsCount] = useState(4);
  const [tableColsCount, setTableColsCount] = useState(3);
  const [tableHeaderRow, setTableHeaderRow] = useState(true);
  const [cursorInTable, setCursorInTable] = useState(false);

  // Header bar settings
  const [showBarEditor, setShowBarEditor] = useState(false);
  const [barColors, setBarColors] = useState<string[]>(
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : [...DEFAULT_HEADER_BAR_COLORS],
  );
  const [barHeightPx, setBarHeightPx] = useState<number>(branding.headerBarHeightPx ?? 3);
  const [barWidthPct, setBarWidthPct] = useState<number>(branding.headerBarWidthPct ?? 92);

  // Signatories, signatures, stamp, handwritten date & footer
  const [signatoryIds, setSignatoryIds] = useState<string[]>(() =>
    getDefaultSignatoriesForOffice(effectiveOfficeId, leaders),
  );
  const [signatureSizePx, setSignatureSizePx] = useState<number>(42);
  const [signatureRotation, setSignatureRotation] = useState<number>(0);

  const [includeSignOffDateInk, setIncludeSignOffDateInk] = useState(true);
  const [signOffDateText, setSignOffDateText] = useState<string>(() =>
    isoDateToDisplayDate(getTodayIso()),
  );
  const [signOffDateColor, setSignOffDateColor] = useState<StampDateInkColor>('blue');

  const [includeStamp, setIncludeStamp] = useState(true);
  const [stampPlacement, setStampPlacement] = useState<StampPlacement>('beside_signature');
  const [stampSizePx, setStampSizePx] = useState<number>(158);
  const [stampRotation, setStampRotation] = useState<number>(0);
  const [stampOffsetX, setStampOffsetX] = useState<number>(0);
  const [stampOffsetY, setStampOffsetY] = useState<number>(0);

  const hasDateLineOnStamp = officeStampHasDateLine(effectiveOfficeId);
  const [stampDateEnabled, setStampDateEnabled] = useState<boolean>(hasDateLineOnStamp);
  const [stampDateText, setStampDateText] = useState<string>(() =>
    isoDateToDisplayDate(getTodayIso()),
  );
  const [stampDateColor, setStampDateColor] = useState<StampDateInkColor>('blue');

  const [includeQr, setIncludeQr] = useState(true);
  const [footerLine1Override, setFooterLine1Override] = useState('');
  const [footerLine2Override, setFooterLine2Override] = useState('');
  const [footerContactOverride, setFooterContactOverride] = useState('');

  // UI & Modal State
  const [showMarkdownModal, setShowMarkdownModal] = useState(false);
  const [markdownDraftText, setMarkdownDraftText] = useState('');
  const [importMetadataToo, setImportMetadataToo] = useState(true);
  const [drawingLeaderId, setDrawingLeaderId] = useState<string | null>(null);
  const [uploadingLeaderId, setUploadingLeaderId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MeetingMinuteDoc | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportingType, setExportingType] = useState<'pdf' | 'docx' | 'all_pdf' | 'all_zip' | null>(null);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [fallbackGavanaQr, setFallbackGavanaQr] = useState('');

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const lastOfficeRef = useRef<OfficeId>(effectiveOfficeId);
  const seededGavanaRef = useRef(false);
  const upgradingGavanaRef = useRef(false);

  // Fallback Gavana QR if asset isn't cached yet
  useEffect(() => {
    let cancelled = false;
    const qrText = buildGavanaContactsQrText(leaders, {}, branding.academicYear);
    void generateQrDataUrl(qrText).then((url) => {
      if (!cancelled) setFallbackGavanaQr(url);
    });
    return () => {
      cancelled = true;
    };
  }, [leaders, branding.academicYear]);

  // Listen to meetingMinutes strictly scoped for current office
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    setLoadingList(true);

    const colRef = collection(db, 'meetingMinutes');
    const q = isAdmin
      ? query(colRef, where('officeId', '==', effectiveOfficeId), limit(100))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
          limit(100),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => {
            const raw = d.data() as MeetingMinuteDoc;
            return {
              ...raw,
              blocks: deserializeBlocksFromFirestore(raw.blocks),
            };
          })
          .filter((m) => m.officeId === effectiveOfficeId)
          .sort((a, b) => (b.meetingDateIso || '').localeCompare(a.meetingDateIso || ''));

        setSavedMinutes(list);
        setLoadingList(false);

        const gov1 = list.find((m) => m.id === 'min_gav_2026_10_15');
        const gov2 = list.find((m) => m.id === 'min_gav_2026_11_17');
        const gov1Str = gov1 ? JSON.stringify(gov1.blocks || []) : '';
        const gov2Str = gov2 ? JSON.stringify(gov2.blocks || []) : '';
        const missingInitialGavana = !gov1 || !gov2;
        const hasIncompleteGavana =
          (gov1 && (gov1.blocks?.length || 0) < 40) ||
          (gov2 && (gov2.blocks?.length || 0) < 30);
        const needsBarazaStructureUpgrade =
          (gov1 && (!gov1Str.includes('DONDOO NA 1') || !gov1Str.includes('WALIOHUDHURIA'))) ||
          (gov2 && (!gov2Str.includes('DONDOO NA 1') || !gov2Str.includes('WALIOHUDHURIA')));
        const needsUpgrade =
          missingInitialGavana ||
          hasIncompleteGavana ||
          needsBarazaStructureUpgrade ||
          list.some((m) => JSON.stringify(m.blocks || []).includes('wakati wa utumaji'));

        if (
          isAdmin &&
          effectiveOfficeId === 'ofisi_ya_gavana' &&
          needsUpgrade &&
          !seededGavanaRef.current
        ) {
          seededGavanaRef.current = true;
          upgradingGavanaRef.current = true;
          seedInitialGovernorMinutes({
            adminUid: firebaseUser.uid,
            adminEmail: userAccount.emailLower,
            emailBindings,
          }).catch((err) => {
            seededGavanaRef.current = false;
            upgradingGavanaRef.current = false;
            setFeedback({
              kind: 'err',
              text:
                err instanceof Error
                  ? err.message
                  : 'Imeshindwa kusawazisha mihutasari ya Ofisi ya Gavana.',
            });
          });
        }
      },
      (err) => {
        setLoadingList(false);
        handleFirestoreError(err, OperationType.LIST, 'meetingMinutes');
      },
    );

    return () => unsub();
  }, [
    firebaseUser,
    userAccount?.active,
    userAccount?.emailLower,
    isAdmin,
    effectiveOfficeId,
    emailBindings,
  ]);

  const loadMinuteIntoEditor = (docItem: MeetingMinuteDoc) => {
    setActiveMinuteId(docItem.id);
    setTitle(docItem.title);
    setMeetingDateIso(docItem.meetingDateIso || getTodayIso());
    setMeetingDateLabel(docItem.meetingDateLabel || '');
    setMeetingTime(docItem.meetingTime || '');
    setVenue(docItem.venue || '');
    setChairperson(docItem.chairperson || '');
    setSecretaryCoordinator(docItem.secretaryCoordinator || '');
    setParticipantsSummary(docItem.participantsSummary || '');
    setStatus(docItem.status || 'draft');

    setBlocks(docItem.blocks || []);
    setBodyFontFamily(docItem.bodyFontFamily || 'Times New Roman');
    setBodyLineHeight(docItem.bodyLineHeight || 1.5);
    setBarColors(
      docItem.headerBarColors && docItem.headerBarColors.length === 5
        ? docItem.headerBarColors
        : branding.headerBarColors && branding.headerBarColors.length === 5
          ? branding.headerBarColors
          : [...DEFAULT_HEADER_BAR_COLORS],
    );
    setBarHeightPx(docItem.headerBarHeightPx ?? branding.headerBarHeightPx ?? 3);
    setBarWidthPct(docItem.headerBarWidthPct ?? branding.headerBarWidthPct ?? 92);

    setSignatoryIds(docItem.signatoryLeaderIds || []);
    setSignatureSizePx(docItem.signatureSizePx ?? 42);
    setSignatureRotation(docItem.signatureRotation ?? 0);

    setIncludeSignOffDateInk(
      typeof docItem.includeSignOffDateInk === 'boolean' ? docItem.includeSignOffDateInk : true,
    );
    setSignOffDateText(docItem.signOffDateText || isoDateToDisplayDate(docItem.meetingDateIso || getTodayIso()));
    setSignOffDateColor(docItem.signOffDateColor === 'black' ? 'black' : 'blue');

    setIncludeStamp(typeof docItem.includeStamp === 'boolean' ? docItem.includeStamp : true);
    setStampPlacement(docItem.stampPlacement || 'beside_signature');
    setStampSizePx(docItem.stampSizePx ?? 158);
    setStampRotation(docItem.stampRotation ?? 0);
    setStampOffsetX(docItem.stampOffsetX ?? 0);
    setStampOffsetY(docItem.stampOffsetY ?? 0);

    const stampSupportsDate = officeStampHasDateLine(docItem.officeId);
    setStampDateEnabled(
      stampSupportsDate
        ? typeof docItem.stampDateEnabled === 'boolean'
          ? docItem.stampDateEnabled
          : true
        : false,
    );
    setStampDateText(
      docItem.stampDateText ||
        isoDateToDisplayDate(docItem.meetingDateIso || getTodayIso()),
    );
    setStampDateColor(docItem.stampDateColor === 'black' ? 'black' : 'blue');

    setIncludeQr(typeof docItem.includeQr === 'boolean' ? docItem.includeQr : true);
    setFooterLine1Override(docItem.footerLine1Override || '');
    setFooterLine2Override(docItem.footerLine2Override || '');
    setFooterContactOverride(docItem.footerContactOverride || '');

    if (editorRef.current) {
      editorRef.current.innerHTML = blocksToSafeHtml(docItem.blocks || []);
    }
  };

  const resetToNewDraft = () => {
    const today = getTodayIso();
    const displayToday = isoDateToDisplayDate(today);
    const officeLead = leaders.filter((l) => l.officeId === effectiveOfficeId);
    const defaultBlocks = parseRichHtmlToBlocks(DEFAULT_MINUTE_BODY_HTML);

    setActiveMinuteId(null);
    setTitle(
      `MUHTASARI WA KIKAO CHA BARAZA LA MAKATIBU (${currentOffice?.shortName?.toUpperCase() || 'CNMS'}) KILICHOFANYIKA TAREHE ${formatSwahiliDateLabel(today).toUpperCase()} KATIKA OFISI YA GAVANA KUANZIA SAA 00:00`,
    );
    setMeetingDateIso(today);
    setMeetingDateLabel(formatSwahiliDateLabel(today));
    setMeetingTime('Saa 1:00 usiku');
    setVenue(`Ofisi ya Gavana, ${currentOffice?.shortName || 'CNMS'}`);
    setChairperson(
      officeLead[0] ? `${officeLead[0].fullName} – ${officeLead[0].title}` : '',
    );
    setSecretaryCoordinator(
      officeLead[1]
        ? `${officeLead[1].fullName} – ${officeLead[1].title}`
        : officeLead[0]
          ? `${officeLead[0].fullName} – ${officeLead[0].title}`
          : '',
    );
    setParticipantsSummary('');
    setStatus('draft');

    setBlocks(defaultBlocks);
    setBodyFontFamily('Times New Roman');
    setBodyLineHeight(1.5);
    setBarColors(
      branding.headerBarColors && branding.headerBarColors.length === 5
        ? branding.headerBarColors
        : [...DEFAULT_HEADER_BAR_COLORS],
    );
    setBarHeightPx(branding.headerBarHeightPx ?? 3);
    setBarWidthPct(branding.headerBarWidthPct ?? 92);

    setSignatoryIds(getDefaultSignatoriesForOffice(effectiveOfficeId, leaders));
    setSignatureSizePx(42);
    setSignatureRotation(0);

    setIncludeSignOffDateInk(true);
    setSignOffDateText(displayToday);
    setSignOffDateColor('blue');

    setIncludeStamp(true);
    setStampPlacement('beside_signature');
    setStampSizePx(effectiveOfficeId === 'ofisi_ya_gavana' ? 158 : 190);
    setStampRotation(0);
    setStampOffsetX(0);
    setStampOffsetY(0);
    setStampDateEnabled(officeStampHasDateLine(effectiveOfficeId));
    setStampDateText(displayToday);
    setStampDateColor('blue');

    setIncludeQr(true);
    setFooterLine1Override('');
    setFooterLine2Override('');
    setFooterContactOverride('');

    if (editorRef.current) {
      editorRef.current.innerHTML = DEFAULT_MINUTE_BODY_HTML;
    }
  };

  // Switch active document cleanly when office changes or initial list loads
  useEffect(() => {
    if (lastOfficeRef.current !== effectiveOfficeId) {
      lastOfficeRef.current = effectiveOfficeId;
      seededGavanaRef.current = false;
      setActiveMinuteId(null);
      setFeedback(null);
      resetToNewDraft();
      return;
    }

    if (!loadingList && savedMinutes.length > 0 && !activeMinuteId) {
      loadMinuteIntoEditor(savedMinutes[0]);
      return;
    }

    if (upgradingGavanaRef.current && activeMinuteId) {
      const currentDoc = savedMinutes.find((m) => m.id === activeMinuteId);
      const docBlocksStr = currentDoc ? JSON.stringify(currentDoc.blocks || []) : '';
      const activeBlocksStr = JSON.stringify(blocks || []);
      if (
        currentDoc &&
        ((!docBlocksStr.includes('wakati wa utumaji') &&
          activeBlocksStr.includes('wakati wa utumaji')) ||
          (docBlocksStr.includes('DONDOO NA 1') && !activeBlocksStr.includes('DONDOO NA 1')) ||
          (currentDoc.blocks?.length || 0) > blocks.length + 10)
      ) {
        upgradingGavanaRef.current = false;
        loadMinuteIntoEditor(currentDoc);
      }
    }
  }, [effectiveOfficeId, loadingList, savedMinutes, activeMinuteId, blocks]);

  useEffect(() => {
    if (editorRef.current && !editorRef.current.innerHTML.trim()) {
      editorRef.current.innerHTML = blocksToSafeHtml(blocks);
    }
  }, []);

  const officeAsset = officeAssets[effectiveOfficeId];
  const resolvedFooterQr =
    officeAsset?.qrBarcodeDataUrl ||
    officeAssets['ofisi_ya_gavana']?.qrBarcodeDataUrl ||
    fallbackGavanaQr;

  const footerLine1 = footerLine1Override.trim() || branding.footerLine1;
  const footerLine2 = footerLine2Override.trim() || branding.footerLine2;
  const footerContact = footerContactOverride.trim() || branding.footerContact;

  const handwrittenSignDateUrl = useMemo(() => {
    if (!includeSignOffDateInk || !signOffDateText.trim()) return '';
    return buildHandwrittenDateSvgDataUrl(signOffDateText, signOffDateColor);
  }, [includeSignOffDateInk, signOffDateText, signOffDateColor]);

  const handwrittenStampDateUrl = useMemo(() => {
    if (!hasDateLineOnStamp || !stampDateEnabled || !stampDateText.trim()) return '';
    return buildHandwrittenDateSvgDataUrl(stampDateText, stampDateColor);
  }, [hasDateLineOnStamp, stampDateEnabled, stampDateText, stampDateColor]);

  const selectedSignatories = useMemo(
    () =>
      signatoryIds
        .map((id) => leaders.find((l) => l.id === id))
        .filter((l): l is NonNullable<typeof l> => Boolean(l)),
    [signatoryIds, leaders],
  );

  const hasMetadataBox = Boolean(
    meetingDateLabel.trim() ||
      meetingTime.trim() ||
      venue.trim() ||
      chairperson.trim() ||
      secretaryCoordinator.trim() ||
      participantsSummary.trim(),
  );

  const hasSignOffBlock = Boolean(
    selectedSignatories.length > 0 || (includeStamp && officeAsset?.stampDataUrl),
  );

  const pages = useMemo(
    () => paginateMinuteBlocks(blocks, hasSignOffBlock, bodyLineHeight, hasMetadataBox),
    [blocks, hasSignOffBlock, bodyLineHeight, hasMetadataBox],
  );

  // Rich Editor Helpers
  const findAncestorTag = (tagNames: string[]): HTMLElement | null => {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    let node: Node | null = sel.anchorNode;
    while (node && node !== editorRef.current) {
      if (node.nodeType === Node.ELEMENT_NODE) {
        const el = node as HTMLElement;
        if (tagNames.includes(el.tagName.toLowerCase())) {
          return el;
        }
      }
      node = node.parentNode;
    }
    return null;
  };

  const syncCursorContext = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current?.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
      setCursorInTable(Boolean(findAncestorTag(['table'])));
    } else {
      setCursorInTable(false);
    }
  };

  const restoreSelection = () => {
    const sel = window.getSelection();
    if (
      sel &&
      savedRangeRef.current &&
      editorRef.current?.contains(savedRangeRef.current.startContainer)
    ) {
      sel.removeAllRanges();
      sel.addRange(savedRangeRef.current);
    } else {
      editorRef.current?.focus();
    }
  };

  const handleEditorInput = () => {
    if (!editorRef.current) return;
    setBlocks(parseRichHtmlToBlocks(editorRef.current.innerHTML));
    syncCursorContext();
  };

  const execFormat = (command: string, value?: string) => {
    restoreSelection();
    editorRef.current?.focus();
    document.execCommand(command, false, value);
    handleEditorInput();
  };

  const handleApplyFontSizePt = (pt: number) => {
    setSelectedFontSizePt(pt);
    restoreSelection();
    editorRef.current?.focus();
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    document.execCommand('fontSize', false, '7');
    if (editorRef.current) {
      editorRef.current.querySelectorAll('font[size="7"]').forEach((fontEl) => {
        const span = document.createElement('span');
        span.style.fontSize = `${pt}pt`;
        span.dataset.pt = String(pt);
        span.innerHTML = fontEl.innerHTML;
        fontEl.replaceWith(span);
      });
    }
    handleEditorInput();
  };

  const handleApplyFontFamily = (family: string) => {
    setBodyFontFamily(family);
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && !sel.isCollapsed && editorRef.current?.contains(sel.anchorNode)) {
      execFormat('fontName', family);
    }
  };

  const handleInsertTable = () => {
    const rows = Math.max(1, Math.min(20, tableRowsCount));
    const cols = Math.max(1, Math.min(7, tableColsCount));
    let html = '<table style="width:100%;border-collapse:collapse;margin:10px 0;"><tbody>';
    for (let r = 0; r < rows; r += 1) {
      const tag = tableHeaderRow && r === 0 ? 'th' : 'td';
      html += '<tr>';
      for (let c = 0; c < cols; c += 1) {
        const defaultTxt = tag === 'th' ? `Kichwa ${c + 1}` : 'Andika hapa';
        html += `<${tag} style="border:1px solid #334155;padding:6px 8px;text-align:left;${
          tag === 'th' ? 'background:#f1f5f9;font-weight:bold;' : ''
        }">${defaultTxt}</${tag}>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table><p><br></p>';

    restoreSelection();
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, html);
    setShowTableMenu(false);
    handleEditorInput();
  };

  const handleTableAction = (action: 'add_row' | 'add_col' | 'delete_table') => {
    const table = findAncestorTag(['table']) as HTMLTableElement | null;
    if (!table) return;
    if (action === 'delete_table') {
      table.remove();
      setCursorInTable(false);
      handleEditorInput();
      return;
    }
    if (action === 'add_row') {
      const colCount = table.rows[0]?.cells.length || 3;
      const newRow = table.insertRow(-1);
      for (let c = 0; c < colCount; c += 1) {
        const cell = newRow.insertCell(c);
        cell.style.border = '1px solid #334155';
        cell.style.padding = '6px 8px';
        cell.style.textAlign = 'left';
        cell.textContent = 'Andika hapa';
      }
    } else if (action === 'add_col') {
      Array.from(table.rows).forEach((row, rIdx) => {
        const isHeader = rIdx === 0 && row.cells[0]?.tagName.toLowerCase() === 'th';
        const cell = document.createElement(isHeader ? 'th' : 'td');
        cell.style.border = '1px solid #334155';
        cell.style.padding = '6px 8px';
        cell.style.textAlign = 'left';
        if (isHeader) {
          cell.style.background = '#f1f5f9';
          cell.style.fontWeight = 'bold';
          cell.textContent = `Safu ${row.cells.length + 1}`;
        } else {
          cell.textContent = 'Andika hapa';
        }
        row.appendChild(cell);
      });
    }
    handleEditorInput();
  };

  const handleEditorPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData('text/html');
    if (!html) return;
    e.preventDefault();
    const cleaned = sanitizePastedHtml(html);
    document.execCommand('insertHTML', false, cleaned);
    handleEditorInput();
  };

  const handleApplyMarkdownImport = () => {
    const raw = markdownDraftText.trim();
    if (!raw) return;
    const parsed = parseMarkdownToMinuteDraft(raw);

    if (importMetadataToo) {
      if (parsed.title) setTitle(parsed.title);
      if (parsed.meetingDateLabel) {
        setMeetingDateLabel(parsed.meetingDateLabel);
        const inferredIso = tryInferIsoFromLabel(parsed.meetingDateLabel);
        if (inferredIso) {
          setMeetingDateIso(inferredIso);
          setSignOffDateText(isoDateToDisplayDate(inferredIso));
          if (hasDateLineOnStamp) {
            setStampDateText(isoDateToDisplayDate(inferredIso));
          }
        }
      }
      if (parsed.meetingTime !== undefined && parsed.meetingTime) {
        setMeetingTime(parsed.meetingTime);
      }
      if (parsed.venue !== undefined && parsed.venue) {
        setVenue(parsed.venue);
      }
      if (parsed.chairperson) setChairperson(parsed.chairperson);
      if (parsed.secretaryCoordinator) setSecretaryCoordinator(parsed.secretaryCoordinator);
      if (parsed.participantsSummary) setParticipantsSummary(parsed.participantsSummary);
    }

    if (parsed.blocks.length > 0) {
      setBlocks(parsed.blocks);
      if (editorRef.current) {
        editorRef.current.innerHTML = blocksToSafeHtml(parsed.blocks);
      }
    }

    setShowMarkdownModal(false);
    setMarkdownDraftText('');
    setFeedback({
      kind: 'ok',
      text: 'Nakala ya Markdown imepangiliwa kikamilifu na majedwali yake! Bofya "Hifadhi Muhtasari" kutunza kumbukumbu.',
    });
  };

  const toggleSignatory = (leaderId: string) => {
    setSignatoryIds((prev) => {
      if (prev.includes(leaderId)) {
        return prev.filter((id) => id !== leaderId);
      }
      if (prev.length >= 4) {
        return [...prev.slice(1), leaderId];
      }
      return [...prev, leaderId];
    });
  };

  const canEditLeaderSignature = (leaderId: string) =>
    isAdmin || leaderId === userAccount?.leaderId;

  const handleSaveDrawnSignature = async (leaderId: string, pngDataUrl: string) => {
    if (!firebaseUser || !canEditLeaderSignature(leaderId)) return;
    await setDoc(
      doc(db, 'leaderAssets', leaderId),
      {
        leaderId,
        signatureDataUrl: pngDataUrl,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    setFeedback({ kind: 'ok', text: 'Sahihi imehifadhiwa na kuonekana moja kwa moja kwenye muhtasari.' });
  };

  const handleUploadLeaderSignature = async (leaderId: string, file: File | undefined) => {
    if (!file || !firebaseUser || !canEditLeaderSignature(leaderId)) return;
    setUploadingLeaderId(leaderId);
    setFeedback(null);
    try {
      const cleanPng = await processInkAssetToTransparentPng(file, {
        maxDim: 540,
        maxBytes: 155_000,
        sensitivity: 56,
        inkStyle: 'original',
        isStamp: false,
      });
      await setDoc(
        doc(db, 'leaderAssets', leaderId),
        {
          leaderId,
          signatureDataUrl: cleanPng,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setFeedback({
        kind: 'ok',
        text: 'Sahihi imesafishwa (transparent) na kuhifadhiwa kwenye mfumo.',
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leaderAssets/${leaderId}`);
    } finally {
      setUploadingLeaderId(null);
    }
  };

  const buildCurrentMinuteObject = (docId: string): MeetingMinuteDoc => {
    const cleanDateIso = /^\d{4}-\d{2}-\d{2}$/.test(meetingDateIso.trim())
      ? meetingDateIso.trim()
      : getTodayIso();
    const safeTitle = (title.trim() || 'MUHTASARI WA KIKAO').slice(0, 320);
    const safeOfficeName = (currentOffice?.name || 'OFISI YA GAVANA CNMS').slice(0, 160);
    const allowedEmails = computeAllowedEmails({
      scope: 'office',
      targetOfficeId: effectiveOfficeId,
      targetLeaderId: '',
      creatorEmail: userAccount?.emailLower || '',
      emailBindings,
    });

    const existingDoc = savedMinutes.find((m) => m.id === docId);

    return {
      id: docId,
      officeId: existingDoc?.officeId || effectiveOfficeId,
      officeName: existingDoc?.officeName || safeOfficeName,
      meetingDateIso: cleanDateIso,
      meetingDateLabel: (meetingDateLabel.trim() || formatSwahiliDateLabel(cleanDateIso)).slice(0, 60),
      meetingTime: meetingTime.trim().slice(0, 60),
      venue: venue.trim().slice(0, 200),
      chairperson: chairperson.trim().slice(0, 180),
      secretaryCoordinator: secretaryCoordinator.trim().slice(0, 180),
      participantsSummary: participantsSummary.trim().slice(0, 400),
      title: safeTitle,
      blocks: blocks.slice(0, 220),
      bodyFontFamily: bodyFontFamily.slice(0, 60),
      bodyLineHeight: Math.max(1, Math.min(3, Number(bodyLineHeight) || 1.5)),
      headerBarColors:
        barColors.length === 5 ? barColors : [...DEFAULT_HEADER_BAR_COLORS],
      headerBarHeightPx: Math.max(1, Math.min(12, Math.round(barHeightPx || 3))),
      headerBarWidthPct: Math.max(40, Math.min(100, Math.round(barWidthPct || 92))),
      signatoryLeaderIds: signatoryIds.slice(0, 4),
      signOffDateText: signOffDateText.trim().slice(0, 32),
      signOffDateColor,
      includeSignOffDateInk,
      includeStamp,
      includeQr,
      stampPlacement,
      stampRotation: Math.max(-360, Math.min(360, Math.round(stampRotation))),
      stampSizePx: Math.max(60, Math.min(260, Math.round(stampSizePx))),
      signatureRotation: Math.max(-360, Math.min(360, Math.round(signatureRotation))),
      signatureSizePx: Math.max(24, Math.min(100, Math.round(signatureSizePx))),
      stampOffsetX: Math.max(-150, Math.min(150, Math.round(stampOffsetX))),
      stampOffsetY: Math.max(-150, Math.min(150, Math.round(stampOffsetY))),
      stampDateEnabled: hasDateLineOnStamp ? stampDateEnabled : false,
      stampDateText: hasDateLineOnStamp ? stampDateText.trim().slice(0, 32) : '',
      stampDateColor,
      footerLine1Override: footerLine1Override.trim().slice(0, 200),
      footerLine2Override: footerLine2Override.trim().slice(0, 200),
      footerContactOverride: footerContactOverride.trim().slice(0, 200),
      status,
      createdByUid: existingDoc?.createdByUid || firebaseUser?.uid || '',
      createdByEmail: existingDoc?.createdByEmail || userAccount?.emailLower || '',
      createdByName: existingDoc?.createdByName || userAccount?.fullName || '',
      allowedEmails,
      createdAt: existingDoc?.createdAt,
    };
  };

  const handleSaveMinute = async (overrideStatus?: 'draft' | 'final') => {
    if (!firebaseUser || !userAccount || !currentOffice) return;
    if (title.trim().length < 2) {
      setFeedback({ kind: 'err', text: 'Tafadhali weka kichwa cha muhtasari.' });
      return;
    }

    setSaving(true);
    setFeedback(null);
    const id = activeMinuteId || `min_${effectiveOfficeId}_${Date.now()}`;
    const existing = savedMinutes.find((m) => m.id === id);
    const minuteObj = buildCurrentMinuteObject(id);
    if (overrideStatus) {
      minuteObj.status = overrideStatus;
      setStatus(overrideStatus);
    }

    const firestorePayload: Record<string, unknown> = {
      ...minuteObj,
      blocks: serializeBlocksForFirestore(minuteObj.blocks),
      createdAt: existing?.createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'meetingMinutes', id), firestorePayload, { merge: true });
      setActiveMinuteId(id);
      setFeedback({
        kind: 'ok',
        text:
          minuteObj.status === 'final'
            ? `Muhtasari rasmi umethibitishwa na kuhifadhiwa kwa ${currentOffice.shortName}.`
            : `Muhtasari umehifadhiwa kwenye mfumo wa ${currentOffice.shortName}.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kuhifadhi muhtasari.',
      });
    } finally {
      setSaving(false);
    }
  };

  const buildSafeFileName = (sourceTitle = title, sourceDateIso = meetingDateIso) => {
    const slug = (sourceTitle || 'muhtasari')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 36);
    return `UDOSO_${effectiveOfficeId}_${sourceDateIso || getTodayIso()}_${slug || 'muhtasari'}`;
  };

  const formatSizeLabel = (bytes: number): string => {
    if (bytes < 1024 * 1024) {
      return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const handleDownloadPdf = async () => {
    setExportingType('pdf');
    setFeedback(null);
    try {
      const { pageCount, sizeBytes } = await exportMinutesToPdfFromElements(
        pageRefs.current.slice(0, pages.length),
        buildSafeFileName(),
      );
      setFeedback({
        kind: 'ok',
        text: `PDF iliyobanwa (compressed · ${formatSizeLabel(sizeBytes)}) yenye kurasa ${pageCount} imepakuliwa ikiwa na sahihi, muhuri, tarehe na QR.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la PDF.',
      });
    } finally {
      setExportingType(null);
    }
  };

  const handleDownloadDocx = async () => {
    setExportingType('docx');
    setFeedback(null);
    try {
      const minuteObj = buildCurrentMinuteObject(activeMinuteId || 'draft_preview');
      await exportMinutesToDocx(
        {
          minute: minuteObj,
          branding,
          signatoryLeaders: selectedSignatories,
          leaderSignatures,
          officeStampDataUrl: officeAsset?.stampDataUrl,
          footerQrDataUrl: resolvedFooterQr,
        },
        buildSafeFileName(),
      );
      setFeedback({
        kind: 'ok',
        text: 'Faili la Word (.docx) limepakuliwa! Unaweza kulifungua kwenye Microsoft Word kwa marekebisho yoyote ya ziada.',
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la Word (.docx).',
      });
    } finally {
      setExportingType(null);
    }
  };

  const waitForRenderedMinutePages = async (expectedPagesCount: number): Promise<HTMLDivElement[]> => {
    const deadline = Date.now() + 2500;
    while (Date.now() < deadline) {
      await new Promise<void>((r) =>
        requestAnimationFrame(() => requestAnimationFrame(() => r())),
      );
      const candidate = pageRefs.current
        .slice(0, expectedPagesCount)
        .filter((el): el is HTMLDivElement => Boolean(el && el.isConnected));
      if (candidate.length === expectedPagesCount) {
        await new Promise((r) => setTimeout(r, 90));
        return candidate;
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    return pageRefs.current
      .slice(0, expectedPagesCount)
      .filter((el): el is HTMLDivElement => Boolean(el && el.isConnected));
  };

  const computeExpectedPageCount = (docItem: MeetingMinuteDoc): number => {
    const sigs = (docItem.signatoryLeaderIds || [])
      .map((id) => leaders.find((l) => l.id === id))
      .filter((l): l is NonNullable<typeof l> => Boolean(l));
    const hasSignOff = Boolean(sigs.length > 0 || (docItem.includeStamp && officeAsset?.stampDataUrl));
    const hasMeta = Boolean(
      docItem.meetingDateLabel?.trim() ||
        docItem.meetingTime?.trim() ||
        docItem.venue?.trim() ||
        docItem.chairperson?.trim() ||
        docItem.secretaryCoordinator?.trim() ||
        docItem.participantsSummary?.trim(),
    );
    return paginateMinuteBlocks(
      docItem.blocks || [],
      hasSignOff,
      docItem.bodyLineHeight || 1.5,
      hasMeta,
    ).length;
  };

  const handleDownloadAllMinutesPdf = async () => {
    if (savedMinutes.length === 0) return;
    const prevMinute = savedMinutes.find((m) => m.id === activeMinuteId) || null;
    setExportingType('all_pdf');
    setFeedback(null);
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });
      let totalPages = 0;

      for (let idx = 0; idx < savedMinutes.length; idx += 1) {
        const docItem = savedMinutes[idx];
        setBatchProgress(
          `Inatengeneza PDF iliyobanwa (${idx + 1}/${savedMinutes.length}): ${docItem.meetingDateLabel}...`,
        );
        pageRefs.current = [];
        loadMinuteIntoEditor(docItem);
        const expectedCount = computeExpectedPageCount(docItem);
        const nodes = await waitForRenderedMinutePages(expectedCount);
        const added = await appendMinutesElementsToPdf(pdf, nodes, totalPages === 0);
        totalPages += added;
      }

      const blob = pdf.output('blob');
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `UDOSO_${effectiveOfficeId}_Mihutasari_Yote_${savedMinutes.length}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setFeedback({
        kind: 'ok',
        text: `Mihutasari yote ${savedMinutes.length} (jumla kurasa ${totalPages} · ${formatSizeLabel(blob.size)}) imepakuliwa katika faili moja la PDF lililobanwa.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Imeshindwa kuunganisha mihutasari yote kwenye PDF.',
      });
    } finally {
      setBatchProgress(null);
      setExportingType(null);
      if (prevMinute) {
        loadMinuteIntoEditor(prevMinute);
      }
    }
  };

  const handleDownloadAllMinutesZip = async () => {
    if (savedMinutes.length === 0) return;
    const prevMinute = savedMinutes.find((m) => m.id === activeMinuteId) || null;
    setExportingType('all_zip');
    setFeedback(null);
    try {
      const zip = new JSZip();

      for (let idx = 0; idx < savedMinutes.length; idx += 1) {
        const docItem = savedMinutes[idx];
        setBatchProgress(
          `Inaandaa PDF + Word (${idx + 1}/${savedMinutes.length}): ${docItem.meetingDateLabel}...`,
        );
        pageRefs.current = [];
        loadMinuteIntoEditor(docItem);
        const expectedCount = computeExpectedPageCount(docItem);
        const nodes = await waitForRenderedMinutePages(expectedCount);
        const { blob: pdfBlob } = await buildMinutesPdfBlobFromElements(nodes);

        const sigs = (docItem.signatoryLeaderIds || [])
          .map((id) => leaders.find((l) => l.id === id))
          .filter((l): l is NonNullable<typeof l> => Boolean(l));
        const docxBlob = await buildMinutesDocxBlob({
          minute: docItem,
          branding,
          signatoryLeaders: sigs,
          leaderSignatures,
          officeStampDataUrl: officeAsset?.stampDataUrl,
          footerQrDataUrl: officeAssets[docItem.officeId]?.qrBarcodeDataUrl || resolvedFooterQr,
        });

        const base = `${String(idx + 1).padStart(2, '0')}_${buildSafeFileName(docItem.title, docItem.meetingDateIso)}`;
        zip.file(`${base}.pdf`, pdfBlob);
        zip.file(`${base}.docx`, docxBlob);
      }

      const zipBlob = await zip.generateAsync({
        type: 'blob',
        compression: 'DEFLATE',
        compressionOptions: { level: 9 },
      });
      const url = URL.createObjectURL(zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `UDOSO_${effectiveOfficeId}_Mihutasari_Yote_PDF_na_Word.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setFeedback({
        kind: 'ok',
        text: `Kifurushi cha ZIP (${formatSizeLabel(zipBlob.size)}) chenye mihutasari yote ${savedMinutes.length} (PDF zilizobanwa + Word .docx) kimepakuliwa.`,
      });
    } catch (err) {
      setFeedback({
        kind: 'err',
        text:
          err instanceof Error
            ? err.message
            : 'Imeshindwa kutengeneza kifurushi cha ZIP cha mihutasari yote.',
      });
    } finally {
      setBatchProgress(null);
      setExportingType(null);
      if (prevMinute) {
        loadMinuteIntoEditor(prevMinute);
      }
    }
  };

  const handleConfirmDeleteMinute = async () => {
    if (!deleteTarget || !isAdmin) return;
    try {
      await deleteDoc(doc(db, 'meetingMinutes', deleteTarget.id));
      if (activeMinuteId === deleteTarget.id) {
        resetToNewDraft();
      }
      setFeedback({
        kind: 'ok',
        text: `Muhtasari "${deleteTarget.title}" umefutwa.`,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `meetingMinutes/${deleteTarget.id}`);
    }
  };

  const metaRowsForPreview = [
    { label: 'Tarehe:', value: meetingDateLabel },
    { label: 'Muda:', value: meetingTime },
    { label: 'Mahali / Ukumbi:', value: venue },
    { label: 'Mwenyekiti:', value: chairperson },
    { label: 'Katibu / Msimamizi:', value: secretaryCoordinator },
    { label: 'Washiriki:', value: participantsSummary },
  ].filter((item) => item.value.trim().length > 0);

  return (
    <div className="space-y-6">
      {/* Page Header & Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <ScrollText className="w-5 h-5 text-blue-900 shrink-0" />
            <span>Mihutasari ya Vikao · {currentOffice?.shortName}</span>
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Kila ofisi inaona na kuhifadhi mihutasari ya vikao vilivyoongozwa na ofisi hiyo tu, ikiwa na sahihi, muhuri, tarehe za kalamu, footer ya QR na upakuaji wa PDF au Word (.docx).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              resetToNewDraft();
              setFeedback(null);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            Muhtasari Mpya
          </button>

          <button
            type="button"
            onClick={() => setShowMarkdownModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap shrink-0"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Ingiza / Bandika Markdown
          </button>

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveMinute()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Inahifadhi...' : 'Hifadhi Muhtasari'}
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            {exportingType === 'pdf'
              ? 'Inatengeneza PDF...'
              : `Pakua PDF (${pages.length} ${pages.length === 1 ? 'Ukurasa' : 'Kurasa'})`}
          </button>

          <button
            type="button"
            disabled={exportingType !== null}
            onClick={() => void handleDownloadDocx()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <FileText className="w-3.5 h-3.5 text-blue-800" />
            {exportingType === 'docx' ? 'Inatengeneza Word...' : 'Pakua Word (.docx)'}
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`text-xs rounded-lg px-4 py-2.5 border ${
            feedback.kind === 'ok'
              ? 'text-emerald-900 bg-emerald-50 border-emerald-200'
              : 'text-red-800 bg-red-50 border-red-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Office Minutes Library Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-bold uppercase tracking-wide text-slate-700">
            Mihutasari ya {currentOffice?.shortName} ({savedMinutes.length})
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {savedMinutes.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() => void handleDownloadAllMinutesPdf()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-md px-2.5 py-1 disabled:opacity-50 whitespace-nowrap"
                >
                  <Download className="w-3 h-3" />
                  {exportingType === 'all_pdf'
                    ? 'Inapakua Yote...'
                    : `Pakua Yote (${savedMinutes.length}) · PDF`}
                </button>
                <button
                  type="button"
                  disabled={exportingType !== null}
                  onClick={() => void handleDownloadAllMinutesZip()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md px-2.5 py-1 disabled:opacity-50 whitespace-nowrap"
                >
                  <FileArchive className="w-3 h-3 text-blue-900" />
                  {exportingType === 'all_zip'
                    ? 'Inatengeneza ZIP...'
                    : `Pakua Yote (${savedMinutes.length}) · ZIP (PDF + Word)`}
                </button>
              </>
            )}
            {isAdmin && effectiveOfficeId === 'ofisi_ya_gavana' && (
              <button
                type="button"
                disabled={exportingType !== null}
                onClick={async () => {
                  if (!firebaseUser || !userAccount) return;
                  setFeedback(null);
                  upgradingGavanaRef.current = true;
                  try {
                    const count = await seedInitialGovernorMinutes({
                      adminUid: firebaseUser.uid,
                      adminEmail: userAccount.emailLower,
                      emailBindings,
                      forceOverwrite: true,
                    });
                    setFeedback({
                      kind: 'ok',
                      text: `Mihutasari ${count} rasmi ya Ofisi ya Gavana (15 Oktoba 2026 & 17 Novemba 2026) imepakiwa kikamilifu.`,
                    });
                  } catch (err) {
                    upgradingGavanaRef.current = false;
                    setFeedback({
                      kind: 'err',
                      text:
                        err instanceof Error
                          ? err.message
                          : 'Imeshindwa kupakia mihutasari ya Ofisi ya Gavana.',
                    });
                  }
                }}
                className="text-[11px] font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 rounded-md px-2.5 py-1 disabled:opacity-50 whitespace-nowrap"
              >
                Pakia / Sawazisha Mihutasari 2 ya Gavana
              </button>
            )}
            {loadingList && <span className="text-[11px] text-slate-500">Inapakia...</span>}
          </div>
        </div>

        {batchProgress && (
          <div className="mb-3 text-xs font-medium text-blue-950 bg-blue-50 border border-blue-200 rounded-lg px-3 py-2">
            {batchProgress}
          </div>
        )}

        {savedMinutes.length === 0 && !loadingList ? (
          <p className="text-xs text-slate-500">
            Hakuna muhtasari uliohifadhiwa bado kwa ofisi hii. Andaa au bandika muhtasari hapa chini kisha ubonyeze Hifadhi Muhtasari.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {savedMinutes.map((item, idx) => {
              const selected = activeMinuteId === item.id;
              return (
                <div
                  key={item.id}
                  className={`flex items-start justify-between gap-2 p-3 rounded-lg border transition-colors ${
                    selected
                      ? 'border-blue-900 bg-blue-50/50 ring-1 ring-blue-900/20'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => loadMinuteIntoEditor(item)}
                    className="flex-1 text-left min-w-0"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 mb-1">
                      <span
                        className={`text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${
                          selected
                            ? 'bg-blue-900 text-white'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        Muhtasari #{idx + 1}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500 font-mono-tabular">
                        {item.meetingDateLabel}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 line-clamp-2 leading-snug">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {item.status === 'final' ? 'Kamili (Imethibitishwa)' : 'Rasimu'}
                      {selected ? ' · Inahaririwa sasa' : ''}
                    </p>
                  </button>
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(item)}
                      className="p-1.5 text-slate-400 hover:text-red-700 rounded hover:bg-red-50 shrink-0"
                      title="Futa Muhtasari"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Main Split Workspace: Left Editor (5 cols) + Right Multi-Page A4 Preview (7 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Editor & Document Controls */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* 1. Metadata Box */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                1. Taarifa za Msingi za Kikao
              </p>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as 'draft' | 'final')}
                className="px-2 py-1 text-xs font-semibold border border-slate-300 rounded-md bg-white"
              >
                <option value="draft">Hali: Rasimu</option>
                <option value="final">Hali: Kamili / Imethibitishwa</option>
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Kichwa cha Muhtasari
              </label>
              <textarea
                rows={2}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tarehe ya Kikao (Kalenda)
                </label>
                <input
                  type="date"
                  value={meetingDateIso}
                  onChange={(e) => {
                    const iso = e.target.value;
                    setMeetingDateIso(iso);
                    if (iso) {
                      setMeetingDateLabel(formatSwahiliDateLabel(iso));
                    }
                  }}
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg font-mono-tabular"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tarehe Kwenye Hati
                </label>
                <input
                  type="text"
                  value={meetingDateLabel}
                  onChange={(e) => setMeetingDateLabel(e.target.value)}
                  placeholder="mf. 15 Oktoba 2026"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Muda wa Kikao
                </label>
                <input
                  type="text"
                  value={meetingTime}
                  onChange={(e) => setMeetingTime(e.target.value)}
                  placeholder="mf. Saa 1:00 usiku"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mahali / Ukumbi
                </label>
                <input
                  type="text"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                  placeholder="mf. Ukumbi wa CNMS"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Mwenyekiti wa Kikao
                </label>
                <input
                  type="text"
                  value={chairperson}
                  onChange={(e) => setChairperson(e.target.value)}
                  placeholder="Jina – Cheo"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Katibu / Msimamizi wa Kikao
                </label>
                <input
                  type="text"
                  value={secretaryCoordinator}
                  onChange={(e) => setSecretaryCoordinator(e.target.value)}
                  placeholder="Jina – Cheo"
                  className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Muhtasari wa Washiriki
              </label>
              <input
                type="text"
                value={participantsSummary}
                onChange={(e) => setParticipantsSummary(e.target.value)}
                placeholder="mf. Wajumbe 15 wa Kamati ya Mapokezi..."
                className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {/* 2. Word-style Rich Body & Table Editor */}
          <div className="space-y-2 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
                2. Maudhui ya Muhtasari &amp; Majedwali
              </p>
              <button
                type="button"
                onClick={() => setShowMarkdownModal(true)}
                className="text-[11px] font-semibold text-blue-900 hover:underline"
              >
                Bandika Markdown
              </button>
            </div>

            {/* Formatting Toolbar */}
            <div className="border border-slate-200 rounded-lg bg-slate-50 p-2 space-y-2">
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => execFormat('undo')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Rudisha nyuma (Undo)"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('redo')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Fanya tena (Redo)"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
                <div className="w-px h-4 bg-slate-300 mx-0.5" />

                <select
                  value={bodyFontFamily}
                  onChange={(e) => handleApplyFontFamily(e.target.value)}
                  className="px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded"
                  title="Aina ya Fonti"
                >
                  {FONT_FAMILIES.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedFontSizePt}
                  onChange={(e) => handleApplyFontSizePt(Number(e.target.value))}
                  className="px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded font-mono-tabular"
                  title="Ukubwa wa Maandishi (pt)"
                >
                  {FONT_SIZES_PT.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}pt
                    </option>
                  ))}
                </select>

                <select
                  value={bodyLineHeight}
                  onChange={(e) => setBodyLineHeight(Number(e.target.value))}
                  className="px-1.5 py-1 text-[11px] bg-white border border-slate-200 rounded font-mono-tabular"
                  title="Nafasi kati ya Mistari"
                >
                  <option value={1.25}>1.25x</option>
                  <option value={1.4}>1.4x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={1.75}>1.75x</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => execFormat('bold')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Koleza (Bold)"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('italic')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Mlazo (Italic)"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('underline')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Pigia Mstari"
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('strikeThrough')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Kata Mstari"
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-4 bg-slate-300 mx-0.5" />
                <button
                  type="button"
                  onClick={() => execFormat('formatBlock', 'h1')}
                  className="px-1.5 py-1 text-[11px] font-bold rounded hover:bg-white text-slate-700"
                  title="Kichwa Kikuu (H1)"
                >
                  H1
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('formatBlock', 'h2')}
                  className="px-1.5 py-1 text-[11px] font-bold rounded hover:bg-white text-slate-700"
                  title="Kichwa Kidogo (H2)"
                >
                  H2
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('formatBlock', 'p')}
                  className="px-1.5 py-1 text-[11px] rounded hover:bg-white text-slate-700"
                  title="Aya ya Kawaida"
                >
                  Aya
                </button>

                <div className="w-px h-4 bg-slate-300 mx-0.5" />
                <button
                  type="button"
                  onClick={() => execFormat('justifyLeft')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Panga Kushoto"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('justifyCenter')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Panga Kati"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('justifyRight')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Panga Kulia"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('justifyFull')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Sawazisha Pande Zote"
                >
                  <AlignJustify className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-4 bg-slate-300 mx-0.5" />
                <button
                  type="button"
                  onClick={() => execFormat('insertUnorderedList')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Orodha ya Vitone"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('insertOrderedList')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Orodha ya Namba"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('indent')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Sogeza Ndani"
                >
                  <Indent className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('outdent')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Rudisha Nje"
                >
                  <Outdent className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('insertHorizontalRule')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Mstari Mgawanyi"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setShowTableMenu((v) => !v)}
                  className={`p-1.5 rounded text-slate-700 ${
                    showTableMenu ? 'bg-blue-100 text-blue-900' : 'hover:bg-white'
                  }`}
                  title="Weka Jedwali"
                >
                  <Table2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => execFormat('removeFormat')}
                  className="p-1.5 rounded hover:bg-white text-slate-700"
                  title="Ondoa Muundo"
                >
                  <RemoveFormatting className="w-3.5 h-3.5" />
                </button>
              </div>

              {showTableMenu && (
                <div className="bg-white border border-slate-200 rounded-lg p-2.5 flex flex-wrap items-center gap-2 text-xs">
                  <label className="flex items-center gap-1">
                    Safumlalo:
                    <input
                      type="number"
                      min={1}
                      max={20}
                      value={tableRowsCount}
                      onChange={(e) => setTableRowsCount(Number(e.target.value))}
                      className="w-12 px-1.5 py-0.5 border border-slate-300 rounded font-mono-tabular"
                    />
                  </label>
                  <label className="flex items-center gap-1">
                    Safuwima:
                    <input
                      type="number"
                      min={1}
                      max={7}
                      value={tableColsCount}
                      onChange={(e) => setTableColsCount(Number(e.target.value))}
                      className="w-12 px-1.5 py-0.5 border border-slate-300 rounded font-mono-tabular"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={tableHeaderRow}
                      onChange={(e) => setTableHeaderRow(e.target.checked)}
                    />
                    Kichwa juu
                  </label>
                  <button
                    type="button"
                    onClick={handleInsertTable}
                    className="px-2.5 py-1 bg-blue-900 text-white font-semibold rounded hover:bg-blue-950"
                  >
                    Weka Jedwali
                  </button>
                </div>
              )}

              {cursorInTable && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg px-2.5 py-1.5 flex flex-wrap items-center gap-2 text-[11px]">
                  <span className="font-semibold text-blue-950">Zana za Jedwali:</span>
                  <button
                    type="button"
                    onClick={() => handleTableAction('add_row')}
                    className="px-2 py-0.5 bg-white border border-blue-200 rounded hover:bg-blue-100"
                  >
                    + Mstari Chini
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTableAction('add_col')}
                    className="px-2 py-0.5 bg-white border border-blue-200 rounded hover:bg-blue-100"
                  >
                    + Safu Kulia
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTableAction('delete_table')}
                    className="px-2 py-0.5 bg-white border border-red-200 text-red-700 rounded hover:bg-red-50"
                  >
                    Futa Jedwali
                  </button>
                </div>
              )}
            </div>

            {/* Editable Content Area */}
            <div
              ref={editorRef}
              contentEditable
              suppressContentEditableWarning
              onInput={handleEditorInput}
              onPaste={handleEditorPaste}
              onMouseUp={syncCursorContext}
              onKeyUp={syncCursorContext}
              onBlur={syncCursorContext}
              className="min-h-[280px] max-h-[460px] overflow-y-auto p-3.5 border border-slate-300 rounded-lg text-sm leading-relaxed focus:outline-none focus:ring-2 focus:ring-blue-900 bg-white [&_h1]:text-base [&_h1]:font-bold [&_h1]:mt-3 [&_h1]:mb-1.5 [&_h2]:text-sm [&_h2]:font-bold [&_h2]:mt-2.5 [&_h2]:mb-1 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_th]:border [&_th]:border-slate-500 [&_th]:p-1.5 [&_th]:bg-slate-100 [&_td]:border [&_td]:border-slate-500 [&_td]:p-1.5"
              style={{ fontFamily: bodyFontFamily }}
            />
          </div>

          {/* 3. Signatories, Saved Signatures, Stamp & Handwritten Pen Date */}
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-700">
              3. Wahusika wa Kusaini, Sahihi, Muhuri &amp; Tarehe ya Kalamu
            </p>

            <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
              {orderedLeadersForSelector.map((leader) => {
                const isSelected = signatoryIds.includes(leader.id);
                const hasSig = Boolean(leaderSignatures[leader.id]?.signatureDataUrl);
                const editable = canEditLeaderSignature(leader.id);
                return (
                  <div
                    key={leader.id}
                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs ${
                      isSelected
                        ? 'border-blue-900 bg-blue-50/40'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSignatory(leader.id)}
                      />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">
                          {leader.fullName}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {leader.title} · {hasSig ? 'Ana sahihi iliyohifadhiwa' : 'Bila sahihi bado'}
                        </p>
                      </div>
                    </label>

                    <div className="flex items-center gap-1 shrink-0">
                      {hasSig && (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                      )}
                      {editable && (
                        <>
                          <button
                            type="button"
                            onClick={() => setDrawingLeaderId(leader.id)}
                            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-blue-900 bg-white border border-slate-200 rounded hover:bg-slate-50"
                            title="Chora sahihi moja kwa moja"
                          >
                            <PenTool className="w-3 h-3" />
                            Chora
                          </button>
                          <label className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 cursor-pointer">
                            <Upload className="w-3 h-3" />
                            {uploadingLeaderId === leader.id ? '...' : 'Pakia'}
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                void handleUploadLeaderSignature(leader.id, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {selectedSignatories.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Ukubwa wa Sahihi ({signatureSizePx}px)
                  </label>
                  <input
                    type="range"
                    min={26}
                    max={80}
                    value={signatureSizePx}
                    onChange={(e) => setSignatureSizePx(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-700 mb-1">
                    Mzunguko wa Sahihi ({signatureRotation}°)
                  </label>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    value={signatureRotation}
                    onChange={(e) => setSignatureRotation(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                </div>
              </div>
            )}

            {/* Handwritten Pen Date for Sign-Off Line */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5 text-xs">
              <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeSignOffDateInk}
                  onChange={(e) => setIncludeSignOffDateInk(e.target.checked)}
                />
                Weka Tarehe ya Mwandiko wa Kalamu (Pen Ink) Kwenye Mstari wa Tarehe
              </label>
              {includeSignOffDateInk && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Maandishi ya Tarehe
                    </label>
                    <input
                      type="text"
                      value={signOffDateText}
                      onChange={(e) => setSignOffDateText(e.target.value)}
                      placeholder="15/10/2026"
                      className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md font-mono-tabular"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-medium text-slate-600 mb-1">
                      Rangi ya Wino wa Kalamu
                    </label>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setSignOffDateColor('blue')}
                        className={`flex-1 py-1.5 text-[11px] font-semibold rounded-md border ${
                          signOffDateColor === 'blue'
                            ? 'border-blue-900 bg-blue-50 text-blue-950'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Bluu (Biro)
                      </button>
                      <button
                        type="button"
                        onClick={() => setSignOffDateColor('black')}
                        className={`flex-1 py-1.5 text-[11px] font-semibold rounded-md border ${
                          signOffDateColor === 'black'
                            ? 'border-slate-900 bg-slate-200 text-slate-950'
                            : 'border-slate-300 bg-white text-slate-700'
                        }`}
                      >
                        Nyeusi
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Office Stamp Controls */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 space-y-2.5 text-xs">
              <div className="flex items-center justify-between gap-2">
                <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeStamp}
                    onChange={(e) => setIncludeStamp(e.target.checked)}
                  />
                  <Stamp className="w-3.5 h-3.5 text-blue-900" />
                  Weka Muhuri wa {currentOffice?.shortName}
                </label>
                {!officeAsset?.stampDataUrl && (
                  <span className="text-[11px] text-amber-700">
                    Muhuri haujapakiwa kwa ofisi hii
                  </span>
                )}
              </div>

              {includeStamp && officeAsset?.stampDataUrl && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Nafasi ya Muhuri
                      </label>
                      <select
                        value={stampPlacement}
                        onChange={(e) => setStampPlacement(e.target.value as StampPlacement)}
                        className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                      >
                        <option value="beside_signature">Kati / Pembeni mwa Sahihi</option>
                        <option value="beside_right">Upande wa Kulia</option>
                        <option value="below_name_center">Juu/Pembeni ya Mstari wa Jina</option>
                        <option value="right_margin">Ukingoni Kulia</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">
                        Ukubwa wa Muhuri ({stampSizePx}px)
                      </label>
                      <input
                        type="range"
                        min={90}
                        max={240}
                        value={stampSizePx}
                        onChange={(e) => setStampSizePx(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Zungusha ({stampRotation}°)
                      </label>
                      <input
                        type="range"
                        min={-25}
                        max={25}
                        value={stampRotation}
                        onChange={(e) => setStampRotation(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Kushoto/Kulia ({stampOffsetX}px)
                      </label>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        value={stampOffsetX}
                        onChange={(e) => setStampOffsetX(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600">
                        Juu/Chini ({stampOffsetY}px)
                      </label>
                      <input
                        type="range"
                        min={-90}
                        max={90}
                        value={stampOffsetY}
                        onChange={(e) => setStampOffsetY(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                  </div>

                  {hasDateLineOnStamp && (
                    <div className="pt-2 border-t border-slate-200 space-y-2">
                      <label className="inline-flex items-center gap-2 font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={stampDateEnabled}
                          onChange={(e) => setStampDateEnabled(e.target.checked)}
                        />
                        Andika Tarehe Ndani ya Muhuri (DATE)
                      </label>
                      {stampDateEnabled && (
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            value={stampDateText}
                            onChange={(e) => setStampDateText(e.target.value)}
                            className="flex-1 px-2.5 py-1 text-xs bg-white border border-slate-300 rounded font-mono-tabular"
                          />
                          <select
                            value={stampDateColor}
                            onChange={(e) => setStampDateColor(e.target.value as StampDateInkColor)}
                            className="px-2 py-1 text-xs bg-white border border-slate-300 rounded"
                          >
                            <option value="blue">Wino Bluu</option>
                            <option value="black">Wino Mweusi</option>
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* 4. Official Header Bar & Official Footer Settings */}
          <div className="space-y-3 pt-3 border-t border-slate-200">
            <div className="border border-slate-200 rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setShowBarEditor((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-blue-900" />
                  Mstari wa Juu &amp; Footer Rasmi ya Hati
                </span>
                <span className="text-[11px] text-slate-500">
                  {showBarEditor ? 'Funga' : 'Hariri'}
                </span>
              </button>

              {showBarEditor && (
                <div className="p-3.5 space-y-3 text-xs border-t border-slate-200 bg-white">
                  <div>
                    <p className="font-semibold text-slate-700 mb-1.5">
                      Rangi 5 za Mstari wa Juu (Header Bar)
                    </p>
                    <div className="flex flex-wrap gap-1.5 mb-2">
                      {HEADER_BAR_PRESETS.map((p) => (
                        <button
                          key={p.name}
                          type="button"
                          onClick={() => setBarColors([...p.colors])}
                          className="px-2 py-1 text-[10px] font-medium border border-slate-200 rounded hover:bg-slate-50"
                        >
                          {p.name}
                        </button>
                      ))}
                    </div>
                    <div className="grid grid-cols-5 gap-2">
                      {OFFICIAL_HEADER_BAR_SEGMENTS.map((seg, idx) => (
                        <input
                          key={idx}
                          type="color"
                          value={barColors[idx] || seg.color}
                          onChange={(e) => {
                            const next = [...barColors];
                            next[idx] = e.target.value;
                            setBarColors(next);
                          }}
                          title={seg.label}
                          className="w-full h-7 rounded border border-slate-300 cursor-pointer"
                        />
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Unene ({barHeightPx}px)
                      </label>
                      <input
                        type="range"
                        min={1}
                        max={10}
                        value={barHeightPx}
                        onChange={(e) => setBarHeightPx(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-600 mb-1">
                        Upana ({barWidthPct}%)
                      </label>
                      <input
                        type="range"
                        min={50}
                        max={100}
                        value={barWidthPct}
                        onChange={(e) => setBarWidthPct(Number(e.target.value))}
                        className="w-full accent-blue-900"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-slate-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <label className="inline-flex items-center gap-2 font-semibold text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={includeQr}
                          onChange={(e) => setIncludeQr(e.target.checked)}
                        />
                        Onyesha QR Barcode Kwenye Footer
                      </label>
                      <button
                        type="button"
                        onClick={() => {
                          setFooterLine1Override('');
                          setFooterLine2Override('');
                          setFooterContactOverride('');
                        }}
                        className="text-[11px] font-medium text-blue-900 hover:underline"
                      >
                        Rejesha Chaguomsingi
                      </button>
                    </div>
                    <input
                      type="text"
                      value={footerLine1Override}
                      onChange={(e) => setFooterLine1Override(e.target.value)}
                      placeholder={branding.footerLine1}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={footerLine2Override}
                      onChange={(e) => setFooterLine2Override(e.target.value)}
                      placeholder={branding.footerLine2}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={footerContactOverride}
                      onChange={(e) => setFooterContactOverride(e.target.value)}
                      placeholder={branding.footerContact}
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: Multi-Page Official A4 Document Preview */}
        <div className="xl:col-span-7 space-y-6 pb-6">
          {pages.map((pageBlocks, pageIdx) => {
            const isFirstPage = pageIdx === 0;
            const isLastPage = pageIdx === pages.length - 1;

            return (
              <ResponsiveCanvasWrapper
                key={pageIdx}
                baseWidth={A4_WIDTH}
                baseHeight={A4_HEIGHT}
                className="shadow-sm"
              >
                <div
                  className="shadow-sm border border-slate-300 bg-white"
                  style={{ width: A4_WIDTH, height: A4_HEIGHT }}
                >
                  <div
                    ref={(el) => {
                      pageRefs.current[pageIdx] = el;
                    }}
                    className="font-official-doc relative flex flex-col justify-between bg-white text-black"
                    style={{
                      width: A4_WIDTH,
                      height: A4_HEIGHT,
                      padding: '42px 56px 34px 56px',
                    }}
                  >
                    <div>
                      {/* Official Institutional Header */}
                      <div className="max-w-[664px] mx-auto flex items-center justify-center gap-4">
                        <UdomEmblem
                          dataUrl={branding.udomLogoDataUrl}
                          alt="Nembo ya UDOM"
                          size={98}
                        />
                        <div className="text-center flex-1 leading-tight">
                          <p
                            className="font-bold uppercase tracking-wide"
                            style={{ fontSize: '15pt', color: '#000000' }}
                          >
                            CHUO KIKUU CHA DODOMA
                          </p>
                          <p
                            className="font-bold uppercase mt-1"
                            style={{ fontSize: '13pt', color: '#000000' }}
                          >
                            SERIKALI YA WANAFUNZI (UDOSO)
                          </p>
                          <p
                            className="font-bold uppercase mt-1"
                            style={{ fontSize: '11.5pt', color: '#000000' }}
                          >
                            {currentOffice?.name || 'OFISI YA GAVANA CNMS'}
                          </p>
                        </div>
                        <UdosoEmblem
                          dataUrl={branding.udosoLogoDataUrl}
                          alt="Nembo ya UDOSO"
                          size={108}
                        />
                      </div>

                      <div className="mt-2.5 mb-4">
                        <OfficialHeaderBar
                          colors={barColors}
                          heightPx={barHeightPx}
                          widthPct={barWidthPct}
                        />
                      </div>

                      {isFirstPage ? (
                        <>
                          <div
                            className="text-center font-bold uppercase mb-3.5 leading-snug"
                            style={{
                              fontSize: '12.5pt',
                              color: '#1E3A8A',
                              fontFamily: bodyFontFamily,
                            }}
                          >
                            {title}
                          </div>

                          {metaRowsForPreview.length > 0 && (
                            <table
                              className="w-full border-collapse border border-slate-700 mb-4"
                              style={{
                                fontSize: '10.5pt',
                                fontFamily: bodyFontFamily,
                              }}
                            >
                              <tbody>
                                {metaRowsForPreview.map((row) => (
                                  <tr key={row.label} className="align-top">
                                    <th className="w-[31%] border border-slate-700 bg-slate-100 px-2.5 py-1 text-left font-bold">
                                      {row.label}
                                    </th>
                                    <td className="w-[69%] border border-slate-700 px-2.5 py-1 text-left">
                                      {row.value}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          )}
                        </>
                      ) : (
                        <div
                          className="flex items-center justify-between gap-4 text-xs mb-3.5 pb-1 border-b"
                          style={{
                            borderColor: barColors[0] || '#3B82F6',
                            color: '#1E3A8A',
                            fontFamily: bodyFontFamily,
                          }}
                        >
                          <span className="font-bold uppercase truncate">{title}</span>
                          <span className="shrink-0 font-semibold">
                            Ukurasa {pageIdx + 1} kati ya {pages.length}
                          </span>
                        </div>
                      )}

                      {/* Body Blocks */}
                      <div
                        className="space-y-3 text-black"
                        style={{
                          fontSize: '11.5pt',
                          lineHeight: bodyLineHeight,
                          fontFamily: bodyFontFamily,
                        }}
                      >
                        {pageBlocks.map((blk) => {
                          const indentPx = blk.indent ? blk.indent * 26 : 0;

                          if (blk.type === 'divider') {
                            return (
                              <hr
                                key={blk.id}
                                className="my-2.5 border-t border-slate-400"
                              />
                            );
                          }

                          if (blk.type === 'table' && blk.tableRows) {
                            return (
                              <table
                                key={blk.id}
                                className="w-full border-collapse border border-slate-700 my-2 text-[10.5pt]"
                              >
                                <tbody>
                                  {blk.tableRows.map((row, rIdx) => {
                                    const isHeader = Boolean(blk.tableHasHeader && rIdx === 0);
                                    return (
                                      <tr key={rIdx} className="align-top">
                                        {row.map((cellSegs, cIdx) =>
                                          isHeader ? (
                                            <th
                                              key={cIdx}
                                              className="border border-slate-700 bg-slate-100 px-2 py-1 text-left font-bold"
                                            >
                                              <RenderSegments segments={cellSegs} />
                                            </th>
                                          ) : (
                                            <td
                                              key={cIdx}
                                              className="border border-slate-700 px-2 py-1 text-left"
                                            >
                                              <RenderSegments segments={cellSegs} />
                                            </td>
                                          ),
                                        )}
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            );
                          }

                          if (blk.type === 'bullet_list') {
                            return (
                              <ul
                                key={blk.id}
                                className="list-disc pl-7 space-y-1"
                                style={{ marginLeft: indentPx || undefined }}
                              >
                                {(blk.items || []).map((it, i) => (
                                  <li key={i}>
                                    <RenderSegments segments={it} />
                                  </li>
                                ))}
                              </ul>
                            );
                          }

                          if (blk.type === 'ordered_list') {
                            return (
                              <ol
                                key={blk.id}
                                className="list-decimal pl-7 space-y-1"
                                style={{ marginLeft: indentPx || undefined }}
                              >
                                {(blk.items || []).map((it, i) => (
                                  <li key={i}>
                                    <RenderSegments segments={it} />
                                  </li>
                                ))}
                              </ol>
                            );
                          }

                          if (blk.type === 'heading1') {
                            return (
                              <h1
                                key={blk.id}
                                className="font-bold pt-1"
                                style={{
                                  fontSize: '13pt',
                                  textAlign: blk.align || 'left',
                                  marginLeft: indentPx || undefined,
                                  fontFamily: bodyFontFamily,
                                }}
                              >
                                <RenderSegments segments={blk.segments} />
                              </h1>
                            );
                          }

                          if (blk.type === 'heading2') {
                            return (
                              <h2
                                key={blk.id}
                                className="font-bold"
                                style={{
                                  fontSize: '12pt',
                                  textAlign: blk.align || 'left',
                                  marginLeft: indentPx || undefined,
                                  fontFamily: bodyFontFamily,
                                }}
                              >
                                <RenderSegments segments={blk.segments} />
                              </h2>
                            );
                          }

                          return (
                            <p
                              key={blk.id}
                              style={{
                                textAlign: blk.align || 'justify',
                                marginLeft: indentPx || undefined,
                              }}
                            >
                              <RenderSegments segments={blk.segments} />
                            </p>
                          );
                        })}
                      </div>

                      {/* Official Sign-Off, Saved Leader Signatures, Office Stamp & Handwritten Pen Date */}
                      {isLastPage && hasSignOffBlock && (
                        <div
                          className="mt-6"
                          style={{ fontSize: '11pt', fontFamily: bodyFontFamily }}
                        >
                          {selectedSignatories.length > 0 && (
                            <p className="font-bold uppercase mb-2.5 text-[10.5pt]">
                              Uthibitisho wa Muhtasari:
                            </p>
                          )}

                          <div
                            className={`relative flex flex-wrap items-end justify-center pt-1 ${
                              selectedSignatories.length > 2 ? 'gap-5' : 'gap-8'
                            }`}
                          >
                            {selectedSignatories.map((sigLeader, sigIdx) => {
                              const sigImg = leaderSignatures[sigLeader.id]?.signatureDataUrl;
                              const showBetweenDual =
                                selectedSignatories.length === 2 &&
                                sigIdx === 0 &&
                                includeStamp &&
                                Boolean(officeAsset?.stampDataUrl) &&
                                (stampPlacement === 'beside_signature' ||
                                  stampPlacement === 'below_name_center' ||
                                  stampPlacement === 'center_above');

                              const sigRoleHeading =
                                selectedSignatories.length === 2
                                  ? sigIdx === 0
                                    ? 'IMEIDHINISHWA NA:'
                                    : 'IMETHIBITISHWA KATIKA KIKAO KINACHOFUATA NA:'
                                  : selectedSignatories.length === 1
                                    ? 'IMEIDHINISHWA NA:'
                                    : '';

                              const sigDisplayName =
                                selectedSignatories.length === 2
                                  ? sigIdx === 0
                                    ? `${sigLeader.fullName} (Katibu)`
                                    : `Jina: ${sigLeader.fullName} (Mwenyekiti)`
                                  : sigLeader.fullName;

                              return (
                                <React.Fragment key={sigLeader.id}>
                                  <div className="relative text-center w-[218px]">
                                    {sigRoleHeading && (
                                      <p className="text-[8.5pt] font-bold uppercase tracking-wide leading-tight text-slate-800 mb-0.5 relative z-10">
                                        {sigRoleHeading}
                                      </p>
                                    )}
                                    <p className="font-bold leading-snug text-black relative z-10 mb-1 text-[10pt]">
                                      {sigDisplayName}
                                    </p>

                                    <div
                                      className="relative flex flex-col items-center justify-end mx-auto"
                                      style={{ minHeight: Math.max(52, signatureSizePx + 14) }}
                                    >
                                      {sigImg && (
                                        <img
                                          src={sigImg}
                                          alt={`Sahihi ya ${sigLeader.fullName}`}
                                          referrerPolicy="no-referrer"
                                          className="object-contain mix-blend-multiply relative z-10 pointer-events-none select-none"
                                          style={{
                                            height: `${signatureSizePx}px`,
                                            width: 'auto',
                                            maxWidth: `${Math.min(200, Math.round(signatureSizePx * 3.8))}px`,
                                            transform: `rotate(${signatureRotation}deg)`,
                                            marginBottom: '-2px',
                                          }}
                                        />
                                      )}
                                      <div className="w-full flex items-center justify-center gap-1.5 text-[9.5pt]">
                                        <span className="font-bold shrink-0">Saini:</span>
                                        <div className="flex-1 max-w-[146px] border-b border-black/80" />
                                      </div>

                                      {stampPlacement === 'below_name_center' &&
                                        selectedSignatories.length === 1 &&
                                        includeStamp &&
                                        officeAsset?.stampDataUrl && (
                                          <div
                                            className="pointer-events-none select-none absolute z-20"
                                            style={{
                                              width: stampSizePx,
                                              right: -Math.round(stampSizePx * 0.55),
                                              top: '50%',
                                              transform: `translate(${stampOffsetX}px, calc(-50% + ${stampOffsetY}px)) rotate(${stampRotation}deg)`,
                                            }}
                                          >
                                            <div className="relative w-full">
                                              <img
                                                src={officeAsset.stampDataUrl}
                                                alt="Muhuri wa Ofisi"
                                                referrerPolicy="no-referrer"
                                                className="w-full h-auto block object-contain mix-blend-multiply opacity-[0.9]"
                                              />
                                              {handwrittenStampDateUrl && (
                                                <img
                                                  src={handwrittenStampDateUrl}
                                                  alt={stampDateText}
                                                  className="pointer-events-none select-none mix-blend-multiply absolute"
                                                  style={{
                                                    left: '29.5%',
                                                    bottom: '9.5%',
                                                    height: '12.5%',
                                                    width: 'auto',
                                                    maxWidth: '61%',
                                                    objectFit: 'contain',
                                                    transform: 'rotate(-0.8deg)',
                                                  }}
                                                />
                                              )}
                                            </div>
                                          </div>
                                        )}
                                    </div>

                                    <p className="font-bold leading-snug text-black relative z-10 mt-1">
                                      {sigLeader.title}
                                    </p>
                                    <p className="font-bold leading-snug text-black relative z-10 text-[10pt]">
                                      UDOSO CNMS {branding.academicYear}
                                    </p>

                                    <div className="mt-1 flex items-center justify-center gap-1.5 text-[10pt]">
                                      <span className="font-bold">Tarehe:</span>
                                      {handwrittenSignDateUrl ? (
                                        <span className="inline-flex items-end border-b border-black/60 pb-0.5 px-1 min-w-[90px] justify-center">
                                          <img
                                            src={handwrittenSignDateUrl}
                                            alt={signOffDateText}
                                            className="h-[18px] w-auto object-contain mix-blend-multiply"
                                            style={{ transform: 'rotate(-1deg)' }}
                                          />
                                        </span>
                                      ) : (
                                        <span className="border-b border-black/60 min-w-[96px] inline-block text-center">
                                          {signOffDateText || ''}
                                        </span>
                                      )}
                                    </div>
                                  </div>

                                  {showBetweenDual && officeAsset?.stampDataUrl && (
                                    <div
                                      className="pointer-events-none select-none shrink-0 self-center z-20"
                                      style={{
                                        width: stampSizePx,
                                        transform: `translate(${stampOffsetX}px, ${stampOffsetY}px) rotate(${stampRotation}deg)`,
                                      }}
                                    >
                                      <div className="relative w-full">
                                        <img
                                          src={officeAsset.stampDataUrl}
                                          alt="Muhuri wa Ofisi"
                                          referrerPolicy="no-referrer"
                                          className="w-full h-auto block object-contain mix-blend-multiply opacity-[0.92]"
                                        />
                                        {handwrittenStampDateUrl && (
                                          <img
                                            src={handwrittenStampDateUrl}
                                            alt={stampDateText}
                                            className="pointer-events-none select-none mix-blend-multiply absolute"
                                            style={{
                                              left: '29.5%',
                                              bottom: '9.5%',
                                              height: '12.5%',
                                              width: 'auto',
                                              maxWidth: '61%',
                                              objectFit: 'contain',
                                              transform: 'rotate(-0.8deg)',
                                            }}
                                          />
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </React.Fragment>
                              );
                            })}

                            {includeStamp &&
                              officeAsset?.stampDataUrl &&
                              (selectedSignatories.length === 0 ||
                                (selectedSignatories.length === 1 &&
                                  stampPlacement !== 'below_name_center' &&
                                  stampPlacement !== 'right_margin') ||
                                (selectedSignatories.length === 2 &&
                                  (stampPlacement === 'beside_right' ||
                                    stampPlacement === 'overlap_right')) ||
                                (selectedSignatories.length > 2 &&
                                  stampPlacement !== 'right_margin')) && (
                                <div
                                  className="pointer-events-none select-none shrink-0 self-center z-20"
                                  style={{
                                    width: stampSizePx,
                                    transform: `translate(${stampOffsetX}px, ${stampOffsetY}px) rotate(${stampRotation}deg)`,
                                  }}
                                >
                                  <div className="relative w-full">
                                    <img
                                      src={officeAsset.stampDataUrl}
                                      alt="Muhuri wa Ofisi"
                                      referrerPolicy="no-referrer"
                                      className="w-full h-auto block object-contain mix-blend-multiply opacity-[0.92]"
                                    />
                                    {handwrittenStampDateUrl && (
                                      <img
                                        src={handwrittenStampDateUrl}
                                        alt={stampDateText}
                                        className="pointer-events-none select-none mix-blend-multiply absolute"
                                        style={{
                                          left: '29.5%',
                                          bottom: '9.5%',
                                          height: '12.5%',
                                          width: 'auto',
                                          maxWidth: '61%',
                                          objectFit: 'contain',
                                          transform: 'rotate(-0.8deg)',
                                        }}
                                      />
                                    )}
                                  </div>
                                </div>
                              )}

                            {includeStamp &&
                              officeAsset?.stampDataUrl &&
                              selectedSignatories.length > 0 &&
                              stampPlacement === 'right_margin' && (
                                <div
                                  className="pointer-events-none select-none absolute right-0 top-1/2 z-20"
                                  style={{
                                    width: stampSizePx,
                                    transform: `translate(${stampOffsetX}px, calc(-50% + ${stampOffsetY}px)) rotate(${stampRotation}deg)`,
                                  }}
                                >
                                  <div className="relative w-full">
                                    <img
                                      src={officeAsset.stampDataUrl}
                                      alt="Muhuri wa Ofisi"
                                      referrerPolicy="no-referrer"
                                      className="w-full h-auto block object-contain mix-blend-multiply opacity-[0.92]"
                                    />
                                    {handwrittenStampDateUrl && (
                                      <img
                                        src={handwrittenStampDateUrl}
                                        alt={stampDateText}
                                        className="pointer-events-none select-none mix-blend-multiply absolute"
                                        style={{
                                          left: '29.5%',
                                          bottom: '9.5%',
                                          height: '12.5%',
                                          width: 'auto',
                                          maxWidth: '61%',
                                          objectFit: 'contain',
                                          transform: 'rotate(-0.8deg)',
                                        }}
                                      />
                                    )}
                                  </div>
                                </div>
                              )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Official Bottom Footer Matching Reference (Top black border + 3 serif lines w/ underlined blue email + right QR) */}
                    <div className="pt-2.5 mt-3">
                      <div
                        className="w-full mb-2"
                        style={{ height: '2px', backgroundColor: '#000000' }}
                      />
                      <div className="flex items-center justify-between gap-4">
                        <div
                          className="flex-1 text-center leading-snug"
                          style={{
                            fontSize: '9.5pt',
                            color: '#0F172A',
                            fontFamily: 'Times New Roman, serif',
                          }}
                        >
                          <p>{footerLine1}</p>
                          <p>{footerLine2}</p>
                          <p>{renderFooterContactText(footerContact)}</p>
                        </div>
                        {includeQr && resolvedFooterQr && (
                          <img
                            src={resolvedFooterQr}
                            alt={`QR Mawasiliano ya ${currentOffice?.shortName || 'UDOSO CNMS'}`}
                            referrerPolicy="no-referrer"
                            className="w-[62px] h-[62px] object-contain shrink-0"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </ResponsiveCanvasWrapper>
            );
          })}
        </div>
      </div>

      {/* Markdown Importer Modal */}
      {showMarkdownModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <ClipboardPaste className="w-4 h-4 text-blue-900" />
                Ingiza / Bandika Nakala Kamili ya Muhtasari (Markdown)
              </div>
              <button
                type="button"
                onClick={() => setShowMarkdownModal(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <p className="text-xs text-slate-600 leading-relaxed">
                Bandika maandishi ya muhtasari yenye alama za <code className="font-mono"># Kichwa</code>, <code className="font-mono">**Tarehe:**</code>, <code className="font-mono">## 1.0. ...</code>, majedwali ya <code className="font-mono">| Na. | Jina |</code>, na orodha — mfumo utajenga ukurasa wa A4 na Word (.docx) moja kwa moja.
              </p>

              <textarea
                rows={12}
                value={markdownDraftText}
                onChange={(e) => setMarkdownDraftText(e.target.value)}
                placeholder={'# MUHTASARI WA KIKAO...\n**Tarehe:** 15 Oktoba 2026\n...\n## 1.0. MAHUDHURIO\n| Na. | Jina | Cheo |\n|---|---|---|'}
                className="w-full p-3 text-xs font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />

              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={importMetadataToo}
                  onChange={(e) => setImportMetadataToo(e.target.checked)}
                />
                Jaza pia Kichwa na Taarifa za Juu (Tarehe, Muda, Mwenyekiti, Washiriki) kutoka kwenye nakala hii
              </label>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMarkdownModal(false)}
                  className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                >
                  Ghairi
                </button>
                <button
                  type="button"
                  disabled={!markdownDraftText.trim()}
                  onClick={handleApplyMarkdownImport}
                  className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
                >
                  Ingiza Kwenye Muhtasari
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Draw Signature Modal */}
      {drawingLeaderId && (
        <SignaturePadModal
          leaderName={leaders.find((l) => l.id === drawingLeaderId)?.fullName || 'Kiongozi'}
          leaderTitle={leaders.find((l) => l.id === drawingLeaderId)?.title || ''}
          onClose={() => setDrawingLeaderId(null)}
          onSave={(pngDataUrl) => handleSaveDrawnSignature(drawingLeaderId, pngDataUrl)}
        />
      )}

      {/* Admin Password Guarded Delete Modal */}
      <AdminPasswordModal
        open={Boolean(deleteTarget)}
        title="Thibitisha Kufuta Muhtasari"
        description="Ufutaji wa muhtasari huu unalindwa na nywila ya Admin ili kuzuia kufutwa kimakosa."
        itemCountLabel={deleteTarget ? `Muhtasari: ${deleteTarget.title}` : undefined}
        onClose={() => setDeleteTarget(null)}
        onVerified={handleConfirmDeleteMinute}
      />
    </div>
  );
};
