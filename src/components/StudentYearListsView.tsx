import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  FileDown,
  FileSpreadsheet,
  FileText,
  Loader2,
  Search,
  Users,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import {
  CNMS_SURVEY_DATE_TEXT,
  CNMS_SURVEY_FORM_TITLE,
  CNMS_SURVEY_TOTAL_STUDENTS,
  CNMS_SURVEY_YEAR_LISTS,
  type StudentYearListDoc,
} from '../data/cnmsSurveyStudents2026';
import { buildGavanaContactsQrText, generateQrDataUrl } from '../lib/qrContacts';
import {
  exportYearListDocx,
  exportYearListPdf,
} from '../lib/studentListExport';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

export const StudentYearListsView: React.FC = () => {
  const { branding, leaders, leaderSignatures, officeAssets } = useAuth();
  const [selectedYear, setSelectedYear] = useState<1 | 2 | 3>(1);
  const [searchTerm, setSearchTerm] = useState('');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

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

  useEffect(() => {
    let active = true;
    const text = buildGavanaContactsQrText(leaders, {}, branding.academicYear);
    generateQrDataUrl(text)
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [leaders, branding.academicYear]);

  const activeList = useMemo<StudentYearListDoc>(
    () =>
      CNMS_SURVEY_YEAR_LISTS.find((y) => y.year === selectedYear) ||
      CNMS_SURVEY_YEAR_LISTS[0],
    [selectedYear],
  );

  const filteredPrograms = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return activeList.programs;
    return activeList.programs
      .map((grp) => {
        if (grp.program.toLowerCase().includes(q)) {
          return grp;
        }
        const matched = grp.students.filter((nm) => nm.toLowerCase().includes(q));
        return matched.length > 0 ? { ...grp, students: matched } : null;
      })
      .filter((g): g is NonNullable<typeof g> => g !== null);
  }, [activeList, searchTerm]);

  const filteredCount = useMemo(
    () => filteredPrograms.reduce((acc, g) => acc + g.students.length, 0),
    [filteredPrograms],
  );

  const makeExportOptions = (yearList: StudentYearListDoc) => ({
    yearList,
    branding,
    signatoryLeader,
    signatureDataUrl,
    officeStampDataUrl,
    footerQrDataUrl: qrDataUrl || undefined,
    dateText: CNMS_SURVEY_DATE_TEXT,
  });

  const handleDownloadPdf = async (yearList: StudentYearListDoc) => {
    setBusyAction(`pdf_${yearList.year}`);
    setFeedback(null);
    try {
      await exportYearListPdf(makeExportOptions(yearList));
      setFeedback(`PDF ya ${yearList.labelSw} (${yearList.totalStudents}) imepakuliwa kikamilifu!`);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza PDF ya orodha hii.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadDocx = async (yearList: StudentYearListDoc) => {
    setBusyAction(`docx_${yearList.year}`);
    setFeedback(null);
    try {
      await exportYearListDocx(makeExportOptions(yearList));
      setFeedback(
        `Faili la Word (.docx) la ${yearList.labelSw} (${yearList.totalStudents}) limepakuliwa kikamilifu!`,
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la Word (.docx).',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleDownloadAll = async (format: 'pdf' | 'docx') => {
    setBusyAction(`all_${format}`);
    setFeedback(null);
    try {
      for (const list of CNMS_SURVEY_YEAR_LISTS) {
        if (format === 'pdf') {
          await exportYearListPdf(makeExportOptions(list));
        } else {
          await exportYearListDocx(makeExportOptions(list));
        }
        await new Promise((r) => setTimeout(r, 350));
      }
      setFeedback(
        format === 'pdf'
          ? 'Fomu zote 3 (Mwaka wa 1, 2 na 3) zimepakuliwa kama PDF!'
          : 'Fomu zote 3 (Mwaka wa 1, 2 na 3) zimepakuliwa kama Word (.docx)!',
      );
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Imeshindwa kupakua fomu zote 3.',
      );
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Executive Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 shadow-[0_1px_3px_rgba(11,31,58,0.05)]">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-blue-50 border border-blue-200 text-[11px] font-bold text-[#0B1F3A]">
              <Users className="w-3.5 h-3.5 text-[#1D4ED8]" />
              {CNMS_SURVEY_FORM_TITLE} · Jumla: {CNMS_SURVEY_TOTAL_STUDENTS}
            </div>
            <h1 className="text-xl sm:text-2xl font-display font-bold text-slate-900 tracking-tight">
              Orodha Rasmi za Wanafunzi (Fomu 3 kwa Miaka)
            </h1>
            <p className="text-xs sm:text-sm text-slate-600 max-w-2xl">
              Chagua mwaka (Mwaka wa 1, 2 au 3) kuona orodha iliyopangwa kwa programu zake zote, kisha pakua kama <strong>PDF</strong> au <strong>Word (.docx)</strong> ikiwa tayari na header rasmi, muhuri na sahihi ya Katibu Mkuu Mtendaji.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDownloadAll('pdf')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-[#16345c] disabled:opacity-60 rounded-xl shadow-sm transition-colors"
            >
              {busyAction === 'all_pdf' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileDown className="w-4 h-4 text-amber-300" />
              )}
              Pakua Zote 3 (PDF)
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => handleDownloadAll('docx')}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 text-xs font-bold text-[#0B1F3A] bg-amber-300 hover:bg-amber-200 disabled:opacity-60 rounded-xl shadow-sm transition-colors"
            >
              {busyAction === 'all_docx' ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-4 h-4" />
              )}
              Pakua Zote 3 (Word)
            </button>
          </div>
        </div>

        {/* 3 Year Tabs + Stats */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
          {CNMS_SURVEY_YEAR_LISTS.map((list) => {
            const isSelected = list.year === selectedYear;
            return (
              <button
                key={list.year}
                type="button"
                onClick={() => {
                  setSelectedYear(list.year);
                  setSearchTerm('');
                }}
                className={`text-left rounded-xl p-4 border-2 transition-all ${
                  isSelected
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A] shadow-md'
                    : 'bg-slate-50 text-slate-900 border-slate-200 hover:border-blue-300 hover:bg-blue-50/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold uppercase tracking-wide">
                    Fomu ya {list.year} · {list.labelSw}
                  </span>
                  <span
                    className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${
                      isSelected
                        ? 'bg-amber-400 text-slate-950'
                        : 'bg-white border border-slate-200 text-slate-700'
                    }`}
                  >
                    {list.programs.length} Programu
                  </span>
                </div>
                <p className="mt-1.5 text-2xl font-display font-bold">
                  {list.totalStudents}{' '}
                  <span
                    className={`text-xs font-normal ${
                      isSelected ? 'text-blue-100' : 'text-slate-500'
                    }`}
                  >
                    wanafunzi
                  </span>
                </p>
              </button>
            );
          })}
        </div>

        {/* Feedback Banner */}
        {feedback && (
          <div className="mt-4 flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}
      </div>

      {/* Active Year Action Bar */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={`Tafuta jina au programu (${activeList.labelSw})...`}
            className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500/30 focus:border-blue-600"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {searchTerm.trim() && (
            <span className="text-xs font-semibold text-slate-600 mr-1">
              Matokeo: {filteredCount} / {activeList.totalStudents}
            </span>
          )}
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => handleDownloadPdf(activeList)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-red-800 hover:bg-red-900 disabled:opacity-60 rounded-xl transition-colors"
          >
            {busyAction === `pdf_${activeList.year}` ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Download className="w-3.5 h-3.5" />
            )}
            Pakua PDF ({activeList.labelSw})
          </button>
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => handleDownloadDocx(activeList)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-blue-800 hover:bg-blue-900 disabled:opacity-60 rounded-xl transition-colors"
          >
            {busyAction === `docx_${activeList.year}` ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            Pakua Word (.docx)
          </button>
        </div>
      </div>

      {/* Live Official Document Preview */}
      <div className="bg-slate-200/70 rounded-2xl p-3 sm:p-6 overflow-x-auto">
        <div
          className="bg-white mx-auto shadow-lg border border-slate-300"
          style={{
            width: '100%',
            maxWidth: '794px',
            padding: '40px 48px 36px 48px',
            fontFamily: 'Times New Roman, Times, serif',
            color: '#000000',
          }}
        >
          {/* Official Letterhead */}
          <div className="flex items-center justify-center gap-4">
            <UdomEmblem
              dataUrl={branding.udomLogoDataUrl}
              alt="Nembo ya UDOM"
              size={88}
            />
            <div className="text-center flex-1 leading-tight">
              <p className="font-bold uppercase tracking-wide text-[14.5pt] text-black">
                CHUO KIKUU CHA DODOMA
              </p>
              <p className="font-bold uppercase mt-1 text-[12.5pt] text-black">
                SERIKALI YA WANAFUNZI (UDOSO)
              </p>
              <p className="font-bold uppercase mt-1 text-[11pt] text-black">
                OFISI YA GAVANA CNMS
              </p>
            </div>
            <UdosoEmblem
              dataUrl={branding.udosoLogoDataUrl}
              alt="Nembo ya UDOSO"
              size={92}
            />
          </div>

          <div className="mt-3 mb-5">
            <OfficialHeaderBar
              colors={barColors}
              heightPx={branding.headerBarHeightPx ?? 3}
              widthPct={96}
            />
          </div>

          <div className="text-right text-[10.5pt] font-bold text-slate-900 mb-3">
            Tarehe: {CNMS_SURVEY_DATE_TEXT}
          </div>

          <h2 className="text-center font-bold uppercase text-[13pt] text-[#0B1F3A] leading-snug">
            {activeList.documentTitle}
          </h2>
          <p className="text-center italic text-[10pt] text-slate-700 mt-1 mb-5">
            Orodha rasmi ya wanafunzi waliojaza fomu ya {CNMS_SURVEY_FORM_TITLE} (Jumla:{' '}
            {activeList.totalStudents})
          </p>

          {/* Summary Table */}
          {!searchTerm.trim() && (
            <div className="mb-6">
              <h3 className="font-bold uppercase text-[10.5pt] text-[#0B1F3A] mb-2">
                MUHTASARI WA IDADI KWA PROGRAMU — {activeList.labelSw}
              </h3>
              <table className="w-full border-collapse text-[10pt]">
                <thead>
                  <tr className="bg-[#0B1F3A] text-white">
                    <th className="border border-[#0B1F3A] px-2 py-1.5 w-12 text-center">Na.</th>
                    <th className="border border-[#0B1F3A] px-3 py-1.5 text-left">Programu</th>
                    <th className="border border-[#0B1F3A] px-2 py-1.5 w-24 text-center">Idadi</th>
                  </tr>
                </thead>
                <tbody>
                  {activeList.programs.map((grp, idx) => (
                    <tr key={grp.program} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="border border-slate-300 px-2 py-1 text-center">{idx + 1}</td>
                      <td className="border border-slate-300 px-3 py-1">{grp.program}</td>
                      <td className="border border-slate-300 px-2 py-1 text-center font-bold">
                        {grp.students.length}
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-200 font-bold text-[#0B1F3A]">
                    <td colSpan={2} className="border border-slate-400 px-3 py-1.5">
                      JUMLA KUU — {activeList.labelSw}
                    </td>
                    <td className="border border-slate-400 px-2 py-1.5 text-center">
                      {activeList.totalStudents}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}

          {/* Program-by-Program Tables */}
          {filteredPrograms.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
              Hakuna jina au programu inayolingana na "{searchTerm}".
            </div>
          ) : (
            <div className="space-y-6">
              {filteredPrograms.map((grp, pIdx) => (
                <div key={grp.program}>
                  <h3 className="font-bold uppercase text-[10.8pt] text-[#0B1F3A] mb-1.5">
                    {pIdx + 1}. {grp.program.toUpperCase()} ({grp.students.length})
                  </h3>
                  <table className="w-full border-collapse text-[10pt]">
                    <thead>
                      <tr className="bg-[#0B1F3A] text-white">
                        <th className="border border-[#0B1F3A] px-2 py-1.5 w-14 text-center">
                          Na.
                        </th>
                        <th className="border border-[#0B1F3A] px-3 py-1.5 text-left">
                          Jina Kamili
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {grp.students.map((studentName, sIdx) => (
                        <tr
                          key={`${grp.program}_${sIdx}_${studentName}`}
                          className={sIdx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}
                        >
                          <td className="border border-slate-300 px-2 py-1 text-center font-bold text-slate-800">
                            {sIdx + 1}
                          </td>
                          <td className="border border-slate-300 px-3 py-1 text-black">
                            {studentName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}

          {/* Official Signatory Block */}
          <div className="mt-8 pt-2">
            <p className="font-bold text-[11pt] text-black mb-3">Imetolewa na;</p>
            <div className="flex flex-wrap items-center gap-8">
              <div className="text-center min-w-[240px]">
                <p className="font-bold text-[10.8pt] text-black uppercase mb-1">
                  {signatoryLeader?.fullName || 'MICHAEL FABIAN JIBULIKA'}
                </p>
                <div className="flex flex-col items-center justify-end min-h-[54px]">
                  {signatureDataUrl ? (
                    <img
                      src={signatureDataUrl}
                      alt="Sahihi ya Katibu Mkuu Mtendaji"
                      referrerPolicy="no-referrer"
                      className="h-[42px] w-auto max-w-[210px] object-contain mix-blend-multiply -mb-0.5"
                    />
                  ) : (
                    <span className="text-[9pt] italic text-slate-400 mb-1">
                      (Pakia sahihi kwenye Studio ya Tangazo)
                    </span>
                  )}
                  <div className="w-56 border-b border-black" />
                </div>
                <p className="font-bold text-[10pt] text-black uppercase mt-1">
                  {signatoryLeader?.title || 'KATIBU MKUU MTENDAJI'}
                </p>
                <p className="font-bold text-[9.5pt] text-slate-900 uppercase">
                  UDOSO CNMS {branding.academicYear}
                </p>
              </div>

              {officeStampDataUrl ? (
                <div className="w-[126px] shrink-0">
                  <img
                    src={officeStampDataUrl}
                    alt="Muhuri wa Ofisi ya Gavana CNMS"
                    referrerPolicy="no-referrer"
                    className="w-full h-auto object-contain mix-blend-multiply opacity-90"
                  />
                </div>
              ) : (
                <div className="px-3 py-2 border border-dashed border-slate-300 rounded-lg text-[9pt] italic text-slate-400">
                  (Muhuri wa Ofisi ya Gavana CNMS haujapakiwa bado)
                </div>
              )}
            </div>
          </div>

          {/* Official Footer */}
          <div className="mt-8 pt-2 border-t border-[#0B1F3A] flex items-center justify-between gap-4">
            <div className="flex-1 text-center text-[8.8pt] text-slate-700 leading-snug">
              <p>{branding.footerLine1}</p>
              <p>{branding.footerLine2}</p>
              <p>{branding.footerContact}</p>
            </div>
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt="QR Mawasiliano ya Ofisi ya Gavana CNMS"
                referrerPolicy="no-referrer"
                className="w-14 h-14 object-contain shrink-0"
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
