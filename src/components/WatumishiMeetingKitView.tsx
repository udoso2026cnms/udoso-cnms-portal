import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Clock,
  Download,
  FileDown,
  FileText,
  Loader2,
  Lock,
  Save,
  UserCheck,
  Wallet,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import {
  MEETING_RUN_OF_SHOW,
  WATUMISHI_FINANCE,
  WATUMISHI_KIT_META,
} from '../data/watumishiMeetingKit';
import { seedWatumishiMeetingGuideForAdmin } from '../lib/announcementSeeder';
import {
  exportAttendanceFormDocx,
  exportAttendanceFormPdf,
  exportMeetingGuideDocx,
  exportMeetingGuidePdf,
} from '../lib/watumishiKitExport';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

const CHECKLIST_STORAGE_KEY = 'udoso_wtm_checklist_2026_12_24';
const MHASIBU_STORAGE_KEY = 'udoso_wtm_mhasibu_amt_2026_12_24';

function fmtTsh(n: number): string {
  return `Tsh ${Math.round(n).toLocaleString('en-US')}/=`;
}

export const WatumishiMeetingKitView: React.FC = () => {
  const { firebaseUser, userAccount, branding, leaders, leaderSignatures, officeAssets } =
    useAuth();

  const [subTab, setSubTab] = useState<'guide' | 'attendance'>('guide');
  const [attendanceRows, setAttendanceRows] = useState<40 | 50>(40);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [mhasibuInput, setMhasibuInput] = useState<string>(() => {
    try {
      return window.localStorage.getItem(MHASIBU_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>(() => {
    try {
      const raw = window.localStorage.getItem(CHECKLIST_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });

  const mhasibuAmount = useMemo(() => {
    const cleaned = mhasibuInput.replace(/[^\d]/g, '');
    if (!cleaned) return null;
    const val = Number(cleaned);
    return Number.isFinite(val) && val >= 0 ? val : null;
  }, [mhasibuInput]);

  const handleMhasibuChange = (val: string) => {
    setMhasibuInput(val);
    try {
      window.localStorage.setItem(MHASIBU_STORAGE_KEY, val);
    } catch {
      // ignore storage errors
    }
  };

  const toggleStep = (id: string) => {
    setCheckedSteps((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        window.localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  const doneCount = MEETING_RUN_OF_SHOW.filter((s) => checkedSteps[s.id]).length;

  const signatoryLeader = useMemo(
    () =>
      leaders.find((l) => l.id === 'michael_jibulika') ||
      leaders.find((l) => l.title.toLowerCase().includes('katibu mkuu')) ||
      undefined,
    [leaders],
  );

  const signatureDataUrl = signatoryLeader
    ? leaderSignatures[signatoryLeader.id]?.signatureDataUrl
    : leaderSignatures.michael_jibulika?.signatureDataUrl;

  const officeStampDataUrl = officeAssets.ofisi_ya_gavana?.stampDataUrl;

  const barColors =
    branding.headerBarColors && branding.headerBarColors.length === 5
      ? branding.headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;

  const makeOpts = () => ({
    branding,
    signatoryLeader,
    signatureDataUrl,
    officeStampDataUrl,
    mhasibuAmount,
    attendanceRows,
  });

  const runAction = async (key: string, fn: () => Promise<void>, okText: string) => {
    setBusyAction(key);
    setFeedback(null);
    try {
      await fn();
      setFeedback({ type: 'ok', text: okText });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Imeshindwa kukamilisha hatua hii.',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSaveToAccount = async () => {
    if (!firebaseUser || !userAccount?.emailLower) return;
    await runAction(
      'save_guide',
      async () => {
        const res = await seedWatumishiMeetingGuideForAdmin({
          adminUid: firebaseUser.uid,
          adminEmail: userAccount.emailLower,
          forceOverwrite: true,
        });
        if (!res.ok) {
          throw new Error(res.error || 'Imeshindwa kuhifadhi mwongozo.');
        }
      },
      'Mwongozo wa kikao umehifadhiwa kwa siri kwenye akaunti yako ya Katibu Mkuu Mtendaji (Matangazo Yaliyohifadhiwa).',
    );
  };

  const previewRowNumbers = useMemo(
    () => Array.from({ length: attendanceRows }, (_, idx) => idx + 1),
    [attendanceRows],
  );

  const roleBadgeClass = (role: 'kmm' | 'elimu' | 'umoja' | 'all') => {
    if (role === 'umoja') return 'bg-amber-100 text-amber-900 border-amber-300';
    if (role === 'all') return 'bg-slate-100 text-slate-800 border-slate-300';
    if (role === 'elimu') return 'bg-blue-100 text-blue-900 border-blue-300';
    return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  };

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-900">
              <Lock className="w-3 h-3" />
              Siri — Katibu Mkuu Mtendaji Pekee
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 border border-slate-200 text-[11px] font-semibold text-slate-700">
              <Clock className="w-3 h-3" />
              {WATUMISHI_KIT_META.timeDisplay}
            </span>
          </div>
          <h1 className="text-lg sm:text-xl font-display font-bold text-slate-900 leading-snug">
            Kikao cha Watumishi Leo (24/12/2026) — Mwongozo &amp; Fomu ya Mahudhurio
          </h1>
          <p className="text-xs sm:text-sm text-slate-600">
            {WATUMISHI_KIT_META.venue} · Muda usiozidi <strong>dakika 90 (saa 1:30)</strong> ·
            Mwenyekiti: <strong>Katibu Mkuu Mtendaji</strong> (ameongozana na{' '}
            <strong>Katibu wa Elimu na Uvumbuzi</strong>).
          </p>
        </div>

        {/* Sub-tab Switcher */}
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('guide')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              subTab === 'guide'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <ClipboardList className="w-4 h-4" />
            Mwongozo &amp; Hotuba
          </button>
          <button
            type="button"
            onClick={() => setSubTab('attendance')}
            className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold border transition-colors ${
              subTab === 'attendance'
                ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
            }`}
          >
            <UserCheck className="w-4 h-4" />
            Fomu ya Mahudhurio (1–{attendanceRows})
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

      {/* ======================================================= */}
      {/* TAB 1: CHAIRPERSON BRIEFING & SCRIPT                    */}
      {/* ======================================================= */}
      {subTab === 'guide' && (
        <div className="space-y-5">
          {/* Action bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-700">
              <span className="font-bold text-slate-900">
                Maendeleo ya Kikao: {doneCount}/{MEETING_RUN_OF_SHOW.length}
              </span>
              <span className="text-slate-400">·</span>
              <span>Jumla ya muda: Dakika 90 (Saa 1:00 – 2:30 usiku)</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction(
                    'guide_pdf',
                    () => exportMeetingGuidePdf(makeOpts()),
                    'Mwongozo wa kikao (PDF) umepakuliwa kikamilifu!',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60"
              >
                {busyAction === 'guide_pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                Pakua Mwongozo (PDF)
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction(
                    'guide_docx',
                    () => exportMeetingGuideDocx(makeOpts()),
                    'Mwongozo wa kikao (Word .docx) umepakuliwa kikamilifu!',
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#16345c] disabled:opacity-60"
              >
                {busyAction === 'guide_docx' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Download className="w-3.5 h-3.5" />
                )}
                Pakua Mwongozo (Word)
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={handleSaveToAccount}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-emerald-950 bg-emerald-100 border border-emerald-300 hover:bg-emerald-200 disabled:opacity-60"
              >
                {busyAction === 'save_guide' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Save className="w-3.5 h-3.5" />
                )}
                Hifadhi Kwenye Akaunti Yangu
              </button>
            </div>
          </div>

          {/* Finance Tracker Card (Ajenda 1) */}
          <div className="bg-white border-2 border-emerald-300/80 rounded-2xl p-5 shadow-sm space-y-4">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-emerald-800 text-amber-300 flex items-center justify-center shrink-0">
                <Wallet className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm sm:text-base font-display font-bold text-slate-900">
                  Taarifa ya Fedha — Ajenda ya Kwanza (Mashindano ya Michezo CNMS)
                </h2>
                <p className="text-xs text-slate-600">
                  Ingiza kiasi kilicho kwa Mhasibu wa Watumishi wakati wa kikao kupata jumla kuu mara moja.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] font-semibold text-slate-600">Siku ya Kwanza (Watumishi)</p>
                <p className="text-lg font-display font-bold text-slate-900 mt-0.5">
                  {fmtTsh(WATUMISHI_FINANCE.day1StaffReceived)}
                </p>
              </div>
              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
                <p className="text-[11px] font-semibold text-slate-600">Baadaye (Mtumishi Mmoja)</p>
                <p className="text-lg font-display font-bold text-slate-900 mt-0.5">
                  {fmtTsh(WATUMISHI_FINANCE.laterStaffReceived)}
                </p>
              </div>
              <div className="rounded-xl bg-blue-50 border border-blue-200 p-3.5">
                <p className="text-[11px] font-semibold text-blue-800">
                  Jumla ya Watumishi (70k) + Ofisi (70k)
                </p>
                <p className="text-lg font-display font-bold text-blue-950 mt-0.5">
                  {fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice)}
                </p>
              </div>
              <div className="rounded-xl bg-emerald-50 border border-emerald-300 p-3.5">
                <label
                  htmlFor="mhasibu-amount"
                  className="block text-[11px] font-bold text-emerald-900"
                >
                  Kiasi Kilicho kwa Mhasibu (Tsh)
                </label>
                <input
                  id="mhasibu-amount"
                  type="text"
                  inputMode="numeric"
                  value={mhasibuInput}
                  onChange={(e) => handleMhasibuChange(e.target.value)}
                  placeholder="Mf. 50000"
                  className="mt-1 w-full rounded-lg border border-emerald-300 bg-white px-2.5 py-1.5 text-sm font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-600"
                />
              </div>
            </div>

            <div className="rounded-xl bg-[#0B1F3A] text-white px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-medium text-slate-200">
                Jumla Kuu ya Fedha (Tsh 140,000/= Ofisini + Mhasibu wa Watumishi):
              </span>
              <span className="text-base sm:text-lg font-display font-bold text-amber-300">
                {mhasibuAmount !== null
                  ? fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice + mhasibuAmount)
                  : `${fmtTsh(WATUMISHI_FINANCE.totalReadyAtOffice)} + (kwa Mhasibu)`}
              </span>
            </div>
          </div>

          {/* 90-Minute Run of Show & Ready-to-Read Script */}
          <div className="space-y-3">
            {MEETING_RUN_OF_SHOW.map((step) => {
              const checked = Boolean(checkedSteps[step.id]);
              return (
                <div
                  key={step.id}
                  className={`bg-white border rounded-2xl p-4 sm:p-5 transition-colors ${
                    checked ? 'border-emerald-300 bg-emerald-50/30' : 'border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => toggleStep(step.id)}
                      className="flex items-start gap-3 text-left min-w-0 flex-1"
                    >
                      <span
                        className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                          checked
                            ? 'bg-emerald-700 border-emerald-700 text-white'
                            : 'bg-white border-slate-300 text-transparent'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                      </span>
                      <div className="min-w-0">
                        <h3
                          className={`text-sm sm:text-base font-display font-bold ${
                            checked ? 'text-emerald-950 line-through decoration-emerald-600/60' : 'text-slate-900'
                          }`}
                        >
                          {step.order}. {step.title}
                        </h3>
                        <p className="text-[11px] font-semibold text-slate-500 mt-0.5">
                          Saa {step.timeRange} · Dakika {step.minutes}
                        </p>
                      </div>
                    </button>

                    <span
                      className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-bold shrink-0 ${roleBadgeClass(
                        step.leadRole,
                      )}`}
                    >
                      {step.lead}
                    </span>
                  </div>

                  <ul className="mt-3 pl-8 space-y-1.5 text-xs sm:text-sm text-slate-700 list-disc">
                    {step.keyPoints.map((kp, i) => (
                      <li key={i} className="leading-relaxed">
                        {kp}
                      </li>
                    ))}
                  </ul>

                  <div className="mt-3 ml-8 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">
                      Maneno Tayari ya Kusema:
                    </p>
                    <p className="text-xs sm:text-sm italic text-slate-800 leading-relaxed">
                      {step.scriptSw}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ======================================================= */}
      {/* TAB 2: ATTENDANCE FORM (SN 1-40 OR 1-50, LANDSCAPE)     */}
      {/* ======================================================= */}
      {subTab === 'attendance' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-slate-700">Idadi ya Watu (SN):</span>
              <button
                type="button"
                onClick={() => setAttendanceRows(40)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  attendanceRows === 40
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                SN 1 – 40 (Kurasa 2)
              </button>
              <button
                type="button"
                onClick={() => setAttendanceRows(50)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                  attendanceRows === 50
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                SN 1 – 50 (Kurasa 3)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction(
                    'att_pdf',
                    () => exportAttendanceFormPdf(makeOpts()),
                    `Fomu ya mahudhurio (PDF — SN 1 hadi ${attendanceRows}) imepakuliwa!`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-red-700 hover:bg-red-800 disabled:opacity-60"
              >
                {busyAction === 'att_pdf' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileDown className="w-3.5 h-3.5" />
                )}
                Pakua Fomu (PDF Landscape)
              </button>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  runAction(
                    'att_docx',
                    () => exportAttendanceFormDocx(makeOpts()),
                    `Fomu ya mahudhurio (Word .docx — SN 1 hadi ${attendanceRows}) imepakuliwa!`,
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#16345c] disabled:opacity-60"
              >
                {busyAction === 'att_docx' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <FileText className="w-3.5 h-3.5" />
                )}
                Pakua Fomu (Word .docx)
              </button>
            </div>
          </div>

          {/* Live Preview of Landscape Attendance Sheet */}
          <div className="bg-white border border-slate-300 rounded-2xl p-4 sm:p-6 shadow-sm overflow-x-auto">
            <div className="min-w-[820px] font-official-doc text-black space-y-3">
              {/* Official Header */}
              <div className="flex items-center justify-between gap-4">
                <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="UDOM" size={68} />
                <div className="text-center flex-1 leading-tight">
                  <p className="text-base font-bold uppercase">CHUO KIKUU CHA DODOMA (UDOM)</p>
                  <p className="text-xs font-bold uppercase mt-0.5">
                    NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)
                  </p>
                  <p className="text-xs font-bold uppercase mt-0.5">
                    SERIKALI YA WANAFUNZI (UDOSO) — OFISI YA GAVANA
                  </p>
                </div>
                <UdosoEmblem dataUrl={branding.udosoLogoDataUrl} alt="UDOSO" size={68} />
              </div>

              <OfficialHeaderBar colors={barColors} heightPx={4} widthPct={100} />

              <div className="bg-[#0B1F3A] text-white text-center py-1.5 px-3 font-bold text-xs uppercase tracking-wide">
                {WATUMISHI_KIT_META.attendanceTitle} (SN 1 – {attendanceRows})
              </div>
              <div className="bg-slate-50 border border-slate-400 text-center py-1.5 px-3 text-[11px] font-bold">
                Tarehe: {WATUMISHI_KIT_META.dateDisplay} &nbsp;|&nbsp; Muda:{' '}
                {WATUMISHI_KIT_META.timeDisplay} &nbsp;|&nbsp; Mahali: {WATUMISHI_KIT_META.venue}{' '}
                &nbsp;|&nbsp; Mwenyekiti: Katibu Mkuu Mtendaji
              </div>

              <table className="w-full border-collapse border border-slate-700 text-[11px]">
                <thead>
                  <tr className="bg-slate-200 text-center font-bold">
                    <th rowSpan={2} className="border border-slate-700 px-1 py-1.5 w-[4%]">
                      SN
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 w-[22%]">
                      JINA KAMILI
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 w-[17%]">
                      PROGRAMU ANAYOSOMA
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 w-[17%]">
                      KAZI ANAYOFANYA SASA
                    </th>
                    <th colSpan={2} className="border border-slate-700 px-1 py-1 w-[14%]">
                      SEKTA (WEKA ✓)
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 w-[13%]">
                      NAMBA YA SIMU
                    </th>
                    <th rowSpan={2} className="border border-slate-700 px-2 py-1.5 w-[13%]">
                      SAHIHI
                    </th>
                  </tr>
                  <tr className="bg-slate-200 text-center font-bold text-[10px]">
                    <th className="border border-slate-700 px-1 py-1 w-[7%]">Serikalini</th>
                    <th className="border border-slate-700 px-1 py-1 w-[7%]">Binafsi</th>
                  </tr>
                </thead>
                <tbody>
                  {previewRowNumbers.map((sn) => (
                    <tr key={sn} className={sn % 2 === 0 ? 'bg-slate-50/70' : 'bg-white'}>
                      <td className="border border-slate-600 px-1 py-2 text-center font-bold">
                        {sn}
                      </td>
                      <td className="border border-slate-600 px-2 py-2" />
                      <td className="border border-slate-600 px-2 py-2" />
                      <td className="border border-slate-600 px-2 py-2" />
                      <td className="border border-slate-600 px-1 py-2 text-center text-sm leading-none">
                        ☐
                      </td>
                      <td className="border border-slate-600 px-1 py-2 text-center text-sm leading-none">
                        ☐
                      </td>
                      <td className="border border-slate-600 px-2 py-2" />
                      <td className="border border-slate-600 px-2 py-2" />
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="pt-3 flex items-center justify-between gap-6">
                <div className="bg-slate-100 border border-slate-600 px-4 py-2.5 text-xs flex-1">
                  <p className="font-bold">MUHTASARI WA MAHUDHURIO:</p>
                  <p className="mt-1">
                    Jumla Waliohudhuria: _____________ &nbsp;&nbsp;|&nbsp;&nbsp; Serikalini:
                    _____________ &nbsp;&nbsp;|&nbsp;&nbsp; Binafsi (Private): _____________
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-left leading-tight">
                    <p className="text-xs font-bold">Imetolewa na;</p>
                    {signatureDataUrl ? (
                      <img
                        src={signatureDataUrl}
                        alt="Sahihi"
                        className="h-9 object-contain my-1"
                      />
                    ) : (
                      <div className="h-9" />
                    )}
                    <p className="text-xs font-bold">
                      {signatoryLeader?.fullName || WATUMISHI_KIT_META.chairpersonName}
                    </p>
                    <p className="text-[10px] text-slate-700">
                      Katibu Mkuu Mtendaji — UDOSO CNMS
                    </p>
                  </div>
                  {officeStampDataUrl && (
                    <img
                      src={officeStampDataUrl}
                      alt="Muhuri wa Ofisi"
                      className="w-20 h-20 object-contain"
                    />
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
