import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Lock,
  MessageCircle,
  Phone,
  Send,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import {
  DEFAULT_SURVEY_ID,
  DEFAULT_SURVEY_INTRODUCTION,
  getBlocksForGender,
  getProgramsForStudyYear,
  IN_SERVICE_WHATSAPP_URL,
} from '../data/cnmsSurveyCatalog';
import { db } from '../lib/firebase';
import type { PublicSurveyDoc } from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

interface PublicSurveyPageProps {
  surveyId: string;
  onOpenPortalLogin: () => void;
}

interface SubmittedReceipt {
  fullName: string;
  regNo: string;
  studyYearLabel: string;
  programLabel: string;
  isEmployed: boolean;
  submittedAt: string;
}

function buildResponseDocId(regNo: string): string {
  const slug = regNo
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
  if (slug.length >= 4) {
    return `reg_${slug}`;
  }
  return `res_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export const PublicSurveyPage: React.FC<PublicSurveyPageProps> = ({
  surveyId,
  onOpenPortalLogin,
}) => {
  const targetSurveyId = surveyId || DEFAULT_SURVEY_ID;
  const [survey, setSurvey] = useState<PublicSurveyDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  // Student form fields
  const [fullName, setFullName] = useState('');
  const [gender, setGender] = useState<'mwanamke' | 'mwanaume' | ''>('');
  const [regNo, setRegNo] = useState('');
  const [studyYear, setStudyYear] = useState<'mwaka_1' | 'mwaka_2' | 'mwaka_3' | ''>('');
  const [programCode, setProgramCode] = useState('');
  const [residenceType, setResidenceType] = useState<'in_campus' | 'out_of_campus' | ''>('');
  const [campusBlock, setCampusBlock] = useState('');
  const [offCampusLocation, setOffCampusLocation] = useState('');
  const [registrationCompleted, setRegistrationCompleted] = useState<'ndiyo' | 'hapana' | ''>('');
  const [registrationIncompleteReason, setRegistrationIncompleteReason] = useState('');
  const [employmentChoice, setEmploymentChoice] = useState<'ameajiriwa' | 'hajaajiriwa' | ''>('');
  const [employmentSector, setEmploymentSector] = useState<'serikalini' | 'private' | ''>('');
  const [hasDisability, setHasDisability] = useState<'hapana' | 'ndiyo' | ''>('');
  const [disabilityDetails, setDisabilityDetails] = useState('');
  const [hasUrgentChallenge, setHasUrgentChallenge] = useState<'hapana' | 'ndiyo' | ''>('');
  const [urgentChallengeDetails, setUrgentChallengeDetails] = useState('');
  const [isHeslbBeneficiary, setIsHeslbBeneficiary] = useState<'ndiyo' | 'hapana' | ''>('');
  const [hasTalentOrIdea, setHasTalentOrIdea] = useState<'hapana' | 'ndiyo' | ''>('');
  const [talentOrIdeaDetails, setTalentOrIdeaDetails] = useState('');
  const [whatsappPhone, setWhatsappPhone] = useState('');

  // Mandatory In-Service WhatsApp group click enforcement
  const [inServiceLinkClicked, setInServiceLinkClicked] = useState(false);
  const [inServiceConfirmed, setInServiceConfirmed] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<SubmittedReceipt | null>(() => {
    try {
      const saved = localStorage.getItem(`udoso_survey_receipt_${targetSurveyId}`);
      return saved ? (JSON.parse(saved) as SubmittedReceipt) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    let mounted = true;
    const loadSurvey = async () => {
      try {
        const snap = await getDoc(doc(db, 'publicSurveys', targetSurveyId));
        if (!mounted) return;
        if (!snap.exists()) {
          setSurvey(null);
          setNotFound(true);
        } else {
          setSurvey(snap.data() as PublicSurveyDoc);
          setNotFound(false);
        }
      } catch {
        if (mounted) setNotFound(true);
      } finally {
        if (mounted) setLoading(false);
      }
    };
    void loadSurvey();
    return () => {
      mounted = false;
    };
  }, [targetSurveyId]);

  const availablePrograms = useMemo(() => getProgramsForStudyYear(studyYear), [studyYear]);
  const availableBlocks = useMemo(() => getBlocksForGender(gender), [gender]);
  const selectedProgram = useMemo(
    () => availablePrograms.find((p) => p.code === programCode) || null,
    [availablePrograms, programCode],
  );

  // Reset dependent cascading selections automatically when parent choice changes
  useEffect(() => {
    if (programCode && !availablePrograms.some((p) => p.code === programCode)) {
      setProgramCode('');
    }
  }, [availablePrograms, programCode]);

  useEffect(() => {
    if (campusBlock && !availableBlocks.some((b) => b.label === campusBlock)) {
      setCampusBlock('');
    }
  }, [availableBlocks, campusBlock]);

  const isEmployed = employmentChoice === 'ameajiriwa';
  const whatsappUrl = survey?.inServiceWhatsAppUrl || IN_SERVICE_WHATSAPP_URL;
  const submitBlockedByInService = isEmployed && (!inServiceLinkClicked || !inServiceConfirmed);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!survey || !survey.isOpen) return;
    setErrorMsg(null);

    const cleanName = fullName.trim().replace(/\s+/g, ' ');
    const nameWords = cleanName.split(' ').filter(Boolean);
    if (nameWords.length < 3) {
      setErrorMsg('Tafadhali jaza majina yako matatu kamili (Jina la Kwanza, la Kati, na la Mwisho).');
      return;
    }
    if (!gender) {
      setErrorMsg('Tafadhali chagua jinsia yako.');
      return;
    }
    const cleanReg = regNo.trim().toUpperCase();
    if (cleanReg.length < 5) {
      setErrorMsg('Tafadhali jaza Registration Number yako sahihi.');
      return;
    }
    if (!studyYear) {
      setErrorMsg('Tafadhali chagua mwaka wako wa masomo (Mwaka wa 1, 2, au 3).');
      return;
    }
    if (!selectedProgram) {
      setErrorMsg('Tafadhali chagua programu unayosoma.');
      return;
    }
    if (!residenceType) {
      setErrorMsg('Tafadhali chagua kama unaishi In-Campus au Out of Campus.');
      return;
    }
    if (residenceType === 'in_campus' && !campusBlock) {
      setErrorMsg('Tafadhali chagua Block unaloishi In-Campus.');
      return;
    }
    if (residenceType === 'out_of_campus' && offCampusLocation.trim().length < 2) {
      setErrorMsg('Tafadhali taja sehemu husika ya Dodoma unayoishi.');
      return;
    }
    if (!registrationCompleted) {
      setErrorMsg('Tafadhali chagua hali yako ya ukamilishaji wa usajili.');
      return;
    }
    if (registrationCompleted === 'hapana' && registrationIncompleteReason.trim().length < 3) {
      setErrorMsg('Tafadhali eleza sababu iliyosababisha usikamilishe usajili wa muhula wa kwanza.');
      return;
    }
    if (!employmentChoice) {
      setErrorMsg('Tafadhali chagua kama kwa sasa umeajiriwa au hujaajiriwa.');
      return;
    }
    if (isEmployed && !employmentSector) {
      setErrorMsg('Tafadhali chagua sekta uliyoajiriwa (Serikalini au Private Sekta).');
      return;
    }
    if (!hasDisability) {
      setErrorMsg('Tafadhali jibu swali kuhusu ulemavu.');
      return;
    }
    if (!hasUrgentChallenge) {
      setErrorMsg('Tafadhali jibu kama una changamoto inayohitaji msaada wa mapema.');
      return;
    }
    if (hasUrgentChallenge === 'ndiyo' && urgentChallengeDetails.trim().length < 3) {
      setErrorMsg('Tafadhali taja changamoto inayokutatiza.');
      return;
    }
    if (!isHeslbBeneficiary) {
      setErrorMsg('Tafadhali jibu kama wewe ni mnufaika wa Bodi ya Mikopo (HESLB).');
      return;
    }
    if (!hasTalentOrIdea) {
      setErrorMsg('Tafadhali jibu kama una kipaji au idea yenye manufaa kwa UDOM.');
      return;
    }
    if (hasTalentOrIdea === 'ndiyo' && talentOrIdeaDetails.trim().length < 3) {
      setErrorMsg('Tafadhali eleza kwa ufupi kipaji chako au idea yako.');
      return;
    }
    const cleanPhone = whatsappPhone.trim().replace(/\s+/g, '');
    if (!/^(\+?255|0)[67]\d{8}$/.test(cleanPhone)) {
      setErrorMsg('Tafadhali jaza namba halali ya simu inayopatikana WhatsApp (mfano: 0712345678 au +255712345678).');
      return;
    }
    if (isEmployed && (!inServiceLinkClicked || !inServiceConfirmed)) {
      setErrorMsg(
        'Kwa kuwa umeajiriwa, lazima ubofye link ya kujiunga na Group la WhatsApp la Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS hapo chini na uthibitishe ndipo uwasilishe fomu.',
      );
      return;
    }

    setSubmitting(true);
    const responseId = buildResponseDocId(cleanReg);
    const submittedAtIso = new Date().toISOString();

    try {
      await setDoc(doc(db, 'surveys', targetSurveyId, 'responses', responseId), {
        id: responseId,
        surveyId: targetSurveyId,
        fullName: cleanName.slice(0, 140),
        gender,
        regNo: cleanReg.slice(0, 50),
        studyYear,
        programCode: selectedProgram.code,
        programLabel: selectedProgram.label,
        residenceType,
        campusBlock: residenceType === 'in_campus' ? campusBlock : '',
        offCampusLocation:
          residenceType === 'out_of_campus' ? offCampusLocation.trim().slice(0, 160) : '',
        registrationCompleted: registrationCompleted === 'ndiyo',
        registrationIncompleteReason:
          registrationCompleted === 'hapana'
            ? registrationIncompleteReason.trim().slice(0, 800)
            : '',
        isEmployed,
        employmentSector: isEmployed ? employmentSector : '',
        hasDisability: hasDisability === 'ndiyo',
        disabilityDetails:
          hasDisability === 'ndiyo' ? disabilityDetails.trim().slice(0, 500) : '',
        hasUrgentChallenge: hasUrgentChallenge === 'ndiyo',
        urgentChallengeDetails:
          hasUrgentChallenge === 'ndiyo' ? urgentChallengeDetails.trim().slice(0, 1000) : '',
        isHeslbBeneficiary: isHeslbBeneficiary === 'ndiyo',
        hasTalentOrIdea: hasTalentOrIdea === 'ndiyo',
        talentOrIdeaDetails:
          hasTalentOrIdea === 'ndiyo' ? talentOrIdeaDetails.trim().slice(0, 1000) : '',
        whatsappPhone: cleanPhone.slice(0, 30),
        inServiceGroupJoined: isEmployed ? inServiceLinkClicked && inServiceConfirmed : false,
        submittedAtIso,
        createdAt: serverTimestamp(),
      });

      const receipt: SubmittedReceipt = {
        fullName: cleanName,
        regNo: cleanReg,
        studyYearLabel:
          studyYear === 'mwaka_1'
            ? 'Mwaka wa 1'
            : studyYear === 'mwaka_2'
              ? 'Mwaka wa 2'
              : 'Mwaka wa 3',
        programLabel: selectedProgram.label,
        isEmployed,
        submittedAt: submittedAtIso,
      };
      try {
        localStorage.setItem(`udoso_survey_receipt_${targetSurveyId}`, JSON.stringify(receipt));
      } catch {
        // ignore storage quota
      }
      setSubmittedReceipt(receipt);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : '';
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('insufficient')) {
        setErrorMsg(
          `Taarifa zenye Namba ya Usajili ${cleanReg} tayari zimeshawasilishwa au zoezi limefungwa kwa sasa. Kama hukujaza awali, wasiliana na Katibu Mkuu Mtendaji (0774303194).`,
        );
      } else {
        setErrorMsg(msg || 'Imeshindwa kutuma taarifa. Hakikisha mtandao upo sawa kisha jaribu tena.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center shadow-sm max-w-sm w-full space-y-2">
          <div className="w-10 h-10 mx-auto rounded-xl bg-[#0B1F3A] text-amber-300 flex items-center justify-center font-display font-bold text-sm">
            UD
          </div>
          <p className="text-sm font-bold text-slate-900">Inapakia Fomu Rasmi ya Utafiti CNMS...</p>
          <p className="text-xs text-slate-500">Tafadhali subiri sekunde chache.</p>
        </div>
      </div>
    );
  }

  if (notFound || !survey) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
          <div className="flex items-center justify-center gap-4">
            <UdomEmblem alt="Nembo ya UDOM" size={52} />
            <UdosoEmblem alt="Nembo ya UDOSO" size={52} />
          </div>
          <h1 className="text-lg font-bold text-slate-900">
            Fomu ya Utafiti Haijachapishwa Bado
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Kiungo hiki cha utafiti wa wanafunzi wa CNMS bado hakijawashwa na Katibu Mkuu Mtendaji. Tafadhali subiri tangazo rasmi au ingia kwenye mfumo kama wewe ni kiongozi.
          </p>
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="px-4 py-2.5 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-900 rounded-xl"
          >
            Fungua Portal ya Viongozi
          </button>
        </div>
      </div>
    );
  }

  const headerColors =
    survey.headerBarColors && survey.headerBarColors.length === 5
      ? survey.headerBarColors
      : DEFAULT_HEADER_BAR_COLORS;

  return (
    <div className="min-h-screen bg-[#F3F6FB] py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Official University & UDOSO CNMS Header Card */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-[0_12px_32px_-12px_rgba(11,31,58,0.14)]">
          <div className="bg-[#0B1F3A] px-5 py-2.5 flex items-center justify-between gap-2 text-[11px] text-amber-300 font-semibold">
            <span>FOMU RASMI YA MTANDAONI · UDOSO-CNMS</span>
            <span className="font-mono-tabular">Mwaka wa Masomo {survey.academicYear}</span>
          </div>

          <div className="p-5 sm:p-7 space-y-4">
            <div className="flex items-center justify-between gap-3 sm:gap-5">
              <div className="shrink-0 p-1.5 rounded-xl bg-white border border-slate-200 shadow-xs">
                <UdomEmblem dataUrl={survey.udomLogoDataUrl} alt="Nembo ya UDOM" size={64} />
              </div>

              <div className="text-center flex-1 min-w-0 space-y-1">
                <p className="text-xs sm:text-sm font-extrabold tracking-wide text-[#0B1F3A] uppercase">
                  CHUO KIKUU CHA DODOMA
                </p>
                <p className="text-[11px] sm:text-xs font-bold text-[#1D4ED8] uppercase">
                  SERIKALI YA WANAFUNZI (UDOSO)
                </p>
                <p className="text-[11px] sm:text-xs font-bold text-slate-800 uppercase">
                  NDAKI YA SAYANSI ASILIA NA HISABATI (CNMS)
                </p>
                <p className="text-[10px] sm:text-[11px] font-semibold text-slate-500 uppercase">
                  {survey.subtitle || 'Ofisi ya Gavana na Katibu Mkuu Mtendaji'}
                </p>
              </div>

              <div className="shrink-0 p-1.5 rounded-xl bg-white border border-slate-200 shadow-xs">
                <UdosoEmblem dataUrl={survey.udosoLogoDataUrl} alt="Nembo ya UDOSO" size={64} />
              </div>
            </div>

            <OfficialHeaderBar colors={headerColors} heightPx={4} widthPct={100} />

            <div className="space-y-2 pt-1 text-center sm:text-left">
              <h1 className="text-base sm:text-xl font-display font-bold text-[#0B1F3A] leading-snug">
                {survey.title}
              </h1>
              <div className="bg-slate-50 border border-slate-200/90 rounded-xl p-3.5 text-xs text-slate-700 leading-relaxed">
                <p className="font-bold text-slate-900 mb-1">UTANGULIZI NA MAELEKEZO MUHIMU:</p>
                <p>{survey.introduction || DEFAULT_SURVEY_INTRODUCTION}</p>
              </div>
            </div>
          </div>
        </div>

        {!survey.isOpen ? (
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-6 text-center space-y-2">
            <AlertCircle className="w-7 h-7 text-amber-700 mx-auto" />
            <h2 className="text-sm font-bold text-amber-950">
              Ukusanyaji wa Taarifa Umefungwa kwa Muda
            </h2>
            <p className="text-xs text-amber-900 max-w-md mx-auto">
              Zoezi hili la ukusanyaji wa taarifa limefungwa kwa sasa na Ofisi ya Katibu Mkuu Mtendaji UDOSO-CNMS.
            </p>
          </div>
        ) : submittedReceipt ? (
          <div className="bg-white border-2 border-emerald-300 rounded-2xl p-6 sm:p-8 space-y-5 shadow-sm">
            <div className="flex items-start gap-3.5">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 shrink-0" />
              <div className="space-y-1.5">
                <h2 className="text-base font-bold text-emerald-950">
                  Taarifa Zako Zimepokelewa Kikamilifu!
                </h2>
                <p className="text-xs text-slate-700 leading-relaxed">
                  Asante <span className="font-bold text-slate-900">{submittedReceipt.fullName}</span>{' '}
                  (<span className="font-mono-tabular font-semibold">{submittedReceipt.regNo}</span> ·{' '}
                  {submittedReceipt.studyYearLabel} · {submittedReceipt.programLabel}). Taarifa zako zimehifadhiwa rasmi kwenye ofisi ya Katibu Mkuu Mtendaji UDOSO-CNMS.
                </p>
              </div>
            </div>

            {submittedReceipt.isEmployed && (
              <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2.5">
                <p className="text-xs font-bold text-emerald-950">
                  Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS:
                </p>
                <p className="text-xs text-emerald-900">
                  Kama bado hujakamilisha kujiunga kwenye kikundi cha WhatsApp, unaweza kubofya tena hapa chini:
                </p>
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl"
                >
                  <MessageCircle className="w-4 h-4" />
                  Fungua Group la In-Service UDOM-CNMS
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-500">
                Ukiwa na changamoto ya haraka, wasiliana na Katibu Mkuu Mtendaji (0774303194).
              </span>
              <button
                type="button"
                onClick={() => setSubmittedReceipt(null)}
                className="px-3.5 py-1.5 text-xs font-semibold text-blue-900 border border-blue-200 rounded-lg hover:bg-blue-50"
              >
                Jaza kwa Mwanafunzi Mwingine
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            {/* SECTION A: Personal Details */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 pb-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Sehemu A
                </span>
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  Taarifa Binafsi na Utambulisho wa Mwanafunzi
                </h2>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    1. Majina yako matatu kamili *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Mfano: Asha Juma Mwakyusa"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    2. Jinsia ya Mwanafunzi (Gender) *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['mwanamke', 'Mwanamke'],
                        ['mwanaume', 'Mwanaume'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setGender(val)}
                        className={`px-3 py-2.5 text-xs font-bold rounded-xl border transition-colors ${
                          gender === val
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    3. Namba ya Usajili (Registration No.) *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Mfano: T25-03-01234"
                    value={regNo}
                    onChange={(e) => setRegNo(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-tabular uppercase border border-slate-300 rounded-xl focus:border-blue-700"
                  />
                </div>
              </div>
            </section>

            {/* SECTION B: Academic Year & Program */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 pb-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Sehemu B
                </span>
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  Mwaka wa Masomo na Programu (CNMS)
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    4. Unasoma mwaka wa ngapi wa masomo? *
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        ['mwaka_1', 'Mwaka wa 1'],
                        ['mwaka_2', 'Mwaka wa 2'],
                        ['mwaka_3', 'Mwaka wa 3'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStudyYear(val)}
                        className={`px-3 py-2.5 text-xs font-bold rounded-xl border transition-colors ${
                          studyYear === val
                            ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    5. Programu unayosoma ni ipi? *
                  </label>
                  <select
                    required
                    disabled={!studyYear}
                    value={programCode}
                    onChange={(e) => setProgramCode(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-xl bg-white disabled:bg-slate-100 disabled:text-slate-500"
                  >
                    <option value="">
                      {studyYear
                        ? '-- Chagua programu yako --'
                        : '-- Chagua kwanza mwaka wa masomo hapo juu --'}
                    </option>
                    {availablePrograms.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </section>

            {/* SECTION C: Accommodation & Registration */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 pb-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Sehemu C
                </span>
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  Makazi na Hali ya Usajili wa Muhula wa Kwanza
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    6. Je, unaishi In-Campus au Out of Campus? *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ['in_campus', 'In-Campus (Ndani ya Chuo)'],
                        ['out_of_campus', 'Out of Campus (Nje ya Chuo)'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setResidenceType(val)}
                        className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border text-left transition-colors ${
                          residenceType === val
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {residenceType === 'in_campus' && (
                  <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-slate-800">
                      7. Kama ni In-Campus, unaishi Block gani? *
                    </label>
                    {!gender ? (
                      <p className="text-xs text-amber-800 font-medium">
                        Tafadhali chagua Jinsia yako kwanza katika Sehemu A ili kuona Block zako husika.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {availableBlocks.map((b) => (
                          <button
                            key={b.code}
                            type="button"
                            onClick={() => setCampusBlock(b.label)}
                            className={`px-4 py-2 text-xs font-bold rounded-lg border ${
                              campusBlock === b.label
                                ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                                : 'bg-white text-slate-800 border-slate-300 hover:bg-blue-50'
                            }`}
                          >
                            {b.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {residenceType === 'out_of_campus' && (
                  <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-1.5">
                    <label className="block text-xs font-bold text-slate-800">
                      7. Unaishi sehemu gani husika hapa Dodoma? *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Mfano: Chimwaga, Swaswa, Kikuyu, Area D, Iyumbu..."
                      value={offCampusLocation}
                      onChange={(e) => setOffCampusLocation(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-xl"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    8. Je, umekamilisha usajili (Registration) kwa muhula wa kwanza wa masomo? *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ['ndiyo', 'Ndiyo, nimekamilisha usajili'],
                        ['hapana', 'Hapana, bado sijakamilisha'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setRegistrationCompleted(val)}
                        className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border text-left transition-colors ${
                          registrationCompleted === val
                            ? val === 'ndiyo'
                              ? 'bg-emerald-700 text-white border-emerald-700'
                              : 'bg-amber-700 text-white border-amber-700'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {registrationCompleted === 'hapana' && (
                  <div className="bg-amber-50 border border-amber-200 rounded-xl p-3.5 space-y-1.5">
                    <label className="block text-xs font-bold text-amber-950">
                      9. Sababu gani iliyokusababisha usikamilishe usajili kwa muhula wa kwanza? *
                    </label>
                    <textarea
                      rows={3}
                      required
                      placeholder="Eleza kwa uwazi sababu (mfano: changamoto ya ada, Bodi ya Mikopo, mfumo wa SR, n.k.)..."
                      value={registrationIncompleteReason}
                      onChange={(e) => setRegistrationIncompleteReason(e.target.value)}
                      className="w-full px-3.5 py-2 text-sm bg-white border border-amber-300 rounded-xl"
                    />
                  </div>
                )}
              </div>
            </section>

            {/* SECTION D: Employment, Disability, Challenges & HESLB */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 pb-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Sehemu D
                </span>
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  Hali ya Ajira, Ustawi na Bodi ya Mikopo (HESLB)
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    10. Je, kwa sasa umeajiriwa ama hujaajiriwa? *
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {(
                      [
                        ['ameajiriwa', 'Nimeajiriwa (Mwanafunzi Mtumishi / In-Service)'],
                        ['hajaajiriwa', 'Sijaajiriwa (Pre-Service / Mwanafunzi wa Kawaida)'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setEmploymentChoice(val)}
                        className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border text-left transition-colors ${
                          employmentChoice === val
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                {isEmployed && (
                  <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 space-y-2">
                    <label className="block text-xs font-bold text-slate-800">
                      11. Kama umeajiriwa, umeajiriwa katika sekta gani? *
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      {(
                        [
                          ['serikalini', 'Serikalini / Sekta ya Umma'],
                          ['private', 'Private Sekta (Sekta Binafsi)'],
                        ] as const
                      ).map(([val, label]) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => setEmploymentSector(val)}
                          className={`px-3 py-2 text-xs font-bold rounded-lg border ${
                            employmentSector === val
                              ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                              : 'bg-white text-slate-800 border-slate-300'
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    12. Je, una ulemavu wowote? *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['hapana', 'Hapana'],
                        ['ndiyo', 'Ndiyo'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setHasDisability(val)}
                        className={`px-3.5 py-2 text-xs font-bold rounded-xl border ${
                          hasDisability === val
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {hasDisability === 'ndiyo' && (
                    <input
                      type="text"
                      placeholder="Bainisha aina ya ulemavu au msaada unaohitaji (Hiari)"
                      value={disabilityDetails}
                      onChange={(e) => setDisabilityDetails(e.target.value)}
                      className="mt-2 w-full px-3.5 py-2 text-xs sm:text-sm border border-slate-300 rounded-xl"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    13. Je, una changamoto yoyote inayokutatiza ambayo inahitaji msaada wa mapema? *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['hapana', 'Hapana'],
                        ['ndiyo', 'Ndiyo, ninayo changamoto'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setHasUrgentChallenge(val)}
                        className={`px-3.5 py-2 text-xs font-bold rounded-xl border ${
                          hasUrgentChallenge === val
                            ? val === 'ndiyo'
                              ? 'bg-rose-700 text-white border-rose-700'
                              : 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {hasUrgentChallenge === 'ndiyo' && (
                    <textarea
                      rows={3}
                      required
                      placeholder="Taja changamoto hiyo ili uongozi wa UDOSO-CNMS uweze kukusaidia mapema..."
                      value={urgentChallengeDetails}
                      onChange={(e) => setUrgentChallengeDetails(e.target.value)}
                      className="mt-2 w-full px-3.5 py-2 text-sm border border-rose-300 bg-rose-50/30 rounded-xl"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    14. Je, wewe ni mnufaika wa Bodi ya Mikopo (HESLB) ama siyo? *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['ndiyo', 'Ndiyo, ni Mnufaika wa HESLB'],
                        ['hapana', 'Hapana, siyo Mnufaika'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setIsHeslbBeneficiary(val)}
                        className={`px-3.5 py-2.5 text-xs font-bold rounded-xl border ${
                          isHeslbBeneficiary === val
                            ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            {/* SECTION E: Talents / Ideas & WhatsApp Contact */}
            <section className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-xs">
              <div className="border-b border-slate-100 pb-2.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#1D4ED8]">
                  Sehemu E
                </span>
                <h2 className="text-sm font-bold text-[#0B1F3A]">
                  Vipaji, Mawazo ya Maendeleo na Mawasiliano
                </h2>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1.5">
                    15. Je, una kipaji chochote ama idea yoyote inayoweza kuwa na manufaa kwa wanafunzi wa UDOM na UDOM kwa ujumla? *
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['hapana', 'Hapana'],
                        ['ndiyo', 'Ndiyo, ninacho'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setHasTalentOrIdea(val)}
                        className={`px-3.5 py-2 text-xs font-bold rounded-xl border ${
                          hasTalentOrIdea === val
                            ? 'bg-[#1D4ED8] text-white border-[#1D4ED8]'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  {hasTalentOrIdea === 'ndiyo' && (
                    <textarea
                      rows={3}
                      required
                      placeholder="Tuambie kwa ufupi ni kipaji gani au idea ipi unayoweza kushiriki..."
                      value={talentOrIdeaDetails}
                      onChange={(e) => setTalentOrIdeaDetails(e.target.value)}
                      className="mt-2 w-full px-3.5 py-2 text-sm border border-blue-200 rounded-xl"
                    />
                  )}
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    <span className="inline-flex items-center gap-1.5">
                      <Phone className="w-3.5 h-3.5 text-emerald-700" />
                      16. Namba ya Simu inayopatikana WhatsApp *
                    </span>
                  </label>
                  <input
                    type="tel"
                    required
                    placeholder="Mfano: 0712345678 au +255712345678"
                    value={whatsappPhone}
                    onChange={(e) => setWhatsappPhone(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm font-mono-tabular border border-slate-300 rounded-xl"
                  />
                </div>
              </div>
            </section>

            {/* MANDATORY FINAL STEP FOR IN-SERVICE (EMPLOYED) STUDENTS */}
            {isEmployed && (
              <section className="bg-emerald-50 border-2 border-emerald-400 rounded-2xl p-5 sm:p-6 space-y-3.5 shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="p-2 rounded-xl bg-emerald-700 text-white shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-bold uppercase tracking-wide text-emerald-800">
                      Hatua ya Lazima Mwishoni (Kwa Wanafunzi Watumishi / In-Service)
                    </p>
                    <h3 className="text-sm font-bold text-emerald-950">
                      Jiunge na Group la Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS
                    </h3>
                    <p className="text-xs text-emerald-900 leading-relaxed">
                      Kwa kuwa umechagua kuwa umeajiriwa, lazima kwanza ubofye kitufe hapa chini ili ujiunge na kikundi rasmi cha WhatsApp cha Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS ndipo uweze kuwasilisha (Submit) fomu hii.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <a
                    href={whatsappUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => setInServiceLinkClicked(true)}
                    className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl shadow-sm transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Bofya Hapa Kujiunga na Group la WhatsApp (In-Service)
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  {inServiceLinkClicked && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4" />
                      Link imefunguliwa! Thibitisha hapa chini.
                    </span>
                  )}
                </div>

                <label
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs ${
                    inServiceLinkClicked
                      ? 'bg-white border-emerald-300 text-slate-900 cursor-pointer'
                      : 'bg-emerald-100/60 border-emerald-200 text-slate-500 cursor-not-allowed'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={!inServiceLinkClicked}
                    checked={inServiceConfirmed}
                    onChange={(e) => setInServiceConfirmed(e.target.checked)}
                  />
                  <span className="font-semibold">
                    Ninathibitisha kuwa nimebofya link na kujiunga na Group la WhatsApp la Umoja wa Wanafunzi Watumishi (In-Service) UDOM-CNMS.
                  </span>
                </label>
              </section>
            )}

            {errorMsg && (
              <div className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3 font-medium">
                {errorMsg}
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
                <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                Taarifa zote zinatumwa moja kwa moja Ofisi ya Katibu Mkuu Mtendaji UDOSO-CNMS.
              </span>

              <button
                type="submit"
                disabled={submitting || submitBlockedByInService}
                className="inline-flex items-center gap-2 px-5 py-3 text-xs sm:text-sm font-bold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl shadow-sm disabled:opacity-50"
              >
                {submitBlockedByInService ? (
                  <Lock className="w-4 h-4" />
                ) : (
                  <Send className="w-4 h-4" />
                )}
                {submitting
                  ? 'Inawasilisha Taarifa...'
                  : submitBlockedByInService
                    ? 'Jiunge na Group la In-Service Kwanza'
                    : 'Wasilisha Taarifa Zangu'}
              </button>
            </div>
          </form>
        )}

        <div className="text-center pb-6">
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="text-xs font-medium text-slate-500 hover:text-[#0B1F3A] underline"
          >
            Je, wewe ni Kiongozi wa UDOSO-CNMS? Ingia Portal Kuu
          </button>
        </div>
      </div>
    </div>
  );
};
