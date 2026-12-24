import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  Calendar,
  ChevronDown,
  ChevronUp,
  Download,
  Eraser,
  FileArchive,
  FileDown,
  FileText,
  Highlighter,
  Indent,
  Italic,
  List,
  ListOrdered,
  Lock,
  Minus,
  Outdent,
  Palette,
  PenTool,
  Redo2,
  RemoveFormatting,
  Save,
  Send,
  SlidersHorizontal,
  Stamp,
  Strikethrough,
  Subscript,
  Superscript,
  Table2,
  Trash2,
  Type,
  Underline,
  Undo2,
  Upload,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import JSZip from 'jszip';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  DEFAULT_HEADER_BAR_COLORS,
  HEADER_BAR_PRESETS,
  OFFICE_ANNOUNCEMENT_THEMES,
  OFFICIAL_HEADER_BAR_SEGMENTS,
} from '../data/cnmsConstants';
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
import { computeAllowedEmails } from '../lib/accessHelpers';
import { exportOfficialDocToDocx } from '../lib/announcementDocxExport';
import {
  seedRecommendationLetterForAdmin,
  seedRegistrationNoticeForAdmin,
  seedWatumishiMeetingNoticeForAdmin,
} from '../lib/announcementSeeder';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  captureElementToCompressedJpeg,
  captureElementToPng,
  processInkAssetToTransparentPng,
  type InkStyle,
} from '../lib/imageUtils';
import {
  buildHandwrittenDateSvgDataUrl,
  displayDateToIsoDate,
  isoDateToDisplayDate,
  officeStampHasDateLine,
  type StampDateInkColor,
} from '../lib/handwrittenDate';
import { buildGavanaContactsQrText, generateQrDataUrl } from '../lib/qrContacts';
import {
  blocksToPlainText,
  blocksToSafeHtml,
  deserializeBlocksFromFirestore,
  paginateBlocks,
  parseRichHtmlToBlocks,
  sanitizePastedHtml,
  serializeBlocksForFirestore,
} from '../lib/richDocUtils';
import type {
  OfficeId,
  OfficialAnnouncementDoc,
  OfficialAnnouncementTheme,
  RichDocBlock,
  RichTextSegment,
  StampPlacement,
} from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';
import { SignaturePadModal } from './SignaturePadModal';

const A4_WIDTH = 794;
const A4_HEIGHT = 1123;

const DEFAULT_HTML_BODY = `<p>Ofisi husika inawatangazia wanafunzi wote wa Ndaki ya Sayansi Asilia na Hisabati (CNMS) kuwa kutakuwa na kikao muhimu kwa ajili ya kujadili masuala yanayohusu ustawi na taaluma.</p><p><b>Tarehe na Mahali</b></p><ul><li><b>Tarehe:</b> Ijumaa, 04/12/2026</li><li><b>Mahali:</b> Ukumbi wa Chimwaga / CNMS</li><li><b>Muda:</b> Kuanzia saa 10:00 jioni kamili.</li></ul><p><b>WITO MAALUMU.</b> Kila mwanafunzi anahimizwa kushiriki kikamilifu bila kukosa ili kupata taarifa sahihi na za kuaminika.</p>`;

const FONT_FAMILIES = [
  { label: 'Times New Roman', value: 'Times New Roman' },
  { label: 'Georgia', value: 'Georgia' },
  { label: 'Calibri', value: 'Calibri' },
  { label: 'Arial', value: 'Arial' },
  { label: 'Verdana', value: 'Verdana' },
];

const FONT_SIZES_PT = [10, 11, 12, 13, 14, 16, 18, 20, 24];

interface OfficeStampPrefs {
  stampPlacement: StampPlacement;
  stampRotation: number;
  stampSizePx: number;
  signatureRotation: number;
  signatureSizePx: number;
  stampOffsetX: number;
  stampOffsetY: number;
  stampDateEnabled: boolean;
  stampDateColor: StampDateInkColor;
}

function getDefaultOfficeStampPrefs(officeId: string): OfficeStampPrefs {
  const isGavana = officeId === 'ofisi_ya_gavana';
  return {
    stampPlacement: 'beside_signature',
    stampRotation: 0,
    stampSizePx: isGavana ? 165 : 196,
    signatureRotation: 0,
    signatureSizePx: 42,
    stampOffsetX: 0,
    stampOffsetY: 0,
    stampDateEnabled: !isGavana,
    stampDateColor: 'blue',
  };
}

function readOfficeStampPrefs(officeId: string): OfficeStampPrefs {
  const defaults = getDefaultOfficeStampPrefs(officeId);
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(`udoso_office_stamp_prefs_v2_${officeId}`);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<OfficeStampPrefs>;
    const isGavana = officeId === 'ofisi_ya_gavana';
    return {
      stampPlacement: parsed.stampPlacement || defaults.stampPlacement,
      stampRotation: typeof parsed.stampRotation === 'number' ? parsed.stampRotation : defaults.stampRotation,
      stampSizePx: typeof parsed.stampSizePx === 'number' ? parsed.stampSizePx : defaults.stampSizePx,
      signatureRotation: typeof parsed.signatureRotation === 'number' ? parsed.signatureRotation : defaults.signatureRotation,
      signatureSizePx: typeof parsed.signatureSizePx === 'number' ? parsed.signatureSizePx : defaults.signatureSizePx,
      stampOffsetX: typeof parsed.stampOffsetX === 'number' ? parsed.stampOffsetX : defaults.stampOffsetX,
      stampOffsetY: typeof parsed.stampOffsetY === 'number' ? parsed.stampOffsetY : defaults.stampOffsetY,
      stampDateEnabled: isGavana
        ? false
        : typeof parsed.stampDateEnabled === 'boolean'
          ? parsed.stampDateEnabled
          : true,
      stampDateColor: parsed.stampDateColor === 'black' ? 'black' : 'blue',
    };
  } catch {
    return defaults;
  }
}

const RenderSegments: React.FC<{ segments?: RichTextSegment[] }> = ({ segments = [] }) => (
  <>
    {segments.map((seg, idx) => {
      const parts = (seg.text || '').split('\n');
      let node: React.ReactNode = parts.map((part, pIdx) => (
        <React.Fragment key={pIdx}>
          {pIdx > 0 && <br />}
          {part}
        </React.Fragment>
      ));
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

export interface StudioPrefillDraft {
  title: string;
  htmlBody?: string;
  blocks?: RichDocBlock[];
  customQrDataUrl?: string;
  customQrCaption?: string;
  dateText?: string;
  officeId?: OfficeId;
  signatoryLeaderIds?: string[];
  includeStamp?: boolean;
  includeQr?: boolean;
  adminOnlyPrivate?: boolean;
  feedbackMessage?: string;
}

export interface OfficialAnnouncementStudioProps {
  prefillDraft?: StudioPrefillDraft | null;
  onConsumePrefill?: () => void;
  autoOpenDocId?: string | null;
  onConsumeAutoOpenDoc?: () => void;
}

export const OfficialAnnouncementStudio: React.FC<OfficialAnnouncementStudioProps> = ({
  prefillDraft,
  onConsumePrefill,
  autoOpenDocId,
  onConsumeAutoOpenDoc,
}) => {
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

  const officeThemes: OfficialAnnouncementTheme[] = useMemo(
    () => OFFICE_ANNOUNCEMENT_THEMES[effectiveOfficeId] || OFFICE_ANNOUNCEMENT_THEMES.ofisi_ya_gavana,
    [effectiveOfficeId],
  );

  const officeLeaders = useMemo(
    () => leaders.filter((l) => l.officeId === effectiveOfficeId),
    [leaders, effectiveOfficeId],
  );

  const [selectedThemeId, setSelectedThemeId] = useState(officeThemes[0].id);
  const [dateText, setDateText] = useState(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  });
  const [title, setTitle] = useState('TAARIFA KWA UMMA');
  const [blocks, setBlocks] = useState<RichDocBlock[]>(() =>
    parseRichHtmlToBlocks(DEFAULT_HTML_BODY),
  );
  const [bodyFontFamily, setBodyFontFamily] = useState('Times New Roman');
  const [bodyLineHeight, setBodyLineHeight] = useState<number>(1.55);
  const [selectedFontSizePt, setSelectedFontSizePt] = useState<number>(12);
  const [textColor, setTextColor] = useState('#000000');
  const [highlightColor, setHighlightColor] = useState('#FEF08A');
  const [showTableMenu, setShowTableMenu] = useState(false);
  const [tableRowsCount, setTableRowsCount] = useState(3);
  const [tableColsCount, setTableColsCount] = useState(3);
  const [tableHeaderRow, setTableHeaderRow] = useState(true);
  const [cursorInTable, setCursorInTable] = useState(false);

  // Editable Header Bar State (defaults to BrandingConfig)
  const [showBarEditor, setShowBarEditor] = useState(false);
  const [barColors, setBarColors] = useState<string[]>(
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : [...DEFAULT_HEADER_BAR_COLORS],
  );
  const [barHeightPx, setBarHeightPx] = useState<number>(branding.headerBarHeightPx ?? 3);
  const [barWidthPct, setBarWidthPct] = useState<number>(branding.headerBarWidthPct ?? 92);

  const [signatoryIds, setSignatoryIds] = useState<string[]>([]);
  const [includeStamp, setIncludeStamp] = useState(true);
  const [includeQr, setIncludeQr] = useState(true);
  const initialStampPrefs = readOfficeStampPrefs(effectiveOfficeId);
  const [stampPlacement, setStampPlacement] = useState<StampPlacement>(
    initialStampPrefs.stampPlacement,
  );
  const [stampRotation, setStampRotation] = useState<number>(initialStampPrefs.stampRotation);
  const [stampSizePx, setStampSizePx] = useState<number>(initialStampPrefs.stampSizePx);
  const [signatureRotation, setSignatureRotation] = useState<number>(
    initialStampPrefs.signatureRotation,
  );
  const [signatureSizePx, setSignatureSizePx] = useState<number>(
    initialStampPrefs.signatureSizePx,
  );
  const [stampOffsetX, setStampOffsetX] = useState<number>(initialStampPrefs.stampOffsetX);
  const [stampOffsetY, setStampOffsetY] = useState<number>(initialStampPrefs.stampOffsetY);
  const [stampDateEnabled, setStampDateEnabled] = useState<boolean>(
    initialStampPrefs.stampDateEnabled,
  );
  const [stampDateText, setStampDateText] = useState<string>(() => {
    const now = new Date();
    const dd = String(now.getDate()).padStart(2, '0');
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const yyyy = now.getFullYear();
    return `${dd}/${mm}/${yyyy}`;
  });
  const [stampDateColor, setStampDateColor] = useState<StampDateInkColor>(
    initialStampPrefs.stampDateColor,
  );
  const [stampCleanLevel, setStampCleanLevel] = useState<number>(58);
  const [signatureInkStyle, setSignatureInkStyle] = useState<InkStyle>('original');
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);
  const [drawingLeaderId, setDrawingLeaderId] = useState<string | null>(null);
  const [savedDocs, setSavedDocs] = useState<OfficialAnnouncementDoc[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  const [adminOnlyPrivate, setAdminOnlyPrivate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [fallbackGavanaQr, setFallbackGavanaQr] = useState<string>('');
  const [customQrDataUrl, setCustomQrDataUrl] = useState<string>('');
  const [customQrCaption, setCustomQrCaption] = useState<string>('');

  const editorRef = useRef<HTMLDivElement | null>(null);
  const savedRangeRef = useRef<Range | null>(null);
  const pageRefs = useRef<(HTMLDivElement | null)[]>([]);
  const prefillSignatoryRef = useRef<{ officeId: OfficeId; ids: string[] } | null>(null);

  useEffect(() => {
    setSelectedThemeId(officeThemes[0].id);
  }, [officeThemes]);

  useEffect(() => {
    if (!activeDocId) {
      if (branding.headerBarColors && branding.headerBarColors.length === 5) {
        setBarColors(branding.headerBarColors);
      }
      if (typeof branding.headerBarHeightPx === 'number') {
        setBarHeightPx(branding.headerBarHeightPx);
      }
      if (typeof branding.headerBarWidthPct === 'number') {
        setBarWidthPct(branding.headerBarWidthPct);
      }
    }
  }, [branding, activeDocId]);

  useEffect(() => {
    setActiveDocId(null);
    const prefs = readOfficeStampPrefs(effectiveOfficeId);
    setStampPlacement(prefs.stampPlacement);
    setStampRotation(prefs.stampRotation);
    setStampSizePx(prefs.stampSizePx);
    setSignatureRotation(prefs.signatureRotation);
    setSignatureSizePx(prefs.signatureSizePx);
    setStampOffsetX(prefs.stampOffsetX);
    setStampOffsetY(prefs.stampOffsetY);
    setStampDateEnabled(
      officeStampHasDateLine(effectiveOfficeId) ? prefs.stampDateEnabled : false,
    );
    setStampDateColor(prefs.stampDateColor);
  }, [effectiveOfficeId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const prefs: OfficeStampPrefs = {
        stampPlacement,
        stampRotation,
        stampSizePx,
        signatureRotation,
        signatureSizePx,
        stampOffsetX,
        stampOffsetY,
        stampDateEnabled: officeStampHasDateLine(effectiveOfficeId) ? stampDateEnabled : false,
        stampDateColor,
      };
      window.localStorage.setItem(
        `udoso_office_stamp_prefs_v2_${effectiveOfficeId}`,
        JSON.stringify(prefs),
      );
    } catch {
      // ignore localStorage quota errors
    }
  }, [
    effectiveOfficeId,
    stampPlacement,
    stampRotation,
    stampSizePx,
    signatureRotation,
    signatureSizePx,
    stampOffsetX,
    stampOffsetY,
    stampDateEnabled,
    stampDateColor,
  ]);

  useEffect(() => {
    if (activeDocId || officeLeaders.length === 0) return;
    if (
      prefillSignatoryRef.current &&
      prefillSignatoryRef.current.officeId === effectiveOfficeId
    ) {
      setSignatoryIds(prefillSignatoryRef.current.ids);
      return;
    }
    if (
      prefillSignatoryRef.current &&
      prefillSignatoryRef.current.officeId !== effectiveOfficeId
    ) {
      prefillSignatoryRef.current = null;
    }
    setSignatoryIds([officeLeaders[0].id]);
  }, [effectiveOfficeId, officeLeaders, activeDocId]);

  useEffect(() => {
    if (editorRef.current && !editorRef.current.innerHTML.trim()) {
      editorRef.current.innerHTML = DEFAULT_HTML_BODY;
    }
  }, []);

  useEffect(() => {
    if (!prefillDraft) return;
    setActiveDocId(null);
    setTitle(prefillDraft.title);

    if (prefillDraft.dateText) {
      setDateText(prefillDraft.dateText);
      setStampDateText(prefillDraft.dateText);
    }

    if (prefillDraft.blocks && prefillDraft.blocks.length > 0) {
      setBlocks(prefillDraft.blocks);
      if (editorRef.current) {
        editorRef.current.innerHTML = blocksToSafeHtml(prefillDraft.blocks);
      }
    } else if (prefillDraft.htmlBody) {
      setBlocks(parseRichHtmlToBlocks(prefillDraft.htmlBody));
      if (editorRef.current) {
        editorRef.current.innerHTML = prefillDraft.htmlBody;
      }
    }

    if (prefillDraft.signatoryLeaderIds && prefillDraft.signatoryLeaderIds.length > 0) {
      prefillSignatoryRef.current = {
        officeId: prefillDraft.officeId || effectiveOfficeId,
        ids: prefillDraft.signatoryLeaderIds,
      };
      setSignatoryIds(prefillDraft.signatoryLeaderIds);
    } else {
      prefillSignatoryRef.current = null;
    }

    if (typeof prefillDraft.includeStamp === 'boolean') {
      setIncludeStamp(prefillDraft.includeStamp);
    }
    if (typeof prefillDraft.adminOnlyPrivate === 'boolean') {
      setAdminOnlyPrivate(prefillDraft.adminOnlyPrivate);
    }

    setCustomQrDataUrl(prefillDraft.customQrDataUrl || '');
    setCustomQrCaption(prefillDraft.customQrCaption || '');
    setIncludeQr(
      typeof prefillDraft.includeQr === 'boolean' ? prefillDraft.includeQr : true,
    );
    setFeedback(
      prefillDraft.feedbackMessage ||
        'Taarifa na QR Code ya Kikao zimeingizwa kwenye Studio! Hariri ukipenda, kisha hifadhi au tuma kwa Viongozi / CRs.',
    );
    onConsumePrefill?.();
  }, [prefillDraft, effectiveOfficeId, onConsumePrefill]);

  useEffect(() => {
    let cancelled = false;
    const text = buildGavanaContactsQrText(leaders, {}, branding.academicYear);
    void generateQrDataUrl(text).then((url) => {
      if (!cancelled) setFallbackGavanaQr(url);
    });
    return () => {
      cancelled = true;
    };
  }, [leaders, branding.academicYear]);

  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'officialAnnouncements');
    const q = isAdmin
      ? query(colRef, orderBy('updatedAt', 'desc'), limit(40))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
          limit(40),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const docs = snap.docs
          .map((d) => {
            const raw = d.data() as OfficialAnnouncementDoc;
            return {
              ...raw,
              blocks: deserializeBlocksFromFirestore(raw.blocks),
            };
          })
          .filter(
            (d) =>
              d.officeId === effectiveOfficeId ||
              (isAdmin &&
                (d.id === RECOMMENDATION_LETTER_ID ||
                  d.id === REGISTRATION_NOTICE_ID ||
                  d.id === WATUMISHI_MEETING_NOTICE_ID)),
          )
          .sort((a, b) => (b.dateText || '').localeCompare(a.dateText || ''));
        setSavedDocs(docs);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'officialAnnouncements'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, effectiveOfficeId]);

  useEffect(() => {
    if (!isAdmin || !firebaseUser || !userAccount?.emailLower) return;
    void seedRecommendationLetterForAdmin({
      adminUid: firebaseUser.uid,
      adminEmail: userAccount.emailLower,
    }).then((res) => {
      if (!res.ok && res.error) {
        setFeedback(
          `Tahadhari: Barua ya mapendekezo imefunguliwa kwa muda lakini haijahifadhiwa mtandaoni (${res.error}). Bonyeza "Hifadhi Rasimu" kujaribu tena.`,
        );
      }
    });
    void seedRegistrationNoticeForAdmin({
      adminUid: firebaseUser.uid,
      adminEmail: userAccount.emailLower,
    });
    void seedWatumishiMeetingNoticeForAdmin({
      adminUid: firebaseUser.uid,
      adminEmail: userAccount.emailLower,
    });
  }, [isAdmin, firebaseUser, userAccount?.emailLower]);

  const activeTheme =
    officeThemes.find((t) => t.id === selectedThemeId) || officeThemes[0];
  const isGavanaAdminDoc =
    activeDocId === RECOMMENDATION_LETTER_ID ||
    activeDocId === REGISTRATION_NOTICE_ID ||
    activeDocId === WATUMISHI_MEETING_NOTICE_ID;
  const isMonoBlackDoc =
    activeDocId === REGISTRATION_NOTICE_ID ||
    activeDocId === WATUMISHI_MEETING_NOTICE_ID;
  const officeAsset = isGavanaAdminDoc
    ? officeAssets['ofisi_ya_gavana'] || officeAssets[effectiveOfficeId]
    : officeAssets[effectiveOfficeId];
  const hasDateLineOnStamp = isGavanaAdminDoc
    ? false
    : officeStampHasDateLine(effectiveOfficeId);
  const handwrittenStampDateUrl = useMemo(() => {
    if (!hasDateLineOnStamp || !stampDateEnabled || !stampDateText.trim()) return '';
    return buildHandwrittenDateSvgDataUrl(stampDateText, stampDateColor);
  }, [hasDateLineOnStamp, stampDateEnabled, stampDateText, stampDateColor]);
  const resolvedFooterQr =
    customQrDataUrl ||
    officeAsset?.qrBarcodeDataUrl ||
    officeAssets['ofisi_ya_gavana']?.qrBarcodeDataUrl ||
    fallbackGavanaQr;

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
    if (sel && savedRangeRef.current && editorRef.current?.contains(savedRangeRef.current.startContainer)) {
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
    const rows = Math.max(1, Math.min(10, tableRowsCount));
    const cols = Math.max(1, Math.min(7, tableColsCount));
    let html =
      '<table style="width:100%;border-collapse:collapse;margin:10px 0;"><tbody>';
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

  const toggleSignatory = (leaderId: string) => {
    setSignatoryIds((prev) =>
      prev.includes(leaderId)
        ? prev.filter((id) => id !== leaderId)
        : prev.length < 3
          ? [...prev, leaderId]
          : [prev[1], prev[2], leaderId],
    );
  };

  const pages = useMemo(
    () =>
      activeDocId === WATUMISHI_MEETING_NOTICE_ID
        ? [blocks]
        : paginateBlocks(blocks, signatoryIds.length > 0, bodyLineHeight),
    [activeDocId, blocks, signatoryIds.length, bodyLineHeight],
  );

  const handleSaveAnnouncement = async (alsoShareToDirectives = false) => {
    if (!firebaseUser || !userAccount || !currentOffice) return;
    if (alsoShareToDirectives && adminOnlyPrivate) {
      setFeedback(
        'Barua hii imewekwa kama SIRI ya Katibu Mkuu Mtendaji pekee. Ondoa tiki ya "Hifadhi Siri" kwanza kama unataka kuituma kwa viongozi wote.',
      );
      return;
    }
    setSaving(true);
    setFeedback(null);
    const id = activeDocId || `ann_${Date.now()}`;
    const allowedEmails =
      adminOnlyPrivate && isAdmin
        ? [BOOTSTRAP_ADMIN_EMAIL]
        : computeAllowedEmails({
            scope: 'office',
            targetOfficeId: effectiveOfficeId,
            targetLeaderId: '',
            creatorEmail: userAccount.emailLower,
            emailBindings,
          });

    const existingSavedDoc = activeDocId
      ? savedDocs.find((d) => d.id === activeDocId)
      : undefined;
    const isPrivateOfficeDoc =
      id === RECOMMENDATION_LETTER_ID ||
      id === REGISTRATION_NOTICE_ID ||
      id === WATUMISHI_MEETING_NOTICE_ID;
    const targetOfficeId = isPrivateOfficeDoc ? 'ofisi_ya_gavana' : effectiveOfficeId;
    const targetOfficeName = isPrivateOfficeDoc
      ? 'OFISI YA GAVANA CNMS'
      : currentOffice.name;

    const payload = {
      id,
      officeId: targetOfficeId,
      officeName: targetOfficeName,
      themeId: activeTheme.id,
      dateText: dateText.trim() || '04/12/2026',
      title: title.trim() || 'TAARIFA KWA UMMA',
      blocks: serializeBlocksForFirestore(blocks.slice(0, 120)),
      bodyFontFamily,
      bodyLineHeight,
      headerBarColors:
        barColors.length === 5 ? barColors : [...DEFAULT_HEADER_BAR_COLORS],
      headerBarHeightPx: Math.max(1, Math.min(12, Math.round(barHeightPx || 3))),
      headerBarWidthPct: Math.max(40, Math.min(100, Math.round(barWidthPct || 92))),
      signatoryLeaderIds: signatoryIds,
      includeStamp,
      includeQr,
      stampPlacement,
      stampRotation: Math.round(stampRotation),
      stampSizePx: Math.round(stampSizePx),
      signatureRotation: Math.round(signatureRotation),
      signatureSizePx: Math.round(signatureSizePx),
      stampOffsetX: Math.round(stampOffsetX),
      stampOffsetY: Math.round(stampOffsetY),
      stampDateEnabled: hasDateLineOnStamp ? stampDateEnabled : false,
      stampDateText: hasDateLineOnStamp ? stampDateText.trim().slice(0, 32) : '',
      stampDateColor,
      createdByUid: existingSavedDoc?.createdByUid || firebaseUser.uid,
      createdByEmail: existingSavedDoc?.createdByEmail || userAccount.emailLower,
      createdByName: existingSavedDoc?.createdByName || userAccount.fullName,
      allowedEmails,
      ...(existingSavedDoc?.createdAt ? {} : { createdAt: serverTimestamp() }),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'officialAnnouncements', id), payload, { merge: true });
      setActiveDocId(id);

      if (alsoShareToDirectives) {
        const dirId = `dir_${id}`;
        const allAllowed = computeAllowedEmails({
          scope: 'all',
          targetOfficeId: 'all',
          targetLeaderId: '',
          creatorEmail: userAccount.emailLower,
          emailBindings,
        });
        const plainSummary = blocksToPlainText(blocks);

        let capturedPosterUrl = '';
        const firstPageEl = pageRefs.current[0];
        if (firstPageEl) {
          try {
            capturedPosterUrl = await captureElementToCompressedJpeg(firstPageEl, {
              pixelRatio: 1.55,
              quality: 0.78,
            });
            if (capturedPosterUrl.length > 680_000) {
              capturedPosterUrl = await captureElementToCompressedJpeg(firstPageEl, {
                pixelRatio: 1.2,
                quality: 0.65,
              });
            }
            if (capturedPosterUrl.length > 700_000) {
              capturedPosterUrl = '';
            }
          } catch {
            capturedPosterUrl = '';
          }
        }

        await setDoc(doc(db, 'directives', dirId), {
          id: dirId,
          title: `${currentOffice.shortName}: ${title.trim()}`,
          summary: plainSummary,
          scope: 'all',
          targetOfficeId: 'all',
          targetLeaderId: '',
          sourceType: 'official_studio',
          ...(capturedPosterUrl
            ? {
                attachmentName: `${title
                  .trim()
                  .replace(/[^a-zA-Z0-9_\-]+/g, '_')
                  .slice(0, 60)}_UDOSO.jpg`,
                attachmentMime: 'image/jpeg',
                attachmentDataUrl: capturedPosterUrl,
              }
            : {}),
          studioAnnouncementId: id,
          createdByUid: firebaseUser.uid,
          createdByEmail: userAccount.emailLower,
          createdByName: userAccount.fullName,
          createdByOfficeId: effectiveOfficeId,
          allowedEmails: allAllowed,
          waYear1Shared: false,
          waYear2Shared: false,
          waYear3Shared: false,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setFeedback(
          capturedPosterUrl
            ? 'Tangazo rasmi (pamoja na picha ya barua) limehifadhiwa na kutumwa kwenye Matangazo & CRs tayari kwa Group la Viongozi na CRs.'
            : 'Tangazo limehifadhiwa na kutumwa kwenye orodha ya Matangazo ya Viongozi (tayari kwa WhatsApp CRs).',
        );
      } else {
        setFeedback('Tangazo rasmi limehifadhiwa kwenye mfumo.');
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kuhifadhi tangazo.',
      );
    } finally {
      setSaving(false);
    }
  };

  const canEditOfficeStamp = isAdmin || effectiveOfficeId === userAccount?.officeId;
  const canEditLeaderSignature = (leaderId: string) =>
    isAdmin || leaderId === userAccount?.leaderId;

  const handleUploadOfficeStamp = async (
    fileOrUrl: File | string | undefined,
    overrideSensitivity?: number,
  ) => {
    if (!fileOrUrl || !firebaseUser || !canEditOfficeStamp) return;
    setUploadingAsset('stamp');
    setFeedback(null);
    try {
      const cleanPng = await processInkAssetToTransparentPng(fileOrUrl, {
        maxDim: 540,
        maxBytes: 165_000,
        sensitivity: overrideSensitivity ?? stampCleanLevel,
        inkStyle: 'original',
        isStamp: true,
      });
      await setDoc(
        doc(db, 'officeAssets', effectiveOfficeId),
        {
          officeId: effectiveOfficeId,
          stampDataUrl: cleanPng,
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setIncludeStamp(true);
      setFeedback(
        `Muhuri wa ${currentOffice?.shortName} umeondolewa background (transparent) na kuwekwa kwenye tangazo!`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `officeAssets/${effectiveOfficeId}`);
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleClearOfficeStamp = async () => {
    if (!firebaseUser || !canEditOfficeStamp) return;
    setUploadingAsset('stamp');
    try {
      await setDoc(
        doc(db, 'officeAssets', effectiveOfficeId),
        {
          officeId: effectiveOfficeId,
          stampDataUrl: '',
          updatedByUid: firebaseUser.uid,
          updatedAt: serverTimestamp(),
        },
        { merge: true },
      );
      setFeedback(`Muhuri wa ${currentOffice?.shortName} umeondolewa.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `officeAssets/${effectiveOfficeId}`);
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleUploadLeaderSignature = async (
    leaderId: string,
    fileOrUrl: File | string | undefined,
  ) => {
    if (!fileOrUrl || !firebaseUser || !canEditLeaderSignature(leaderId)) return;
    setUploadingAsset(leaderId);
    setFeedback(null);
    try {
      const cleanPng = await processInkAssetToTransparentPng(fileOrUrl, {
        maxDim: 540,
        maxBytes: 155_000,
        sensitivity: 56,
        inkStyle: signatureInkStyle,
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
      setFeedback(
        'Sahihi imetolewa background (transparent) na sasa inaonekana moja kwa moja juu ya mstari wa kusaini.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `leaderAssets/${leaderId}`);
    } finally {
      setUploadingAsset(null);
    }
  };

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
    setFeedback('Sahihi iliyochorwa imehifadhiwa na kuwekwa kwenye tangazo!');
  };

  const loadSavedDoc = (item: OfficialAnnouncementDoc) => {
    setActiveDocId(item.id);
    const isPrivateAdminDoc =
      item.id === RECOMMENDATION_LETTER_ID ||
      item.id === REGISTRATION_NOTICE_ID ||
      item.id === WATUMISHI_MEETING_NOTICE_ID ||
      (Array.isArray(item.allowedEmails) &&
        item.allowedEmails.length === 1 &&
        item.allowedEmails[0] === BOOTSTRAP_ADMIN_EMAIL);
    setAdminOnlyPrivate(isPrivateAdminDoc);
    setSelectedThemeId(item.themeId);
    setDateText(item.dateText);
    setTitle(item.title);
    setBlocks(item.blocks);
    setBodyFontFamily(item.bodyFontFamily || 'Times New Roman');
    setBodyLineHeight(item.bodyLineHeight || 1.55);
    if (item.headerBarColors && item.headerBarColors.length === 5) {
      setBarColors(item.headerBarColors);
    }
    if (typeof item.headerBarHeightPx === 'number') {
      setBarHeightPx(item.headerBarHeightPx);
    }
    if (typeof item.headerBarWidthPct === 'number') {
      setBarWidthPct(item.headerBarWidthPct);
    }
    setSignatoryIds(item.signatoryLeaderIds);
    setIncludeStamp(item.includeStamp);
    setIncludeQr(item.includeQr);
    if (item.stampPlacement) setStampPlacement(item.stampPlacement);
    if (typeof item.stampRotation === 'number') setStampRotation(item.stampRotation);
    if (typeof item.stampSizePx === 'number') setStampSizePx(item.stampSizePx);
    if (typeof item.signatureRotation === 'number') setSignatureRotation(item.signatureRotation);
    if (typeof item.signatureSizePx === 'number') {
      setSignatureSizePx(item.signatureSizePx);
    } else {
      setSignatureSizePx(42);
    }
    if (typeof item.stampOffsetX === 'number') setStampOffsetX(item.stampOffsetX);
    if (typeof item.stampOffsetY === 'number') setStampOffsetY(item.stampOffsetY);
    if (officeStampHasDateLine(item.officeId)) {
      setStampDateEnabled(
        typeof item.stampDateEnabled === 'boolean' ? item.stampDateEnabled : true,
      );
      if (item.stampDateText) setStampDateText(item.stampDateText);
      if (item.stampDateColor === 'black' || item.stampDateColor === 'blue') {
        setStampDateColor(item.stampDateColor);
      }
    } else {
      setStampDateEnabled(false);
    }
    if (editorRef.current) {
      editorRef.current.innerHTML = blocksToSafeHtml(item.blocks);
    }
  };

  const openRecommendationLetter = () => {
    const existing = savedDocs.find((d) => d.id === RECOMMENDATION_LETTER_ID);
    const existingHasOutgoing = existing
      ? JSON.stringify(existing.blocks || []).includes('BATHROMEO W. KANYUNGU')
      : false;
    const fallbackThemeId =
      OFFICE_ANNOUNCEMENT_THEMES.ofisi_ya_gavana?.[0]?.id ||
      INITIAL_RECOMMENDATION_LETTER.themeId;

    const docToLoad: OfficialAnnouncementDoc =
      existing && existingHasOutgoing
        ? existing
        : {
            ...INITIAL_RECOMMENDATION_LETTER,
            themeId: fallbackThemeId,
            createdByUid: existing?.createdByUid || firebaseUser?.uid || '',
            createdByEmail:
              existing?.createdByEmail || userAccount?.emailLower || BOOTSTRAP_ADMIN_EMAIL,
            createdByName: existing?.createdByName || 'Michael Fabian Jibulika',
            allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
          };

    loadSavedDoc(docToLoad);
    setFeedback(
      'Barua ya Mapendekezo (Siri ya Katibu Mkuu Mtendaji) imefunguliwa ikiwa na taarifa za kiongozi anayeondolewa na anayeingia! Unaweza kuihariri na kuipakua kama PDF au Word (.docx).',
    );

    if ((!existing || !existingHasOutgoing) && isAdmin && firebaseUser && userAccount?.emailLower) {
      void seedRecommendationLetterForAdmin({
        adminUid: firebaseUser.uid,
        adminEmail: userAccount.emailLower,
      });
    }
  };

  const openRegistrationNotice = () => {
    const existing = savedDocs.find((d) => d.id === REGISTRATION_NOTICE_ID);
    const existingRaw = existing ? JSON.stringify(existing) : '';
    const isStale =
      !existing ||
      existingRaw.includes('UDOSO/CNMS/KMM/2026') ||
      existingRaw.includes('#991B1B') ||
      existingRaw.includes('#1E3A8A') ||
      !existingRaw.includes('mpaka sasa hivi');

    const docToLoad: OfficialAnnouncementDoc = isStale
      ? {
          ...INITIAL_REGISTRATION_NOTICE,
          themeId: INITIAL_REGISTRATION_NOTICE.themeId,
          createdByUid: existing?.createdByUid || firebaseUser?.uid || '',
          createdByEmail:
            existing?.createdByEmail ||
            userAccount?.emailLower ||
            BOOTSTRAP_ADMIN_EMAIL,
          createdByName: existing?.createdByName || 'Michael Fabian Jibulika',
          allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        }
      : existing;

    loadSavedDoc(docToLoad);
    setFeedback(
      'Tangazo la Usajili (Ukurasa Mmoja — Rangi Nyeusi & Bold) limefunguliwa likiwa na muhuri, sahihi na QR! Unaweza kubadili tarehe au maelezo na kupakua PDF, PNG au Word (.docx).',
    );

    if (isStale && isAdmin && firebaseUser && userAccount?.emailLower) {
      void seedRegistrationNoticeForAdmin({
        adminUid: firebaseUser.uid,
        adminEmail: userAccount.emailLower,
        forceOverwrite: Boolean(existing),
      });
    }
  };

  const openWatumishiMeetingNotice = () => {
    const existing = savedDocs.find((d) => d.id === WATUMISHI_MEETING_NOTICE_ID);
    const existingRaw = existing ? JSON.stringify(existing) : '';
    const isStale =
      !existing ||
      existing.includeQr !== false ||
      !existingRaw.includes('AJENDA KUU ZA KIKAO') ||
      !existingRaw.includes('Jina la Akaunti');

    const docToLoad: OfficialAnnouncementDoc = isStale
      ? {
          ...INITIAL_WATUMISHI_MEETING_NOTICE,
          themeId: INITIAL_WATUMISHI_MEETING_NOTICE.themeId,
          createdByUid: existing?.createdByUid || firebaseUser?.uid || '',
          createdByEmail:
            existing?.createdByEmail ||
            userAccount?.emailLower ||
            BOOTSTRAP_ADMIN_EMAIL,
          createdByName: existing?.createdByName || 'Michael Fabian Jibulika',
          allowedEmails: [BOOTSTRAP_ADMIN_EMAIL],
        }
      : existing;

    loadSavedDoc(docToLoad);
    setIncludeQr(false);
    setCustomQrDataUrl('');
    setCustomQrCaption('');
    setFeedback(
      'Tangazo la Kikao cha Watumishi (Leo 24/12/2026 — Ukurasa Mmoja) limefunguliwa likiwa limepangiliwa vizuri bila QR code, tayari na muhuri na sahihi!',
    );

    if (isStale && isAdmin && firebaseUser && userAccount?.emailLower) {
      void seedWatumishiMeetingNoticeForAdmin({
        adminUid: firebaseUser.uid,
        adminEmail: userAccount.emailLower,
        forceOverwrite: Boolean(existing),
      });
    }
  };

  // Keep the Watumishi notice free of any old payment QR cached in state.
  useEffect(() => {
    if (activeDocId !== WATUMISHI_MEETING_NOTICE_ID) return;
    setCustomQrDataUrl('');
    setCustomQrCaption('');
  }, [activeDocId]);

  useEffect(() => {
    if (!isAdmin) return;
    if (
      autoOpenDocId !== RECOMMENDATION_LETTER_ID &&
      autoOpenDocId !== REGISTRATION_NOTICE_ID &&
      autoOpenDocId !== WATUMISHI_MEETING_NOTICE_ID
    ) {
      return;
    }
    const target = autoOpenDocId;
    const timer = window.setTimeout(() => {
      if (target === RECOMMENDATION_LETTER_ID) {
        openRecommendationLetter();
      } else if (target === WATUMISHI_MEETING_NOTICE_ID) {
        openWatumishiMeetingNotice();
      } else {
        openRegistrationNotice();
      }
      onConsumeAutoOpenDoc?.();
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAdmin, autoOpenDocId, onConsumeAutoOpenDoc]);

  const captureAllPagePngs = async (): Promise<string[]> => {
    const urls: string[] = [];
    for (let i = 0; i < pages.length; i += 1) {
      const node = pageRefs.current[i];
      if (!node) continue;
      const dataUrl = await captureElementToPng(node, {
        pixelRatio: 2.5,
        backgroundColor: '#FFFFFF',
      });
      urls.push(dataUrl);
    }
    return urls;
  };

  const handleDownloadAllImages = async () => {
    setDownloading(true);
    setFeedback(null);
    try {
      const urls = await captureAllPagePngs();
      const safeTitle = title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 32);

      for (let i = 0; i < urls.length; i += 1) {
        const a = document.createElement('a');
        a.href = urls[i];
        a.download = `UDOSO_CNMS_${safeTitle || 'tangazo'}_Ukurasa_${i + 1}_ya_${urls.length}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        if (i < urls.length - 1) {
          await new Promise((r) => setTimeout(r, 420));
        }
      }
      setFeedback(`Picha zote (${urls.length} ukurasa/kurasa) zimepakuliwa kikamilifu!`);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kupakua picha za tangazo.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setFeedback(null);
    try {
      const urls = await captureAllPagePngs();
      const zip = new JSZip();
      urls.forEach((dataUrl, i) => {
        const base64 = dataUrl.split(',')[1];
        zip.file(`Tangazo_Ukurasa_${i + 1}.png`, base64, { base64: true });
      });
      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `UDOSO_CNMS_Tangazo_${pages.length}_Pages.zip`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      setFeedback(`Faili la ZIP lenye kurasa zote ${urls.length} limepakuliwa.`);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la ZIP.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadPdf = async () => {
    setDownloading(true);
    setFeedback(null);
    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
        compress: true,
      });
      let pageCount = 0;
      for (let i = 0; i < pages.length; i += 1) {
        const node = pageRefs.current[i];
        if (!node) continue;
        const jpegUrl = await captureElementToCompressedJpeg(node, {
          pixelRatio: 1.6,
          quality: 0.8,
          backgroundColor: '#FFFFFF',
        });
        if (pageCount > 0) pdf.addPage();
        pdf.addImage(jpegUrl, 'JPEG', 0, 0, 210, 297, undefined, 'FAST');
        pageCount += 1;
      }
      pdf.save(`UDOSO_CNMS_${title.trim().replace(/[^a-zA-Z0-9]+/g, '_').slice(0, 36) || 'Tangazo'}.pdf`);
      setFeedback(`PDF iliyobanwa (compressed) yenye kurasa ${pageCount} imepakuliwa.`);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la PDF.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleDownloadDocx = async () => {
    setDownloading(true);
    setFeedback(null);
    try {
      const orderedSignatories = signatoryIds
        .map(
          (id) =>
            officeLeaders.find((l) => l.id === id) ||
            leaders.find((l) => l.id === id),
        )
        .filter((l): l is NonNullable<typeof l> => Boolean(l));

      const safeTitle =
        title
          .trim()
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '')
          .slice(0, 36) || 'UDOSO_Barua';

      await exportOfficialDocToDocx(
        {
          docData: {
            officeName: currentOffice?.name || 'OFISI YA GAVANA CNMS',
            dateText: dateText.trim() || '19/12/2026',
            title: title.trim() || 'TAARIFA KWA UMMA',
            blocks,
            bodyFontFamily,
            bodyLineHeight,
            headerBarColors:
              barColors.length === 5 ? barColors : [...DEFAULT_HEADER_BAR_COLORS],
            headerBarHeightPx: barHeightPx,
            headerBarWidthPct: barWidthPct,
            includeStamp,
            includeQr,
            signatureSizePx,
            stampSizePx,
            titleColor: isMonoBlackDoc ? '#000000' : undefined,
            footerRuleColor: isMonoBlackDoc ? '#000000' : undefined,
          },
          branding,
          signatoryLeaders: orderedSignatories,
          leaderSignatures,
          officeStampDataUrl: officeAsset?.stampDataUrl,
          footerQrDataUrl: resolvedFooterQr,
        },
        `UDOSO_CNMS_${safeTitle}`,
      );
      setFeedback('Faili la Microsoft Word (.docx) limepakuliwa kikamilifu!');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la Word (.docx).',
      );
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Studio ya Matangazo Rasmi · {currentOffice?.shortName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Muundo rasmi wa barua za UDOSO (Times New Roman 12pt), rangi 5 za kipekee za ofisi yako, sahihi, muhuri, QR barcode, na upakuaji wa picha za kurasa zote.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAnnouncement(false)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            Hifadhi Rasimu
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSaveAnnouncement(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 whitespace-nowrap"
          >
            <Send className="w-3.5 h-3.5" />
            Hifadhi &amp; Tuma kwa Viongozi / CRs
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadAllImages()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 rounded-lg hover:bg-blue-950 whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading
              ? 'Inapakua...'
              : `Pakua Picha Zote (${pages.length} ${pages.length === 1 ? 'Ukurasa' : 'Kurasa'})`}
          </button>
          {pages.length > 1 && (
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownloadZip()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
            >
              <FileArchive className="w-3.5 h-3.5" />
              ZIP
            </button>
          )}
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap"
          >
            <FileText className="w-3.5 h-3.5 text-rose-700" />
            PDF
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadDocx()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-950 bg-blue-50 border border-blue-300 rounded-lg hover:bg-blue-100 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 text-blue-800" />
            Word (.docx)
          </button>
        </div>
      </div>

      {isAdmin && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2 text-xs text-amber-950">
          <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
            <input
              type="checkbox"
              checked={adminOnlyPrivate}
              onChange={(e) => setAdminOnlyPrivate(e.target.checked)}
            />
            <Lock className="w-3.5 h-3.5 text-amber-800" />
            Hifadhi Siri (Katibu Mkuu Mtendaji Pekee — viongozi wengine hawataona)
          </label>
          <div className="flex flex-wrap items-center gap-2">
            {activeDocId !== WATUMISHI_MEETING_NOTICE_ID && (
              <button
                type="button"
                onClick={openWatumishiMeetingNotice}
                className="px-3.5 py-1.5 text-[11px] font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg whitespace-nowrap shadow-sm"
              >
                Fungua Kikao cha Watumishi (Leo)
              </button>
            )}
            {activeDocId !== REGISTRATION_NOTICE_ID && (
              <button
                type="button"
                onClick={openRegistrationNotice}
                className="px-3.5 py-1.5 text-[11px] font-bold text-white bg-red-800 hover:bg-red-900 rounded-lg whitespace-nowrap shadow-sm"
              >
                Fungua Tangazo la Usajili (Principal)
              </button>
            )}
            {activeDocId !== RECOMMENDATION_LETTER_ID && (
              <button
                type="button"
                onClick={openRecommendationLetter}
                className="px-3.5 py-1.5 text-[11px] font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 rounded-lg whitespace-nowrap shadow-sm"
              >
                Fungua Barua ya Mapendekezo (Michezo &amp; Habari)
              </button>
            )}
          </div>
        </div>
      )}

      {feedback && (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
          {feedback}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Word-like Editor & Office Theme Controls */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          {/* 5 Office-Specific Themes */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
              <Palette className="w-3.5 h-3.5 text-blue-900" />
              Chagua Rangi / Design (5 Maalumu kwa {currentOffice?.shortName})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {officeThemes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedThemeId(t.id)}
                  className={`flex items-center gap-2.5 p-2.5 rounded-lg border text-left transition-colors ${
                    activeTheme.id === t.id
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="flex items-center gap-1 shrink-0">
                    <span
                      className="w-4 h-4 rounded-sm border border-black/10"
                      style={{ backgroundColor: t.primaryColor }}
                    />
                    <span
                      className="w-3 h-4 rounded-sm border border-black/10"
                      style={{ backgroundColor: t.secondaryColor }}
                    />
                  </span>
                  <span className="text-xs font-medium text-slate-800 truncate">{t.name}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Editable Header Bar Controls */}
          <div className="border border-slate-200 rounded-lg bg-slate-50/70 overflow-hidden">
            <button
              type="button"
              onClick={() => setShowBarEditor((v) => !v)}
              className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-semibold text-slate-800 hover:bg-slate-100/70"
            >
              <span className="inline-flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-blue-600" />
                Hariri Mstari wa Juu (Rangi 5 &amp; Ukubwa)
              </span>
              {showBarEditor ? (
                <ChevronUp className="w-4 h-4 text-slate-500" />
              ) : (
                <ChevronDown className="w-4 h-4 text-slate-500" />
              )}
            </button>
            {showBarEditor && (
              <div className="p-3.5 border-t border-slate-200 bg-white space-y-3">
                <div className="grid grid-cols-5 gap-1.5">
                  {OFFICIAL_HEADER_BAR_SEGMENTS.map((seg, idx) => (
                    <label
                      key={idx}
                      className="flex flex-col items-center gap-1 p-1.5 border border-slate-200 rounded cursor-pointer hover:border-slate-300"
                      title={seg.label}
                    >
                      <input
                        type="color"
                        value={barColors[idx] || seg.color}
                        onChange={(e) => {
                          const next = [...barColors];
                          next[idx] = e.target.value.toUpperCase();
                          setBarColors(next);
                        }}
                        className="w-6 h-6 rounded border-0 cursor-pointer"
                      />
                      <span className="text-[9px] font-mono-tabular text-slate-500">
                        #{idx + 1}
                      </span>
                    </label>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  {HEADER_BAR_PRESETS.map((preset) => (
                    <button
                      key={preset.name}
                      type="button"
                      onClick={() => setBarColors([...preset.colors])}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium border border-slate-200 rounded hover:border-slate-400"
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full"
                        style={{ backgroundColor: preset.colors[0] }}
                      />
                      {preset.name.split(' ')[0]} {preset.name.split(' ')[1]}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setBarColors([...DEFAULT_HEADER_BAR_COLORS]);
                      setBarHeightPx(3);
                      setBarWidthPct(92);
                    }}
                    className="ml-auto text-[10px] font-medium text-blue-700 hover:underline"
                  >
                    Chaguo Msingi
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 mb-0.5">
                      <span>Unene</span>
                      <span className="font-mono-tabular">{barHeightPx}px</span>
                    </div>
                    <input
                      type="range"
                      min={2}
                      max={8}
                      value={barHeightPx}
                      onChange={(e) => setBarHeightPx(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-[11px] text-slate-600 mb-0.5">
                      <span>Upana</span>
                      <span className="font-mono-tabular">{barWidthPct}%</span>
                    </div>
                    <input
                      type="range"
                      min={55}
                      max={100}
                      value={barWidthPct}
                      onChange={(e) => setBarWidthPct(Number(e.target.value))}
                      className="w-full accent-blue-600"
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarehe
              </label>
              <input
                type="text"
                value={dateText}
                onChange={(e) => setDateText(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kichwa cha Tangazo
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
              />
            </div>
          </div>

          {/* Full Microsoft Word-Grade Rich Text Editor */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-semibold text-slate-700">
                Maudhui (Muundo Kamili wa Microsoft Word)
              </label>
              <span className="text-[11px] font-mono-tabular text-slate-500">
                {pages.length} {pages.length === 1 ? 'ukurasa' : 'kurasa'}
              </span>
            </div>

            <div className="border border-slate-300 rounded-lg overflow-hidden bg-white">
              {/* Word Ribbon Row 1: Undo/Redo, Font, Size, Style, Line Spacing */}
              <div className="flex flex-wrap items-center gap-1.5 p-2 bg-slate-50 border-b border-slate-200">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('undo')}
                  title="Rudisha Nyuma (Undo)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('redo')}
                  title="Rudia Mbele (Redo)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-5 bg-slate-300" />

                <select
                  value={bodyFontFamily}
                  onChange={(e) => handleApplyFontFamily(e.target.value)}
                  title="Aina ya Maandishi (Font Family)"
                  className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800 max-w-[125px]"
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
                  title="Ukubwa wa Maandishi (Font Size pt)"
                  className="px-1.5 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800"
                >
                  {FONT_SIZES_PT.map((pt) => (
                    <option key={pt} value={pt}>
                      {pt}pt
                    </option>
                  ))}
                </select>

                <select
                  defaultValue="p"
                  onChange={(e) => {
                    execFormat('formatBlock', `<${e.target.value}>`);
                    e.target.value = 'p';
                  }}
                  title="Mtindo wa Aya / Kichwa"
                  className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800"
                >
                  <option value="p">Aya ya Kawaida</option>
                  <option value="h1">Kichwa Kikubwa (H1)</option>
                  <option value="h2">Kichwa Kidogo (H2)</option>
                </select>

                <select
                  value={bodyLineHeight}
                  onChange={(e) => setBodyLineHeight(Number(e.target.value))}
                  title="Nafasi kati ya Mistari (Line Spacing)"
                  className="px-1.5 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800"
                >
                  <option value={1.15}>1.15x</option>
                  <option value={1.35}>1.35x</option>
                  <option value={1.55}>1.55x</option>
                  <option value={1.8}>1.80x</option>
                </select>
              </div>

              {/* Word Ribbon Row 2: Formatting, Colors, Alignment, Lists, Indent, Table, Divider */}
              <div className="relative flex flex-wrap items-center gap-1 p-2 bg-slate-50/70 border-b border-slate-200">
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('bold')}
                  title="Bold (Kukoleza)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Bold className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('italic')}
                  title="Italic (Mlazo)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Italic className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('underline')}
                  title="Underline (Pigia mstari)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Underline className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('strikeThrough')}
                  title="Kata Katikati (Strikethrough)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Strikethrough className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('superscript')}
                  title="Superscript (Mf. 1st)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Superscript className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('subscript')}
                  title="Subscript (Mf. H2O)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Subscript className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-5 bg-slate-300 mx-0.5" />

                <label
                  title="Rangi ya Maandishi"
                  className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded hover:bg-slate-200 cursor-pointer"
                >
                  <Type className="w-3.5 h-3.5 text-slate-700" />
                  <input
                    type="color"
                    value={textColor}
                    onChange={(e) => {
                      setTextColor(e.target.value);
                      execFormat('foreColor', e.target.value);
                    }}
                    className="w-3.5 h-3.5 border-0 bg-transparent cursor-pointer p-0"
                  />
                </label>

                <label
                  title="Rangi ya Kukazia (Highlight)"
                  className="inline-flex items-center gap-0.5 px-1.5 py-1 rounded hover:bg-slate-200 cursor-pointer"
                >
                  <Highlighter className="w-3.5 h-3.5 text-slate-700" />
                  <input
                    type="color"
                    value={highlightColor}
                    onChange={(e) => {
                      setHighlightColor(e.target.value);
                      execFormat('hiliteColor', e.target.value);
                    }}
                    className="w-3.5 h-3.5 border-0 bg-transparent cursor-pointer p-0"
                  />
                </label>

                <div className="w-px h-5 bg-slate-300 mx-0.5" />

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('justifyLeft')}
                  title="Panga Kushoto"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <AlignLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('justifyCenter')}
                  title="Panga Katikati"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <AlignCenter className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('justifyRight')}
                  title="Panga Kulia"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <AlignRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('justifyFull')}
                  title="Panga Sawa (Justify)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <AlignJustify className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-5 bg-slate-300 mx-0.5" />

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('insertUnorderedList')}
                  title="Vidokezo (Bullets)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <List className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('insertOrderedList')}
                  title="Orodha ya Namba"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <ListOrdered className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('outdent')}
                  title="Sogeza Ndani Kushoto (Outdent)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Outdent className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('indent')}
                  title="Sogeza Ndani Kulia (Indent)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Indent className="w-3.5 h-3.5" />
                </button>

                <div className="w-px h-5 bg-slate-300 mx-0.5" />

                <button
                  type="button"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    syncCursorContext();
                  }}
                  onClick={() => setShowTableMenu((v) => !v)}
                  title="Chomeka Jedwali (Insert Table)"
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium ${
                    showTableMenu
                      ? 'bg-blue-900 text-white'
                      : 'hover:bg-slate-200 text-slate-700'
                  }`}
                >
                  <Table2 className="w-3.5 h-3.5" />
                  Jedwali
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('insertHorizontalRule')}
                  title="Chomeka Mstari wa Mgawanyo"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => execFormat('removeFormat')}
                  title="Futa Mitindo (Clear Formatting)"
                  className="p-1.5 rounded hover:bg-slate-200 text-slate-700"
                >
                  <RemoveFormatting className="w-3.5 h-3.5" />
                </button>

                {showTableMenu && (
                  <div className="w-full mt-2 p-3 bg-white border border-slate-200 rounded-lg shadow-sm space-y-2.5">
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-700 font-medium">Mistari (Rows):</span>
                        <input
                          type="number"
                          min={1}
                          max={10}
                          value={tableRowsCount}
                          onChange={(e) => setTableRowsCount(Number(e.target.value) || 2)}
                          className="w-14 px-2 py-1 border border-slate-300 rounded text-center font-mono-tabular"
                        />
                      </label>
                      <label className="flex items-center justify-between gap-2">
                        <span className="text-slate-700 font-medium">Safu (Cols):</span>
                        <input
                          type="number"
                          min={1}
                          max={7}
                          value={tableColsCount}
                          onChange={(e) => setTableColsCount(Number(e.target.value) || 2)}
                          className="w-14 px-2 py-1 border border-slate-300 rounded text-center font-mono-tabular"
                        />
                      </label>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={tableHeaderRow}
                          onChange={(e) => setTableHeaderRow(e.target.checked)}
                        />
                        Mstari wa kwanza uwe kichwa (Header)
                      </label>
                      <button
                        type="button"
                        onClick={handleInsertTable}
                        className="px-3 py-1 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded"
                      >
                        Chomeka Jedwali
                      </button>
                    </div>
                  </div>
                )}

                {cursorInTable && (
                  <div className="w-full mt-1.5 pt-1.5 border-t border-slate-200 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="text-slate-500 font-medium">Zana za Jedwali:</span>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleTableAction('add_row')}
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                    >
                      + Mstari
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleTableAction('add_col')}
                      className="px-2 py-0.5 bg-white border border-slate-300 rounded hover:bg-slate-100 text-slate-800"
                    >
                      + Safu
                    </button>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => handleTableAction('delete_table')}
                      className="px-2 py-0.5 bg-red-50 border border-red-200 rounded hover:bg-red-100 text-red-700"
                    >
                      Futa Jedwali
                    </button>
                  </div>
                )}
              </div>

              <div
                ref={editorRef}
                contentEditable
                suppressContentEditableWarning
                onInput={handleEditorInput}
                onPaste={handleEditorPaste}
                onKeyUp={syncCursorContext}
                onMouseUp={syncCursorContext}
                onFocus={syncCursorContext}
                style={{
                  fontFamily: bodyFontFamily,
                  lineHeight: bodyLineHeight,
                }}
                className="min-h-[280px] max-h-[420px] overflow-y-auto p-4 text-[15px] text-slate-900 focus:outline-none [&_h1]:text-xl [&_h1]:font-bold [&_h1]:my-2 [&_h2]:text-lg [&_h2]:font-bold [&_h2]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2 [&_p]:mb-3 [&_table]:w-full [&_table]:border-collapse [&_table]:my-2 [&_th]:border [&_th]:border-slate-500 [&_th]:bg-slate-100 [&_th]:p-1.5 [&_td]:border [&_td]:border-slate-400 [&_td]:p-1.5"
              />
            </div>
          </div>

          {/* Signatories, Signature Upload/Draw, Stamp Upload & Placement (Zero-Print Digital Workflow) */}
          <div className="space-y-4 pt-3 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                1. Wanaosaini &amp; Kupakia Sahihi (Imetolewa na;)
              </label>
              <select
                value={signatureInkStyle}
                onChange={(e) => setSignatureInkStyle(e.target.value as InkStyle)}
                title="Rangi ya wino wakati wa kupakia picha ya sahihi"
                className="px-2 py-1 text-[11px] border border-slate-300 rounded-md bg-white text-slate-700"
              >
                <option value="original">Wino: Rangi Halisi</option>
                <option value="royal_blue">Wino: Bluu Rasmi</option>
                <option value="classic_black">Wino: Mweusi Rasmi</option>
              </select>
            </div>

            <div className="space-y-2">
              {officeLeaders.map((l) => {
                const sigUrl = leaderSignatures[l.id]?.signatureDataUrl;
                const editable = canEditLeaderSignature(l.id);
                const busy = uploadingAsset === l.id;

                return (
                  <div
                    key={l.id}
                    className="p-2.5 border border-slate-200 rounded-lg bg-slate-50/60 space-y-2"
                  >
                    <label className="flex items-center justify-between gap-2 cursor-pointer">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={signatoryIds.includes(l.id)}
                          onChange={() => toggleSignatory(l.id)}
                          className="rounded border-slate-300 text-blue-900"
                        />
                        <div>
                          <p className="text-xs font-semibold text-slate-900">{l.fullName}</p>
                          <p className="text-[11px] text-slate-500">{l.title}</p>
                        </div>
                      </div>
                      {sigUrl ? (
                        <img
                          src={sigUrl}
                          alt={`Sahihi ${l.fullName}`}
                          referrerPolicy="no-referrer"
                          className="h-8 w-20 object-contain bg-white border border-slate-200 rounded px-1 mix-blend-multiply"
                        />
                      ) : (
                        <span className="text-[11px] text-amber-700 font-medium">
                          Hakuna sahihi
                        </span>
                      )}
                    </label>

                    {editable && (
                      <div className="flex flex-wrap items-center gap-1.5 pl-6">
                        <label className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-100 cursor-pointer">
                          <Upload className="w-3 h-3" />
                          {busy ? 'Inachakata...' : sigUrl ? 'Badili Picha ya Sahihi' : 'Pakia Sahihi'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={busy}
                            onChange={(e) =>
                              void handleUploadLeaderSignature(l.id, e.target.files?.[0])
                            }
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setDrawingLeaderId(l.id)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                        >
                          <PenTool className="w-3 h-3" />
                          Chora Saini
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {signatoryIds.length > 0 && (
              <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/60 space-y-3">
                {/* Signature Size Control */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Ukubwa wa Sahihi ({signatureSizePx}px)
                    </span>
                    <div className="flex items-center gap-1">
                      {[
                        { label: 'Ndogo', val: 32 },
                        { label: 'Kawaida', val: 42 },
                        { label: 'Kati', val: 54 },
                        { label: 'Kubwa', val: 68 },
                      ].map((preset) => (
                        <button
                          key={preset.val}
                          type="button"
                          onClick={() => setSignatureSizePx(preset.val)}
                          className={`px-1.5 py-0.5 text-[10px] rounded border ${
                            signatureSizePx === preset.val
                              ? 'border-blue-900 bg-blue-900 text-white font-semibold'
                              : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <input
                    type="range"
                    min={28}
                    max={76}
                    value={signatureSizePx}
                    onChange={(e) => setSignatureSizePx(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                </div>

                {/* Signature Rotation Control */}
                <div className="space-y-1.5 pt-2 border-t border-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-slate-700">
                      Zungusha Sahihi (0° – 360°)
                    </span>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        min={0}
                        max={360}
                        value={signatureRotation}
                        onChange={(e) =>
                          setSignatureRotation(
                            Math.max(0, Math.min(360, Number(e.target.value) || 0)),
                          )
                        }
                        className="w-14 px-1.5 py-0.5 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-center"
                      />
                      <span className="text-[11px] text-slate-500">°</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    value={signatureRotation}
                    onChange={(e) => setSignatureRotation(Number(e.target.value))}
                    className="w-full accent-blue-900"
                  />
                  <div className="flex items-center gap-1">
                    {[0, 90, 180, 270, 352].map((deg) => (
                      <button
                        key={deg}
                        type="button"
                        onClick={() => setSignatureRotation(deg)}
                        className={`flex-1 py-1 text-[10px] font-mono-tabular rounded border ${
                          signatureRotation === deg
                            ? 'border-blue-900 bg-blue-900 text-white'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {deg}°
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Direct Office / Secretariat Stamp Upload & Placement */}
            <div className="border border-slate-200 rounded-xl p-3.5 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800">
                  <Stamp className="w-3.5 h-3.5 text-blue-900" />
                  2. Muhuri wa {currentOffice?.shortName} (Bila Background)
                </div>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeStamp}
                    onChange={(e) => setIncludeStamp(e.target.checked)}
                  />
                  Weka Muhuri
                </label>
              </div>

              <div className="flex items-center gap-3">
                <div
                  className="w-20 h-20 shrink-0 rounded-lg border border-dashed border-slate-300 flex items-center justify-center p-1 bg-white"
                  style={{
                    backgroundImage:
                      'linear-gradient(45deg, #f8fafc 25%, transparent 25%), linear-gradient(-45deg, #f8fafc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #f8fafc 75%), linear-gradient(-45deg, transparent 75%, #f8fafc 75%)',
                    backgroundSize: '10px 10px',
                    backgroundPosition: '0 0, 0 5px, 5px -5px, -5px 0',
                  }}
                >
                  {officeAsset?.stampDataUrl ? (
                    <img
                      src={officeAsset.stampDataUrl}
                      alt={`Muhuri ${currentOffice?.shortName}`}
                      referrerPolicy="no-referrer"
                      className="max-h-16 max-w-16 object-contain mix-blend-multiply"
                    />
                  ) : (
                    <span className="text-[10px] text-slate-400 text-center leading-tight">
                      Hakuna Muhuri
                    </span>
                  )}
                </div>

                <div className="flex-1 space-y-2">
                  {canEditOfficeStamp ? (
                    <>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          {uploadingAsset === 'stamp'
                            ? 'Inachakata...'
                            : officeAsset?.stampDataUrl
                              ? 'Badili Muhuri'
                              : 'Pakia Muhuri wa Ofisi'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            disabled={uploadingAsset === 'stamp'}
                            onChange={(e) => void handleUploadOfficeStamp(e.target.files?.[0])}
                          />
                        </label>

                        {officeAsset?.stampDataUrl && (
                          <>
                            <button
                              type="button"
                              disabled={uploadingAsset === 'stamp'}
                              title="Safisha kivuli cha karatasi zaidi"
                              onClick={() =>
                                void handleUploadOfficeStamp(
                                  officeAsset.stampDataUrl,
                                  Math.min(82, stampCleanLevel + 8),
                                )
                              }
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-100"
                            >
                              <Eraser className="w-3 h-3" />
                              Safisha Zaidi
                            </button>
                            <button
                              type="button"
                              disabled={uploadingAsset === 'stamp'}
                              title="Ondoa muhuri"
                              onClick={() => void handleClearOfficeStamp()}
                              className="p-1.5 text-red-600 bg-white border border-slate-200 rounded-lg hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] text-slate-500 whitespace-nowrap">
                          Kuondoa karatasi:
                        </span>
                        <input
                          type="range"
                          min={35}
                          max={82}
                          value={stampCleanLevel}
                          onChange={(e) => setStampCleanLevel(Number(e.target.value))}
                          className="w-24 accent-blue-900"
                        />
                        <span className="text-[10px] font-mono-tabular text-slate-600">
                          {stampCleanLevel}%
                        </span>
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-500">
                      Kiongozi wa {currentOffice?.shortName} au Admin anaweza kupakia muhuri hapa.
                    </p>
                  )}
                </div>
              </div>

              {includeStamp && officeAsset?.stampDataUrl && (
                <div className="pt-2.5 border-t border-slate-200 space-y-3">
                  {/* Handwritten Date Fill Inside Secretariat Stamp (strictly isolated from Ofisi ya Gavana) */}
                  {hasDateLineOnStamp ? (
                    <div className="p-2.5 rounded-lg border border-blue-200 bg-white space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-blue-950">
                          <Calendar className="w-3.5 h-3.5 text-blue-900" />
                          Tarehe Ndani ya Muhuri (Muandiko wa Mkono)
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={stampDateEnabled}
                            onChange={(e) => setStampDateEnabled(e.target.checked)}
                          />
                          Jaza DATE
                        </label>
                      </div>

                      {stampDateEnabled && (
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <input
                              type="date"
                              value={displayDateToIsoDate(stampDateText)}
                              onChange={(e) => {
                                if (e.target.value) {
                                  setStampDateText(isoDateToDisplayDate(e.target.value));
                                }
                              }}
                              className="px-2 py-1 text-[11px] border border-slate-300 rounded bg-white text-slate-800"
                            />
                            <input
                              type="text"
                              value={stampDateText}
                              maxLength={24}
                              placeholder="08/12/2026"
                              onChange={(e) => setStampDateText(e.target.value)}
                              className="flex-1 min-w-[95px] px-2 py-1 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-slate-800"
                            />
                            <button
                              type="button"
                              onClick={() => setStampDateText(dateText)}
                              className="px-2 py-1 text-[10px] font-medium text-blue-900 bg-blue-50 border border-blue-200 rounded hover:bg-blue-100 whitespace-nowrap"
                            >
                              Tarehe ya Barua
                            </button>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-medium text-slate-600">
                              Rangi ya Kalamu:
                            </span>
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setStampDateColor('blue')}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border ${
                                  stampDateColor === 'blue'
                                    ? 'border-blue-800 bg-blue-50 text-blue-950 font-semibold'
                                    : 'border-slate-300 bg-white text-slate-600'
                                }`}
                              >
                                <span className="w-2.5 h-2.5 rounded-full bg-[#1236B8]" />
                                Bluu
                              </button>
                              <button
                                type="button"
                                onClick={() => setStampDateColor('black')}
                                className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border ${
                                  stampDateColor === 'black'
                                    ? 'border-slate-900 bg-slate-100 text-slate-950 font-semibold'
                                    : 'border-slate-300 bg-white text-slate-600'
                                }`}
                              >
                                <span className="w-2.5 h-2.5 rounded-full bg-[#18181B]" />
                                Nyeusi
                              </button>
                            </div>
                          </div>

                          {handwrittenStampDateUrl && (
                            <div className="flex items-center justify-between px-2.5 py-1 rounded bg-slate-50 border border-dashed border-slate-200">
                              <span className="text-[10px] text-slate-500">
                                Muonekano wa Mkono:
                              </span>
                              <img
                                src={handwrittenStampDateUrl}
                                alt={stampDateText}
                                className="h-5 w-auto object-contain"
                              />
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-600">
                      Muhuri wa <strong className="text-slate-800">Ofisi ya Gavana CNMS</strong> hauna sehemu ya DATE, hivyo tarehe haiwekwi juu ya muhuri huu.
                    </div>
                  )}

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Mkao wa Muhuri (Chini ya Jina · Bila Kufunika Maneno)
                    </label>
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        {
                          id: 'beside_signature' as StampPlacement,
                          label: 'Kando ya Sahihi',
                        },
                        {
                          id: 'below_name_center' as StampPlacement,
                          label: 'Chini ya Jina (Kati)',
                        },
                        {
                          id: 'right_margin' as StampPlacement,
                          label: 'Pembeni Kulia',
                        },
                      ].map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setStampPlacement(opt.id)}
                          className={`px-2 py-1.5 text-[11px] font-medium rounded-md border text-center transition-colors ${
                            stampPlacement === opt.id
                              ? 'border-blue-900 bg-blue-900 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Full 360-degree Stamp Rotation */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Zungusha Muhuri (0° – 360°)
                      </label>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min={0}
                          max={360}
                          value={stampRotation}
                          onChange={(e) =>
                            setStampRotation(
                              Math.max(0, Math.min(360, Number(e.target.value) || 0)),
                            )
                          }
                          className="w-14 px-1.5 py-0.5 text-[11px] font-mono-tabular border border-slate-300 rounded bg-white text-center"
                        />
                        <span className="text-[11px] text-slate-500">°</span>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={360}
                      value={stampRotation}
                      onChange={(e) => setStampRotation(Number(e.target.value))}
                      className="w-full accent-blue-900"
                    />
                    <div className="flex items-center gap-1">
                      {[0, 90, 180, 270, 352].map((deg) => (
                        <button
                          key={deg}
                          type="button"
                          onClick={() => setStampRotation(deg)}
                          className={`flex-1 py-1 text-[10px] font-mono-tabular rounded border ${
                            stampRotation === deg
                              ? 'border-slate-900 bg-slate-900 text-white'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                          }`}
                        >
                          {deg}°
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Large Stamp Size */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <label className="text-[11px] font-semibold text-slate-700">
                        Ukubwa wa Muhuri ({stampSizePx}px)
                      </label>
                      <div className="flex items-center gap-1">
                        {[
                          { label: 'Ndogo', val: 155 },
                          { label: 'Halisi', val: 196 },
                          { label: 'Kubwa', val: 230 },
                        ].map((preset) => (
                          <button
                            key={preset.val}
                            type="button"
                            onClick={() => setStampSizePx(preset.val)}
                            className={`px-1.5 py-0.5 text-[10px] rounded border ${
                              stampSizePx === preset.val
                                ? 'border-blue-900 bg-blue-50 text-blue-950 font-semibold'
                                : 'border-slate-300 bg-white text-slate-600'
                            }`}
                          >
                            {preset.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    <input
                      type="range"
                      min={115}
                      max={260}
                      value={stampSizePx}
                      onChange={(e) => setStampSizePx(Number(e.target.value))}
                      className="w-full accent-blue-900"
                    />
                  </div>

                  {/* Fine X / Y Position Nudge */}
                  <div className="grid grid-cols-2 gap-2.5 pt-1">
                    <div>
                      <div className="flex items-center justify-between text-[10px] text-slate-600 mb-0.5">
                        <span>Sogeza Kushoto/Kulia</span>
                        <span className="font-mono-tabular">{stampOffsetX}px</span>
                      </div>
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
                      <div className="flex items-center justify-between text-[10px] text-slate-600 mb-0.5">
                        <span>Sogeza Juu/Chini</span>
                        <span className="font-mono-tabular">{stampOffsetY}px</span>
                      </div>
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
                  {(stampOffsetX !== 0 || stampOffsetY !== 0) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStampOffsetX(0);
                        setStampOffsetY(0);
                      }}
                      className="text-[11px] font-medium text-blue-900 hover:underline"
                    >
                      Rejesha Nafasi ya Kati (0, 0)
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeQr}
                  onChange={(e) => setIncludeQr(e.target.checked)}
                />
                {customQrDataUrl
                  ? 'Weka QR Code ya Kikao Chini (Kutoka Kikao)'
                  : 'Weka Barcode/QR ya Mawasiliano Chini'}
              </label>
              {customQrDataUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setCustomQrDataUrl('');
                    setCustomQrCaption('');
                  }}
                  className="text-[11px] font-medium text-blue-900 hover:underline"
                >
                  Rejesha QR ya Ofisi
                </button>
              )}
            </div>
          </div>

          {savedDocs.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Matangazo Yaliyohifadhiwa ({savedDocs.length})
              </p>
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {savedDocs.map((item) => {
                  const isPrivateItem =
                    item.id === RECOMMENDATION_LETTER_ID ||
                    item.id === REGISTRATION_NOTICE_ID ||
                    item.id === WATUMISHI_MEETING_NOTICE_ID ||
                    (Array.isArray(item.allowedEmails) &&
                      item.allowedEmails.length === 1 &&
                      item.allowedEmails[0] === BOOTSTRAP_ADMIN_EMAIL);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => loadSavedDoc(item)}
                      className={`w-full text-left px-3 py-2 text-xs border rounded-lg hover:bg-slate-50 flex items-center justify-between gap-2 ${
                        activeDocId === item.id
                          ? 'border-blue-800 bg-blue-50/60'
                          : 'border-slate-200'
                      }`}
                    >
                      <span className="font-medium text-slate-800 truncate flex items-center gap-1.5">
                        {isPrivateItem && (
                          <Lock className="w-3 h-3 text-amber-700 shrink-0" />
                        )}
                        <span className="truncate">{item.title}</span>
                      </span>
                      <span className="font-mono-tabular text-[11px] text-slate-500 shrink-0">
                        {item.dateText}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Multi-Page Official A4 Document Preview */}
        <div className="xl:col-span-7 space-y-6 pb-4">
          {pages.map((pageBlocks, pageIdx) => {
            const isFirstPage = pageIdx === 0;
            const isLastPage = pageIdx === pages.length - 1;
            const isFormalLetter = title.trim().toUpperCase().startsWith('YAH:');
            const signatories = signatoryIds
              .map(
                (id) =>
                  officeLeaders.find((l) => l.id === id) ||
                  leaders.find((l) => l.id === id),
              )
              .filter((l): l is NonNullable<typeof l> => Boolean(l));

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
                      padding:
                        activeDocId === WATUMISHI_MEETING_NOTICE_ID
                          ? '38px 56px 30px 56px'
                          : '44px 58px 36px 58px',
                    }}
                  >
                  <div>
                    {/* Official Header (Matches DRAFT_MPYA_YA_UDOSO_DOCS_4a679d61.pdf) */}
                    <div className="max-w-[664px] mx-auto flex items-center justify-center gap-4">
                      <UdomEmblem
                        dataUrl={branding.udomLogoDataUrl}
                        alt="Nembo ya UDOM"
                        size={104}
                      />
                      <div className="text-center flex-1 leading-tight">
                        <p
                          className="font-bold uppercase tracking-wide"
                          style={{ fontSize: '15.5pt', color: '#000000' }}
                        >
                          CHUO KIKUU CHA DODOMA
                        </p>
                        <p
                          className="font-bold uppercase mt-1"
                          style={{ fontSize: '13.5pt', color: '#000000' }}
                        >
                          SERIKALI YA WANAFUNZI (UDOSO)
                        </p>
                        <p
                          className="font-bold uppercase mt-1"
                          style={{ fontSize: '12pt', color: '#000000' }}
                        >
                          {currentOffice?.name || 'OFISI YA GAVANA CNMS'}
                        </p>
                      </div>
                      <UdosoEmblem
                        dataUrl={branding.udosoLogoDataUrl}
                        alt="Nembo ya UDOSO"
                        size={114}
                      />
                    </div>

                    {/* Single Sleek Multi-Color Divider Bar (Lighter Blue - Black - Golden Amber - Black - Lighter Blue) */}
                    <div className="mt-3 mb-5">
                      <OfficialHeaderBar
                        colors={barColors}
                        heightPx={barHeightPx}
                        widthPct={barWidthPct}
                      />
                    </div>

                    {isFirstPage ? (
                      <>
                        <div
                          className="text-right mb-3"
                          style={{ fontSize: isFormalLetter ? '11pt' : '12pt', color: '#000000', fontFamily: bodyFontFamily }}
                        >
                          {isFormalLetter ? <strong>Tarehe: {dateText}</strong> : dateText}
                        </div>

                        <div
                          className={`text-center font-bold uppercase mb-5 ${isFormalLetter ? 'underline underline-offset-4' : ''}`}
                          style={{
                            fontSize: isFormalLetter ? '12pt' : isMonoBlackDoc ? '12pt' : '13pt',
                            color: isMonoBlackDoc ? '#000000' : '#1E3A8A',
                            fontFamily: bodyFontFamily,
                          }}
                        >
                          {title}
                        </div>
                      </>
                    ) : (
                      <div
                        className="flex items-center justify-between text-xs mb-4 pb-1 border-b"
                        style={{
                          borderColor: isMonoBlackDoc ? '#000000' : barColors[0] || '#3B82F6',
                          color: isMonoBlackDoc ? '#000000' : '#1E3A8A',
                          fontFamily: bodyFontFamily,
                        }}
                      >
                        <span className="font-bold uppercase">{title}</span>
                        <span>
                          Ukurasa {pageIdx + 1} kati ya {pages.length}
                        </span>
                      </div>
                    )}

                    {/* Body Blocks at Selected Font & Exact Word Formatting */}
                    <div
                      className={`${activeDocId === WATUMISHI_MEETING_NOTICE_ID ? 'space-y-3' : 'space-y-3.5'} text-black`}
                      style={{
                        fontSize:
                          activeDocId === WATUMISHI_MEETING_NOTICE_ID
                            ? '10.8pt'
                            : activeDocId === REGISTRATION_NOTICE_ID
                              ? '11.5pt'
                              : '12pt',
                        lineHeight: bodyLineHeight,
                        fontFamily: bodyFontFamily,
                      }}
                    >
                      {pageBlocks.map((blk) => {
                        const indentPx = blk.indent ? blk.indent * 28 : 0;

                        if (blk.type === 'divider') {
                          return (
                            <hr
                              key={blk.id}
                              className="my-3 border-t border-slate-400"
                            />
                          );
                        }
                        if (blk.type === 'table' && blk.tableRows) {
                          const tableBorderCls = isMonoBlackDoc
                            ? 'border-black'
                            : 'border-slate-700';
                          return (
                            <table
                              key={blk.id}
                              className={`w-full border-collapse border ${tableBorderCls} my-2 text-[10.4pt]`}
                            >
                              <tbody>
                                {blk.tableRows.map((row, rIdx) => {
                                  const isHeader = Boolean(blk.tableHasHeader && rIdx === 0);
                                  const isTwoCol = row.length === 2;
                                  return (
                                    <tr key={rIdx} className="align-middle">
                                      {row.map((cellSegs, cIdx) => {
                                        const widthStyle =
                                          isTwoCol && cIdx === 0
                                            ? { width: '34%' }
                                            : isTwoCol && cIdx === 1
                                              ? { width: '66%' }
                                              : undefined;
                                        return isHeader ? (
                                          <th
                                            key={cIdx}
                                            style={widthStyle}
                                            className={`border ${tableBorderCls} bg-slate-100 px-3 py-1.5 text-left font-bold`}
                                          >
                                            <RenderSegments segments={cellSegs} />
                                          </th>
                                        ) : (
                                          <td
                                            key={cIdx}
                                            style={widthStyle}
                                            className={`border ${tableBorderCls} px-3 py-1.5 text-left ${
                                              isTwoCol && cIdx === 0 ? 'bg-slate-100' : 'bg-white'
                                            }`}
                                          >
                                            <RenderSegments segments={cellSegs} />
                                          </td>
                                        );
                                      })}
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
                              className="list-disc pl-8 space-y-1.5"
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
                              className="list-decimal pl-8 space-y-1.5"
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
                              className="font-bold"
                              style={{
                                fontSize: '15.5pt',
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
                                fontSize: '13.5pt',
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

                    {/* Authentic Signatory Block: Jina -> Sahihi + Muhuri Mkubwa (supports 1, 2, or 3 signatories cleanly) */}
                    {isLastPage &&
                      (signatories.length > 0 ||
                        (includeStamp && Boolean(officeAsset?.stampDataUrl))) && (
                      <div
                        className={
                          activeDocId === WATUMISHI_MEETING_NOTICE_ID ? 'mt-5' : 'mt-6'
                        }
                        style={{ fontSize: '11.5pt' }}
                      >
                        {signatories.length > 0 && !isFormalLetter && (
                          <p
                            className={`font-bold ${
                              activeDocId === WATUMISHI_MEETING_NOTICE_ID ? 'mb-2' : 'mb-3'
                            }`}
                          >
                            Imetolewa na;
                          </p>
                        )}

                        {signatories.length >= 3 ? (
                          <div className="space-y-4 pt-1">
                            {/* Row 1: 1. Gavana & 2. Naibu Gavana */}
                            <div className="grid grid-cols-2 gap-6">
                              {signatories.slice(0, 2).map((sigLeader, idx) => {
                                const sigImg = leaderSignatures[sigLeader.id]?.signatureDataUrl;
                                return (
                                  <div key={sigLeader.id} className="text-center">
                                    <p className="font-bold leading-snug text-black mb-1">
                                      {idx + 1}. {sigLeader.fullName.toUpperCase()}
                                    </p>
                                    <div
                                      className="flex flex-col items-center justify-end mx-auto"
                                      style={{ minHeight: Math.max(48, signatureSizePx + 10) }}
                                    >
                                      {sigImg && (
                                        <img
                                          src={sigImg}
                                          alt={`Sahihi ya ${sigLeader.fullName}`}
                                          referrerPolicy="no-referrer"
                                          className="object-contain mix-blend-multiply pointer-events-none select-none"
                                          style={{
                                            height: `${signatureSizePx}px`,
                                            width: 'auto',
                                            maxWidth: '185px',
                                            transform: `rotate(${signatureRotation}deg)`,
                                            marginBottom: '-2px',
                                          }}
                                        />
                                      )}
                                      <div className="w-48 mx-auto border-b border-black/75" />
                                    </div>
                                    <p className="font-bold leading-snug text-black mt-1 text-[10.5pt]">
                                      {sigLeader.title.toUpperCase()}
                                    </p>
                                    <p className="font-bold leading-snug text-black text-[10pt]">
                                      UDOSO CNMS {branding.academicYear}
                                    </p>
                                  </div>
                                );
                              })}
                            </div>

                            {/* Row 2: 3. Katibu Mkuu Mtendaji + Official Stamp beside */}
                            <div className="flex items-center justify-center gap-8 pt-1">
                              {signatories.slice(2, 3).map((sigLeader) => {
                                const sigImg = leaderSignatures[sigLeader.id]?.signatureDataUrl;
                                return (
                                  <div key={sigLeader.id} className="text-center min-w-[250px]">
                                    <p className="font-bold leading-snug text-black mb-1">
                                      3. {sigLeader.fullName.toUpperCase()}
                                    </p>
                                    <div
                                      className="flex flex-col items-center justify-end mx-auto"
                                      style={{ minHeight: Math.max(48, signatureSizePx + 10) }}
                                    >
                                      {sigImg && (
                                        <img
                                          src={sigImg}
                                          alt={`Sahihi ya ${sigLeader.fullName}`}
                                          referrerPolicy="no-referrer"
                                          className="object-contain mix-blend-multiply pointer-events-none select-none"
                                          style={{
                                            height: `${signatureSizePx}px`,
                                            width: 'auto',
                                            maxWidth: '185px',
                                            transform: `rotate(${signatureRotation}deg)`,
                                            marginBottom: '-2px',
                                          }}
                                        />
                                      )}
                                      <div className="w-48 mx-auto border-b border-black/75" />
                                    </div>
                                    <p className="font-bold leading-snug text-black mt-1 text-[10.5pt]">
                                      {sigLeader.title.toUpperCase()}
                                    </p>
                                    <p className="font-bold leading-snug text-black text-[10pt]">
                                      UDOSO CNMS {branding.academicYear}
                                    </p>
                                  </div>
                                );
                              })}
                              {includeStamp && officeAsset?.stampDataUrl && (
                                <div
                                  className="pointer-events-none select-none shrink-0 z-20"
                                  style={{
                                    width: Math.min(160, stampSizePx),
                                    transform: `translate(${stampOffsetX}px, ${stampOffsetY}px) rotate(${stampRotation}deg)`,
                                  }}
                                >
                                  <img
                                    src={officeAsset.stampDataUrl}
                                    alt="Muhuri wa Ofisi"
                                    referrerPolicy="no-referrer"
                                    className="w-full h-auto block object-contain mix-blend-multiply opacity-[0.92]"
                                  />
                                </div>
                              )}
                            </div>
                          </div>
                        ) : (
                        <div className="relative flex items-center justify-center gap-8 pt-1">
                          {signatories.map((sigLeader, sigIdx) => {
                            const sigImg = leaderSignatures[sigLeader.id]?.signatureDataUrl;
                            const showBetweenDual =
                              signatories.length === 2 &&
                              sigIdx === 0 &&
                              includeStamp &&
                              Boolean(officeAsset?.stampDataUrl) &&
                              (stampPlacement === 'beside_signature' ||
                                stampPlacement === 'below_name_center' ||
                                stampPlacement === 'center_above');

                            const zoneHeight =
                              stampPlacement === 'below_name_center' &&
                              signatories.length === 1 &&
                              includeStamp &&
                              Boolean(officeAsset?.stampDataUrl)
                                ? Math.max(signatureSizePx + 30, Math.round(stampSizePx * 0.48))
                                : Math.max(58, signatureSizePx + 18);

                            return (
                              <React.Fragment key={sigLeader.id}>
                                <div className="relative text-center min-w-[235px]">
                                  {/* 1. JINA LA KIONGOZI KWANZA (lisifunikwe na saini wala muhuri) */}
                                  <p className="font-bold leading-snug text-black relative z-10 mb-1.5">
                                    {sigLeader.fullName}
                                  </p>

                                  {/* 2. SAHIHI NA MUHURI CHINI YA JINA KABLA YA CHEO */}
                                  <div
                                    className="relative flex flex-col items-center justify-end mx-auto"
                                    style={{ minHeight: zoneHeight }}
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
                                          maxWidth: `${Math.min(225, Math.round(signatureSizePx * 4))}px`,
                                          transform: `rotate(${signatureRotation}deg)`,
                                          marginBottom: '-2px',
                                        }}
                                      />
                                    )}
                                    <div className="w-52 mx-auto border-b border-black/75" />

                                    {stampPlacement === 'below_name_center' &&
                                      signatories.length === 1 &&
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

                                  {/* 3. CHEO NA MWAKA BAADA YA SAHIHI NA MUHURI */}
                                  <p className="font-bold leading-snug text-black relative z-10 mt-1.5">
                                    {sigLeader.title}
                                  </p>
                                  <p className="font-bold leading-snug text-black relative z-10">
                                    UDOSO CNMS {branding.academicYear}
                                  </p>
                                </div>

                                {showBetweenDual && officeAsset?.stampDataUrl && (
                                  <div
                                    className="pointer-events-none select-none shrink-0 z-20"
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

                          {/* Stamp cleanly beside single signatory (below Name, before Title, zero text obstruction) */}
                          {includeStamp &&
                            officeAsset?.stampDataUrl &&
                            (signatories.length === 0 ||
                              (signatories.length === 1 &&
                                stampPlacement !== 'below_name_center' &&
                                stampPlacement !== 'right_margin') ||
                              (signatories.length === 2 &&
                                (stampPlacement === 'beside_right' ||
                                  stampPlacement === 'overlap_right'))) && (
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

                          {/* Right Margin stamp option */}
                          {includeStamp &&
                            officeAsset?.stampDataUrl &&
                            signatories.length > 0 &&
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
                        )}
                      </div>
                    )}
                  </div>

                  {/* Official Bottom Footer + Ofisi ya Gavana CNMS QR Barcode */}
                  <div className="pt-3 mt-4">
                    <div
                      className="w-full mb-2"
                      style={{
                        height: '1px',
                        backgroundColor: isMonoBlackDoc ? '#000000' : '#1E3A8A',
                      }}
                    />
                    <div className="flex items-center justify-between gap-4">
                      <div
                        className="flex-1 text-center leading-snug"
                        style={{ fontSize: '9.5pt', color: '#1E293B' }}
                      >
                        <p>{branding.footerLine1}</p>
                        <p>{branding.footerLine2}</p>
                        <p>{branding.footerContact}</p>
                      </div>
                      {includeQr &&
                        resolvedFooterQr &&
                        activeDocId !== WATUMISHI_MEETING_NOTICE_ID && (
                          <div className="flex flex-col items-center shrink-0">
                            <img
                              src={resolvedFooterQr}
                              alt={customQrCaption || 'QR Mawasiliano ya Ofisi ya Gavana CNMS'}
                              referrerPolicy="no-referrer"
                              className="w-16 h-16 object-contain shrink-0"
                            />
                            {customQrDataUrl && customQrCaption && (
                              <span
                                className="text-center font-bold text-black leading-tight mt-0.5 max-w-[104px]"
                                style={{ fontSize: '6.5pt' }}
                              >
                                {customQrCaption}
                              </span>
                            )}
                          </div>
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

      {drawingLeaderId && (
        <SignaturePadModal
          leaderName={
            leaders.find((l) => l.id === drawingLeaderId)?.fullName || 'Kiongozi'
          }
          leaderTitle={leaders.find((l) => l.id === drawingLeaderId)?.title || ''}
          onClose={() => setDrawingLeaderId(null)}
          onSave={(pngDataUrl) => handleSaveDrawnSignature(drawingLeaderId, pngDataUrl)}
        />
      )}
    </div>
  );
};
