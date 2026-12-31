import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Lock,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { collection, doc, onSnapshot, query, where } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import {
  BOOTSTRAP_ADMIN_EMAIL,
  formatDisplayDateFromIso,
} from '../data/cnmsConstants';
import { getTanzaniaTimeContext } from '../data/udosoAiKnowledge';
import {
  inferDefaultVoiceGender,
  resolveLeaderVoiceGender,
  saveVoiceGenderPreference,
  speakWithStudioAiVoice,
  stopStudioAiVoice,
  type VoiceGender,
} from '../lib/aiAssistantClient';
import { db } from '../lib/firebase';
import { formatMissingDatesCompact } from '../lib/whatsappDispatch';
import type { DailyActivityLog, ReportMonthSettings, UserAccount } from '../types/udoso';

export function isExemptFromMandatoryReportGate(
  userAccount: UserAccount | null,
  isAdmin: boolean,
): boolean {
  if (!userAccount) return true;
  if (isAdmin) return true;
  if (userAccount.role === 'admin') return true;
  if (userAccount.leaderId === 'michael_jibulika') return true;
  if (userAccount.emailLower.trim().toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase()) {
    return true;
  }
  const titleLower = (userAccount.title || '').toLowerCase();
  if (titleLower.includes('katibu mkuu mtendaji') || titleLower.includes('secretary general')) {
    return true;
  }
  return false;
}

function getTanzaniaTodayIso(): string {
  const tz = getTanzaniaTimeContext();
  const [dd, mm, yyyy] = tz.dateFormatted.split('/');
  if (dd && mm && yyyy) return `${yyyy}-${mm}-${dd}`;
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

export interface MandatoryReportComplianceState {
  loading: boolean;
  isExempt: boolean;
  isLocked: boolean;
  monthKey: string;
  startDateKey: string;
  endDateKey: string;
  missingDates: string[];
  spokenMessage: string;
}

export function useMandatoryReportCompliance(): MandatoryReportComplianceState {
  const { firebaseUser, userAccount, isAdmin } = useAuth();
  const isExempt = isExemptFromMandatoryReportGate(userAccount, isAdmin);

  const todayIso = useMemo(() => getTanzaniaTodayIso(), []);
  const monthKey = todayIso.slice(0, 7);

  const [loadingSettings, setLoadingSettings] = useState(!isExempt);
  const [loadingLogs, setLoadingLogs] = useState(!isExempt);
  const [trackingStartDate, setTrackingStartDate] = useState<string>(`${monthKey}-01`);
  const [loggedDates, setLoggedDates] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    if (isExempt || !firebaseUser || !userAccount?.active) {
      setLoadingSettings(false);
      setLoadingLogs(false);
      return;
    }

    setLoadingSettings(true);
    setLoadingLogs(true);

    const unsubSettings = onSnapshot(
      doc(db, 'reportSettings', monthKey),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as ReportMonthSettings;
          if (data.trackingStartDate && data.trackingStartDate.startsWith(monthKey)) {
            setTrackingStartDate(data.trackingStartDate);
          } else {
            setTrackingStartDate(`${monthKey}-01`);
          }
        } else {
          setTrackingStartDate(`${monthKey}-01`);
        }
        setLoadingSettings(false);
      },
      () => {
        setTrackingStartDate(`${monthKey}-01`);
        setLoadingSettings(false);
      },
    );

    const q = query(
      collection(db, 'activityLogs'),
      where('allowedEmails', 'array-contains', userAccount.emailLower),
    );
    const unsubLogs = onSnapshot(
      q,
      (snap) => {
        const nextSet = new Set<string>();
        snap.docs.forEach((d) => {
          const row = d.data() as DailyActivityLog;
          if (row.officeId === userAccount.officeId && row.monthKey === monthKey && row.dateKey) {
            nextSet.add(row.dateKey);
          }
        });
        setLoggedDates(nextSet);
        setLoadingLogs(false);
      },
      () => {
        setLoadingLogs(false);
      },
    );

    return () => {
      unsubSettings();
      unsubLogs();
    };
  }, [isExempt, firebaseUser, userAccount?.active, userAccount?.emailLower, userAccount?.officeId, monthKey]);

  return useMemo(() => {
    if (isExempt || !userAccount) {
      return {
        loading: false,
        isExempt: true,
        isLocked: false,
        monthKey,
        startDateKey: `${monthKey}-01`,
        endDateKey: todayIso,
        missingDates: [],
        spokenMessage: '',
      };
    }

    const startDateKey = trackingStartDate.startsWith(monthKey)
      ? trackingStartDate
      : `${monthKey}-01`;
    const endDateKey = todayIso;

    const missingDates: string[] = [];
    if (endDateKey >= startDateKey) {
      const startDay = Number(startDateKey.slice(8, 10));
      const endDay = Number(endDateKey.slice(8, 10));
      for (let d = Math.max(1, startDay); d <= endDay; d += 1) {
        const key = `${monthKey}-${String(d).padStart(2, '0')}`;
        if (!loggedDates.has(key)) {
          missingDates.push(key);
        }
      }
    }

    const loading = loadingSettings || loadingLogs;
    const isLocked = !loading && missingDates.length > 0;
    const tz = getTanzaniaTimeContext();
    const firstName =
      (userAccount.fullName || '').trim().split(/\s+/).filter(Boolean)[0] || 'Mheshimiwa';

    const firstMissingLabel = missingDates.length > 0
      ? formatDisplayDateFromIso(missingDates[0])
      : formatDisplayDateFromIso(startDateKey);
    const lastMissingLabel = missingDates.length > 0
      ? formatDisplayDateFromIso(missingDates[missingDates.length - 1])
      : formatDisplayDateFromIso(endDateKey);

    const rangeSentence =
      missingDates.length === 1
        ? `tarehe ${firstMissingLabel}`
        : `kuanzia tarehe ${firstMissingLabel} hadi tarehe ${lastMissingLabel}`;

    const spokenMessage = isLocked
      ? `${tz.greetingSw} Mheshimiwa ${firstName}. Kabla ya wewe kuendelea popote kwenye mfumo, tafadhali jaza kwanza ripoti za siku zote ambazo hujajaza mpaka sasa, ambazo ni siku ${missingDates.length} ${rangeSentence}. Kwa siku ambayo hakukuwa na tukio, chagua Hakuna kilichofanyika. Ukimaliza, mfumo utakufungulia sehemu zote moja kwa moja. Asante sana.`
      : '';

    return {
      loading,
      isExempt: false,
      isLocked,
      monthKey,
      startDateKey,
      endDateKey,
      missingDates,
      spokenMessage,
    };
  }, [isExempt, userAccount, monthKey, todayIso, trackingStartDate, loggedDates, loadingSettings, loadingLogs]);
}

export interface MandatoryReportGateBannerProps {
  compliance: MandatoryReportComplianceState;
  onSelectMissingDate: (dateKey: string) => void;
}

export const MandatoryReportGateBanner: React.FC<MandatoryReportGateBannerProps> = ({
  compliance,
  onSelectMissingDate,
}) => {
  const { userAccount, branding } = useAuth();
  const [voiceGender, setVoiceGender] = useState<VoiceGender>(() =>
    inferDefaultVoiceGender(userAccount?.leaderId, userAccount?.fullName),
  );
  const [voiceStatus, setVoiceStatus] = useState<'idle' | 'loading' | 'playing' | 'error'>('idle');
  const [justUnlocked, setJustUnlocked] = useState(false);
  const prevLockedRef = useRef(false);
  const autoSpokenForSessionRef = useRef(false);

  useEffect(() => {
    let active = true;
    resolveLeaderVoiceGender({
      leaderId: userAccount?.leaderId,
      fullName: userAccount?.fullName,
    })
      .then((g) => {
        if (active) setVoiceGender(g);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userAccount?.leaderId, userAccount?.fullName]);

  const speakNotice = useCallback(
    (genderOverride?: VoiceGender) => {
      if (!compliance.spokenMessage) return;
      void speakWithStudioAiVoice({
        text: compliance.spokenMessage,
        gender: genderOverride ?? voiceGender,
        apiBaseUrl: branding.voiceApiBaseUrl,
        onStatusChange: setVoiceStatus,
      });
    },
    [compliance.spokenMessage, voiceGender, branding.voiceApiBaseUrl],
  );

  // Automatically speak aloud ONCE when the leader logs in with missing daily reports
  useEffect(() => {
    if (compliance.loading || compliance.isExempt) return;
    if (compliance.isLocked) {
      prevLockedRef.current = true;
      if (!autoSpokenForSessionRef.current) {
        autoSpokenForSessionRef.current = true;
        const timer = window.setTimeout(() => {
          speakNotice();
        }, 650);
        return () => window.clearTimeout(timer);
      }
    } else if (prevLockedRef.current) {
      prevLockedRef.current = false;
      setJustUnlocked(true);
      stopStudioAiVoice();
      const firstName =
        (userAccount?.fullName || '').trim().split(/\s+/).filter(Boolean)[0] || 'Mheshimiwa';
      void speakWithStudioAiVoice({
        text: `Hongera sana Mheshimiwa ${firstName}! Umekamilisha ripoti zote zinazotakiwa. Mfumo wako sasa umefunguliwa kikamilifu.`,
        gender: voiceGender,
        apiBaseUrl: branding.voiceApiBaseUrl,
        onStatusChange: setVoiceStatus,
      });
      const hideTimer = window.setTimeout(() => setJustUnlocked(false), 7000);
      return () => window.clearTimeout(hideTimer);
    }
  }, [
    compliance.loading,
    compliance.isExempt,
    compliance.isLocked,
    speakNotice,
    userAccount?.fullName,
    voiceGender,
    branding.voiceApiBaseUrl,
  ]);

  useEffect(() => {
    return () => {
      stopStudioAiVoice();
    };
  }, []);

  if (compliance.isExempt) return null;

  if (!compliance.isLocked) {
    if (!justUnlocked) return null;
    return (
      <div className="mb-4 bg-emerald-50 border border-emerald-200 rounded-2xl p-4 flex items-center gap-3 shadow-xs">
        <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
        <p className="text-xs sm:text-sm font-bold text-emerald-900">
          Hongera! Umekamilisha ripoti zote za kila siku. Sasa unaweza kutumia sehemu zote za mfumo kwa uhuru.
        </p>
      </div>
    );
  }

  const compactMissing = formatMissingDatesCompact(compliance.missingDates);

  return (
    <div className="mb-5 bg-[#0B1F3A] text-white rounded-2xl border-2 border-amber-400 shadow-xl overflow-hidden">
      <div className="h-1 w-full bg-gradient-to-r from-amber-400 via-amber-300 to-amber-500" />
      <div className="p-4 sm:p-5 space-y-3.5">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-400 text-[#0B1F3A] flex items-center justify-center shrink-0">
              <Lock className="w-5 h-5" />
            </div>
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                <CalendarClock className="w-3.5 h-3.5" />
                Uthibitisho wa Ripoti za Kila Siku (Siku {compliance.missingDates.length} Zimebaki)
              </p>
              <h2 className="text-base sm:text-lg font-extrabold leading-snug">
                Tafadhali jaza ripoti zilizobaki kabla ya kuendelea popote
              </h2>
              <p className="text-[11px] text-slate-300">
                Siku ambazo hazijajazwa: <strong className="text-amber-200">{compactMissing}</strong>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-lg bg-white/10 p-0.5 border border-white/15">
              {(['female', 'male'] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setVoiceGender(g);
                    saveVoiceGenderPreference(userAccount?.leaderId, g);
                    speakNotice(g);
                  }}
                  className={`px-2 py-1 rounded-md text-[10px] font-bold cursor-pointer transition ${
                    voiceGender === g
                      ? 'bg-amber-400 text-[#0B1F3A]'
                      : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {g === 'female' ? 'Kike' : 'Kiume'}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                if (voiceStatus === 'playing' || voiceStatus === 'loading') {
                  stopStudioAiVoice();
                  setVoiceStatus('idle');
                } else {
                  speakNotice();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-white text-xs font-bold cursor-pointer transition"
            >
              {voiceStatus === 'playing' || voiceStatus === 'loading' ? (
                <VolumeX className="w-3.5 h-3.5 text-amber-300" />
              ) : (
                <Volume2 className="w-3.5 h-3.5 text-amber-300" />
              )}
              <span>
                {voiceStatus === 'playing'
                  ? 'Simamisha'
                  : voiceStatus === 'loading'
                    ? 'Inasoma...'
                    : 'Sikiliza AI'}
              </span>
            </button>
          </div>
        </div>

        {/* Exact Spoken AI Transcript Displayed Below */}
        <div className="bg-white/[0.08] border border-white/15 rounded-xl px-4 py-3 text-xs sm:text-sm leading-relaxed text-slate-100 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
          <p>{compliance.spokenMessage}</p>
        </div>

        {/* Clickable Missing Date Buttons */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-semibold text-amber-200">
            Bonyeza tarehe yoyote hapa chini ili kuijaza moja kwa moja kwenye fomu (au chagua
            &ldquo;Hakuna kilichofanyika&rdquo; kama hakukuwa na tukio):
          </p>
          <div className="flex flex-wrap gap-1.5">
            {compliance.missingDates.slice(0, 31).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onSelectMissingDate(d)}
                className="px-2.5 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-[#0B1F3A] text-[11px] font-extrabold transition cursor-pointer shadow-xs"
              >
                {formatDisplayDateFromIso(d)}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
