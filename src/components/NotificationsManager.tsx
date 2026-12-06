import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellOff,
  BellRing,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Megaphone,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  DailyActivityLog,
  DirectiveAnnouncement,
  MeetingDoc,
  ReportMonthSettings,
} from '../types/udoso';
import type { NavTab } from './OverviewDashboard';

interface PortalNotificationItem {
  id: string;
  kind: 'directive' | 'meeting' | 'daily_reminder';
  title: string;
  body: string;
  targetTab: NavTab;
  createdAtMs: number;
}

interface NotificationsManagerProps {
  onNavigate: (tab: NavTab) => void;
}

function getTodayIso(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
}

function addDaysIso(baseIso: string, delta: number): string {
  const d = new Date(`${baseIso}T12:00:00`);
  d.setDate(d.getDate() + delta);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
}

export const NotificationsManager: React.FC<NotificationsManagerProps> = ({
  onNavigate,
}) => {
  const { firebaseUser, userAccount, effectiveOfficeId, isAdmin } = useAuth();

  const todayIso = useMemo(() => getTodayIso(), []);
  const monthKey = useMemo(() => todayIso.slice(0, 7), [todayIso]);

  const [openPopover, setOpenPopover] = useState(false);
  const [browserPerm, setBrowserPerm] = useState<NotificationPermission>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'denied',
  );
  const [browserOptIn, setBrowserOptIn] = useState<boolean>(() => {
    try {
      return localStorage.getItem('udoso_browser_notif_optin') === '1';
    } catch {
      return false;
    }
  });

  const [dismissedIds, setDismissedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(`udoso_dismissed_notifs_${getTodayIso()}`);
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const [liveToasts, setLiveToasts] = useState<PortalNotificationItem[]>([]);
  const [directives, setDirectives] = useState<DirectiveAnnouncement[]>([]);
  const [meetings, setMeetings] = useState<MeetingDoc[]>([]);
  const [todayLogged, setTodayLogged] = useState<boolean>(true);
  const [reportSettings, setReportSettings] = useState<ReportMonthSettings | null>(null);

  const initialDirectivesLoadedRef = useRef(false);
  const knownDirectiveIdsRef = useRef<Set<string>>(new Set());

  const pushToast = (item: PortalNotificationItem) => {
    setLiveToasts((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev;
      return [item, ...prev].slice(0, 3);
    });
    if (
      browserOptIn &&
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(item.title, {
          body: item.body,
          tag: item.id,
        });
      } catch {
        // Ignore restricted notification contexts
      }
    }
  };

  const dismissNotification = (id: string) => {
    setDismissedIds((prev) => {
      const next = prev.includes(id) ? prev : [...prev, id];
      try {
        localStorage.setItem(
          `udoso_dismissed_notifs_${todayIso}`,
          JSON.stringify(next),
        );
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
    setLiveToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const handleToggleBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    if (browserOptIn && browserPerm === 'granted') {
      setBrowserOptIn(false);
      try {
        localStorage.setItem('udoso_browser_notif_optin', '0');
      } catch {
        // ignore
      }
      return;
    }
    const perm =
      Notification.permission === 'granted'
        ? 'granted'
        : await Notification.requestPermission();
    setBrowserPerm(perm);
    const enabled = perm === 'granted';
    setBrowserOptIn(enabled);
    try {
      localStorage.setItem('udoso_browser_notif_optin', enabled ? '1' : '0');
    } catch {
      // ignore
    }
    if (enabled) {
      try {
        new Notification('UDOSO-CNMS Portal', {
          body: 'Arifa za moja kwa moja zimewashwa kwenye kifaa hiki.',
        });
      } catch {
        // ignore
      }
    }
  };

  // 1. Real-time Directives listener
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'directives');
    const q = isAdmin
      ? colRef
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as DirectiveAnnouncement);
        setDirectives(list);

        if (!initialDirectivesLoadedRef.current) {
          list.forEach((d) => knownDirectiveIdsRef.current.add(d.id));
          initialDirectivesLoadedRef.current = true;
          return;
        }

        snap.docChanges().forEach((chg) => {
          if (chg.type === 'added') {
            const d = chg.doc.data() as DirectiveAnnouncement;
            if (!knownDirectiveIdsRef.current.has(d.id)) {
              knownDirectiveIdsRef.current.add(d.id);
              if (d.createdByEmail !== userAccount.emailLower) {
                pushToast({
                  id: `dir_${d.id}`,
                  kind: 'directive',
                  title: 'Tangazo Jipya Limetumwa',
                  body: `${d.title} (na ${d.createdByName || 'Kiongozi'})`,
                  targetTab: 'directives',
                  createdAtMs: Date.now(),
                });
              }
            }
          }
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'directives'),
    );
    return () => unsub();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, browserOptIn]);

  // 2. Real-time Meetings listener
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'meetings');
    const q = isAdmin
      ? colRef
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as MeetingDoc);
        setMeetings(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'meetings'),
    );
    return () => unsub();
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin]);

  // 3. Report Settings + Today's Activity Log check
  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const unsubSettings = onSnapshot(
      doc(db, 'reportSettings', monthKey),
      (snap) => {
        setReportSettings(snap.exists() ? (snap.data() as ReportMonthSettings) : null);
      },
      () => {
        // Non-fatal if doc doesn't exist yet
      },
    );

    const logQuery = isAdmin
      ? query(collection(db, 'activityLogs'), where('monthKey', '==', monthKey))
      : query(
          collection(db, 'activityLogs'),
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );

    const unsubLogs = onSnapshot(
      logQuery,
      (snap) => {
        const foundToday = snap.docs
          .map((d) => d.data() as DailyActivityLog)
          .some(
            (l) =>
              l.officeId === effectiveOfficeId &&
              l.monthKey === monthKey &&
              l.dateKey === todayIso,
          );
        setTodayLogged(foundToday);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'activityLogs'),
    );

    return () => {
      unsubSettings();
      unsubLogs();
    };
  }, [
    firebaseUser,
    userAccount?.active,
    userAccount?.emailLower,
    isAdmin,
    monthKey,
    effectiveOfficeId,
    todayIso,
  ]);

  const activeNotifications = useMemo(() => {
    const items: PortalNotificationItem[] = [];
    const tomorrowIso = addDaysIso(todayIso, 1);
    const twoDaysIso = addDaysIso(todayIso, 2);

    // Daily reminder if today is within tracking window and not yet logged
    const trackingStart = reportSettings?.trackingStartDate || `${monthKey}-01`;
    const deadlinePassed =
      reportSettings?.isForceClosed ||
      (reportSettings?.deadlineIso
        ? Date.now() > new Date(reportSettings.deadlineIso).getTime()
        : false);

    if (!todayLogged && todayIso >= trackingStart && !deadlinePassed) {
      items.push({
        id: `daily_reminder_${effectiveOfficeId}_${todayIso}`,
        kind: 'daily_reminder',
        title: 'Kikumbusho cha Kumbukumbu ya Leo',
        body: 'Hujarekodi tukio la leo wala kuweka "Hakuna kilichofanyika" kwenye Ripoti za Mwezi.',
        targetTab: 'reports',
        createdAtMs: Date.now(),
      });
    }

    // Upcoming meetings today or within next 2 days
    meetings
      .filter(
        (m) =>
          (m.status === 'upcoming' || m.status === 'live') &&
          m.meetingDate >= todayIso &&
          m.meetingDate <= twoDaysIso,
      )
      .sort((a, b) => a.meetingDate.localeCompare(b.meetingDate))
      .forEach((m) => {
        const whenLabel =
          m.meetingDate === todayIso
            ? 'Leo'
            : m.meetingDate === tomorrowIso
              ? 'Kesho'
              : m.meetingDate;
        items.push({
          id: `meeting_${m.id}_${todayIso}`,
          kind: 'meeting',
          title: `Kikao (${whenLabel}): ${m.title}`,
          body: `Saa ${m.meetingTime} · ${m.venue}`,
          targetTab: 'meetings',
          createdAtMs: Date.now(),
        });
      });

    // Unshared directives reminder (newest 3)
    directives
      .filter((d) => !d.waYear1Shared || !d.waYear2Shared || !d.waYear3Shared)
      .slice(0, 3)
      .forEach((d) => {
        items.push({
          id: `unshared_dir_${d.id}`,
          kind: 'directive',
          title: `Tangazo linasubiri CRs: ${d.title}`,
          body: 'Bofya kwenda sehemu ya Matangazo & CRs kutuma kwenye magroup.',
          targetTab: 'directives',
          createdAtMs: Date.now(),
        });
      });

    return items.filter((item) => !dismissedIds.includes(item.id));
  }, [
    todayIso,
    monthKey,
    reportSettings,
    todayLogged,
    effectiveOfficeId,
    meetings,
    directives,
    dismissedIds,
  ]);

  // Show daily reminder toast automatically on login if unlogged & after 14:00 or when not dismissed
  useEffect(() => {
    const dailyItem = activeNotifications.find((n) => n.kind === 'daily_reminder');
    if (dailyItem && !dismissedIds.includes(dailyItem.id)) {
      const hour = new Date().getHours();
      if (hour >= 13) {
        setLiveToasts((prev) =>
          prev.some((p) => p.id === dailyItem.id) ? prev : [dailyItem, ...prev].slice(0, 3),
        );
      }
    }
  }, [activeNotifications, dismissedIds]);

  const unreadCount = activeNotifications.length;

  return (
    <>
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpenPopover((v) => !v)}
          className="relative p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700"
          title="Arifa na Vikumbusho"
        >
          {unreadCount > 0 ? (
            <BellRing className="w-4 h-4 text-blue-900" />
          ) : (
            <Bell className="w-4 h-4" />
          )}
          {unreadCount > 0 && (
            <span className="absolute -top-1 -right-1 min-w-[17px] h-[17px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono-tabular flex items-center justify-center">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
        </button>

        {openPopover && (
          <>
            <div
              className="fixed inset-0 z-40"
              onClick={() => setOpenPopover(false)}
            />
            <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white border border-slate-200 rounded-xl shadow-xl z-50 overflow-hidden">
              <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">
                    Arifa &amp; Vikumbusho ({unreadCount})
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Matangazo mapya, vikao na kumbukumbu za siku
                  </p>
                </div>
                {typeof Notification !== 'undefined' && (
                  <button
                    type="button"
                    onClick={() => void handleToggleBrowserNotifications()}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded-md border ${
                      browserOptIn && browserPerm === 'granted'
                        ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                        : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {browserOptIn && browserPerm === 'granted' ? (
                      <>
                        <CheckCircle2 className="w-3 h-3" />
                        Kifaa Kimewashwa
                      </>
                    ) : (
                      <>
                        <BellOff className="w-3 h-3" />
                        Washa Kwenye Simu/PC
                      </>
                    )}
                  </button>
                )}
              </div>

              <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                {activeNotifications.length === 0 ? (
                  <div className="p-6 text-center text-xs text-slate-500">
                    Hakuna arifa mpya kwa sasa. Kazi zote zimepangwa vizuri!
                  </div>
                ) : (
                  activeNotifications.map((item) => (
                    <div
                      key={item.id}
                      className="p-3.5 hover:bg-slate-50 flex items-start gap-2.5"
                    >
                      <div className="mt-0.5 shrink-0">
                        {item.kind === 'daily_reminder' ? (
                          <ClipboardCheck className="w-4 h-4 text-amber-600" />
                        ) : item.kind === 'meeting' ? (
                          <Calendar className="w-4 h-4 text-blue-800" />
                        ) : (
                          <Megaphone className="w-4 h-4 text-emerald-700" />
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onNavigate(item.targetTab);
                          setOpenPopover(false);
                        }}
                        className="flex-1 text-left min-w-0"
                      >
                        <p className="text-xs font-semibold text-slate-900 break-words">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-slate-600 mt-0.5 break-words">
                          {item.body}
                        </p>
                      </button>
                      <button
                        type="button"
                        onClick={() => dismissNotification(item.id)}
                        className="p-1 text-slate-400 hover:text-slate-700 rounded"
                        title="Funga arifa hii"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          </>
        )}
      </div>

      {/* Non-blocking bottom-right toast alerts */}
      {liveToasts.length > 0 && (
        <div className="fixed bottom-4 right-4 z-50 w-80 sm:w-96 space-y-2 pointer-events-none">
          {liveToasts.map((toast) => (
            <div
              key={toast.id}
              className="pointer-events-auto bg-white border border-slate-300 shadow-lg rounded-xl p-3.5 flex items-start gap-2.5"
            >
              <div className="mt-0.5 shrink-0">
                {toast.kind === 'daily_reminder' ? (
                  <ClipboardCheck className="w-4 h-4 text-amber-600" />
                ) : toast.kind === 'meeting' ? (
                  <Calendar className="w-4 h-4 text-blue-800" />
                ) : (
                  <Megaphone className="w-4 h-4 text-emerald-700" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-xs font-bold text-slate-900">{toast.title}</p>
                <p className="text-[11px] text-slate-600 mt-0.5 leading-snug">
                  {toast.body}
                </p>
                <div className="flex items-center gap-2 mt-2">
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(toast.targetTab);
                      setLiveToasts((prev) => prev.filter((p) => p.id !== toast.id));
                    }}
                    className="px-2.5 py-1 text-[11px] font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-md"
                  >
                    Fungua Sasa
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissNotification(toast.id)}
                    className="px-2 py-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                  >
                    Baadaye
                  </button>
                </div>
              </div>
              <button
                type="button"
                onClick={() => dismissNotification(toast.id)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </>
  );
};
