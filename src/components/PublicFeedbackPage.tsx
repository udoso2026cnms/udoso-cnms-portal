import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  HeartHandshake,
  Lock,
  MessageSquarePlus,
  Send,
  ShieldCheck,
} from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import {
  DEFAULT_HEADER_BAR_COLORS,
  INITIAL_OFFICES,
} from '../data/cnmsConstants';
import {
  CNMS_PROGRAM_OPTIONS,
  getProgramsForStudyYear,
} from '../data/cnmsSurveyCatalog';
import { db } from '../lib/firebase';
import type {
  StudentFeedbackCategory,
  StudentFeedbackTargetId,
} from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

export const GENERAL_UDOSO_TARGET_ID: StudentFeedbackTargetId = 'general_udoso';
export const GENERAL_UDOSO_TARGET_NAME =
  'Serikali ya Wanafunzi UDOSO-CNMS (Kwa Ujumla)';

export interface FeedbackTargetOption {
  id: StudentFeedbackTargetId;
  name: string;
  shortName: string;
}

export const FEEDBACK_TARGET_OPTIONS: FeedbackTargetOption[] = [
  {
    id: GENERAL_UDOSO_TARGET_ID,
    name: GENERAL_UDOSO_TARGET_NAME,
    shortName: 'UDOSO-CNMS kwa Ujumla',
  },
  ...INITIAL_OFFICES.map((o) => ({
    id: o.id,
    name: o.name,
    shortName: o.shortName,
  })),
];

export const FEEDBACK_CATEGORY_OPTIONS: Array<{
  id: StudentFeedbackCategory;
  label: string;
  hint: string;
}> = [
  {
    id: 'changamoto',
    label: 'Changamoto / Tatizo',
    hint: 'Tatizo la taaluma, makazi, maji, umeme, mikopo, afya au usalama',
  },
  {
    id: 'maoni',
    label: 'Maoni / Ushauri',
    hint: 'Mapendekezo ya kuboresha huduma na uongozi wa CNMS',
  },
  {
    id: 'swali',
    label: 'Ombi / Swali',
    hint: 'Jambo unalohitaji ufafanuzi au msaada wa haraka',
  },
  {
    id: 'pongezi',
    label: 'Pongezi / Shukrani',
    hint: 'Kazi nzuri iliyofanywa na ofisi au kiongozi',
  },
  {
    id: 'nyingine',
    label: 'Taarifa Nyingine',
    hint: 'Ujumbe wowote mwingine muhimu kwa uongozi',
  },
];

function generateReferenceCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const randomValues = new Uint8Array(6);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(randomValues);
    for (let i = 0; i < 6; i++) {
      out += chars[randomValues[i] % chars.length];
    }
  } else {
    for (let i = 0; i < 6; i++) {
      out += chars[Math.floor(Math.random() * chars.length)];
    }
  }
  return `MN-${out}`;
}

function generateFeedbackDocId(): string {
  const ts = Date.now().toString(36);
  let rand = '';
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const arr = new Uint8Array(6);
    window.crypto.getRandomValues(arr);
    rand = Array.from(arr, (b) => (b % 36).toString(36)).join('');
  } else {
    rand = Math.random().toString(36).slice(2, 8);
  }
  return `fb_${ts}_${rand}`;
}

function normalizeInitialTarget(raw?: string): StudentFeedbackTargetId {
  const trimmed = (raw || '').trim();
  const match = FEEDBACK_TARGET_OPTIONS.find((opt) => opt.id === trimmed);
  return match ? match.id : GENERAL_UDOSO_TARGET_ID;
}

interface PublicFeedbackPageProps {
  initialTarget?: string;
  sourceLabel?: string;
  embeddedPreview?: boolean;
  onClosePreview?: () => void;
}

export const PublicFeedbackPage: React.FC<PublicFeedbackPageProps> = ({
  initialTarget,
  sourceLabel = 'QR Bango la CNMS',
  embeddedPreview = false,
  onClosePreview,
}) => {
  const [targetOfficeId, setTargetOfficeId] = useState<StudentFeedbackTargetId>(() =>
    normalizeInitialTarget(initialTarget),
  );
  const [category, setCategory] = useState<StudentFeedbackCategory>('changamoto');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');

  const [shareName, setShareName] = useState<boolean>(false);
  const [studentName, setStudentName] = useState('');

  const [shareStudyYear, setShareStudyYear] = useState<boolean>(false);
  const [studyYear, setStudyYear] = useState<'' | 'mwaka_1' | 'mwaka_2' | 'mwaka_3'>('');

  const [shareProgram, setShareProgram] = useState<boolean>(false);
  const [programCode, setProgramCode] = useState('');

  const [sharePhone, setSharePhone] = useState<boolean>(false);
  const [phone, setPhone] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{
    referenceCode: string;
    targetName: string;
    isPreview: boolean;
  } | null>(null);

  const selectedTarget = useMemo(
    () =>
      FEEDBACK_TARGET_OPTIONS.find((o) => o.id === targetOfficeId) ||
      FEEDBACK_TARGET_OPTIONS[0],
    [targetOfficeId],
  );

  // Programs strictly follow the user's Year 1 (11) vs Year 2/3 (12) lists.
  // If the student chose not to reveal their year, show all unique CNMS programs.
  const availablePrograms = useMemo(() => {
    if (shareStudyYear && studyYear) {
      return getProgramsForStudyYear(studyYear);
    }
    return CNMS_PROGRAM_OPTIONS;
  }, [shareStudyYear, studyYear]);

  const handleStudyYearChange = (nextYear: '' | 'mwaka_1' | 'mwaka_2' | 'mwaka_3') => {
    setStudyYear(nextYear);
    if (programCode && nextYear) {
      const stillValid = getProgramsForStudyYear(nextYear).some(
        (p) => p.code === programCode,
      );
      if (!stillValid) {
        setProgramCode('');
      }
    }
  };

  const handleShareYearToggle = (yes: boolean) => {
    setShareStudyYear(yes);
    if (!yes) {
      setStudyYear('');
    }
  };

  const handleReset = () => {
    setCategory('changamoto');
    setSubject('');
    setMessage('');
    setShareName(false);
    setStudentName('');
    setShareStudyYear(false);
    setStudyYear('');
    setShareProgram(false);
    setProgramCode('');
    setSharePhone(false);
    setPhone('');
    setErrorMsg(null);
    setSubmittedRef(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();
    const cleanName = shareName ? studentName.trim() : '';
    const cleanYear = shareStudyYear ? studyYear : '';
    const cleanPhone = sharePhone ? phone.trim() : '';

    if (cleanSubject.length < 2) {
      setErrorMsg('Tafadhali andika kichwa kifupi cha ujumbe wako.');
      return;
    }
    if (cleanMessage.length < 5) {
      setErrorMsg('Tafadhali eleza maoni au changamoto yako kwa angalau maneno machache.');
      return;
    }
    if (shareName && cleanName.length < 2) {
      setErrorMsg('Umechagua kuandika jina lako. Tafadhali lijaze au chagua "Hapana".');
      return;
    }
    if (shareStudyYear && !cleanYear) {
      setErrorMsg('Umechagua mwaka wako wa masomo ufahamike. Tafadhali uchague au bonyeza "Hapana".');
      return;
    }
    const chosenProgram = shareProgram
      ? availablePrograms.find((p) => p.code === programCode)
      : undefined;
    if (shareProgram && !chosenProgram) {
      setErrorMsg('Umechagua programu yako ifahamike. Tafadhali ichague au bonyeza "Hapana".');
      return;
    }
    if (sharePhone && cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Tafadhali weka namba sahihi ya simu (angalau tarakimu 9) au chagua "Hapana".');
      return;
    }

    const referenceCode = generateReferenceCode();

    if (embeddedPreview) {
      setSubmittedRef({
        referenceCode,
        targetName: selectedTarget.name,
        isPreview: true,
      });
      return;
    }

    setSubmitting(true);
    try {
      const feedbackId = generateFeedbackDocId();
      await setDoc(doc(db, 'studentFeedback', feedbackId), {
        id: feedbackId,
        referenceCode,
        targetOfficeId: selectedTarget.id,
        targetOfficeName: selectedTarget.name.slice(0, 160),
        category,
        subject: cleanSubject.slice(0, 120),
        message: cleanMessage.slice(0, 2000),
        shareName,
        studentName: cleanName.slice(0, 120),
        shareStudyYear,
        studyYear: cleanYear,
        shareProgram,
        programCode: chosenProgram ? chosenProgram.code.slice(0, 80) : '',
        programLabel: chosenProgram ? chosenProgram.label.slice(0, 160) : '',
        sharePhone,
        phone: cleanPhone.slice(0, 30),
        sourceLabel: sourceLabel.trim().slice(0, 80) || 'QR Bango la CNMS',
        status: 'new',
        resolutionNote: '',
        handledByName: '',
        submittedAtIso: new Date().toISOString().slice(0, 40),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      setSubmittedRef({
        referenceCode,
        targetName: selectedTarget.name,
        isPreview: false,
      });
    } catch (err) {
      console.error('Feedback submission failed:', err);
      setErrorMsg(
        'Imeshindikana kutuma ujumbe kwa sasa. Tafadhali hakikisha mtandao wako uko sawa kisha jaribu tena.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const containerClass = embeddedPreview
    ? 'w-full'
    : 'min-h-screen bg-gradient-to-b from-[#EDF2F9] via-[#F4F7FC] to-[#E9EFF8] py-5 sm:py-8 px-3 sm:px-4';

  return (
    <div className={containerClass}>
      <div className="max-w-2xl mx-auto bg-white rounded-3xl overflow-hidden shadow-[0_16px_45px_-16px_rgba(11,31,58,0.22)] border border-slate-200/90">
        {/* Welcoming Institutional Header */}
        <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] px-5 sm:px-7 pt-6 pb-6 text-white text-center space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div className="bg-white rounded-full p-1.5 shadow-md shrink-0">
              <UdomEmblem alt="UDOM" size={44} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-bold tracking-[0.14em] text-amber-300 uppercase">
                Chuo Kikuu cha Dodoma
              </p>
              <h1 className="text-base sm:text-xl font-display font-bold tracking-tight leading-snug">
                SANDUKU LA MAONI &amp; CHANGAMOTO
              </h1>
              <p className="text-[11px] sm:text-xs text-blue-100/95 font-medium">
                Serikali ya Wanafunzi (UDOSO) · Ndaki ya Sayansi Asilia na Hisabati (CNMS)
              </p>
            </div>
            <div className="bg-white rounded-full p-1.5 shadow-md shrink-0">
              <UdosoEmblem alt="UDOSO" size={44} />
            </div>
          </div>

          <OfficialHeaderBar
            colors={[...DEFAULT_HEADER_BAR_COLORS]}
            heightPx={4}
            widthPct={100}
          />

          <div className="bg-white/[0.1] border border-white/15 rounded-2xl px-4 py-3 text-left flex items-start gap-3">
            <HeartHandshake className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
            <p className="text-xs text-blue-50 leading-relaxed">
              <strong>Karibu Sana Mwanafunzi wa CNMS!</strong> Ofisi ya Gavana CNMS pamoja na viongozi wa Sekretarieti zote za CNMS wanakukaribisha kwa moyo mkunjufu kutoa maoni yako, changamoto zako, pongezi, au jambo lolote. Taarifa zako zitatunzwa kwa usiri mkubwa.
            </p>
          </div>
        </div>

        {/* Success Confirmation State */}
        {submittedRef ? (
          <div className="p-6 sm:p-8 text-center space-y-5">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
              <CheckCircle2 className="w-9 h-9" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-display font-bold text-slate-900">
                {submittedRef.isPreview
                  ? 'Hakikisho Limefanikiwa!'
                  : 'Asante Sana! Ujumbe Wako Umepokelewa'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto leading-relaxed">
                {submittedRef.isPreview
                  ? 'Hili ni hakikisho tu la fomu (ujumbe huu haujahifadhiwa). Mwanafunzi akituma kikamilifu, utaingia moja kwa moja kwa:'
                  : 'Ujumbe wako umetumwa kwa usiri na utashughulikiwa haraka na:'}
              </p>
              <p className="text-sm font-bold text-[#0B1F3A] bg-blue-50 border border-blue-200 rounded-xl px-4 py-2.5 inline-block">
                {submittedRef.targetName}
              </p>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 max-w-xs mx-auto space-y-1">
              <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                Namba ya Kumbukumbu
              </p>
              <p className="text-lg font-bold font-mono-tabular text-slate-900 tracking-wider">
                {submittedRef.referenceCode}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B1F3A] hover:bg-blue-950 text-white text-xs font-bold shadow-sm"
              >
                <MessageSquarePlus className="w-4 h-4 text-amber-300" />
                Tuma Maoni Mengine
              </button>
              {embeddedPreview && onClosePreview && (
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="px-4 py-2.5 rounded-xl bg-white border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50"
                >
                  Funga Hakikisho
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="p-5 sm:p-7 space-y-6">
            {embeddedPreview && (
              <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-3.5 py-2 text-xs font-medium">
                <strong>Hali ya Hakikisho:</strong> Hivi ndivyo mwanafunzi anavyoona fomu hii akiscan QR Code bila kulogin.
              </div>
            )}

            {/* Trust note */}
            <div className="flex items-center gap-2 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
              <Lock className="w-4 h-4 shrink-0 text-emerald-700" />
              <span>
                Huna haja ya kuingia (login). Unaweza kuchagua kutuma ujumbe bila kutaja jina wala namba yako ya simu.
              </span>
            </div>

            {errorMsg && (
              <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs font-semibold">
                {errorMsg}
              </div>
            )}

            {/* 1. Target Office / Secretariat */}
            <div className="space-y-2">
              <label
                htmlFor="feedback-target-select"
                className="block text-xs sm:text-sm font-bold text-slate-900"
              >
                1. Ungependa ujumbe wako ufike kwa ofisi au sekretarieti ipi?
              </label>
              <select
                id="feedback-target-select"
                value={targetOfficeId}
                onChange={(e) =>
                  setTargetOfficeId(e.target.value as StudentFeedbackTargetId)
                }
                className="w-full px-3.5 py-3 text-xs sm:text-sm font-semibold border border-slate-300 rounded-xl bg-white text-slate-900 focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
              >
                {FEEDBACK_TARGET_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.id === GENERAL_UDOSO_TARGET_ID
                      ? `★ ${opt.name}`
                      : opt.name}
                  </option>
                ))}
              </select>
              <p className="text-[11px] text-slate-500">
                Ukichagua sekretarieti mahususi, viongozi wake pamoja na Katibu Mkuu Mtendaji wataupokea. Ukichagua UDOSO-CNMS kwa Ujumla, utaenda moja kwa moja Ofisi ya Katibu Mkuu Mtendaji.
              </p>
            </div>

            {/* 2. Message Type */}
            <div className="space-y-2">
              <span className="block text-xs sm:text-sm font-bold text-slate-900">
                2. Unataka kuwasilisha nini?
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {FEEDBACK_CATEGORY_OPTIONS.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className={`text-left px-3.5 py-2.5 rounded-xl border transition-all ${
                        active
                          ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-sm'
                          : 'bg-slate-50/70 text-slate-800 border-slate-200 hover:bg-slate-100'
                      }`}
                    >
                      <p className="text-xs font-bold">{cat.label}</p>
                      <p
                        className={`text-[10.5px] leading-snug mt-0.5 ${
                          active ? 'text-blue-100' : 'text-slate-500'
                        }`}
                      >
                        {cat.hint}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 3. Subject & Full Message */}
            <div className="space-y-3">
              <label className="block space-y-1.5">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  3. Kichwa kifupi cha jambo lako <span className="text-red-600">*</span>
                </span>
                <input
                  type="text"
                  maxLength={120}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Mfano: Changamoto ya maji Block 12 / Ushauri kuhusu mitihani"
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none"
                  required
                />
              </label>

              <label className="block space-y-1.5">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  4. Andika maoni au changamoto yako kwa kina <span className="text-red-600">*</span>
                </span>
                <textarea
                  rows={5}
                  maxLength={2000}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Eleza jambo lako kwa uwazi ili uongozi uweze kulielewa na kuchukua hatua sahihi..."
                  className="w-full px-3.5 py-2.5 text-xs sm:text-sm border border-slate-300 rounded-xl focus:border-blue-700 focus:ring-2 focus:ring-blue-100 outline-none resize-y"
                  required
                />
                <span className="block text-right text-[10.5px] text-slate-400">
                  {message.length}/2000
                </span>
              </label>
            </div>

            {/* Optional Identity Questions */}
            <div className="border-t border-slate-200 pt-5 space-y-4">
              <div className="space-y-0.5">
                <p className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  Taarifa za Hiari (Unaweza kuchagua Hapana zote)
                </p>
                <p className="text-[11px] text-slate-500">
                  Una haki ya kuchagua unachotaka kifahamike kwa uongozi.
                </p>
              </div>

              {/* Optional Name */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Je, ungependa kuandika jina lako?
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setShareName(true)}
                      className={`px-3 py-1 text-xs font-bold transition-colors ${
                        shareName
                          ? 'bg-[#0B1F3A] text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Ndio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShareName(false);
                        setStudentName('');
                      }}
                      className={`px-3 py-1 text-xs font-bold transition-colors border-l border-slate-300 ${
                        !shareName
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Hapana
                    </button>
                  </div>
                </div>
                {shareName && (
                  <input
                    type="text"
                    maxLength={120}
                    value={studentName}
                    onChange={(e) => setStudentName(e.target.value)}
                    placeholder="Andika jina lako hapa"
                    className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white"
                  />
                )}
              </div>

              {/* Optional Study Year */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Je, ungependa mwaka wako wa masomo ufahamike?
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => handleShareYearToggle(true)}
                      className={`px-3 py-1 text-xs font-bold transition-colors ${
                        shareStudyYear
                          ? 'bg-[#0B1F3A] text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Ndio
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareYearToggle(false)}
                      className={`px-3 py-1 text-xs font-bold transition-colors border-l border-slate-300 ${
                        !shareStudyYear
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Hapana
                    </button>
                  </div>
                </div>
                {shareStudyYear && (
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['mwaka_1', 'Mwaka wa 1'],
                        ['mwaka_2', 'Mwaka wa 2'],
                        ['mwaka_3', 'Mwaka wa 3'],
                      ] as const
                    ).map(([code, label]) => (
                      <button
                        key={code}
                        type="button"
                        onClick={() => handleStudyYearChange(code)}
                        className={`px-2 py-2 rounded-xl border text-xs font-bold transition-colors ${
                          studyYear === code
                            ? 'bg-blue-800 text-white border-blue-800'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Program */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Je, ungependa programu unayosoma ifahamike?
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setShareProgram(true)}
                      className={`px-3 py-1 text-xs font-bold transition-colors ${
                        shareProgram
                          ? 'bg-[#0B1F3A] text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Ndio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setShareProgram(false);
                        setProgramCode('');
                      }}
                      className={`px-3 py-1 text-xs font-bold transition-colors border-l border-slate-300 ${
                        !shareProgram
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Hapana
                    </button>
                  </div>
                </div>
                {shareProgram && (
                  <div className="space-y-1">
                    <select
                      value={programCode}
                      onChange={(e) => setProgramCode(e.target.value)}
                      className="w-full px-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl bg-white"
                    >
                      <option value="">-- Chagua Programu Yako --</option>
                      {availablePrograms.map((prog) => (
                        <option key={prog.code} value={prog.code}>
                          {prog.label}
                        </option>
                      ))}
                    </select>
                    <p className="text-[10.5px] text-slate-500">
                      {shareStudyYear && studyYear === 'mwaka_1'
                        ? 'Orodha ya programu 11 za Mwaka wa 1 CNMS.'
                        : shareStudyYear && (studyYear === 'mwaka_2' || studyYear === 'mwaka_3')
                          ? 'Orodha ya programu 12 za Mwaka wa 2 na wa 3 CNMS.'
                          : 'Ukichagua mwaka wa masomo juu, orodha itachujwa kulingana na mwaka wako.'}
                    </p>
                  </div>
                )}
              </div>

              {/* Optional Phone */}
              <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-800">
                    Je, ungependa kuacha namba yako ya simu?
                  </span>
                  <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden bg-white">
                    <button
                      type="button"
                      onClick={() => setSharePhone(true)}
                      className={`px-3 py-1 text-xs font-bold transition-colors ${
                        sharePhone
                          ? 'bg-[#0B1F3A] text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Ndio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSharePhone(false);
                        setPhone('');
                      }}
                      className={`px-3 py-1 text-xs font-bold transition-colors border-l border-slate-300 ${
                        !sharePhone
                          ? 'bg-slate-700 text-white'
                          : 'text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      Hapana
                    </button>
                  </div>
                </div>
                {sharePhone && (
                  <input
                    type="tel"
                    maxLength={30}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="Mfano: 07XX XXX XXX"
                    className="w-full px-3 py-2 text-xs sm:text-sm font-mono-tabular border border-slate-300 rounded-xl bg-white"
                  />
                )}
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-2xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-sm font-bold shadow-md transition-colors"
            >
              <Send className="w-4 h-4" />
              {submitting
                ? 'Inatuma Ujumbe Wako...'
                : embeddedPreview
                  ? 'Jaribu Kutuma (Hakikisho)'
                  : 'Tuma Maoni / Changamoto Yangu'}
            </button>

            <p className="text-center text-[11px] font-semibold text-slate-500 pt-1">
              UDOSO-CNMS · Chuo Kikuu cha Dodoma
            </p>
          </form>
        )}
      </div>
    </div>
  );
};
