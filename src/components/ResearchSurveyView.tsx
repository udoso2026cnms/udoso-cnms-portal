import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Globe,
  Info,
  Lock,
  QrCode,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Trash2,
  Unlock,
  Users,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  startAfter,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import {
  DEFAULT_SURVEY_ID,
  DEFAULT_SURVEY_INTRODUCTION,
  IN_SERVICE_WHATSAPP_URL,
} from '../data/cnmsSurveyCatalog';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  downloadKoboXlsForm,
  exportSurveyResponsesToExcel,
  type KoboFormVariant,
} from '../lib/koboFormGenerator';
import { resolvePublicPortalBaseUrl } from '../lib/portalUrl';
import { generateQrDataUrl } from '../lib/qrContacts';
import type { PublicSurveyDoc, SurveyResponseDoc } from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

type ResponseFilterTab =
  | 'all'
  | 'incomplete_reg'
  | 'urgent_challenge'
  | 'in_service'
  | 'disability'
  | 'talent';

export const ResearchSurveyView: React.FC = () => {
  const { firebaseUser, branding, isAdmin } = useAuth();

  const [surveyTitle, setSurveyTitle] = useState(
    'SENSA NA UTAFITI RASMI WA TAARIFA ZA WANAFUNZI WA CNMS',
  );
  const [surveySubtitle, setSurveySubtitle] = useState(
    'Ofisi ya Gavana na Katibu Mkuu Mtendaji (UDOSO-CNMS)',
  );
  const [surveyIntro, setSurveyIntro] = useState(DEFAULT_SURVEY_INTRODUCTION);
  const [inServiceUrl, setInServiceUrl] = useState(IN_SERVICE_WHATSAPP_URL);
  const [isOpen, setIsOpen] = useState(true);
  const [surveyPublished, setSurveyPublished] = useState(false);

  const [savingConfig, setSavingConfig] = useState(false);
  const [loadingResponses, setLoadingResponses] = useState(false);
  const [responses, setResponses] = useState<SurveyResponseDoc[]>([]);
  const [lastDocSnap, setLastDocSnap] = useState<QueryDocumentSnapshot | null>(null);
  const [hasMore, setHasMore] = useState(false);

  const [activeFilter, setActiveFilter] = useState<ResponseFilterTab>('all');
  const [yearFilter, setYearFilter] = useState<'all' | 'mwaka_1' | 'mwaka_2' | 'mwaka_3'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const portalBaseUrl = useMemo(
    () => resolvePublicPortalBaseUrl(branding.publicPortalUrl),
    [branding.publicPortalUrl],
  );

  const publicSurveyUrl = useMemo(() => {
    const cleanBase = portalBaseUrl.replace(/\/+$/, '');
    return `${cleanBase}/?survey=${DEFAULT_SURVEY_ID}`;
  }, [portalBaseUrl]);

  useEffect(() => {
    let active = true;
    void generateQrDataUrl(publicSurveyUrl).then((url) => {
      if (active) setQrDataUrl(url);
    });
    return () => {
      active = false;
    };
  }, [publicSurveyUrl]);

  const loadSurveyConfig = useCallback(async () => {
    if (!isAdmin) return;
    try {
      const snap = await getDoc(doc(db, 'publicSurveys', DEFAULT_SURVEY_ID));
      if (snap.exists()) {
        const d = snap.data() as PublicSurveyDoc;
        setSurveyTitle(d.title || 'SENSA NA UTAFITI RASMI WA TAARIFA ZA WANAFUNZI WA CNMS');
        setSurveySubtitle(d.subtitle || 'Ofisi ya Gavana na Katibu Mkuu Mtendaji (UDOSO-CNMS)');
        setSurveyIntro(d.introduction || DEFAULT_SURVEY_INTRODUCTION);
        setInServiceUrl(d.inServiceWhatsAppUrl || IN_SERVICE_WHATSAPP_URL);
        setIsOpen(d.isOpen !== false);
        setSurveyPublished(true);
      } else {
        setSurveyPublished(false);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `publicSurveys/${DEFAULT_SURVEY_ID}`);
    }
  }, [isAdmin]);

  const loadSurveyResponses = useCallback(
    async (append = false) => {
      if (!isAdmin) return;
      setLoadingResponses(true);
      setErrorMsg(null);
      const colPath = `surveys/${DEFAULT_SURVEY_ID}/responses`;
      try {
        const baseRef = collection(db, 'surveys', DEFAULT_SURVEY_ID, 'responses');
        const q =
          append && lastDocSnap
            ? query(baseRef, orderBy(documentId()), startAfter(lastDocSnap), limit(300))
            : query(baseRef, orderBy(documentId()), limit(300));
        const snap = await getDocs(q);
        const rows = snap.docs.map((d) => d.data() as SurveyResponseDoc);
        rows.sort((a, b) => (b.submittedAtIso || '').localeCompare(a.submittedAtIso || ''));
        setResponses((prev) => (append ? [...prev, ...rows] : rows));
        setLastDocSnap(snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null);
        setHasMore(snap.docs.length === 300);
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, colPath);
      } finally {
        setLoadingResponses(false);
      }
    },
    [isAdmin, lastDocSnap],
  );

  useEffect(() => {
    if (!isAdmin) return;
    void loadSurveyConfig();
    void loadSurveyResponses(false);
  }, [isAdmin, loadSurveyConfig]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSaveAndPublishSurvey = async (nextOpenState?: boolean) => {
    if (!isAdmin || !firebaseUser) return;
    setSavingConfig(true);
    setErrorMsg(null);
    setFeedback(null);
    const effectiveOpen = typeof nextOpenState === 'boolean' ? nextOpenState : isOpen;
    if (typeof nextOpenState === 'boolean') {
      setIsOpen(nextOpenState);
    }

    const path = `publicSurveys/${DEFAULT_SURVEY_ID}`;
    try {
      const payload: Record<string, unknown> = {
        id: DEFAULT_SURVEY_ID,
        title: surveyTitle.trim().slice(0, 200) || 'SENSA NA UTAFITI WA WANAFUNZI WA CNMS',
        subtitle:
          surveySubtitle.trim().slice(0, 240) ||
          'Ofisi ya Gavana na Katibu Mkuu Mtendaji (UDOSO-CNMS)',
        introduction: surveyIntro.trim().slice(0, 2500) || DEFAULT_SURVEY_INTRODUCTION,
        academicYear: branding.academicYear || '2026/2027',
        inServiceWhatsAppUrl: inServiceUrl.trim().slice(0, 300) || IN_SERVICE_WHATSAPP_URL,
        isOpen: effectiveOpen,
        headerBarColors:
          branding.headerBarColors && branding.headerBarColors.length === 5
            ? branding.headerBarColors
            : [...DEFAULT_HEADER_BAR_COLORS],
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (branding.udomLogoDataUrl && branding.udomLogoDataUrl.length <= 245000) {
        payload.udomLogoDataUrl = branding.udomLogoDataUrl;
      }
      if (branding.udosoLogoDataUrl && branding.udosoLogoDataUrl.length <= 245000) {
        payload.udosoLogoDataUrl = branding.udosoLogoDataUrl;
      }

      await setDoc(doc(db, 'publicSurveys', DEFAULT_SURVEY_ID), payload);
      setSurveyPublished(true);
      setFeedback(
        effectiveOpen
          ? 'Fomu rasmi ya mtandaoni imechapishwa na kufunguliwa kwa wanafunzi wote wa CNMS.'
          : 'Fomu rasmi ya mtandaoni imehifadhiwa na kufungwa kwa muda.',
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, path);
    } finally {
      setSavingConfig(false);
    }
  };

  const handleDownloadKobo = (variant: KoboFormVariant) => {
    setErrorMsg(null);
    try {
      const fileName = downloadKoboXlsForm({
        variant,
        academicYear: branding.academicYear,
        introduction: surveyIntro,
      });
      setFeedback(
        `Faili la KoboToolbox (${fileName}) limepakuliwa! Ingia KoboToolbox -> New -> Upload an XLSForm na upandishe faili hili.`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la XLSForm.');
    }
  };

  const handleCopySurveyLink = async () => {
    try {
      await navigator.clipboard?.writeText(publicSurveyUrl);
      setFeedback('Link ya Fomu Rasmi ya Utafiti imenakiliwa! Sasa unaweza kuishiriki kwa wanafunzi.');
    } catch {
      setErrorMsg('Imeshindwa kunakili link moja kwa moja.');
    }
  };

  const handleDeleteResponse = async (item: SurveyResponseDoc) => {
    if (!isAdmin) return;
    const path = `surveys/${DEFAULT_SURVEY_ID}/responses/${item.id}`;
    try {
      await deleteDoc(doc(db, 'surveys', DEFAULT_SURVEY_ID, 'responses', item.id));
      setResponses((prev) => prev.filter((r) => r.id !== item.id));
      setFeedback(`Rekodi ya ${item.fullName} (${item.regNo}) imeondolewa.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  };

  const stats = useMemo(() => {
    let year1 = 0;
    let year2 = 0;
    let year3 = 0;
    let incompleteReg = 0;
    let employed = 0;
    let disability = 0;
    let urgentChallenge = 0;
    let heslb = 0;
    let talent = 0;

    for (const r of responses) {
      if (r.studyYear === 'mwaka_1') year1 += 1;
      else if (r.studyYear === 'mwaka_2') year2 += 1;
      else if (r.studyYear === 'mwaka_3') year3 += 1;
      if (!r.registrationCompleted) incompleteReg += 1;
      if (r.isEmployed) employed += 1;
      if (r.hasDisability) disability += 1;
      if (r.hasUrgentChallenge) urgentChallenge += 1;
      if (r.isHeslbBeneficiary) heslb += 1;
      if (r.hasTalentOrIdea) talent += 1;
    }
    return {
      total: responses.length,
      year1,
      year2,
      year3,
      incompleteReg,
      employed,
      disability,
      urgentChallenge,
      heslb,
      talent,
    };
  }, [responses]);

  const filteredResponses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return responses.filter((r) => {
      if (yearFilter !== 'all' && r.studyYear !== yearFilter) return false;
      if (activeFilter === 'incomplete_reg' && r.registrationCompleted) return false;
      if (activeFilter === 'urgent_challenge' && !r.hasUrgentChallenge) return false;
      if (activeFilter === 'in_service' && !r.isEmployed) return false;
      if (activeFilter === 'disability' && !r.hasDisability) return false;
      if (activeFilter === 'talent' && !r.hasTalentOrIdea) return false;
      if (q) {
        const hay = `${r.fullName} ${r.regNo} ${r.programLabel} ${r.offCampusLocation} ${r.campusBlock}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [responses, yearFilter, activeFilter, searchQuery]);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
        <p className="text-sm font-bold text-slate-900">
          Sehemu hii ni mahususi kwa Katibu Mkuu Mtendaji (Admin).
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-5 sm:p-6 border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-white/10 text-amber-300 text-[11px] font-semibold">
            <ClipboardList className="w-3.5 h-3.5" />
            KITUO CHA UTAFITI NA SENSA YA WANAFUNZI CNMS
          </div>
          <h1 className="text-xl font-display font-bold text-white">
            Utafiti Mtandaoni &amp; KoboToolbox (Katibu Mkuu Mtendaji)
          </h1>
          <p className="text-xs text-slate-300 max-w-2xl leading-relaxed">
            Pakua fomu rasmi ya <span className="font-semibold text-white">KoboToolbox (.xlsx XLSForm)</span> tayari kupandishwa, au tumia <span className="font-semibold text-amber-300">Fomu ya Mtandaoni ya UDOSO-CNMS</span> iliyojengwa humu ndani isiyo na ukomo wa kujaza kwa chuo kizima.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleDownloadKobo('unified')}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-bold text-[#0B1F3A] bg-amber-300 hover:bg-amber-200 rounded-xl shadow-sm"
          >
            <Download className="w-4 h-4" />
            Pakua Kobo XLSForm (.xlsx)
          </button>
          <a
            href={publicSurveyUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-xl"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            Fungua Fomu ya Mtandaoni
          </a>
        </div>
      </div>

      {feedback && (
        <div className="flex items-center gap-2 text-xs text-emerald-900 bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="flex items-center gap-2 text-xs text-rose-900 bg-rose-50 border border-rose-200 rounded-xl px-4 py-3">
          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* KoboToolbox Export & Quota Strategy Card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-[#1D4ED8]" />
                1. Faili la KoboToolbox (XLSForm .xlsx Tayari Kupandishwa)
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Maswali yote 16+ yameshapangwa kitaalamu pamoja na kuchuja programu kulingana na mwaka (Year 1 vs Year 2 &amp; 3), kuchuja Block kulingana na jinsia (Block 10–11 Wanawake; Block 12–14 Wanaume), na link ya lazima ya Group la In-Service.
              </p>
            </div>
          </div>

          {/* Expert Recommendation on Quota */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-950 space-y-1.5">
            <p className="font-bold flex items-center gap-1.5">
              <Info className="w-4 h-4 text-[#1D4ED8] shrink-0" />
              Ushauri wa Kitaalamu: Fomu Moja vs Fomu za Kila Mwaka (Kuepuka Kobo Kujaa)
            </p>
            <p className="leading-relaxed">
              Kwenye KoboToolbox ya bure (Community Plan), kikomo cha maingizo (~5,000 kwa mwezi) kinahesabiwa kwa <strong>akaunti nzima</strong> siyo kwa fomu moja moja. Kwa hiyo ukitumia akaunti moja ya Kobo, <strong>Fomu Moja ya Pamoja</strong> ni bora zaidi ili data zote za CNMS zikae sehemu moja.
            </p>
            <p className="leading-relaxed">
              <strong>Mbinu ya Akiba:</strong> Kama CNMS ina wanafunzi wengi sana au unataka kugawa mzigo kwenye <strong>akaunti 3 tofauti za Kobo</strong> (Mwaka 1, Mwaka 2, Mwaka 3), tumekuwekea pia mafaili ya kila mwaka kando hapa chini — AU tumia <strong>Fomu ya Mtandaoni ya Mfumo Huu (upande wa kulia)</strong> ambayo haiwezi kujaa (Zero Kobo Exhaustion)!
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => handleDownloadKobo('unified')}
              className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left text-xs font-bold text-white bg-[#1D4ED8] hover:bg-blue-800 rounded-xl shadow-xs"
            >
              <div>
                <p>Pakua Fomu Moja ya CNMS Nzima (Inayopendekezwa)</p>
                <p className="text-[11px] font-normal text-blue-100 mt-0.5">
                  Mwaka wa 1, 2 &amp; 3 pamoja · Programu na Block zinajibadilisha zenyewe
                </p>
              </div>
              <Download className="w-4 h-4 shrink-0" />
            </button>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['mwaka_1', 'XLSForm Mwaka 1'],
                  ['mwaka_2', 'XLSForm Mwaka 2'],
                  ['mwaka_3', 'XLSForm Mwaka 3'],
                ] as const
              ).map(([variant, label]) => (
                <button
                  key={variant}
                  type="button"
                  onClick={() => handleDownloadKobo(variant)}
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 text-[11px] font-semibold text-slate-800 bg-slate-50 hover:bg-slate-100 border border-slate-300 rounded-lg"
                >
                  <Download className="w-3.5 h-3.5 text-blue-700" />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-[11px] text-slate-700 space-y-1">
            <p className="font-bold text-slate-900">Jinsi ya Kupandisha (Upload) Kwenye KoboToolbox:</p>
            <ol className="list-decimal pl-4 space-y-0.5">
              <li>Fungua akaunti yako ya <strong>kf.kobotoolbox.org</strong> kisha bofya <strong>NEW</strong>.</li>
              <li>Chagua <strong>Upload an XLSForm</strong> na uweke faili la <code>.xlsx</code> ulilopakua hapa.</li>
              <li>Bofya <strong>DEPLOY</strong> — maswali yote, vichwa vya UDOM/UDOSO, na sheria za kuruka (skip logic) zitajijenga zenyewe papo hapo!</li>
            </ol>
          </div>
        </div>

        {/* Built-In Public Online Form (With Institutional Emblems & Unlimited Capacity) */}
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
                <Globe className="w-4 h-4 text-emerald-700" />
                2. Fomu Rasmi ya Mtandaoni (UDOSO-CNMS Portal)
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Ina nembo za UDOM na UDOSO juu, inazuia uwasilishaji mpaka In-Service wajiunge WhatsApp, na haikwami na kikomo cha KoboToolbox.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${
                surveyPublished && isOpen
                  ? 'bg-emerald-100 text-emerald-900'
                  : surveyPublished
                    ? 'bg-amber-100 text-amber-900'
                    : 'bg-slate-100 text-slate-700'
              }`}
            >
              {surveyPublished ? (isOpen ? 'Ipo Hewani (Wazi)' : 'Imefungwa') : 'Haijachapishwa'}
            </span>
          </div>

          {/* Live Mini Preview of Official Institutional Header */}
          <div className="border border-slate-200 rounded-xl p-3 bg-[#F8FAFC] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <UdomEmblem dataUrl={branding.udomLogoDataUrl} alt="Nembo ya UDOM" size={40} />
              <div className="text-center flex-1 min-w-0">
                <p className="text-[11px] font-extrabold text-[#0B1F3A] truncate">
                  CHUO KIKUU CHA DODOMA
                </p>
                <p className="text-[10px] font-bold text-[#1D4ED8] truncate">
                  SERIKALI YA WANAFUNZI (UDOSO) · CNMS
                </p>
                <p className="text-[10px] text-slate-600 truncate">{surveySubtitle}</p>
              </div>
              <UdosoEmblem dataUrl={branding.udosoLogoDataUrl} alt="Nembo ya UDOSO" size={40} />
            </div>
            <OfficialHeaderBar
              colors={branding.headerBarColors || DEFAULT_HEADER_BAR_COLORS}
              heightPx={3}
              widthPct={100}
            />
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kichwa cha Fomu ya Utafiti
              </label>
              <input
                type="text"
                value={surveyTitle}
                onChange={(e) => setSurveyTitle(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Utangulizi na Maelekezo kwa Wanafunzi
              </label>
              <textarea
                rows={3}
                value={surveyIntro}
                onChange={(e) => setSurveyIntro(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Link ya Group la WhatsApp (In-Service UDOM-CNMS)
              </label>
              <input
                type="url"
                value={inServiceUrl}
                onChange={(e) => setInServiceUrl(e.target.value)}
                className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={savingConfig}
                onClick={() => void handleSaveAndPublishSurvey(true)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-50"
              >
                {surveyPublished && isOpen ? <Save className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {savingConfig
                  ? 'Inachapisha...'
                  : surveyPublished && isOpen
                    ? 'Hifadhi Mabadiliko (Endelea Kuwa Wazi)'
                    : 'Washa & Chapisha Fomu Hewani'}
              </button>

              {surveyPublished && isOpen && (
                <button
                  type="button"
                  disabled={savingConfig}
                  onClick={() => void handleSaveAndPublishSurvey(false)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-300 rounded-xl"
                >
                  <Lock className="w-3.5 h-3.5" />
                  Funga Fomu
                </button>
              )}
            </div>
          </div>

          {/* Share Link & QR Code */}
          <div className="border-t border-slate-200 pt-3 flex flex-col sm:flex-row items-center gap-4">
            {qrDataUrl && (
              <div className="shrink-0 p-2 bg-white border border-slate-200 rounded-xl text-center">
                <img src={qrDataUrl} alt="QR Code ya Fomu ya Utafiti" className="w-24 h-24" />
                <a
                  href={qrDataUrl}
                  download="QR_Utafiti_UDOSO_CNMS.png"
                  className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 hover:underline"
                >
                  <QrCode className="w-3 h-3" />
                  Pakua QR
                </a>
              </div>
            )}
            <div className="flex-1 min-w-0 space-y-2 w-full">
              <p className="text-[11px] font-bold text-slate-800">
                Link ya Umma kwa Wanafunzi Wote wa CNMS:
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={publicSurveyUrl}
                  className="flex-1 min-w-0 px-2.5 py-1.5 text-[11px] font-mono-tabular bg-slate-50 border border-slate-300 rounded-lg text-slate-700"
                />
                <button
                  type="button"
                  onClick={() => void handleCopySurveyLink()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-[11px] font-bold text-white bg-[#0B1F3A] hover:bg-slate-900 rounded-lg shrink-0"
                >
                  <Copy className="w-3 h-3" />
                  Nakili
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Hakikisha umebonyeza <strong>Washa &amp; Chapisha Fomu Hewani</strong> kwanza kabla ya kutuma link hii kwa wanafunzi.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Live Responses Analytics & Excel Export */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-sm font-bold text-[#0B1F3A] flex items-center gap-2">
              <BarChart3 className="w-4 h-4 text-[#1D4ED8]" />
              Takwimu na Majibu ya Wanafunzi Waliowasilisha ({stats.total})
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Chuja majibu kwa mwaka au kundi maalumu, kisha pakua faili zima la Excel (.xlsx).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loadingResponses}
              onClick={() => void loadSurveyResponses(false)}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-xl disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingResponses ? 'animate-spin' : ''}`} />
              Onyesha Upya
            </button>
            <button
              type="button"
              disabled={responses.length === 0}
              onClick={() => {
                const fn = exportSurveyResponsesToExcel(responses, surveyTitle);
                setFeedback(`Takwimu zote (${responses.length}) zimepakuliwa kwenye ${fn}.`);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-xl disabled:opacity-50"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              Pakua Majibu Yote (Excel .xlsx)
            </button>
          </div>
        </div>

        {/* KPI Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {[
            { label: 'Jumla Waliowasilisha', value: stats.total, accent: 'border-blue-200 bg-blue-50/50 text-[#0B1F3A]' },
            { label: 'Mwaka 1 / 2 / 3', value: `${stats.year1} / ${stats.year2} / ${stats.year3}`, accent: 'border-slate-200 bg-slate-50 text-slate-900' },
            { label: 'Hawajakamilisha Usajili', value: stats.incompleteReg, accent: 'border-amber-200 bg-amber-50 text-amber-950' },
            { label: 'Watumishi (In-Service)', value: stats.employed, accent: 'border-emerald-200 bg-emerald-50 text-emerald-950' },
            { label: 'Changamoto za Mapema', value: stats.urgentChallenge, accent: 'border-rose-200 bg-rose-50 text-rose-950' },
            { label: 'Wanufaika HESLB', value: stats.heslb, accent: 'border-indigo-200 bg-indigo-50 text-indigo-950' },
          ].map((kpi) => (
            <div key={kpi.label} className={`border rounded-xl p-3 ${kpi.accent}`}>
              <p className="text-[11px] font-medium opacity-80">{kpi.label}</p>
              <p className="text-lg font-mono-tabular font-extrabold mt-0.5">{kpi.value}</p>
            </div>
          ))}
        </div>

        {/* Filters */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ['all', `Wote (${stats.total})`],
                ['incomplete_reg', `Bado Usajili (${stats.incompleteReg})`],
                ['urgent_challenge', `Changamoto (${stats.urgentChallenge})`],
                ['in_service', `In-Service (${stats.employed})`],
                ['disability', `Ulemavu (${stats.disability})`],
                ['talent', `Vipaji & Ideas (${stats.talent})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setActiveFilter(key)}
                className={`px-3 py-1.5 text-[11px] font-semibold rounded-lg border ${
                  activeFilter === key
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <select
              value={yearFilter}
              onChange={(e) => setYearFilter(e.target.value as typeof yearFilter)}
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">Miaka Yote</option>
              <option value="mwaka_1">Mwaka wa 1</option>
              <option value="mwaka_2">Mwaka wa 2</option>
              <option value="mwaka_3">Mwaka wa 3</option>
            </select>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                placeholder="Tafuta jina, Reg No..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg w-44 sm:w-56"
              />
            </div>
          </div>
        </div>

        {/* Table */}
        {filteredResponses.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center space-y-1.5">
            <Users className="w-6 h-6 text-slate-400 mx-auto" />
            <p className="text-xs font-semibold text-slate-700">
              Hakuna majibu yaliyopatikana kwenye kichujio hiki bado.
            </p>
            <p className="text-[11px] text-slate-500">
              Chapisha fomu na shiriki link au QR code kwa wanafunzi wa CNMS kuanza kukusanya data.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-xl">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100 text-slate-700">
                <tr>
                  <th className="py-2.5 px-3 font-bold">#</th>
                  <th className="py-2.5 px-3 font-bold">Mwanafunzi &amp; Reg No.</th>
                  <th className="py-2.5 px-3 font-bold">Mwaka &amp; Programu</th>
                  <th className="py-2.5 px-3 font-bold">Makazi</th>
                  <th className="py-2.5 px-3 font-bold">Usajili</th>
                  <th className="py-2.5 px-3 font-bold">Ajira / HESLB</th>
                  <th className="py-2.5 px-3 font-bold">Changamoto / Kipaji</th>
                  <th className="py-2.5 px-3 font-bold">WhatsApp</th>
                  <th className="py-2.5 px-3 text-right font-bold">Futa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredResponses.map((r, idx) => (
                  <tr key={r.id} className="hover:bg-slate-50 align-top">
                    <td className="py-2.5 px-3 font-mono-tabular text-slate-500">{idx + 1}</td>
                    <td className="py-2.5 px-3">
                      <p className="font-bold text-slate-900">{r.fullName}</p>
                      <p className="font-mono-tabular text-[11px] text-blue-800">
                        {r.regNo} · {r.gender === 'mwanamke' ? 'Ke' : 'Me'}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-semibold text-slate-800">
                        {r.studyYear === 'mwaka_1'
                          ? 'Mwaka 1'
                          : r.studyYear === 'mwaka_2'
                            ? 'Mwaka 2'
                            : 'Mwaka 3'}
                      </p>
                      <p className="text-[11px] text-slate-600">{r.programLabel}</p>
                    </td>
                    <td className="py-2.5 px-3">
                      <p className="font-medium text-slate-800">
                        {r.residenceType === 'in_campus' ? 'In-Campus' : 'Out of Campus'}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        {r.residenceType === 'in_campus' ? r.campusBlock : r.offCampusLocation}
                      </p>
                    </td>
                    <td className="py-2.5 px-3">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          r.registrationCompleted
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {r.registrationCompleted ? 'Amekamilisha' : 'Bado'}
                      </span>
                      {!r.registrationCompleted && r.registrationIncompleteReason && (
                        <p className="text-[11px] text-amber-900 mt-1 max-w-[180px]">
                          {r.registrationIncompleteReason}
                        </p>
                      )}
                    </td>
                    <td className="py-2.5 px-3 space-y-1">
                      <p className="text-[11px] font-semibold text-slate-800">
                        {r.isEmployed
                          ? `Mtumishi (${r.employmentSector === 'serikalini' ? 'Serikalini' : 'Private'})`
                          : 'Hajaajiriwa'}
                      </p>
                      <p className="text-[11px] text-slate-600">
                        HESLB: {r.isHeslbBeneficiary ? 'Ndiyo' : 'Hapana'}
                        {r.hasDisability ? ' · Ana ulemavu' : ''}
                      </p>
                    </td>
                    <td className="py-2.5 px-3 space-y-1 max-w-[210px]">
                      {r.hasUrgentChallenge && (
                        <p className="text-[11px] text-rose-800">
                          <strong>Changamoto:</strong> {r.urgentChallengeDetails}
                        </p>
                      )}
                      {r.hasTalentOrIdea && (
                        <p className="text-[11px] text-blue-900">
                          <Sparkles className="w-3 h-3 inline mr-0.5" />
                          <strong>Kipaji/Idea:</strong> {r.talentOrIdeaDetails}
                        </p>
                      )}
                      {!r.hasUrgentChallenge && !r.hasTalentOrIdea && (
                        <span className="text-[11px] text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-2.5 px-3 font-mono-tabular text-slate-800">
                      {r.whatsappPhone}
                    </td>
                    <td className="py-2.5 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleDeleteResponse(r)}
                        className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg hover:bg-rose-50"
                        title="Futa rekodi hii"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {hasMore && (
          <div className="text-center pt-1">
            <button
              type="button"
              disabled={loadingResponses}
              onClick={() => void loadSurveyResponses(true)}
              className="px-4 py-2 text-xs font-semibold text-blue-900 bg-blue-50 hover:bg-blue-100 rounded-lg border border-blue-200"
            >
              {loadingResponses ? 'Inapakia...' : 'Pakia Rekodi Zaidi (300 Zinazofuata)'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
