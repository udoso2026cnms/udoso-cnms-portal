import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  CheckSquare,
  Download,
  Filter,
  KeyRound,
  RefreshCw,
  ShieldAlert,
  Square,
  Trash2,
} from 'lucide-react';
import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { formatMonthLabelSw } from '../data/cnmsConstants';
import {
  exportHandoverArchiveZip,
  type ArchiveIncludeTypes,
} from '../lib/archiveZipExporter';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  CongratsPoster,
  DailyActivityLog,
  DirectiveAnnouncement,
  MergedReport,
  MonthlyReport,
  OfficeId,
  OfficialAnnouncementDoc,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';

type CleanupCollectionKey =
  | 'activityLogs'
  | 'monthlyReports'
  | 'mergedReports'
  | 'directives'
  | 'officialAnnouncements'
  | 'congratsPosters';

interface CleanupRecordItem {
  id: string;
  officeId: string;
  monthKey: string;
  dateKey: string;
  title: string;
  subtitle: string;
  meta: string;
}

const COLLECTION_OPTIONS: Array<{ key: CleanupCollectionKey; label: string }> = [
  { key: 'activityLogs', label: 'Kumbukumbu za Matukio ya Kila Siku' },
  { key: 'monthlyReports', label: 'Ripoti za Mwezi za Ofisi/Sekretarieti' },
  { key: 'mergedReports', label: 'Ripoti Kuu Zilizounganishwa (Merged)' },
  { key: 'directives', label: 'Matangazo & Maelekezo (CRs)' },
  { key: 'officialAnnouncements', label: 'Matangazo Rasmi (Studio)' },
  { key: 'congratsPosters', label: 'Kadi za Pongezi & Birthday' },
];

function extractMonthFromTimestampId(id: string): string {
  const numericPart = id.replace(/^[a-zA-Z_]+/, '');
  const ts = Number(numericPart);
  if (!Number.isNaN(ts) && ts > 1_600_000_000_000) {
    const d = new Date(ts);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }
  return '';
}

interface AdminArchiveManagerProps {
  mode: 'export' | 'cleanup';
}

export const AdminArchiveManager: React.FC<AdminArchiveManagerProps> = ({ mode }) => {
  const { offices, leaders, branding, isAdmin } = useAuth();

  // ---------------- EXPORT STATE ----------------
  const [selectedOfficeIds, setSelectedOfficeIds] = useState<OfficeId[]>(() =>
    offices.map((o) => o.id),
  );
  const [availableMonths, setAvailableMonths] = useState<string[]>([
    '2026-10',
    '2026-11',
    '2026-12',
  ]);
  const [selectedMonthKeys, setSelectedMonthKeys] = useState<string[]>([]);
  const [includeTypes, setIncludeTypes] = useState<ArchiveIncludeTypes>({
    mergedReports: true,
    monthlyReports: true,
    activityLogs: true,
    directives: true,
    officialAnnouncements: true,
    congratsPosters: true,
  });
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState<{ label: string; pct: number } | null>(
    null,
  );
  const [exportResult, setExportResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // ---------------- CLEANUP STATE ----------------
  const [cleanupCol, setCleanupCol] = useState<CleanupCollectionKey>('activityLogs');
  const [cleanupOfficeFilter, setCleanupOfficeFilter] = useState<string>('all');
  const [cleanupMonthFilter, setCleanupMonthFilter] = useState<string>('');
  const [cleanupDateFilter, setCleanupDateFilter] = useState<string>('');
  const [cleanupSearch, setCleanupSearch] = useState<string>('');
  const [cleanupItems, setCleanupItems] = useState<CleanupRecordItem[]>([]);
  const [loadingCleanup, setLoadingCleanup] = useState(false);
  const [selectedDeleteIds, setSelectedDeleteIds] = useState<string[]>([]);
  const [passwordModalMode, setPasswordModalMode] = useState<
    'confirm_delete' | 'change_password' | null
  >(null);
  const [cleanupSuccess, setCleanupSuccess] = useState<string | null>(null);

  // Sync default offices when offices list loads
  useEffect(() => {
    setSelectedOfficeIds((prev) => (prev.length === 0 ? offices.map((o) => o.id) : prev));
  }, [offices]);

  // Discover distinct months present in Firestore for fast filtering
  useEffect(() => {
    if (!isAdmin || mode !== 'export') return;
    const discover = async () => {
      try {
        const [repSnap, mergedSnap, logsSnap] = await Promise.all([
          getDocs(collection(db, 'monthlyReports')),
          getDocs(collection(db, 'mergedReports')),
          getDocs(collection(db, 'activityLogs')),
        ]);
        const set = new Set<string>(['2026-10', '2026-11']);
        const now = new Date();
        set.add(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);

        repSnap.docs.forEach((d) => {
          const mk = (d.data() as MonthlyReport).monthKey;
          if (mk) set.add(mk);
        });
        mergedSnap.docs.forEach((d) => {
          const mk = (d.data() as MergedReport).monthKey;
          if (mk) set.add(mk);
        });
        logsSnap.docs.forEach((d) => {
          const mk = (d.data() as DailyActivityLog).monthKey;
          if (mk) set.add(mk);
        });
        setAvailableMonths(Array.from(set).sort());
      } catch {
        // fallback to default months
      }
    };
    void discover();
  }, [isAdmin, mode]);

  const loadCleanupRecords = useCallback(async () => {
    if (!isAdmin) return;
    setLoadingCleanup(true);
    setErrorMsg(null);
    setSelectedDeleteIds([]);
    try {
      const snap = await getDocs(collection(db, cleanupCol));
      const mapped: CleanupRecordItem[] = snap.docs.map((docSnap) => {
        const raw = docSnap.data();
        if (cleanupCol === 'activityLogs') {
          const d = raw as DailyActivityLog;
          return {
            id: d.id || docSnap.id,
            officeId: d.officeId || '',
            monthKey: d.monthKey || '',
            dateKey: d.dateKey || '',
            title: d.isNoActivity ? 'Hakuna tukio (Siku isiyo na shughuli)' : d.tukio,
            subtitle: d.utekelezaji || '',
            meta: `${d.displayDate || d.dateKey} · ${d.createdByName || ''}`,
          };
        }
        if (cleanupCol === 'monthlyReports') {
          const r = raw as MonthlyReport;
          return {
            id: r.id || docSnap.id,
            officeId: r.officeId || '',
            monthKey: r.monthKey || '',
            dateKey: '',
            title: `${r.officeName} (${r.monthLabelSw})`,
            subtitle: `Matukio ${r.rows?.length || 0} · Hali: ${r.status}`,
            meta: `Imewasilishwa na: ${r.submittedByName || '-'}`,
          };
        }
        if (cleanupCol === 'mergedReports') {
          const m = raw as MergedReport;
          return {
            id: m.id || docSnap.id,
            officeId: 'ofisi_ya_gavana',
            monthKey: m.monthKey || docSnap.id,
            dateKey: '',
            title: `Ripoti Kuu Iliyounganishwa — ${m.monthLabelSw}`,
            subtitle: `Inajumuisha ofisi/sekretarieti ${m.sections?.length || 0}`,
            meta: `${m.preparedByName} (${m.preparedByTitle})`,
          };
        }
        if (cleanupCol === 'directives') {
          const dir = raw as DirectiveAnnouncement;
          return {
            id: dir.id || docSnap.id,
            officeId: dir.targetOfficeId === 'all' ? dir.createdByOfficeId : dir.targetOfficeId,
            monthKey: extractMonthFromTimestampId(dir.id || docSnap.id),
            dateKey: '',
            title: dir.title,
            subtitle: dir.summary || '(Hakuna maelezo mafupi)',
            meta: `Walengwa: ${dir.scope} · Mwandishi: ${dir.createdByName}`,
          };
        }
        if (cleanupCol === 'officialAnnouncements') {
          const ann = raw as OfficialAnnouncementDoc;
          return {
            id: ann.id || docSnap.id,
            officeId: ann.officeId || '',
            monthKey: extractMonthFromTimestampId(ann.id || docSnap.id),
            dateKey: '',
            title: ann.title,
            subtitle: ann.officeName,
            meta: `Tarehe: ${ann.dateText} · ${ann.createdByName}`,
          };
        }
        const pst = raw as CongratsPoster;
        return {
          id: pst.id || docSnap.id,
          officeId: pst.officeId || '',
          monthKey: extractMonthFromTimestampId(pst.id || docSnap.id),
          dateKey: '',
          title: `${pst.headline} — ${pst.recipientName}`,
          subtitle: pst.message || pst.recipientRole,
          meta: `${pst.officeName} (${pst.occasionType})`,
        };
      });

      mapped.sort((a, b) => b.monthKey.localeCompare(a.monthKey) || b.id.localeCompare(a.id));
      setCleanupItems(mapped);
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, cleanupCol);
    } finally {
      setLoadingCleanup(false);
    }
  }, [cleanupCol, isAdmin]);

  useEffect(() => {
    if (mode === 'cleanup' && isAdmin) {
      void loadCleanupRecords();
    }
  }, [mode, isAdmin, loadCleanupRecords]);

  const filteredCleanupItems = useMemo(() => {
    const q = cleanupSearch.trim().toLowerCase();
    return cleanupItems.filter((item) => {
      if (cleanupOfficeFilter !== 'all' && item.officeId !== cleanupOfficeFilter) {
        return false;
      }
      if (cleanupMonthFilter && item.monthKey && item.monthKey !== cleanupMonthFilter) {
        return false;
      }
      if (cleanupMonthFilter && !item.monthKey && cleanupCol !== 'activityLogs') {
        return false;
      }
      if (cleanupDateFilter && item.dateKey !== cleanupDateFilter) {
        return false;
      }
      if (q) {
        const hay = `${item.title} ${item.subtitle} ${item.meta}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    cleanupItems,
    cleanupOfficeFilter,
    cleanupMonthFilter,
    cleanupDateFilter,
    cleanupSearch,
    cleanupCol,
  ]);

  const toggleOffice = (id: OfficeId) => {
    setSelectedOfficeIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const toggleMonth = (mk: string) => {
    setSelectedMonthKeys((prev) =>
      prev.includes(mk) ? prev.filter((m) => m !== mk) : [...prev, mk],
    );
  };

  const handleRunExport = async (allFullOverride = false) => {
    setErrorMsg(null);
    setExportResult(null);

    const effectiveOffices = allFullOverride ? offices.map((o) => o.id) : selectedOfficeIds;
    const effectiveMonths = allFullOverride ? [] : selectedMonthKeys;
    const effectiveTypes: ArchiveIncludeTypes = allFullOverride
      ? {
          mergedReports: true,
          monthlyReports: true,
          activityLogs: true,
          directives: true,
          officialAnnouncements: true,
          congratsPosters: true,
        }
      : includeTypes;

    if (effectiveOffices.length === 0) {
      setErrorMsg('Tafadhali chagua angalau ofisi au sekretarieti moja ya kupakua.');
      return;
    }

    if (!Object.values(effectiveTypes).some(Boolean)) {
      setErrorMsg('Tafadhali chagua angalau aina moja ya nyaraka za kujumuisha.');
      return;
    }

    setExporting(true);
    setExportProgress({ label: 'Inaandaa faili la ZIP...', pct: 4 });
    try {
      const { totalFiles, zipName } = await exportHandoverArchiveZip({
        offices,
        leaders,
        branding,
        selectedOfficeIds: effectiveOffices,
        selectedMonthKeys: effectiveMonths,
        includeTypes: effectiveTypes,
        onProgress: (label, pct) => setExportProgress({ label, pct }),
      });
      setExportResult(
        `Faili "${zipName}" lenye nyaraka ${totalFiles} (PDF, Word, CSV, JSON na viambatanisho) limepakuliwa kikamilifu!`,
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kutengeneza faili la ZIP.',
      );
    } finally {
      setExporting(false);
    }
  };

  const executeVerifiedDelete = async () => {
    if (selectedDeleteIds.length === 0) return;
    setErrorMsg(null);
    setCleanupSuccess(null);

    try {
      // Chunk batches by 400 to respect Firestore 500-op limit
      for (let i = 0; i < selectedDeleteIds.length; i += 400) {
        const chunk = selectedDeleteIds.slice(i, i + 400);
        const batch = writeBatch(db);
        chunk.forEach((docId) => {
          batch.delete(doc(db, cleanupCol, docId));
        });
        await batch.commit();
      }
      const deletedCount = selectedDeleteIds.length;
      setSelectedDeleteIds([]);
      await loadCleanupRecords();
      setCleanupSuccess(
        `Kumbukumbu ${deletedCount} zimefutwa rasmi baada ya uthibitisho wa nywila ya Admin.`,
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, cleanupCol);
    }
  };

  if (!isAdmin) return null;

  if (mode === 'export') {
    return (
      <div className="space-y-5">
        <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-blue-950 flex items-center gap-2">
              <Archive className="w-4 h-4 text-blue-900 shrink-0" />
              Kituo cha Makabidhiano &amp; Pakua Kazi Zote (.zip)
            </h2>
            <p className="text-xs text-blue-900 leading-relaxed">
              Kumbukumbu zote zimehifadhiwa salama kwenye wingu (Cloud Firestore ya{' '}
              <span className="font-semibold">udoso2026cnms@gmail.com</span>). Unaweza kupakua mfuko mzima wa faili la <span className="font-semibold">.zip</span> kwa makabidhiano ya uongozi ujao, au kuchagua ofisi, sekretarieti, na miezi maalumu pekee.
            </p>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleRunExport(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-4 h-4" />
            {exporting ? 'Inaandaa ZIP...' : 'Pakua Kazi Zote (Full ZIP)'}
          </button>
        </div>

        {exportResult && (
          <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{exportResult}</span>
          </div>
        )}

        {errorMsg && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
            {errorMsg}
          </div>
        )}

        {exporting && exportProgress && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-700">
              <span>{exportProgress.label}</span>
              <span className="font-mono-tabular">{exportProgress.pct}%</span>
            </div>
            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-900 transition-all duration-200"
                style={{ width: `${exportProgress.pct}%` }}
              />
            </div>
          </div>
        )}

        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Pakua Taarifa Zilizochujwa (Chagua Ofisi, Sekretarieti au Mwezi)
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Chagua ofisi husika au nyaraka mahsusi unazohitaji kwenye faili la ZIP.
              </p>
            </div>
          </div>

          {/* Offices selector */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                1. Chagua Ofisi / Sekretarieti ({selectedOfficeIds.length}/{offices.length})
              </label>
              <div className="flex items-center gap-3 text-[11px] font-medium">
                <button
                  type="button"
                  onClick={() => setSelectedOfficeIds(offices.map((o) => o.id))}
                  className="text-blue-900 hover:underline"
                >
                  Chagua Zote (8)
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedOfficeIds([])}
                  className="text-slate-500 hover:underline"
                >
                  Ondoa Zote
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
              {offices.map((o) => {
                const checked = selectedOfficeIds.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => toggleOffice(o.id)}
                    className={`flex items-start gap-2.5 p-3 rounded-lg border text-left transition-colors ${
                      checked
                        ? 'bg-blue-50/70 border-blue-300 text-slate-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {checked ? (
                      <CheckSquare className="w-4 h-4 text-blue-900 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <p className="text-[10px] font-mono-tabular text-slate-500">
                        #{o.order}
                      </p>
                      <p className="text-xs font-semibold truncate">{o.shortName}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Months selector */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-800">
                2. Chagua Miezi (Usipochagua = Miezi Yote)
              </label>
              <button
                type="button"
                onClick={() => setSelectedMonthKeys([])}
                className="text-[11px] font-medium text-blue-900 hover:underline"
              >
                Miezi Yote ({availableMonths.length})
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {availableMonths.map((mk) => {
                const active = selectedMonthKeys.includes(mk);
                return (
                  <button
                    key={mk}
                    type="button"
                    onClick={() => toggleMonth(mk)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {formatMonthLabelSw(mk)} ({mk})
                  </button>
                );
              })}
            </div>
          </div>

          {/* Document Types selector */}
          <div className="space-y-2.5 pt-2 border-t border-slate-200">
            <label className="block text-xs font-semibold text-slate-800">
              3. Aina za Nyaraka Ndani ya ZIP
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {(
                [
                  {
                    key: 'mergedReports',
                    label: 'Ripoti Kuu Zilizounganishwa (PDF + Word)',
                  },
                  {
                    key: 'monthlyReports',
                    label: 'Ripoti za Ofisi/Sekretarieti (PDF + Word)',
                  },
                  {
                    key: 'activityLogs',
                    label: 'Kumbukumbu za Matukio ya Siku (CSV & JSON)',
                  },
                  {
                    key: 'officialAnnouncements',
                    label: 'Matangazo Rasmi (Studio)',
                  },
                  {
                    key: 'directives',
                    label: 'Matangazo & Maelekezo (CRs + Viambatanisho)',
                  },
                  {
                    key: 'congratsPosters',
                    label: 'Kadi za Pongezi & Birthday',
                  },
                ] as const
              ).map((t) => (
                <label
                  key={t.key}
                  className="flex items-center gap-2.5 p-2.5 border border-slate-200 rounded-lg bg-slate-50/70 cursor-pointer text-xs text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={includeTypes[t.key]}
                    onChange={(e) =>
                      setIncludeTypes((prev) => ({
                        ...prev,
                        [t.key]: e.target.checked,
                      }))
                    }
                  />
                  <span>{t.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-3 border-t border-slate-200">
            <button
              type="button"
              disabled={exporting}
              onClick={() => void handleRunExport(false)}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg disabled:opacity-50"
            >
              <Download className="w-4 h-4" />
              {exporting ? 'Inatengeneza Faili la ZIP...' : 'Pakua ZIP Kulingana na Machaguo'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ---------------- CLEANUP MODE ----------------
  const allFilteredSelected =
    filteredCleanupItems.length > 0 &&
    filteredCleanupItems.every((i) => selectedDeleteIds.includes(i.id));

  return (
    <div className="space-y-5">
      <div className="bg-red-50 border border-red-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-red-700 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 className="text-sm sm:text-base font-bold text-red-950">
              Ufutaji Maalumu wa Kumbukumbu (Michael · Admin Pekee)
            </h2>
            <p className="text-xs text-red-900 leading-relaxed">
              Viongozi wengine hawawezi kufuta nyaraka za mfumo. Chagua taarifa zipi, za lini, na za ofisi gani unataka kuzifuta — kila ufutaji utahitaji{' '}
              <span className="font-semibold">Nywila yako ya Admin</span> kuzuia kubofya kwa bahati mbaya.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setPasswordModalMode('change_password')}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-red-200 rounded-lg hover:bg-red-100/40 whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          <KeyRound className="w-3.5 h-3.5 text-red-700" />
          Weka / Badili Nywila ya Kufuta
        </button>
      </div>

      {cleanupSuccess && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{cleanupSuccess}</span>
        </div>
      )}

      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <Filter className="w-4 h-4 text-blue-900" />
            Chuja Kumbukumbu za Kufuta
          </div>
          <button
            type="button"
            disabled={loadingCleanup}
            onClick={() => void loadCleanupRecords()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingCleanup ? 'animate-spin' : ''}`} />
            Onyesha Upya
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="lg:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Aina ya Taarifa
            </label>
            <select
              value={cleanupCol}
              onChange={(e) => setCleanupCol(e.target.value as CleanupCollectionKey)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              {COLLECTION_OPTIONS.map((opt) => (
                <option key={opt.key} value={opt.key}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Ofisi / Sekretarieti
            </label>
            <select
              value={cleanupOfficeFilter}
              onChange={(e) => setCleanupOfficeFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="all">Ofisi Zote (8)</option>
              {offices.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.shortName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Mwezi (Hiari)
            </label>
            <input
              type="month"
              value={cleanupMonthFilter}
              onChange={(e) => setCleanupMonthFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 mb-1">
              Tarehe (Hiari)
            </label>
            <input
              type="date"
              value={cleanupDateFilter}
              disabled={cleanupCol !== 'activityLogs'}
              onChange={(e) => setCleanupDateFilter(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg bg-white disabled:bg-slate-50 disabled:text-slate-400"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
          <input
            type="text"
            value={cleanupSearch}
            onChange={(e) => setCleanupSearch(e.target.value)}
            placeholder="Tafuta kwa kichwa, tukio, au jina la kiongozi..."
            className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-lg"
          />
          {(cleanupMonthFilter || cleanupDateFilter || cleanupOfficeFilter !== 'all' || cleanupSearch) && (
            <button
              type="button"
              onClick={() => {
                setCleanupOfficeFilter('all');
                setCleanupMonthFilter('');
                setCleanupDateFilter('');
                setCleanupSearch('');
              }}
              className="text-xs font-medium text-blue-900 hover:underline self-start sm:self-center"
            >
              Futa Vichujio
            </button>
          )}
        </div>
      </div>

      {/* Results List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <button
            type="button"
            disabled={filteredCleanupItems.length === 0}
            onClick={() => {
              if (allFilteredSelected) {
                setSelectedDeleteIds([]);
              } else {
                setSelectedDeleteIds(filteredCleanupItems.map((i) => i.id));
              }
            }}
            className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 disabled:opacity-40"
          >
            {allFilteredSelected ? (
              <CheckSquare className="w-4 h-4 text-blue-900" />
            ) : (
              <Square className="w-4 h-4 text-slate-500" />
            )}
            Chagua Zote ({filteredCleanupItems.length} zilizopatikana)
          </button>

          {selectedDeleteIds.length > 0 && (
            <button
              type="button"
              onClick={() => setPasswordModalMode('confirm_delete')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Futa Zilizochaguliwa ({selectedDeleteIds.length})
            </button>
          )}
        </div>

        {loadingCleanup ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Inapakia orodha ya kumbukumbu...
          </div>
        ) : filteredCleanupItems.length === 0 ? (
          <div className="p-8 text-center text-xs text-slate-500">
            Hakuna kumbukumbu zilizolingana na vichujio ulivyoweka.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 max-h-[520px] overflow-y-auto">
            {filteredCleanupItems.map((item) => {
              const checked = selectedDeleteIds.includes(item.id);
              const offName =
                offices.find((o) => o.id === item.officeId)?.shortName || item.officeId;
              return (
                <label
                  key={item.id}
                  className={`p-4 flex items-start gap-3 cursor-pointer transition-colors ${
                    checked ? 'bg-red-50/50' : 'hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedDeleteIds((prev) =>
                        prev.includes(item.id)
                          ? prev.filter((x) => x !== item.id)
                          : [...prev, item.id],
                      )
                    }
                    className="mt-1 shrink-0"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                      <span className="font-semibold text-blue-900">{offName}</span>
                      {item.monthKey && (
                        <>
                          <span>·</span>
                          <span className="font-mono-tabular">{item.monthKey}</span>
                        </>
                      )}
                      <span>·</span>
                      <span className="truncate">{item.meta}</span>
                    </div>
                    <p className="text-xs sm:text-sm font-semibold text-slate-900 break-words">
                      {item.title}
                    </p>
                    {item.subtitle && (
                      <p className="text-xs text-slate-600 line-clamp-2 break-words">
                        {item.subtitle}
                      </p>
                    )}
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>

      <AdminPasswordModal
        open={passwordModalMode !== null}
        mode={passwordModalMode === 'change_password' ? 'change_password' : 'confirm_delete'}
        title={
          passwordModalMode === 'change_password'
            ? 'Nywila ya Ufutaji ya Admin'
            : 'Thibitisha Ufutaji wa Kumbukumbu'
        }
        description={
          passwordModalMode === 'change_password'
            ? 'Weka au badilisha nywila maalumu itakayohitajika kila unapofuta kumbukumbu yoyote kwenye mfumo.'
            : 'Hatua hii itafuta kabisa kumbukumbu ulizochagua kutoka hifadhi kuu. Weka nywila yako ya Admin kuendelea.'
        }
        itemCountLabel={
          passwordModalMode === 'confirm_delete'
            ? `Unakaribia kufuta kumbukumbu ${selectedDeleteIds.length} kutoka "${
                COLLECTION_OPTIONS.find((c) => c.key === cleanupCol)?.label || cleanupCol
              }".`
            : undefined
        }
        onClose={() => setPasswordModalMode(null)}
        onVerified={executeVerifiedDelete}
      />
    </div>
  );
};
