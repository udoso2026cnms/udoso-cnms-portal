import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileDown,
  Loader2,
  Mail,
  MapPin,
  Phone,
  QrCode,
  RotateCcw,
  Share2,
  Sliders,
  Upload,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import xmasEmeraldBg from '../assets/images/cnms_xmas_bg_1798128619706.jpg';
import xmasNavyBg from '../assets/images/cnms_xmas_navy_bg_1798129783530.jpg';
import { useAuth } from '../contexts/AuthContext';
import { db } from '../lib/firebase';
import { captureElementToPng, compressImageToDataUrl } from '../lib/imageUtils';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';

type HolidayThemeId = 'midnight_gold' | 'emerald_gold' | 'burgundy_gold';
type PortraitFrameStyle = 'arch' | 'circle';
type PortraitFinish = 'studio' | 'warm_gold' | 'natural';
type QrMode = 'vcard' | 'text' | 'none';
type LeaderSlot = 'gavana' | 'naibu' | 'kmm';

interface HolidayTheme {
  id: HolidayThemeId;
  label: string;
  artwork?: string;
  bgGradient: string;
  veilGradient: string;
  accentHex: string;
  accentSoftHex: string;
  panelBg: string;
  portraitBackdrop: string;
  borderHex: string;
  textHex: string;
  subTextHex: string;
  ribbonBg: string;
  ribbonText: string;
  qrDark: string;
}

const HOLIDAY_THEMES: HolidayTheme[] = [
  {
    id: 'midnight_gold',
    label: 'Bluu ya Kiofisi & Dhahabu',
    artwork: xmasNavyBg,
    bgGradient: 'linear-gradient(160deg, #06152B 0%, #0E2A54 52%, #040D1B 100%)',
    veilGradient:
      'radial-gradient(ellipse at 50% 42%, rgba(8, 28, 58, 0.22) 0%, rgba(4, 14, 30, 0.62) 100%)',
    accentHex: '#F0CB78',
    accentSoftHex: '#FAEBC3',
    panelBg: 'rgba(5, 19, 42, 0.66)',
    portraitBackdrop: 'linear-gradient(180deg, #1E3A6A 0%, #0B1F3F 62%, #061224 100%)',
    borderHex: 'rgba(240, 203, 120, 0.6)',
    textHex: '#FFFFFF',
    subTextHex: '#DCE6F5',
    ribbonBg: 'linear-gradient(90deg, rgba(240,203,120,0.16), rgba(240,203,120,0.34), rgba(240,203,120,0.16))',
    ribbonText: '#FAEBC3',
    qrDark: '#071A38',
  },
  {
    id: 'emerald_gold',
    label: 'Kijani & Dhahabu',
    artwork: xmasEmeraldBg,
    bgGradient: 'linear-gradient(160deg, #06281F 0%, #0D3D30 50%, #041914 100%)',
    veilGradient:
      'radial-gradient(ellipse at 50% 42%, rgba(6, 42, 32, 0.24) 0%, rgba(3, 20, 15, 0.62) 100%)',
    accentHex: '#E8C574',
    accentSoftHex: '#F7E7BD',
    panelBg: 'rgba(5, 29, 22, 0.66)',
    portraitBackdrop: 'linear-gradient(180deg, #145341 0%, #082920 62%, #041611 100%)',
    borderHex: 'rgba(232, 197, 116, 0.6)',
    textHex: '#FFFFFF',
    subTextHex: '#E2EBE6',
    ribbonBg: 'linear-gradient(90deg, rgba(232,197,116,0.16), rgba(232,197,116,0.34), rgba(232,197,116,0.16))',
    ribbonText: '#F7E7BD',
    qrDark: '#06281F',
  },
  {
    id: 'burgundy_gold',
    label: 'Mvinje & Dhahabu',
    bgGradient: 'linear-gradient(160deg, #3A0A16 0%, #5B1224 48%, #22040C 100%)',
    veilGradient:
      'radial-gradient(ellipse at 50% 28%, rgba(255, 232, 185, 0.08) 0%, rgba(16, 2, 7, 0.45) 100%)',
    accentHex: '#EFC97D',
    accentSoftHex: '#FAEBCA',
    panelBg: 'rgba(42, 6, 15, 0.66)',
    portraitBackdrop: 'linear-gradient(180deg, #6E1B31 0%, #3A0A17 62%, #1C040A 100%)',
    borderHex: 'rgba(239, 201, 125, 0.58)',
    textHex: '#FFFFFF',
    subTextHex: '#F2E0E4',
    ribbonBg: 'linear-gradient(90deg, rgba(239,201,125,0.16), rgba(239,201,125,0.34), rgba(239,201,125,0.16))',
    ribbonText: '#FAEBCA',
    qrDark: '#3A0A16',
  },
];

const LOCAL_PHOTO_KEYS: Record<LeaderSlot, string> = {
  gavana: 'udoso_holiday_photo_paul_mashini_v1',
  naibu: 'udoso_holiday_photo_judemarry_v1',
  kmm: 'udoso_holiday_photo_michael_v1',
};

const LOCAL_PREFS_KEY = 'udoso_holiday_studio_prefs_v2';

interface PortraitTuning {
  zoom: number;
  posX: number;
  posY: number;
}

interface StoredPrefs {
  phones: Record<LeaderSlot, string>;
  officeLocation: string;
  officeEmail: string;
  tuning: Record<LeaderSlot, PortraitTuning>;
  portraitStyle: PortraitFrameStyle;
  portraitFinish: PortraitFinish;
  qrMode: QrMode;
  themeId: HolidayThemeId;
}

const DEFAULT_PREFS: StoredPrefs = {
  phones: {
    gavana: '',
    naibu: '',
    kmm: '0774 303 194',
  },
  officeLocation: 'Block 11, Room 15',
  officeEmail: 'udoso@udom.ac.tz',
  tuning: {
    gavana: { zoom: 1.05, posX: 50, posY: 18 },
    naibu: { zoom: 1.05, posX: 50, posY: 18 },
    kmm: { zoom: 1.05, posX: 50, posY: 18 },
  },
  portraitStyle: 'arch',
  portraitFinish: 'studio',
  qrMode: 'vcard',
  themeId: 'midnight_gold',
};

const DEFAULT_COPY = {
  kicker: 'Salamu Rasmi za Sikukuu · 2026 / 2027',
  headlineTop: 'Heri ya Krismasi',
  headlineBottom: 'na Mwaka Mpya!',
  mainMessage:
    'Tunasimama pamoja nanyi katika kila hatua. Ofisi ya Gavana CNMS inawatakia wanafunzi wote heri ya Krismasi yenye amani, upendo na furaha, na Mwaka Mpya wa 2027 uliojaa afya njema, hekima, mshikamano na mafanikio tele katika masomo yenu.',
  travelTitle: 'Kwa Waliosafiri Nyumbani',
  travelText:
    'Tunawatakia safari njema, salama na zenye baraka mnaposherehekea sikukuu hizi pamoja na familia na wapendwa wenu.',
  campusTitle: 'Kwa Waliobaki Chuoni',
  campusText:
    'Tunawatakia Krismasi njema yenye furaha, utulivu na faraja — tuko pamoja nanyi, nyinyi ni fahari ya familia yetu ya CNMS.',
  openDoorText:
    'Tuko pamoja nanyi muda wote — Ofisi ya Gavana CNMS iko wazi kuwasikiliza, kuwahudumia na kushirikiana nanyi.',
};

function readLocalPhoto(key: string): string {
  try {
    const val = window.localStorage.getItem(key) || '';
    return val.startsWith('data:image/') ? val : '';
  } catch {
    return '';
  }
}

function readLocalPrefs(): StoredPrefs {
  try {
    const raw = window.localStorage.getItem(LOCAL_PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<StoredPrefs>;
    return {
      phones: { ...DEFAULT_PREFS.phones, ...(parsed.phones || {}) },
      officeLocation: parsed.officeLocation || DEFAULT_PREFS.officeLocation,
      officeEmail: parsed.officeEmail || DEFAULT_PREFS.officeEmail,
      tuning: {
        gavana: { ...DEFAULT_PREFS.tuning.gavana, ...(parsed.tuning?.gavana || {}) },
        naibu: { ...DEFAULT_PREFS.tuning.naibu, ...(parsed.tuning?.naibu || {}) },
        kmm: { ...DEFAULT_PREFS.tuning.kmm, ...(parsed.tuning?.kmm || {}) },
      },
      portraitStyle: parsed.portraitStyle || DEFAULT_PREFS.portraitStyle,
      portraitFinish: parsed.portraitFinish || DEFAULT_PREFS.portraitFinish,
      qrMode: parsed.qrMode || DEFAULT_PREFS.qrMode,
      themeId: parsed.themeId || DEFAULT_PREFS.themeId,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function getInitials(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0])
    .join('')
    .toUpperCase();
}

function shortDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 2) return fullName;
  return `${parts[0]} ${parts[1][0]}. ${parts[parts.length - 1]}`;
}

function formatCleanPhone(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 10 && digits.startsWith('0')) {
    return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  }
  return trimmed;
}

function getPortraitFilter(finish: PortraitFinish): string {
  if (finish === 'studio') return 'contrast(1.06) brightness(1.05) saturate(1.04)';
  if (finish === 'warm_gold') return 'contrast(1.07) brightness(1.04) saturate(1.08) sepia(0.08)';
  return 'none';
}

function buildOfficeVCard(params: {
  gavanaName: string;
  gavanaPhone: string;
  naibuName: string;
  naibuPhone: string;
  kmmName: string;
  kmmPhone: string;
  officeLocation: string;
  officeEmail: string;
}): string {
  const lines = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    'FN:Ofisi ya Gavana CNMS - UDOSO',
    'ORG:UDOM CNMS;Ofisi ya Gavana (UDOSO 2026/2027)',
    'TITLE:Ofisi ya Gavana wa Ndaki ya Sayansi Asilia na Hisabati',
  ];
  const addTel = (phone: string, label: string) => {
    const clean = phone.trim().replace(/[^\d+]/g, '');
    if (!clean) return;
    lines.push(`TEL;TYPE=CELL,VOICE:${clean}`);
    void label;
  };
  addTel(params.gavanaPhone, 'Gavana');
  addTel(params.naibuPhone, 'Naibu Gavana');
  addTel(params.kmmPhone, 'Katibu Mkuu');
  if (params.officeEmail.trim()) {
    lines.push(`EMAIL:${params.officeEmail.trim()}`);
  }
  lines.push(`ADR;TYPE=WORK:;;${params.officeLocation.trim()};Dodoma;;259;Tanzania`);
  const noteParts = [
    `Gavana: ${params.gavanaName}${params.gavanaPhone.trim() ? ` (${formatCleanPhone(params.gavanaPhone)})` : ''}`,
    `Naibu Gavana: ${params.naibuName}${params.naibuPhone.trim() ? ` (${formatCleanPhone(params.naibuPhone)})` : ''}`,
    `Katibu Mkuu Mtendaji: ${params.kmmName}${params.kmmPhone.trim() ? ` (${formatCleanPhone(params.kmmPhone)})` : ''}`,
  ];
  lines.push(`NOTE:${noteParts.join(' | ')}`);
  lines.push('END:VCARD');
  return lines.join('\n');
}

function buildOfficePlainQrText(params: {
  gavanaName: string;
  gavanaPhone: string;
  naibuName: string;
  naibuPhone: string;
  kmmName: string;
  kmmPhone: string;
  officeLocation: string;
  officeEmail: string;
}): string {
  return [
    'OFISI YA GAVANA CNMS - UDOSO 2026/2027',
    `Mahali: ${params.officeLocation} (CNMS, UDOM)`,
    `Gavana: ${params.gavanaName}${params.gavanaPhone.trim() ? ` - ${formatCleanPhone(params.gavanaPhone)}` : ''}`,
    `Naibu Gavana: ${params.naibuName}${params.naibuPhone.trim() ? ` - ${formatCleanPhone(params.naibuPhone)}` : ''}`,
    `Katibu Mkuu Mtendaji: ${params.kmmName}${params.kmmPhone.trim() ? ` - ${formatCleanPhone(params.kmmPhone)}` : ''}`,
    `Barua Pepe: ${params.officeEmail}`,
  ].join('\n');
}

const POSTER_W = 760;
const POSTER_H = 980;

export interface HolidayPosterAiPrefill {
  id: number;
  headline?: string;
  message?: string;
  themeId?: HolidayThemeId;
}

export interface HolidayPosterStudioProps {
  aiPrefill?: HolidayPosterAiPrefill | null;
  onConsumeAiPrefill?: () => void;
}

export const HolidayPosterStudio: React.FC<HolidayPosterStudioProps> = ({
  aiPrefill,
  onConsumeAiPrefill,
}) => {
  const { firebaseUser, userAccount, branding, leaders, leaderSignatures, isAdmin } = useAuth();

  const initialPrefs = useMemo(() => readLocalPrefs(), []);
  const [themeId, setThemeId] = useState<HolidayThemeId>(initialPrefs.themeId);
  const [portraitStyle, setPortraitStyle] = useState<PortraitFrameStyle>(
    initialPrefs.portraitStyle,
  );
  const [portraitFinish, setPortraitFinish] = useState<PortraitFinish>(
    initialPrefs.portraitFinish,
  );
  const [qrMode, setQrMode] = useState<QrMode>(initialPrefs.qrMode);
  const [phones, setPhones] = useState<Record<LeaderSlot, string>>(initialPrefs.phones);
  const [officeLocation, setOfficeLocation] = useState(initialPrefs.officeLocation);
  const [officeEmail, setOfficeEmail] = useState(initialPrefs.officeEmail);
  const [tuning, setTuning] = useState<Record<LeaderSlot, PortraitTuning>>(initialPrefs.tuning);
  const [copy, setCopy] = useState(DEFAULT_COPY);

  useEffect(() => {
    if (!aiPrefill) return;
    if (aiPrefill.themeId) setThemeId(aiPrefill.themeId);
    if (aiPrefill.headline || aiPrefill.message) {
      setCopy((prev) => ({
        ...prev,
        ...(aiPrefill.headline ? { headlineTop: aiPrefill.headline } : {}),
        ...(aiPrefill.message ? { mainMessage: aiPrefill.message } : {}),
      }));
    }
    onConsumeAiPrefill?.();
  }, [aiPrefill, onConsumeAiPrefill]);

  const [localPhotos, setLocalPhotos] = useState<Record<LeaderSlot, string>>(() => ({
    gavana: readLocalPhoto(LOCAL_PHOTO_KEYS.gavana),
    naibu: readLocalPhoto(LOCAL_PHOTO_KEYS.naibu),
    kmm: readLocalPhoto(LOCAL_PHOTO_KEYS.kmm),
  }));
  const [fetchedPhotos, setFetchedPhotos] = useState<Record<LeaderSlot, string>>({
    gavana: '',
    naibu: '',
    kmm: '',
  });
  const [loadingProfiles, setLoadingProfiles] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [activeTuneSlot, setActiveTuneSlot] = useState<LeaderSlot>('gavana');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const posterRef = useRef<HTMLDivElement | null>(null);
  const inputRefs = useRef<Record<LeaderSlot, HTMLInputElement | null>>({
    gavana: null,
    naibu: null,
    kmm: null,
  });

  // Save user preferences cleanly in localStorage
  useEffect(() => {
    try {
      const payload: StoredPrefs = {
        phones,
        officeLocation,
        officeEmail,
        tuning,
        portraitStyle,
        portraitFinish,
        qrMode,
        themeId,
      };
      window.localStorage.setItem(LOCAL_PREFS_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }, [phones, officeLocation, officeEmail, tuning, portraitStyle, portraitFinish, qrMode, themeId]);

  // Pull fresh leaderAssets portraits & (for Admin) any saved leader private phones from Firestore
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    let cancelled = false;
    setLoadingProfiles(true);

    const loadLeaderData = async () => {
      try {
        const [gSnap, nSnap, kSnap, gPlaque, nPlaque, kPlaque] = await Promise.all([
          getDoc(doc(db, 'leaderAssets', 'paul_mashini')).catch(() => null),
          getDoc(doc(db, 'leaderAssets', 'judemarry_methodius')).catch(() => null),
          getDoc(doc(db, 'leaderAssets', 'michael_jibulika')).catch(() => null),
          getDoc(doc(db, 'publicLeaderPlaques', 'paul_mashini')).catch(() => null),
          getDoc(doc(db, 'publicLeaderPlaques', 'judemarry_methodius')).catch(() => null),
          getDoc(doc(db, 'publicLeaderPlaques', 'michael_jibulika')).catch(() => null),
        ]);
        if (cancelled) return;
        setFetchedPhotos({
          gavana:
            (gSnap?.exists() && (gSnap.data()?.photoDataUrl as string)) ||
            (gPlaque?.exists() && (gPlaque.data()?.photoDataUrl as string)) ||
            '',
          naibu:
            (nSnap?.exists() && (nSnap.data()?.photoDataUrl as string)) ||
            (nPlaque?.exists() && (nPlaque.data()?.photoDataUrl as string)) ||
            '',
          kmm:
            (kSnap?.exists() && (kSnap.data()?.photoDataUrl as string)) ||
            (kPlaque?.exists() && (kPlaque.data()?.photoDataUrl as string)) ||
            '',
        });

        let gPhone = (gPlaque?.exists() && (gPlaque.data()?.phone as string)) || '';
        let nPhone = (nPlaque?.exists() && (nPlaque.data()?.phone as string)) || '';
        let kPhone = (kPlaque?.exists() && (kPlaque.data()?.phone as string)) || '';

        if (isAdmin) {
          const [gp, np, kp] = await Promise.all([
            getDoc(doc(db, 'leaders', 'paul_mashini', 'private', 'contact')).catch(() => null),
            getDoc(doc(db, 'leaders', 'judemarry_methodius', 'private', 'contact')).catch(() => null),
            getDoc(doc(db, 'leaders', 'michael_jibulika', 'private', 'contact')).catch(() => null),
          ]);
          if (cancelled) return;
          gPhone = gPhone || ((gp?.exists() && (gp.data()?.phone as string)) || '');
          nPhone = nPhone || ((np?.exists() && (np.data()?.phone as string)) || '');
          kPhone = kPhone || ((kp?.exists() && (kp.data()?.phone as string)) || '');
        }

        setPhones((prev) => ({
          gavana: prev.gavana.trim() || gPhone,
          naibu: prev.naibu.trim() || nPhone,
          kmm: prev.kmm.trim() || kPhone || '0774 303 194',
        }));
      } finally {
        if (!cancelled) setLoadingProfiles(false);
      }
    };

    void loadLeaderData();
    return () => {
      cancelled = true;
    };
  }, [firebaseUser, userAccount?.active, isAdmin]);

  const activeTheme =
    HOLIDAY_THEMES.find((t) => t.id === themeId) || HOLIDAY_THEMES[0];

  const gavanaLeader = useMemo(
    () =>
      leaders.find((l) => l.id === 'paul_mashini') || {
        id: 'paul_mashini',
        fullName: 'Paul Elias Mashini',
        title: 'Gavana wa CNMS',
      },
    [leaders],
  );
  const naibuLeader = useMemo(
    () =>
      leaders.find((l) => l.id === 'judemarry_methodius') || {
        id: 'judemarry_methodius',
        fullName: 'Judemarry Methodius',
        title: 'Naibu Gavana',
      },
    [leaders],
  );
  const kmmLeader = useMemo(
    () =>
      leaders.find((l) => l.id === 'michael_jibulika') || {
        id: 'michael_jibulika',
        fullName: 'Michael Fabian Jibulika',
        title: 'Katibu Mkuu Mtendaji',
      },
    [leaders],
  );

  // Build crisp live QR code with ALL office contacts
  useEffect(() => {
    if (qrMode === 'none') {
      setQrDataUrl('');
      return;
    }
    let cancelled = false;
    const payload =
      qrMode === 'vcard'
        ? buildOfficeVCard({
            gavanaName: gavanaLeader.fullName,
            gavanaPhone: phones.gavana,
            naibuName: naibuLeader.fullName,
            naibuPhone: phones.naibu,
            kmmName: kmmLeader.fullName,
            kmmPhone: phones.kmm,
            officeLocation,
            officeEmail,
          })
        : buildOfficePlainQrText({
            gavanaName: gavanaLeader.fullName,
            gavanaPhone: phones.gavana,
            naibuName: naibuLeader.fullName,
            naibuPhone: phones.naibu,
            kmmName: kmmLeader.fullName,
            kmmPhone: phones.kmm,
            officeLocation,
            officeEmail,
          });

    void QRCode.toDataURL(payload, {
      width: 260,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: activeTheme.qrDark, light: '#FFFFFF' },
    })
      .then((url) => {
        if (!cancelled) setQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setQrDataUrl('');
      });

    return () => {
      cancelled = true;
    };
  }, [
    qrMode,
    gavanaLeader.fullName,
    naibuLeader.fullName,
    kmmLeader.fullName,
    phones,
    officeLocation,
    officeEmail,
    activeTheme.qrDark,
  ]);

  const profilePhotos: Record<LeaderSlot, string> = {
    gavana: fetchedPhotos.gavana || leaderSignatures.paul_mashini?.photoDataUrl || '',
    naibu: fetchedPhotos.naibu || leaderSignatures.judemarry_methodius?.photoDataUrl || '',
    kmm: fetchedPhotos.kmm || leaderSignatures.michael_jibulika?.photoDataUrl || '',
  };

  const displayPhotos: Record<LeaderSlot, string> = {
    gavana: localPhotos.gavana || profilePhotos.gavana,
    naibu: localPhotos.naibu || profilePhotos.naibu,
    kmm: localPhotos.kmm || profilePhotos.kmm,
  };

  const handleUploadLeaderPhoto = async (slot: LeaderSlot, file: File | undefined) => {
    if (!file) return;
    setFeedback(null);
    setBusyAction(`upload_${slot}`);
    try {
      const dataUrl = await compressImageToDataUrl(file, {
        maxDim: 600,
        maxBytes: 190_000,
        preserveAlpha: false,
      });

      try {
        window.localStorage.setItem(LOCAL_PHOTO_KEYS[slot], dataUrl);
      } catch {
        // ignore storage quota errors
      }
      setLocalPhotos((prev) => ({ ...prev, [slot]: dataUrl }));
      setActiveTuneSlot(slot);

      // Persist Gavana portrait to Firestore leaderAssets/paul_mashini when Admin
      if (slot === 'gavana' && isAdmin && firebaseUser && dataUrl.length <= 215_000) {
        try {
          await setDoc(
            doc(db, 'leaderAssets', 'paul_mashini'),
            {
              leaderId: 'paul_mashini',
              photoDataUrl: dataUrl,
              updatedByUid: firebaseUser.uid,
              updatedAt: serverTimestamp(),
            },
            { merge: true },
          );
          setFetchedPhotos((prev) => ({ ...prev, gavana: dataUrl }));
          setFeedback({
            type: 'ok',
            text: 'Picha ya Gavana (Paul Elias Mashini) imepakiwa na kuhifadhiwa kwenye mfumo!',
          });
          return;
        } catch (err) {
          console.warn('Could not sync Gavana portrait to Firestore:', err);
        }
      }

      setFeedback({
        type: 'ok',
        text:
          slot === 'gavana'
            ? 'Picha ya Gavana imewekwa kikamilifu! Unaweza kurekebisha zoom au mkao wake hapa chini.'
            : 'Picha imewekwa kikamilifu! Unaweza kurekebisha zoom au mkao wake hapa chini.',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kupakia picha.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleResetPhoto = (slot: LeaderSlot) => {
    try {
      window.localStorage.removeItem(LOCAL_PHOTO_KEYS[slot]);
    } catch {
      // ignore
    }
    setLocalPhotos((prev) => ({ ...prev, [slot]: '' }));
  };

  const handleDownloadPng = async () => {
    if (!posterRef.current) return;
    setBusyAction('png');
    setFeedback(null);
    try {
      const dataUrl = await captureElementToPng(posterRef.current, { pixelRatio: 2.5 });
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = 'OFISI_YA_GAVANA_CNMS_Krismasi_Mwaka_Mpya_2026_2027.png';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setFeedback({
        type: 'ok',
        text: 'Poster ya Ofisi ya Gavana CNMS imepakuliwa (PNG ubora wa juu) — tayari kutuma WhatsApp!',
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kupakua poster.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadPdf = async () => {
    if (!posterRef.current) return;
    setBusyAction('pdf');
    setFeedback(null);
    try {
      const dataUrl = await captureElementToPng(posterRef.current, { pixelRatio: 2.5 });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      const pageW = 210;
      const pageH = 297;
      const maxW = 194;
      const maxH = 278;
      let w = maxW;
      let h = (w * POSTER_H) / POSTER_W;
      if (h > maxH) {
        h = maxH;
        w = (h * POSTER_W) / POSTER_H;
      }
      pdf.addImage(dataUrl, 'PNG', (pageW - w) / 2, (pageH - h) / 2, w, h);
      pdf.save('OFISI_YA_GAVANA_CNMS_Krismasi_Mwaka_Mpya_2026_2027.pdf');
      setFeedback({ type: 'ok', text: 'Poster (PDF ya A4) imepakuliwa kikamilifu!' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kupakua PDF.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleShareWhatsApp = async () => {
    if (!posterRef.current) return;
    setBusyAction('share');
    setFeedback(null);
    const contactLines = [
      `• Gavana (${gavanaLeader.fullName})${phones.gavana.trim() ? `: ${formatCleanPhone(phones.gavana)}` : ''}`,
      `• Naibu Gavana (${naibuLeader.fullName})${phones.naibu.trim() ? `: ${formatCleanPhone(phones.naibu)}` : ''}`,
      `• Katibu Mkuu (${kmmLeader.fullName})${phones.kmm.trim() ? `: ${formatCleanPhone(phones.kmm)}` : ''}`,
    ].join('\n');
    const caption = `*${copy.headlineTop} ${copy.headlineBottom}*\n*OFISI YA GAVANA CNMS — UDOSO 2026/2027*\n\n${copy.mainMessage}\n\n• *${copy.travelTitle}:* ${copy.travelText}\n• *${copy.campusTitle}:* ${copy.campusText}\n\n_${copy.openDoorText}_\n\n*Mawasiliano (${officeLocation}):*\n${contactLines}\nBarua Pepe: ${officeEmail}`;
    try {
      const dataUrl = await captureElementToPng(posterRef.current, { pixelRatio: 2.2 });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], 'OFISI_YA_GAVANA_CNMS_Krismasi_Mwaka_Mpya.png', {
        type: 'image/png',
      });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${copy.headlineTop} ${copy.headlineBottom}`,
          text: caption,
          files: [file],
        });
        setFeedback({ type: 'ok', text: 'Poster imeshirikishwa kikamilifu!' });
      } else {
        await navigator.clipboard?.writeText(caption);
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = 'OFISI_YA_GAVANA_CNMS_Krismasi_Mwaka_Mpya_2026_2027.png';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setFeedback({
          type: 'ok',
          text: 'Poster imepakuliwa na ujumbe umenakiliwa — tuma moja kwa moja kwenye makundi ya WhatsApp!',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kushiriki poster.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const renderLeaderPortrait = (params: {
    slot: LeaderSlot;
    name: string;
    role: string;
    isCenter?: boolean;
  }) => {
    const photoUrl = displayPhotos[params.slot];
    const tune = tuning[params.slot];
    const filterCss = getPortraitFilter(portraitFinish);

    if (portraitStyle === 'arch') {
      const w = params.isCenter ? 196 : 172;
      const imgH = params.isCenter ? 186 : 160;
      return (
        <div
          className={`flex flex-col items-center text-center ${
            params.isCenter ? '-translate-y-3' : ''
          }`}
          style={{ width: w }}
        >
          {/* Executive Arched Studio Frame */}
          <div
            className="w-full p-[2.5px] shadow-[0_18px_36px_rgba(0,0,0,0.48)]"
            style={{
              borderRadius: `${Math.round(w / 2)}px ${Math.round(w / 2)}px 16px 16px`,
              background: `linear-gradient(155deg, ${activeTheme.accentSoftHex}, ${activeTheme.accentHex}, #7C5B1A)`,
            }}
          >
            <div
              className="relative w-full overflow-hidden flex items-center justify-center"
              style={{
                height: imgH,
                borderRadius: `${Math.round(w / 2) - 2}px ${Math.round(w / 2) - 2}px 14px 14px`,
                background: activeTheme.portraitBackdrop,
              }}
            >
              {photoUrl ? (
                <>
                  <img
                    src={photoUrl}
                    alt={params.name}
                    className="w-full h-full object-cover"
                    style={{
                      objectPosition: `${tune.posX}% ${tune.posY}%`,
                      transform: `scale(${tune.zoom})`,
                      transformOrigin: `${tune.posX}% ${tune.posY}%`,
                      filter: filterCss,
                    }}
                  />
                  {/* Soft executive studio lighting & edge vignette */}
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(ellipse at 50% 24%, rgba(255,244,214,0.14) 0%, rgba(0,0,0,0) 52%, rgba(4,12,26,0.52) 100%)',
                      boxShadow: 'inset 0 0 26px rgba(4,12,26,0.44)',
                    }}
                  />
                  <div
                    className="absolute inset-x-0 bottom-0 h-14 pointer-events-none"
                    style={{
                      background:
                        'linear-gradient(180deg, rgba(4,12,26,0) 0%, rgba(4,12,26,0.72) 100%)',
                    }}
                  />
                </>
              ) : (
                <div className="flex flex-col items-center justify-center text-center px-3">
                  <span
                    className="font-festive-serif font-bold tracking-wider"
                    style={{
                      color: activeTheme.accentHex,
                      fontSize: params.isCenter ? '42px' : '32px',
                    }}
                  >
                    {getInitials(params.name)}
                  </span>
                  <span
                    className="text-[10.5px] font-medium mt-1 leading-tight"
                    style={{ color: activeTheme.subTextHex }}
                  >
                    Pakia picha ya kiofisi
                  </span>
                </div>
              )}

              {/* Crisp Executive Bottom Plate inside Frame */}
              <div
                className="absolute inset-x-0 bottom-0 px-2 pb-2 pt-3 text-center"
                style={{
                  background: photoUrl
                    ? 'transparent'
                    : 'rgba(0,0,0,0.22)',
                }}
              >
                <p
                  className="font-bold leading-[1.16] tracking-tight drop-shadow-[0_1px_3px_rgba(0,0,0,0.85)]"
                  style={{
                    color: '#FFFFFF',
                    fontSize: params.isCenter ? '13.5px' : '12px',
                  }}
                >
                  {params.name}
                </p>
                <p
                  className="font-semibold uppercase tracking-[0.06em] mt-0.5 leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]"
                  style={{
                    color: activeTheme.accentSoftHex,
                    fontSize: params.isCenter ? '10px' : '9.2px',
                  }}
                >
                  {params.role}
                </p>
              </div>
            </div>
          </div>
        </div>
      );
    }

    // Classic Circle Halo Style
    const sizePx = params.isCenter ? 148 : 124;
    return (
      <div
        className={`flex flex-col items-center text-center ${
          params.isCenter ? '-translate-y-3 w-[206px]' : 'w-[180px]'
        }`}
      >
        <div
          className="rounded-full p-[3.5px] shadow-[0_16px_32px_rgba(0,0,0,0.48)]"
          style={{
            background: `linear-gradient(145deg, ${activeTheme.accentSoftHex}, ${activeTheme.accentHex}, #7C5B1A)`,
            width: sizePx + 7,
            height: sizePx + 7,
          }}
        >
          <div
            className="relative w-full h-full rounded-full overflow-hidden flex items-center justify-center"
            style={{ background: activeTheme.portraitBackdrop }}
          >
            {photoUrl ? (
              <>
                <img
                  src={photoUrl}
                  alt={params.name}
                  className="w-full h-full object-cover"
                  style={{
                    objectPosition: `${tune.posX}% ${tune.posY}%`,
                    transform: `scale(${tune.zoom})`,
                    transformOrigin: `${tune.posX}% ${tune.posY}%`,
                    filter: filterCss,
                  }}
                />
                <div
                  className="absolute inset-0 pointer-events-none"
                  style={{
                    background:
                      'radial-gradient(ellipse at 50% 28%, rgba(255,244,214,0.14) 0%, rgba(0,0,0,0) 54%, rgba(4,12,26,0.44) 100%)',
                    boxShadow: 'inset 0 0 22px rgba(4,12,26,0.38)',
                  }}
                />
              </>
            ) : (
              <div className="flex flex-col items-center justify-center text-center px-2">
                <span
                  className="font-festive-serif font-bold tracking-wider"
                  style={{
                    color: activeTheme.accentHex,
                    fontSize: params.isCenter ? '36px' : '28px',
                  }}
                >
                  {getInitials(params.name)}
                </span>
                <span
                  className="text-[10px] font-medium mt-0.5 leading-tight"
                  style={{ color: activeTheme.subTextHex }}
                >
                  Pakia picha
                </span>
              </div>
            )}
          </div>
        </div>

        <p
          className="mt-2 font-bold leading-tight tracking-tight"
          style={{
            color: '#FFFFFF',
            fontSize: params.isCenter ? '14.5px' : '13px',
          }}
        >
          {params.name}
        </p>
        <p
          className="mt-0.5 font-semibold uppercase tracking-[0.06em] leading-tight"
          style={{
            color: activeTheme.accentHex,
            fontSize: params.isCenter ? '10.5px' : '9.5px',
          }}
        >
          {params.role}
        </p>
      </div>
    );
  };

  const leaderSlotsMeta: Array<{
    slot: LeaderSlot;
    label: string;
    fullName: string;
    role: string;
  }> = [
    {
      slot: 'gavana',
      label: '1. Gavana',
      fullName: gavanaLeader.fullName,
      role: 'Gavana wa CNMS',
    },
    {
      slot: 'naibu',
      label: '2. Naibu Gavana',
      fullName: naibuLeader.fullName,
      role: 'Naibu Gavana',
    },
    {
      slot: 'kmm',
      label: '3. Katibu Mkuu',
      fullName: kmmLeader.fullName,
      role: 'Katibu Mkuu Mtendaji',
    },
  ];

  const activeMeta = leaderSlotsMeta.find((m) => m.slot === activeTuneSlot) || leaderSlotsMeta[0];

  return (
    <div className="space-y-5">
      {/* Studio Action Header */}
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Poster ya Krismasi &amp; Mwaka Mpya · Ofisi ya Gavana CNMS
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Muonekano wa kiofisi wenye fremu za studio, mawasiliano ya viongozi wote watatu na QR code ya kuhifadhi mawasiliano ya Ofisi ya Gavana CNMS.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadPng()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#16345c] rounded-lg disabled:opacity-60"
          >
            {busyAction === 'png' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5 text-amber-300" />
            )}
            Pakua Poster (PNG)
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleDownloadPdf()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg disabled:opacity-60"
          >
            {busyAction === 'pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileDown className="w-3.5 h-3.5" />
            )}
            Pakua PDF
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleShareWhatsApp()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-800 hover:bg-emerald-900 rounded-lg disabled:opacity-60"
          >
            {busyAction === 'share' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Share2 className="w-3.5 h-3.5" />
            )}
            Shiriki WhatsApp
          </button>
        </div>
      </div>

      {feedback && (
        <div
          className={`px-4 py-3 rounded-xl text-xs sm:text-sm font-medium border flex items-center gap-2 ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback.text}</span>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Panel */}
        <div className="xl:col-span-4 space-y-5 bg-white border border-slate-200 rounded-2xl p-5">
          {/* Theme Picker */}
          <div className="space-y-2">
            <p className="text-xs font-bold text-slate-800">Rangi &amp; Mandhari ya Ofisi</p>
            <div className="grid grid-cols-3 gap-2">
              {HOLIDAY_THEMES.map((t) => {
                const active = t.id === themeId;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setThemeId(t.id)}
                    className={`rounded-xl p-2 text-left border transition-colors ${
                      active
                        ? 'border-[#0B1F3A] bg-blue-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div
                      className="h-6 rounded-md w-full mb-1.5"
                      style={{ background: t.bgGradient }}
                    />
                    <p className="text-[11px] font-semibold text-slate-800 leading-tight">
                      {t.label}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Portrait Style & Finish */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <Sliders className="w-3.5 h-3.5 text-[#0B1F3A]" />
              Muonekano wa Picha za Kiofisi
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPortraitStyle('arch')}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  portraitStyle === 'arch'
                    ? 'bg-[#0B1F3A] text-amber-300 border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Archi ya Kiofisi
              </button>
              <button
                type="button"
                onClick={() => setPortraitStyle('circle')}
                className={`py-1.5 px-2.5 rounded-lg text-[11px] font-bold border transition-colors ${
                  portraitStyle === 'circle'
                    ? 'bg-[#0B1F3A] text-amber-300 border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                Mduara wa Dhahabu
              </button>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  ['studio', 'Studio'],
                  ['warm_gold', 'Dhahabu'],
                  ['natural', 'Asili'],
                ] as Array<[PortraitFinish, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setPortraitFinish(id)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                    portraitFinish === id
                      ? 'bg-amber-50 border-amber-500 text-amber-950'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Leader Portraits + Uploads */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <p className="text-xs font-bold text-slate-800">
              Picha za Viongozi (Ofisi ya Gavana CNMS)
            </p>

            {leaderSlotsMeta.map((meta) => {
              const photo = displayPhotos[meta.slot];
              const isOverride = Boolean(localPhotos[meta.slot]);
              const hasProfile = Boolean(profilePhotos[meta.slot]);
              const isGavana = meta.slot === 'gavana';
              const isSelected = activeTuneSlot === meta.slot;
              return (
                <div
                  key={meta.slot}
                  onClick={() => setActiveTuneSlot(meta.slot)}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-colors ${
                    isGavana && !photo
                      ? 'bg-amber-50 border-amber-300'
                      : isSelected
                        ? 'bg-blue-50/60 border-[#0B1F3A]/40'
                        : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      {photo ? (
                        <img
                          src={photo}
                          alt={meta.fullName}
                          className="w-9 h-9 rounded-full object-cover object-top border border-slate-300 shrink-0"
                        />
                      ) : (
                        <div className="w-9 h-9 rounded-full bg-slate-200 flex items-center justify-center text-[11px] font-bold text-slate-700 shrink-0">
                          {getInitials(meta.fullName)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {meta.label}: {shortDisplayName(meta.fullName)}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {isOverride
                            ? 'Picha mpya'
                            : hasProfile
                              ? 'Kutoka wasifu'
                              : loadingProfiles
                                ? 'Inapakia...'
                                : 'Haijapakiwa'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <input
                        ref={(el) => {
                          inputRefs.current[meta.slot] = el;
                        }}
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={(e) => {
                          void handleUploadLeaderPhoto(meta.slot, e.target.files?.[0]);
                          e.target.value = '';
                        }}
                      />
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={(e) => {
                          e.stopPropagation();
                          inputRefs.current[meta.slot]?.click();
                        }}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-bold rounded-lg cursor-pointer disabled:opacity-60 ${
                          isGavana
                            ? 'text-white bg-amber-700 hover:bg-amber-800'
                            : 'text-slate-700 bg-white border border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {busyAction === `upload_${meta.slot}` ? (
                          <Loader2 className="w-3 h-3 animate-spin" />
                        ) : (
                          <Upload className="w-3 h-3" />
                        )}
                        {photo ? 'Badili' : 'Pakia'}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}

            {/* Compact Fine-Tuning Sliders for Selected Leader Portrait */}
            {displayPhotos[activeTuneSlot] && (
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-800">
                    Rekebisha Fremu: {activeMeta.label}
                  </span>
                  <div className="flex items-center gap-2">
                    {localPhotos[activeTuneSlot] && (
                      <button
                        type="button"
                        onClick={() => handleResetPhoto(activeTuneSlot)}
                        className="text-slate-600 hover:underline font-semibold"
                      >
                        {profilePhotos[activeTuneSlot] ? 'Ya wasifu' : 'Ondoa'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        setTuning((prev) => ({
                          ...prev,
                          [activeTuneSlot]: { zoom: 1.05, posX: 50, posY: 18 },
                        }))
                      }
                      className="text-[#0B1F3A] hover:underline font-semibold"
                    >
                      Sawazisha
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-3 gap-2.5">
                  <label className="space-y-1">
                    <span className="text-[10.5px] font-semibold text-slate-600 block">
                      Zoom ({tuning[activeTuneSlot].zoom.toFixed(2)}×)
                    </span>
                    <input
                      type="range"
                      min={1}
                      max={1.7}
                      step={0.05}
                      value={tuning[activeTuneSlot].zoom}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTuning((prev) => ({
                          ...prev,
                          [activeTuneSlot]: { ...prev[activeTuneSlot], zoom: val },
                        }));
                      }}
                      className="w-full accent-[#0B1F3A]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] font-semibold text-slate-600 block">
                      Kushoto/Kulia
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={tuning[activeTuneSlot].posX}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTuning((prev) => ({
                          ...prev,
                          [activeTuneSlot]: { ...prev[activeTuneSlot], posX: val },
                        }));
                      }}
                      className="w-full accent-[#0B1F3A]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[10.5px] font-semibold text-slate-600 block">
                      Juu / Chini
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={2}
                      value={tuning[activeTuneSlot].posY}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setTuning((prev) => ({
                          ...prev,
                          [activeTuneSlot]: { ...prev[activeTuneSlot], posY: val },
                        }));
                      }}
                      className="w-full accent-[#0B1F3A]"
                    />
                  </label>
                </div>
              </div>
            )}
          </div>

          {/* All 3 Office Contacts + Scannable QR Code */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <p className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
              <QrCode className="w-3.5 h-3.5 text-[#0B1F3A]" />
              Mawasiliano ya Wote &amp; QR Code
            </p>
            <p className="text-[11px] text-slate-500 leading-relaxed">
              Weka namba za viongozi wote watatu ili zionekane kwenye poster na kwenye QR code ya Ofisi ya Gavana CNMS.
            </p>

            <div className="space-y-2">
              {leaderSlotsMeta.map((meta) => (
                <div key={`tel_${meta.slot}`} className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-slate-700 w-24 shrink-0">
                    {meta.label}:
                  </span>
                  <input
                    type="tel"
                    placeholder="Mfano: 07XX XXX XXX"
                    value={phones[meta.slot]}
                    onChange={(e) =>
                      setPhones((prev) => ({ ...prev, [meta.slot]: e.target.value }))
                    }
                    className="flex-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
                  />
                </div>
              ))}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <input
                  type="text"
                  placeholder="Block 11, Room 15"
                  value={officeLocation}
                  onChange={(e) => setOfficeLocation(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
                />
                <input
                  type="email"
                  placeholder="udoso@udom.ac.tz"
                  value={officeEmail}
                  onChange={(e) => setOfficeEmail(e.target.value)}
                  className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-1.5 pt-1">
              {(
                [
                  ['vcard', 'QR Hifadhi'],
                  ['text', 'QR Maandishi'],
                  ['none', 'Bila QR'],
                ] as Array<[QrMode, string]>
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setQrMode(mode)}
                  className={`py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                    qrMode === mode
                      ? 'bg-[#0B1F3A] text-amber-300 border-[#0B1F3A]'
                      : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Text Customization */}
          <div className="space-y-2.5 pt-3 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800">Hariri Maneno ya Poster</p>
              <button
                type="button"
                onClick={() => setCopy(DEFAULT_COPY)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 hover:text-slate-900"
              >
                <RotateCcw className="w-3 h-3" />
                Rejesha
              </button>
            </div>

            <textarea
              rows={3}
              aria-label="Ujumbe Mkuu"
              value={copy.mainMessage}
              onChange={(e) => setCopy((c) => ({ ...c, mainMessage: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
            />
            <textarea
              rows={2}
              aria-label="Kwa Waliosafiri Nyumbani"
              value={copy.travelText}
              onChange={(e) => setCopy((c) => ({ ...c, travelText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
            />
            <textarea
              rows={2}
              aria-label="Kwa Waliobaki Chuoni"
              value={copy.campusText}
              onChange={(e) => setCopy((c) => ({ ...c, campusText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
            />
            <input
              type="text"
              aria-label="Mstari wa Ofisi Iko Wazi"
              value={copy.openDoorText}
              onChange={(e) => setCopy((c) => ({ ...c, openDoorText: e.target.value }))}
              className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0B1F3A]"
            />
          </div>
        </div>

        {/* Live Poster Preview (760 x 980 -> crisp vertical shareable poster) */}
        <div className="xl:col-span-8 flex justify-center">
          <ResponsiveCanvasWrapper baseWidth={POSTER_W} baseHeight={POSTER_H}>
            <div
              ref={posterRef}
              className="relative overflow-hidden flex flex-col justify-between px-9 py-7 select-none"
              style={{
                width: POSTER_W,
                height: POSTER_H,
                background: activeTheme.bgGradient,
              }}
            >
              {/* Generated Executive Festive Artwork */}
              {activeTheme.artwork && (
                <img
                  src={activeTheme.artwork}
                  alt=""
                  className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                />
              )}

              {/* Subtle center veil for crisp typography */}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{ background: activeTheme.veilGradient }}
              />

              {/* Double Ornamental Champagne-Gold Border Frame */}
              <div
                className="absolute inset-[14px] pointer-events-none"
                style={{ border: `1.5px solid ${activeTheme.borderHex}` }}
              />
              <div
                className="absolute inset-[20px] pointer-events-none"
                style={{ border: `0.75px solid ${activeTheme.borderHex}`, opacity: 0.6 }}
              />

              {/* 1. INSTITUTIONAL HEADER — Prominently Branded OFISI YA GAVANA CNMS */}
              <div className="relative z-10 flex items-center justify-between gap-4 px-2">
                <div className="rounded-full bg-white/95 p-1 shadow-md shrink-0">
                  <UdomEmblem
                    dataUrl={branding.udomLogoDataUrl}
                    alt="Nembo ya UDOM"
                    size={58}
                  />
                </div>

                <div className="text-center flex-1">
                  <p
                    className="font-bold uppercase tracking-[0.14em]"
                    style={{ fontSize: '12.5px', color: activeTheme.accentSoftHex }}
                  >
                    CHUO KIKUU CHA DODOMA (UDOM)
                  </p>
                  <p
                    className="font-medium mt-0.5 tracking-wide"
                    style={{ fontSize: '11.5px', color: '#FFFFFF' }}
                  >
                    Ndaki ya Sayansi Asilia na Hisabati (CNMS) · UDOSO
                  </p>
                  <div
                    className="inline-block mt-1.5 px-5 py-1 rounded-full"
                    style={{
                      background: activeTheme.ribbonBg,
                      border: `1px solid ${activeTheme.borderHex}`,
                    }}
                  >
                    <p
                      className="font-extrabold uppercase tracking-[0.16em]"
                      style={{ fontSize: '12px', color: activeTheme.ribbonText }}
                    >
                      OFISI YA GAVANA CNMS
                    </p>
                  </div>
                </div>

                <div className="rounded-full bg-white/95 p-1 shadow-md shrink-0">
                  <UdosoEmblem
                    dataUrl={branding.udosoLogoDataUrl}
                    alt="Nembo ya UDOSO"
                    size={58}
                  />
                </div>
              </div>

              {/* 2. HERO GREETING & UNITY MESSAGE */}
              <div className="relative z-10 text-center px-3">
                <p
                  className="font-semibold tracking-[0.2em] uppercase"
                  style={{ fontSize: '10.5px', color: activeTheme.accentHex }}
                >
                  {copy.kicker}
                </p>

                <h2
                  className="font-festive-serif font-bold leading-[1.05] mt-1.5"
                  style={{
                    fontSize: '46px',
                    color: activeTheme.accentSoftHex,
                    textShadow: '0 4px 18px rgba(0,0,0,0.48)',
                  }}
                >
                  {copy.headlineTop}
                  <br />
                  <span style={{ color: '#FFFFFF' }}>{copy.headlineBottom}</span>
                </h2>

                <div className="flex items-center justify-center gap-3 my-3">
                  <div
                    className="h-px w-24"
                    style={{ backgroundColor: activeTheme.borderHex }}
                  />
                  <span
                    className="text-[11px] leading-none"
                    style={{ color: activeTheme.accentHex }}
                  >
                    ◆
                  </span>
                  <div
                    className="h-px w-24"
                    style={{ backgroundColor: activeTheme.borderHex }}
                  />
                </div>

                <p
                  className="mx-auto max-w-[605px] leading-[1.52] font-medium"
                  style={{ fontSize: '14.5px', color: activeTheme.subTextHex }}
                >
                  {copy.mainMessage}
                </p>

                {/* Two-Column Holiday Wishes Card */}
                <div
                  className="mt-4 mx-auto max-w-[640px] rounded-xl px-5 py-3 grid grid-cols-2 gap-5 text-left"
                  style={{
                    backgroundColor: activeTheme.panelBg,
                    border: `1px solid ${activeTheme.borderHex}`,
                  }}
                >
                  <div
                    className="pr-4"
                    style={{ borderRight: `1px solid ${activeTheme.borderHex}` }}
                  >
                    <p
                      className="font-bold text-[12px] mb-0.5"
                      style={{ color: activeTheme.accentHex }}
                    >
                      {copy.travelTitle}
                    </p>
                    <p
                      className="text-[11.8px] leading-[1.42]"
                      style={{ color: '#FFFFFF' }}
                    >
                      {copy.travelText}
                    </p>
                  </div>
                  <div>
                    <p
                      className="font-bold text-[12px] mb-0.5"
                      style={{ color: activeTheme.accentHex }}
                    >
                      {copy.campusTitle}
                    </p>
                    <p
                      className="text-[11.8px] leading-[1.42]"
                      style={{ color: '#FFFFFF' }}
                    >
                      {copy.campusText}
                    </p>
                  </div>
                </div>
              </div>

              {/* 3. EXECUTIVE PORTRAITS TRIO */}
              <div className="relative z-10 text-center">
                <p
                  className="text-[10px] font-bold uppercase tracking-[0.22em] mb-4"
                  style={{ color: activeTheme.accentHex }}
                >
                  Uongozi wa Ofisi ya Gavana CNMS · {branding.academicYear}
                </p>
                <div className="flex items-end justify-center gap-5 px-2 pt-2">
                  {renderLeaderPortrait({
                    slot: 'naibu',
                    name: naibuLeader.fullName,
                    role: 'Naibu Gavana',
                  })}
                  {renderLeaderPortrait({
                    slot: 'gavana',
                    name: gavanaLeader.fullName,
                    role: 'Gavana wa CNMS',
                    isCenter: true,
                  })}
                  {renderLeaderPortrait({
                    slot: 'kmm',
                    name: kmmLeader.fullName,
                    role: 'Katibu Mkuu Mtendaji',
                  })}
                </div>
              </div>

              {/* 4. OPEN-DOOR CALLOUT */}
              <div className="relative z-10 text-center px-2">
                <div
                  className="mx-auto max-w-[648px] py-2 px-5 rounded-full"
                  style={{
                    backgroundColor: activeTheme.panelBg,
                    border: `1px solid ${activeTheme.borderHex}`,
                  }}
                >
                  <p
                    className="font-semibold italic tracking-wide"
                    style={{ fontSize: '12.5px', color: activeTheme.accentSoftHex }}
                  >
                    “{copy.openDoorText}”
                  </p>
                </div>
              </div>

              {/* 5. UNIFIED OFFICE CONTACTS FOOTER + SCANNABLE VCARD QR */}
              <div
                className="relative z-10 mx-auto w-full max-w-[660px] rounded-xl px-4 py-3 flex items-center justify-between gap-4"
                style={{
                  backgroundColor: activeTheme.panelBg,
                  border: `1px solid ${activeTheme.borderHex}`,
                }}
              >
                <div className="flex-1 min-w-0 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5" style={{ borderBottom: `1px solid rgba(255,255,255,0.16)` }}>
                    <span
                      className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-[0.1em]"
                      style={{ color: activeTheme.accentHex }}
                    >
                      <MapPin className="w-3 h-3 shrink-0" />
                      Ofisi ya Gavana · {officeLocation}
                    </span>
                    <span
                      className="inline-flex items-center gap-1 text-[10.5px] font-medium"
                      style={{ color: activeTheme.subTextHex }}
                    >
                      <Mail className="w-3 h-3 shrink-0" />
                      {officeEmail}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2.5">
                    {(
                      [
                        {
                          role: 'Gavana',
                          name: shortDisplayName(gavanaLeader.fullName),
                          phone: formatCleanPhone(phones.gavana),
                        },
                        {
                          role: 'Naibu Gavana',
                          name: shortDisplayName(naibuLeader.fullName),
                          phone: formatCleanPhone(phones.naibu),
                        },
                        {
                          role: 'Katibu Mkuu',
                          name: shortDisplayName(kmmLeader.fullName),
                          phone: formatCleanPhone(phones.kmm),
                        },
                      ] as const
                    ).map((item) => (
                      <div key={item.role} className="min-w-0">
                        <p
                          className="text-[9.5px] font-bold uppercase tracking-wider truncate"
                          style={{ color: activeTheme.accentSoftHex }}
                        >
                          {item.role}
                        </p>
                        <p className="text-[10.5px] font-semibold text-white truncate leading-tight mt-0.5">
                          {item.name}
                        </p>
                        {item.phone ? (
                          <p
                            className="inline-flex items-center gap-1 text-[10.5px] font-mono font-bold mt-0.5"
                            style={{ color: activeTheme.accentHex }}
                          >
                            <Phone className="w-2.5 h-2.5 shrink-0" />
                            {item.phone}
                          </p>
                        ) : (
                          <p
                            className="text-[9.5px] italic mt-0.5"
                            style={{ color: activeTheme.subTextHex, opacity: 0.78 }}
                          >
                            Ofisi: {officeLocation}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                {qrMode !== 'none' && qrDataUrl && (
                  <div className="flex flex-col items-center shrink-0 pl-3" style={{ borderLeft: `1px solid ${activeTheme.borderHex}` }}>
                    <div className="bg-white p-1.5 rounded-lg shadow-md">
                      <img
                        src={qrDataUrl}
                        alt="QR ya Mawasiliano Ofisi ya Gavana CNMS"
                        className="w-[68px] h-[68px] block"
                      />
                    </div>
                    <p
                      className="text-[8.8px] font-bold uppercase tracking-wider mt-1 leading-none text-center"
                      style={{ color: activeTheme.accentSoftHex }}
                    >
                      Scan Mawasiliano
                    </p>
                  </div>
                )}
              </div>
            </div>
          </ResponsiveCanvasWrapper>
        </div>
      </div>
    </div>
  );
};
