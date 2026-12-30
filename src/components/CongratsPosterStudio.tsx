import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Award,
  Download,
  Palette,
  Save,
  Share2,
  Sparkles,
  Upload,
  User,
} from 'lucide-react';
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
import { OFFICE_POSTER_THEMES } from '../data/cnmsConstants';
import { computeOfficeAllowedEmails } from '../lib/accessHelpers';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { captureElementToPng, compressImageToDataUrl } from '../lib/imageUtils';
import type {
  CongratsPoster,
  PosterOccasion,
  PosterTheme,
} from '../types/udoso';
import { HolidayPosterStudio, type HolidayPosterAiPrefill } from './HolidayPosterStudio';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';

export interface AiPosterPrefillPayload {
  id: number;
  posterMode: 'holiday' | 'congrats';
  occasionType?: PosterOccasion;
  recipientName?: string;
  recipientRole?: string;
  headline?: string;
  message?: string;
  holidayThemeId?: 'midnight_gold' | 'emerald_gold' | 'burgundy_gold';
}

export interface CongratsPosterStudioProps {
  aiPrefillPoster?: AiPosterPrefillPayload | null;
  onConsumeAiPrefill?: () => void;
}

const OCCASION_DEFAULTS: Record<PosterOccasion, { headline: string; message: string }> = {
  birthday: {
    headline: 'HERI YA KUZALIWA!',
    message:
      'Uongozi wa Serikali ya Wanafunzi UDOSO-CNMS unakutakia heri ya kumbukumbu ya siku yako ya kuzaliwa. Mungu akujalie afya njema, hekima, na mafanikio tele katika masomo na utumishi wako.',
  },
  congratulations: {
    headline: 'PONGEZI ZA DHATI!',
    message:
      'Tunatoa pongezi za dhati kwa hatua kubwa na mafanikio uliyoyapata. Juhudi zako na mchango wako ni fahari kwa wanafunzi wa Ndaki ya Sayansi Asilia na Hisabati (CNMS).',
  },
  appreciation: {
    headline: 'SHUKRANI & HESHIMA!',
    message:
      'Tunashukuru sana kwa mchango wako mkubwa, moyo wa kujitolea na ushirikiano uliotukuka katika kufanikisha shughuli za Serikali ya Wanafunzi UDOSO-CNMS.',
  },
};

export const CongratsPosterStudio: React.FC<CongratsPosterStudioProps> = ({
  aiPrefillPoster,
  onConsumeAiPrefill,
}) => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    emailBindings,
    effectiveOfficeId,
    isAdmin,
  } = useAuth();

  const currentOffice = useMemo(
    () => offices.find((o) => o.id === effectiveOfficeId) || offices[0],
    [offices, effectiveOfficeId],
  );

  const officeThemes: PosterTheme[] = useMemo(
    () => OFFICE_POSTER_THEMES[effectiveOfficeId] || OFFICE_POSTER_THEMES.ofisi_ya_gavana,
    [effectiveOfficeId],
  );

  const [studioMode, setStudioMode] = useState<'holiday' | 'congrats'>('holiday');
  const [selectedThemeId, setSelectedThemeId] = useState(officeThemes[0].id);
  const [occasionType, setOccasionType] = useState<PosterOccasion>('birthday');
  const [recipientName, setRecipientName] = useState('Jina la Mhusika');
  const [recipientRole, setRecipientRole] = useState('Kiongozi / Mwanafunzi · CNMS UDOM');
  const [headline, setHeadline] = useState(OCCASION_DEFAULTS.birthday.headline);
  const [message, setMessage] = useState(OCCASION_DEFAULTS.birthday.message);
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [savedPosters, setSavedPosters] = useState<CongratsPoster[]>([]);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [holidayAiPrefill, setHolidayAiPrefill] = useState<HolidayPosterAiPrefill | null>(null);
  const posterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setSelectedThemeId(officeThemes[0].id);
  }, [officeThemes]);

  useEffect(() => {
    if (!aiPrefillPoster) return;
    if (aiPrefillPoster.posterMode === 'holiday') {
      setStudioMode('holiday');
      setHolidayAiPrefill({
        id: aiPrefillPoster.id,
        headline: aiPrefillPoster.headline,
        message: aiPrefillPoster.message,
        themeId: aiPrefillPoster.holidayThemeId,
      });
    } else {
      setStudioMode('congrats');
      const occ: PosterOccasion = aiPrefillPoster.occasionType || 'congratulations';
      setOccasionType(occ);
      setHeadline(aiPrefillPoster.headline || OCCASION_DEFAULTS[occ].headline);
      setMessage(aiPrefillPoster.message || OCCASION_DEFAULTS[occ].message);
      if (aiPrefillPoster.recipientName) {
        setRecipientName(aiPrefillPoster.recipientName);
      }
      if (aiPrefillPoster.recipientRole) {
        setRecipientRole(aiPrefillPoster.recipientRole);
      }
      setFeedback(
        'Bango limeandaliwa na Msaidizi wa AI na kuwekwa hapa moja kwa moja! Hakiki, weka picha ukipenda, kisha hifadhi au pakua.',
      );
    }
    onConsumeAiPrefill?.();
  }, [aiPrefillPoster, onConsumeAiPrefill]);

  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'congratsPosters');
    const q = isAdmin
      ? query(colRef, orderBy('createdAt', 'desc'), limit(40))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
          limit(40),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as CongratsPoster)
          .filter((p) => p.officeId === effectiveOfficeId)
          .sort((a, b) => b.id.localeCompare(a.id));
        setSavedPosters(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'congratsPosters'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, effectiveOfficeId]);

  const activeTheme =
    officeThemes.find((t) => t.id === selectedThemeId) || officeThemes[0];

  const handleOccasionChange = (next: PosterOccasion) => {
    setOccasionType(next);
    setHeadline(OCCASION_DEFAULTS[next].headline);
    setMessage(OCCASION_DEFAULTS[next].message);
  };

  const handlePhotoUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setFeedback(null);
    try {
      const url = await compressImageToDataUrl(file, {
        maxDim: 800,
        maxBytes: 340_000,
        preserveAlpha: false,
      });
      setPhotoDataUrl(url);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kupakia picha ya mhusika.',
      );
    }
  };

  const handleSavePoster = async () => {
    if (!firebaseUser || !userAccount || !currentOffice) return;
    setSaving(true);
    setFeedback(null);
    setErrorMsg(null);
    const id = `pst_${Date.now()}`;
    const allowedEmails = computeOfficeAllowedEmails(
      effectiveOfficeId,
      userAccount.emailLower,
      emailBindings,
    );

    try {
      await setDoc(doc(db, 'congratsPosters', id), {
        id,
        officeId: effectiveOfficeId,
        officeName: currentOffice.name,
        themeId: activeTheme.id,
        occasionType,
        recipientName: recipientName.trim() || 'Mwanachama wa CNMS',
        recipientRole: recipientRole.trim(),
        headline: headline.trim() || 'PONGEZI!',
        message: message.trim(),
        photoDataUrl,
        createdByUid: firebaseUser.uid,
        createdByEmail: userAccount.emailLower,
        allowedEmails,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setFeedback('Kadi ya pongezi imehifadhiwa kwenye kumbukumbu za ofisi.');
    } catch (err) {
      console.error('Failed saving poster:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuhifadhi kadi ya pongezi. Jaribu tena.',
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!posterRef.current) return;
    setDownloading(true);
    setFeedback(null);
    try {
      const dataUrl = await captureElementToPng(posterRef.current, {
        pixelRatio: 2.5,
      });
      const safeName = recipientName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .slice(0, 30);
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `UDOSO_CNMS_${occasionType}_${safeName || 'pongezi'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setFeedback('Picha ya pongezi imepakuliwa kwa ubora wa juu.');
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kupakua picha ya pongezi.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const handleSharePoster = async () => {
    if (!posterRef.current) return;
    setDownloading(true);
    setFeedback(null);
    try {
      const dataUrl = await captureElementToPng(posterRef.current, { pixelRatio: 2 });
      const res = await fetch(dataUrl);
      const blob = await res.blob();
      const file = new File([blob], `UDOSO_CNMS_Pongezi.png`, { type: 'image/png' });

      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          title: `${headline} — ${recipientName}`,
          text: `${headline}\n${recipientName} (${recipientRole})\n\n${message}`,
          files: [file],
        });
        setFeedback('Imeshirikishwa kikamilifu.');
      } else {
        await navigator.clipboard?.writeText(
          `*${headline}*\n*${recipientName}* (${recipientRole})\n\n${message}\n\n— ${currentOffice?.name}`,
        );
        const a = document.createElement('a');
        a.href = dataUrl;
        a.download = `UDOSO_CNMS_${occasionType}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        setFeedback(
          'Picha imepakuliwa na ujumbe umenakiliwa — unaweza kuambatanisha moja kwa moja kwenye WhatsApp.',
        );
      }
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kushiriki picha ya pongezi.',
      );
    } finally {
      setDownloading(false);
    }
  };

  const modeSwitcher = (
    <div className="inline-flex p-1 bg-slate-100 border border-slate-200 rounded-xl w-full sm:w-auto">
      <button
        type="button"
        onClick={() => setStudioMode('holiday')}
        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${
          studioMode === 'holiday'
            ? 'bg-emerald-900 text-amber-300 shadow-sm'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Sparkles className="w-3.5 h-3.5" />
        Krismasi &amp; Mwaka Mpya 2026/2027
      </button>
      <button
        type="button"
        onClick={() => setStudioMode('congrats')}
        className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-all whitespace-nowrap ${
          studioMode === 'congrats'
            ? 'bg-white text-slate-900 shadow-sm border border-slate-200/80'
            : 'text-slate-600 hover:text-slate-900'
        }`}
      >
        <Award className="w-3.5 h-3.5" />
        Pongezi &amp; Birthday
      </button>
    </div>
  );

  if (studioMode === 'holiday') {
    return (
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {modeSwitcher}
        </div>
        <HolidayPosterStudio
          aiPrefill={holidayAiPrefill}
          onConsumeAiPrefill={() => setHolidayAiPrefill(null)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {modeSwitcher}
      </div>
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Studio ya Pongezi &amp; Heri ya Kuzaliwa · {currentOffice?.shortName}
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Tengeneza picha za kadi rasmi za Happy Birthday na Pongezi kwa rangi 3 maalumu za ofisi yako, kisha pakua au ushiriki moja kwa moja.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void handleSavePoster()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Inahifadhi...' : 'Hifadhi'}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleDownloadPoster()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? 'Inapakua...' : 'Pakua Picha (PNG)'}
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={() => void handleSharePoster()}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
          >
            <Share2 className="w-3.5 h-3.5" />
            Shiriki (Share)
          </button>
        </div>
      </div>

      {feedback && (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
          {feedback}
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left Controls */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Aina ya Tukio
            </label>
            <div className="grid grid-cols-3 gap-1.5 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'birthday', label: 'Birthday' },
                  { id: 'congratulations', label: 'Pongezi' },
                  { id: 'appreciation', label: 'Shukrani' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => handleOccasionChange(opt.id)}
                  className={`py-1.5 px-2 text-xs font-medium rounded-md transition-colors ${
                    occasionType === opt.id
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* 3 Office-Specific Poster Themes */}
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 mb-2">
              <Palette className="w-3.5 h-3.5 text-blue-900" />
              Chagua Rangi 3 za Kipekee ({currentOffice?.shortName})
            </div>
            <div className="grid grid-cols-1 gap-2">
              {officeThemes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setSelectedThemeId(t.id)}
                  className={`flex items-center justify-between gap-3 p-2.5 rounded-lg border text-left ${
                    activeTheme.id === t.id
                      ? 'border-slate-900 bg-slate-50'
                      : 'border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <span className="text-xs font-medium text-slate-800">{t.name}</span>
                  <span className="flex items-center gap-1">
                    <span
                      className="w-5 h-4 rounded-sm border border-black/10"
                      style={{ background: `linear-gradient(135deg, ${t.bgFrom}, ${t.bgTo})` }}
                    />
                    <span
                      className="w-3 h-4 rounded-sm border border-black/10"
                      style={{ backgroundColor: t.accentColor }}
                    />
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Picha ya Mhusika
            </label>
            <label className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-medium text-slate-700 bg-slate-50 border border-dashed border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer">
              <Upload className="w-4 h-4 text-blue-900" />
              {photoDataUrl ? 'Badili Picha ya Mhusika' : 'Pakia Picha ya Mhusika'}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handlePhotoUpload(e.target.files?.[0])}
              />
            </label>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kichwa Kikuu (mf. HERI YA KUZALIWA!)
              </label>
              <input
                type="text"
                value={headline}
                onChange={(e) => setHeadline(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jina Kamili la Mhusika
              </label>
              <input
                type="text"
                value={recipientName}
                onChange={(e) => setRecipientName(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Cheo / Kitivo / Maelezo Mafupi
              </label>
              <input
                type="text"
                value={recipientRole}
                onChange={(e) => setRecipientRole(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Ujumbe wa Pongezi
              </label>
              <textarea
                rows={4}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                className="w-full px-3 py-2 text-xs leading-relaxed border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          {savedPosters.length > 0 && (
            <div className="pt-3 border-t border-slate-200">
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Kadi Zilizohifadhiwa ({savedPosters.length})
              </p>
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {savedPosters.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      setSelectedThemeId(p.themeId);
                      setOccasionType(p.occasionType);
                      setRecipientName(p.recipientName);
                      setRecipientRole(p.recipientRole);
                      setHeadline(p.headline);
                      setMessage(p.message);
                      setPhotoDataUrl(p.photoDataUrl || '');
                    }}
                    className="w-full text-left px-3 py-2 text-xs border border-slate-200 rounded-lg hover:bg-slate-50 flex items-center justify-between"
                  >
                    <span className="font-medium text-slate-800 truncate">
                      {p.recipientName}
                    </span>
                    <span className="text-[11px] text-slate-500">{p.occasionType}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right: Square High-Craft Official Poster Canvas */}
        <div className="xl:col-span-7 pb-4">
          <ResponsiveCanvasWrapper baseWidth={600} baseHeight={680}>
            <div
              ref={posterRef}
              className="relative w-[600px] h-[680px] shrink-0 overflow-hidden flex flex-col justify-between p-9 shadow-sm border border-slate-200"
              style={{
                background: `linear-gradient(145deg, ${activeTheme.bgFrom}, ${activeTheme.bgTo})`,
                color: activeTheme.textColor,
              }}
            >
            {/* Geometric Corner Accents */}
            <div
              className="absolute -top-24 -right-24 w-64 h-64 rounded-full opacity-15 pointer-events-none"
              style={{ backgroundColor: activeTheme.accentColor }}
            />
            <div
              className="absolute -bottom-24 -left-24 w-72 h-72 rounded-full opacity-15 pointer-events-none"
              style={{ backgroundColor: activeTheme.frameColor }}
            />

            {/* Top Institutional Strip */}
            <div className="relative z-10 flex items-center justify-between gap-3 pb-4 border-b border-white/20">
              <UdomEmblem
                dataUrl={branding.udomLogoDataUrl}
                alt="UDOM"
                size={52}
                variant="card"
              />
              <div className="text-center flex-1">
                <p className="font-display font-bold text-xs tracking-widest uppercase">
                  CHUO KIKUU CHA DODOMA · UDOSO CNMS
                </p>
                <p
                  className="text-[11px] font-semibold mt-0.5 uppercase tracking-wide"
                  style={{ color: activeTheme.accentColor }}
                >
                  {currentOffice?.name}
                </p>
              </div>
              <UdosoEmblem
                dataUrl={branding.udosoLogoDataUrl}
                alt="UDOSO"
                size={56}
                variant="card"
              />
            </div>

            {/* Center Portrait + Headline + Message */}
            <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-4 py-4 space-y-4">
              <div className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.2em]">
                <Award className="w-4 h-4" style={{ color: activeTheme.accentColor }} />
                <span style={{ color: activeTheme.accentColor }}>{headline}</span>
              </div>

              <div
                className="w-44 h-44 rounded-full p-1.5 shadow-lg overflow-hidden bg-white/10"
                style={{ border: `4px solid ${activeTheme.frameColor}` }}
              >
                {photoDataUrl ? (
                  <img
                    src={photoDataUrl}
                    alt={recipientName}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <div className="w-full h-full rounded-full bg-white/90 flex flex-col items-center justify-center text-slate-400">
                    <User className="w-12 h-12" />
                    <span className="text-[11px] font-medium mt-1">Picha ya Mhusika</span>
                  </div>
                )}
              </div>

              <div className="space-y-1 max-w-md">
                <h2 className="font-display text-2xl font-extrabold tracking-tight leading-tight">
                  {recipientName}
                </h2>
                <p
                  className="text-xs font-semibold uppercase tracking-wider"
                  style={{ color: activeTheme.accentColor }}
                >
                  {recipientRole}
                </p>
              </div>

              <p
                className="text-sm leading-relaxed max-w-md font-medium"
                style={{ color: activeTheme.subTextColor }}
              >
                &ldquo;{message}&rdquo;
              </p>
            </div>

            {/* Bottom Signature Bar */}
            <div className="relative z-10 pt-3 border-t border-white/20 flex items-center justify-between text-[11px]">
              <span className="font-semibold" style={{ color: activeTheme.subTextColor }}>
                Imetolewa na {currentOffice?.shortName}
              </span>
              <span className="font-mono-tabular font-bold" style={{ color: activeTheme.accentColor }}>
                UDOSO CNMS {branding.academicYear}
              </span>
            </div>
            </div>
          </ResponsiveCanvasWrapper>
        </div>
      </div>
    </div>
  );
};
