import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Download,
  Eye,
  FileDown,
  Inbox,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  QrCode,
  Search,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { captureElementToPng } from '../lib/imageUtils';
import {
  buildSmsUrl,
  buildTelUrl,
  buildWhatsAppDirectUrl,
  formatPhoneDisplay,
} from '../lib/phoneUtils';
import { buildFeedbackQrUrl } from '../lib/portalUrl';
import { generateQrDataUrl } from '../lib/qrContacts';
import type {
  StudentFeedbackDoc,
  StudentFeedbackStatus,
  StudentFeedbackTargetId,
} from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';
import {
  FEEDBACK_CATEGORY_OPTIONS,
  FEEDBACK_TARGET_OPTIONS,
  PublicFeedbackPage,
} from './PublicFeedbackPage';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';

const STATUS_META: Record<
  StudentFeedbackStatus,
  { label: string; badgeClass: string }
> = {
  new: {
    label: 'Mpya',
    badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
  },
  in_review: {
    label: 'Inashughulikiwa',
    badgeClass: 'bg-blue-100 text-blue-900 border-blue-300',
  },
  resolved: {
    label: 'Imekamilika',
    badgeClass: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  },
};

const YEAR_LABELS: Record<string, string> = {
  mwaka_1: 'Mwaka wa 1',
  mwaka_2: 'Mwaka wa 2',
  mwaka_3: 'Mwaka wa 3',
};

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function formatFeedbackDate(iso: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
    return d.toLocaleString('sw-TZ', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso.slice(0, 10);
  }
}

export const StudentFeedbackInboxView: React.FC = () => {
  const { userAccount, branding, offices, isAdmin } = useAuth();

  const [items, setItems] = useState<StudentFeedbackDoc[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterOffice, setFilterOffice] = useState<'all' | StudentFeedbackTargetId>('all');
  const [filterStatus, setFilterStatus] = useState<'all' | StudentFeedbackStatus>('all');
  const [searchText, setSearchText] = useState('');

  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, StudentFeedbackStatus>>({});
  const [savingId, setSavingId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showPosterModal, setShowPosterModal] = useState(false);
  const [posterTarget, setPosterTarget] = useState<string>('general_udoso');
  const [posterQrUrl, setPosterQrUrl] = useState<string>('');
  const [downloadingPoster, setDownloadingPoster] = useState(false);
  const posterRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!userAccount?.active) return;
    setLoading(true);
    const colRef = collection(db, 'studentFeedback');
    const q = isAdmin
      ? query(colRef, limit(150))
      : query(
          colRef,
          where('targetOfficeId', '==', userAccount.officeId),
          limit(100),
        );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as StudentFeedbackDoc)
          .sort((a, b) => (b.submittedAtIso || '').localeCompare(a.submittedAtIso || ''));
        setItems(list);
        setLoading(false);
      },
      (err) => {
        setLoading(false);
        handleFirestoreError(err, OperationType.LIST, 'studentFeedback');
      },
    );

    return unsubscribe;
  }, [isAdmin, userAccount?.active, userAccount?.officeId]);

  const activeFeedbackLink = useMemo(
    () => buildFeedbackQrUrl(posterTarget, branding.publicPortalUrl),
    [posterTarget, branding.publicPortalUrl],
  );

  useEffect(() => {
    let cancelled = false;
    void generateQrDataUrl(activeFeedbackLink).then((url) => {
      if (!cancelled) setPosterQrUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [activeFeedbackLink]);

  useEffect(() => {
    if (!isAdmin && userAccount?.officeId) {
      setPosterTarget(userAccount.officeId);
    }
  }, [isAdmin, userAccount?.officeId]);

  const filteredItems = useMemo(() => {
    const term = searchText.trim().toLowerCase();
    return items.filter((item) => {
      if (isAdmin && filterOffice !== 'all' && item.targetOfficeId !== filterOffice) {
        return false;
      }
      if (filterStatus !== 'all' && item.status !== filterStatus) {
        return false;
      }
      if (term) {
        const hay = [
          item.referenceCode,
          item.subject,
          item.message,
          item.studentName,
          item.programLabel,
          item.targetOfficeName,
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [items, isAdmin, filterOffice, filterStatus, searchText]);

  const counts = useMemo(() => {
    const total = items.length;
    const fresh = items.filter((i) => i.status === 'new').length;
    const inReview = items.filter((i) => i.status === 'in_review').length;
    const resolved = items.filter((i) => i.status === 'resolved').length;
    return { total, fresh, inReview, resolved };
  }, [items]);

  const handleSaveUpdate = async (item: StudentFeedbackDoc) => {
    if (!userAccount) return;
    const nextStatus = statusDrafts[item.id] ?? item.status;
    const nextNote = (noteDrafts[item.id] ?? item.resolutionNote).trim().slice(0, 1000);
    setSavingId(item.id);
    setFeedbackBanner(null);
    try {
      await updateDoc(doc(db, 'studentFeedback', item.id), {
        status: nextStatus,
        resolutionNote: nextNote,
        handledByName: userAccount.fullName.slice(0, 120),
        updatedAt: serverTimestamp(),
      });
      setFeedbackBanner(`Kumbukumbu ${item.referenceCode} imesasishwa kikamilifu.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `studentFeedback/${item.id}`);
    } finally {
      setSavingId(null);
    }
  };

  const handleDelete = async (item: StudentFeedbackDoc) => {
    if (!isAdmin) return;
    setDeletingId(item.id);
    setFeedbackBanner(null);
    try {
      await deleteDoc(doc(db, 'studentFeedback', item.id));
      setFeedbackBanner(`Ujumbe ${item.referenceCode} umefutwa.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `studentFeedback/${item.id}`);
    } finally {
      setDeletingId(null);
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Kumbukumbu',
      'Tarehe',
      'Ofisi Lengwa',
      'Aina',
      'Kichwa',
      'Maelezo',
      'Jina la Mwanafunzi',
      'Mwaka',
      'Programu',
      'Simu',
      'Hali',
      'Maelezo ya Hatua',
      'Aliyeshughulikia',
    ];
    const rows = filteredItems.map((item) => {
      const catLabel =
        FEEDBACK_CATEGORY_OPTIONS.find((c) => c.id === item.category)?.label ||
        item.category;
      return [
        item.referenceCode,
        item.submittedAtIso,
        item.targetOfficeName,
        catLabel,
        item.subject,
        item.message,
        item.shareName ? item.studentName : 'Siri',
        item.shareStudyYear ? YEAR_LABELS[item.studyYear] || item.studyYear : 'Siri',
        item.shareProgram ? item.programLabel : 'Siri',
        item.sharePhone ? item.phone : 'Siri',
        STATUS_META[item.status]?.label || item.status,
        item.resolutionNote,
        item.handledByName,
      ]
        .map((c) => escapeCsvCell(String(c ?? '')))
        .join(',');
    });
    const csv = `\uFEFF${headers.map(escapeCsvCell).join(',')}\n${rows.join('\n')}`;
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Maoni_Wanafunzi_CNMS_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadPoster = async (format: 'png' | 'pdf') => {
    if (!posterRef.current) return;
    setDownloadingPoster(true);
    try {
      const pngUrl = await captureElementToPng(posterRef.current, { pixelRatio: 2.5 });
      if (format === 'png') {
        const a = document.createElement('a');
        a.href = pngUrl;
        a.download = `Bango_QR_Maoni_CNMS_${posterTarget}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
        pdf.addImage(pngUrl, 'PNG', 0, 0, 210, 297);
        pdf.save(`Bango_QR_Maoni_CNMS_${posterTarget}.pdf`);
      }
      setFeedbackBanner(
        `Bango la QR la Maoni limepakuliwa (${format.toUpperCase()}) tayari kwa kuchapisha!`,
      );
    } catch (err) {
      console.error('Poster download failed:', err);
    } finally {
      setDownloadingPoster(false);
    }
  };

  const myOffice = offices.find((o) => o.id === userAccount?.officeId);
  const posterTargetLabel =
    FEEDBACK_TARGET_OPTIONS.find((o) => o.id === posterTarget)?.name ||
    'Serikali ya Wanafunzi UDOSO-CNMS (Kwa Ujumla)';

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] text-white rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4 border border-blue-900/40 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-amber-300">
            {isAdmin
              ? 'Ofisi ya Katibu Mkuu Mtendaji · Ofisi Zote & UDOSO-CNMS kwa Ujumla'
              : `${myOffice?.shortName || 'Sekretarieti Yako'} · Ujumbe wa Ofisi Yako Pekee`}
          </p>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight flex items-center gap-2">
            <Inbox className="w-6 h-6 text-amber-300 shrink-0" />
            Sanduku la Maoni &amp; Changamoto za Wanafunzi
          </h1>
          <p className="text-xs text-blue-100/90 max-w-2xl leading-relaxed">
            {isAdmin
              ? 'Unaona maoni na changamoto zote zilizotumwa na wanafunzi wa CNMS kwa sekretarieti zote, Ofisi ya Gavana, pamoja na ujumbe wa UDOSO-CNMS kwa ujumla.'
              : 'Unaona maoni na changamoto zilizotumwa mahususi kwa ofisi/sekretarieti yako pekee. Wanafunzi hutuma ujumbe bila kulogin na kwa usiri.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreviewModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm"
          >
            <Eye className="w-4 h-4" />
            Hakiki Fomu
          </button>
          <button
            type="button"
            onClick={() => setShowPosterModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-white/15 hover:bg-white/25 border border-white/25 rounded-xl"
          >
            <QrCode className="w-4 h-4 text-amber-300" />
            Bango la QR
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredItems.length === 0}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 rounded-xl"
          >
            <Download className="w-4 h-4" />
            Pakua CSV
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          <span>{feedbackBanner}</span>
        </div>
      )}

      {/* Summary Counts */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { label: 'Jumla ya Maoni', value: counts.total, color: 'text-[#0B1F3A]' },
          { label: 'Mpya (Zinasubiri)', value: counts.fresh, color: 'text-amber-700' },
          { label: 'Zinashughulikiwa', value: counts.inReview, color: 'text-blue-700' },
          { label: 'Zimekamilika', value: counts.resolved, color: 'text-emerald-700' },
        ].map((card) => (
          <div
            key={card.label}
            className="bg-white border border-slate-200 rounded-2xl p-4"
          >
            <p className="text-[11px] font-semibold text-slate-500">{card.label}</p>
            <p className={`text-2xl font-display font-bold mt-1 ${card.color}`}>
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Tafuta kichwa, ujumbe, kumbukumbu, au jina..."
            className="w-full pl-9 pr-3 py-2 text-xs border border-slate-300 rounded-xl"
          />
        </div>

        {isAdmin && (
          <select
            value={filterOffice}
            onChange={(e) =>
              setFilterOffice(e.target.value as 'all' | StudentFeedbackTargetId)
            }
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
          >
            <option value="all">Ofisi Zote &amp; UDOSO-CNMS ({items.length})</option>
            {FEEDBACK_TARGET_OPTIONS.map((opt) => {
              const c = items.filter((i) => i.targetOfficeId === opt.id).length;
              return (
                <option key={opt.id} value={opt.id}>
                  {opt.shortName} ({c})
                </option>
              );
            })}
          </select>
        )}

        <select
          value={filterStatus}
          onChange={(e) =>
            setFilterStatus(e.target.value as 'all' | StudentFeedbackStatus)
          }
          className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
        >
          <option value="all">Hali Zote</option>
          <option value="new">Mpya</option>
          <option value="in_review">Inashughulikiwa</option>
          <option value="resolved">Imekamilika</option>
        </select>
      </div>

      {/* Feedback Cards */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center text-xs text-slate-600">
          Inapakia maoni ya wanafunzi...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center space-y-2">
          <Inbox className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            Hakuna maoni yaliyopatikana bado
          </p>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Wanafunzi wakiscan QR Code ya Maoni (kwenye Bango la Chumba au Bango la Ukutani), ujumbe wao utaonekana hapa papo hapo.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredItems.map((item) => {
            const catLabel =
              FEEDBACK_CATEGORY_OPTIONS.find((c) => c.id === item.category)?.label ||
              item.category;
            const statusMeta = STATUS_META[item.status] || STATUS_META.new;
            const draftStatus = statusDrafts[item.id] ?? item.status;
            const draftNote = noteDrafts[item.id] ?? item.resolutionNote;
            const isSaving = savingId === item.id;
            const isDeleting = deletingId === item.id;

            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-2xs"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                      <span className="font-mono-tabular px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-200">
                        {item.referenceCode}
                      </span>
                      <span className="px-2 py-0.5 rounded-md bg-blue-50 text-blue-900 border border-blue-200">
                        {catLabel}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md border ${statusMeta.badgeClass}`}
                      >
                        {statusMeta.label}
                      </span>
                      {isAdmin && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white">
                          {FEEDBACK_TARGET_OPTIONS.find(
                            (o) => o.id === item.targetOfficeId,
                          )?.shortName || item.targetOfficeName}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      {item.subject}
                    </h3>
                    <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5" />
                      {formatFeedbackDate(item.submittedAtIso)}
                    </p>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      disabled={isDeleting}
                      onClick={() => void handleDelete(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg self-start"
                      title="Futa ujumbe huu"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      {isDeleting ? 'Inafuta...' : 'Futa'}
                    </button>
                  )}
                </div>

                {/* Full Message */}
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs sm:text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                  {item.message}
                </div>

                {/* Student Optional Identity Info */}
                <div className="flex flex-wrap items-center gap-2 text-[11px]">
                  {item.shareName ? (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 font-semibold">
                      <UserCheck className="w-3.5 h-3.5" />
                      Jina: {item.studentName}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-600 border border-slate-200 font-medium">
                      <UserX className="w-3.5 h-3.5" />
                      Mtoa maoni hajataja jina (Siri)
                    </span>
                  )}

                  {item.shareStudyYear && item.studyYear && (
                    <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 font-semibold">
                      {YEAR_LABELS[item.studyYear] || item.studyYear}
                    </span>
                  )}

                  {item.shareProgram && item.programLabel && (
                    <span className="px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-900 border border-indigo-200 font-semibold">
                      {item.programLabel}
                    </span>
                  )}

                  {item.sharePhone && item.phone && (
                    <div className="inline-flex flex-wrap items-center gap-1.5 ml-auto">
                      <span className="font-mono-tabular font-bold text-slate-900 bg-slate-100 px-2.5 py-1 rounded-lg border border-slate-200">
                        {formatPhoneDisplay(item.phone) || item.phone}
                      </span>
                      <a
                        href={
                          buildWhatsAppDirectUrl(
                            item.phone,
                            `Habari, tunawasiliana nawe kutoka UDOSO-CNMS kuhusu maoni/changamoto yako yenye kumbukumbu ${item.referenceCode}.`,
                          ) || '#'
                        }
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                      >
                        <MessageCircle className="w-3 h-3" />
                        WhatsApp
                      </a>
                      <a
                        href={buildTelUrl(item.phone) || '#'}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B1F3A] hover:bg-blue-950 text-white font-bold"
                      >
                        <PhoneCall className="w-3 h-3 text-amber-300" />
                        Piga
                      </a>
                      <a
                        href={buildSmsUrl(item.phone) || '#'}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-700 hover:bg-blue-800 text-white font-bold"
                      >
                        <MessageSquare className="w-3 h-3" />
                        SMS
                      </a>
                    </div>
                  )}
                </div>

                {/* Action / Status Tracking */}
                <div className="border-t border-slate-100 pt-3 flex flex-col sm:flex-row gap-2 items-stretch sm:items-center">
                  <select
                    value={draftStatus}
                    onChange={(e) =>
                      setStatusDrafts((prev) => ({
                        ...prev,
                        [item.id]: e.target.value as StudentFeedbackStatus,
                      }))
                    }
                    className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                  >
                    <option value="new">Hali: Mpya</option>
                    <option value="in_review">Hali: Inashughulikiwa</option>
                    <option value="resolved">Hali: Imekamilika</option>
                  </select>
                  <input
                    type="text"
                    maxLength={1000}
                    value={draftNote}
                    onChange={(e) =>
                      setNoteDrafts((prev) => ({
                        ...prev,
                        [item.id]: e.target.value,
                      }))
                    }
                    placeholder="Andika hatua iliyochukuliwa au maelezo ya ndani..."
                    className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-xl"
                  />
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={() => void handleSaveUpdate(item)}
                    className="px-4 py-2 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 disabled:opacity-50 rounded-xl whitespace-nowrap"
                  >
                    {isSaving ? 'Inahifadhi...' : 'Hifadhi Hatua'}
                  </button>
                </div>

                {item.handledByName && (
                  <p className="text-[10.5px] text-slate-500">
                    Imesasishwa mwisho na: <strong>{item.handledByName}</strong>
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Preview Student Form Modal */}
      {showPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
          <div className="bg-[#EDF2F9] rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-300">
            <div className="sticky top-0 z-10 bg-[#0B1F3A] text-white px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold">
                Hakikisho: Fomu ya Maoni ya Wanafunzi (Bila Kulogin)
              </span>
              <button
                type="button"
                onClick={() => setShowPreviewModal(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 sm:p-5">
              <PublicFeedbackPage
                embeddedPreview
                initialTarget={isAdmin ? 'general_udoso' : userAccount?.officeId}
                onClosePreview={() => setShowPreviewModal(false)}
              />
            </div>
          </div>
        </div>
      )}

      {/* Printable Standalone Feedback QR Poster Modal */}
      {showPosterModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="sticky top-0 z-10 bg-[#0B1F3A] text-white px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold">
                Bango Rasmi la QR: Sanduku la Maoni (A4)
              </span>
              <button
                type="button"
                onClick={() => setShowPosterModal(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end gap-3 justify-between">
                <label className="block space-y-1 flex-1">
                  <span className="text-xs font-bold text-slate-800">
                    Bango hili lichague ofisi ipi moja kwa moja (mwanafunzi bado anaweza kubadili)?
                  </span>
                  <select
                    value={posterTarget}
                    onChange={(e) => setPosterTarget(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-xl bg-white"
                  >
                    {FEEDBACK_TARGET_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.name}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingPoster}
                    onClick={() => void handleDownloadPoster('png')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 rounded-xl"
                  >
                    <Download className="w-4 h-4 text-amber-300" />
                    Pakua PNG
                  </button>
                  <button
                    type="button"
                    disabled={downloadingPoster}
                    onClick={() => void handleDownloadPoster('pdf')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-xl"
                  >
                    <FileDown className="w-4 h-4" />
                    Pakua PDF
                  </button>
                </div>
              </div>

              <div className="bg-slate-200/70 border border-slate-300 rounded-2xl p-4 flex justify-center overflow-hidden">
                <ResponsiveCanvasWrapper baseWidth={794} baseHeight={1123}>
                  <div
                    ref={posterRef}
                    style={{
                      width: '794px',
                      height: '1123px',
                      backgroundColor: '#FFFFFF',
                      border: '12px solid #0B1F3A',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
                      fontFamily: 'Georgia, "Times New Roman", serif',
                      boxSizing: 'border-box',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        background: 'linear-gradient(135deg, #0B1F3A 0%, #163A6B 100%)',
                        color: '#FFFFFF',
                        padding: '40px 48px 34px',
                        textAlign: 'center',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          marginBottom: '22px',
                        }}
                      >
                        <div
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: '9999px',
                            padding: '7px',
                          }}
                        >
                          <UdomEmblem
                            dataUrl={branding.udomLogoDataUrl}
                            alt="UDOM"
                            size={82}
                          />
                        </div>
                        <div style={{ flex: 1, padding: '0 20px' }}>
                          <div
                            style={{
                              fontSize: '18px',
                              fontWeight: 700,
                              color: '#FCD34D',
                              letterSpacing: '0.08em',
                              textTransform: 'uppercase',
                            }}
                          >
                            Chuo Kikuu cha Dodoma (UDOM)
                          </div>
                          <div
                            style={{
                              fontSize: '30px',
                              fontWeight: 900,
                              marginTop: '6px',
                            }}
                          >
                            SERIKALI YA WANAFUNZI
                          </div>
                          <div style={{ fontSize: '20px', fontWeight: 700, marginTop: '4px' }}>
                            UDOSO — CNMS · {branding.academicYear}
                          </div>
                        </div>
                        <div
                          style={{
                            backgroundColor: '#FFFFFF',
                            borderRadius: '9999px',
                            padding: '7px',
                          }}
                        >
                          <UdosoEmblem
                            dataUrl={branding.udosoLogoDataUrl}
                            alt="UDOSO"
                            size={82}
                          />
                        </div>
                      </div>
                      <OfficialHeaderBar
                        colors={
                          branding.headerBarColors && branding.headerBarColors.length === 5
                            ? branding.headerBarColors
                            : [...DEFAULT_HEADER_BAR_COLORS]
                        }
                        heightPx={6}
                        widthPct={100}
                      />
                      <div
                        style={{
                          display: 'inline-block',
                          marginTop: '22px',
                          padding: '10px 30px',
                          borderRadius: '9999px',
                          backgroundColor: '#F59E0B',
                          color: '#0F172A',
                          fontSize: '16px',
                          fontWeight: 900,
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                        }}
                      >
                        SANDUKU LA MAONI &amp; CHANGAMOTO
                      </div>
                    </div>

                    <div
                      style={{
                        flex: 1,
                        padding: '44px 56px',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        textAlign: 'center',
                        gap: '26px',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '36px',
                          fontWeight: 900,
                          color: '#0B1F3A',
                          lineHeight: 1.2,
                        }}
                      >
                        SAUTI YAKO NI MUHIMU KWETU!
                      </div>
                      <div
                        style={{
                          fontSize: '19px',
                          color: '#334155',
                          lineHeight: 1.55,
                          maxWidth: '610px',
                        }}
                      >
                        Ofisi ya Gavana CNMS pamoja na viongozi wa Sekretarieti zote wanakukaribisha kutoa maoni, changamoto, pongezi au mapendekezo yako.
                      </div>

                      <div
                        style={{
                          backgroundColor: '#FFFFFF',
                          border: '6px solid #D97706',
                          borderRadius: '28px',
                          padding: '22px',
                          boxShadow: '0 14px 30px rgba(11,31,58,0.14)',
                        }}
                      >
                        {posterQrUrl ? (
                          <img
                            src={posterQrUrl}
                            alt="QR Code ya Maoni ya Wanafunzi"
                            style={{ width: '280px', height: '280px', display: 'block' }}
                          />
                        ) : (
                          <div style={{ width: '280px', height: '280px' }} />
                        )}
                      </div>

                      <div
                        style={{
                          backgroundColor: '#0B1F3A',
                          color: '#FCD34D',
                          padding: '12px 30px',
                          borderRadius: '14px',
                          fontSize: '20px',
                          fontWeight: 900,
                          letterSpacing: '0.06em',
                        }}
                      >
                        SCAN HAPA · BILA KULOGIN
                      </div>

                      <div
                        style={{
                          fontSize: '15px',
                          fontWeight: 700,
                          color: '#065F46',
                          backgroundColor: '#ECFDF5',
                          border: '2px solid #059669',
                          borderRadius: '14px',
                          padding: '12px 24px',
                          maxWidth: '600px',
                        }}
                      >
                        Lengo la Awali: {posterTargetLabel}
                        <br />
                        <span style={{ fontSize: '13.5px', fontWeight: 600 }}>
                          Usiri umehakikishwa — unaweza kutuma bila kutaja jina wala namba ya simu.
                        </span>
                      </div>
                    </div>

                    <div
                      style={{
                        backgroundColor: '#F1F5F9',
                        borderTop: '4px solid #0B1F3A',
                        padding: '18px 40px',
                        textAlign: 'center',
                        fontSize: '14px',
                        fontWeight: 700,
                        color: '#0F172A',
                      }}
                    >
                      UDOSO — Ndaki ya Sayansi Asilia na Hisabati (CNMS) · Chuo Kikuu cha Dodoma
                    </div>
                  </div>
                </ResponsiveCanvasWrapper>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
