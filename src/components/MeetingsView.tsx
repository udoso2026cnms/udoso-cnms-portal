import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  FileText,
  ListChecks,
  MapPin,
  Megaphone,
  MonitorPlay,
  Phone,
  Plus,
  QrCode,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { computeAllowedEmails } from '../lib/accessHelpers';
import {
  buildAttendanceTableSpecs,
  exportAttendanceSheetDocx,
  exportAttendanceSheetPdf,
} from '../lib/attendanceExporters';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { buildMeetingQrUrl } from '../lib/portalUrl';
import { generateQrDataUrl } from '../lib/qrContacts';
import {
  buildLeadersMeetingAlertText,
  copyTextWithFallback,
  normalizeGroupUrl,
} from '../lib/whatsappDispatch';
import type {
  MeetingAudienceType,
  MeetingDoc,
  MeetingResponseDoc,
  MeetingStatus,
  WhatsAppGroupsConfig,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';
import { LeadersGroupDispatchPanel } from './LeadersGroupDispatchPanel';
import { LivePresentationStudio } from './LivePresentationStudio';

export interface MeetingStudioPrefill {
  title: string;
  htmlBody: string;
  customQrDataUrl: string;
  customQrCaption: string;
}

interface MeetingsViewProps {
  onOpenAnnouncementStudio?: (prefill: MeetingStudioPrefill) => void;
  onNavigateDirectives?: () => void;
}

function formatDateDisplay(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const MeetingsView: React.FC<MeetingsViewProps> = ({
  onOpenAnnouncementStudio,
  onNavigateDirectives,
}) => {
  const {
    firebaseUser,
    userAccount,
    branding,
    offices,
    leaders,
    emailBindings,
    effectiveOfficeId,
    isAdmin,
  } = useAuth();

  const currentOffice = useMemo(
    () => offices.find((o) => o.id === effectiveOfficeId) || offices[0],
    [offices, effectiveOfficeId],
  );
  const officeLeaders = useMemo(
    () => leaders.filter((l) => l.officeId === effectiveOfficeId),
    [leaders, effectiveOfficeId],
  );

  const [meetings, setMeetings] = useState<MeetingDoc[]>([]);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string>('');
  const [workspaceTab, setWorkspaceTab] = useState<
    'details' | 'attendance' | 'rsvps' | 'live'
  >('details');

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [venue, setVenue] = useState('');
  const [meetingDate, setMeetingDate] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  });
  const [meetingTime, setMeetingTime] = useState('16:00');
  const [audienceType, setAudienceType] = useState<MeetingAudienceType>('leaders');
  const [targetStudentYear, setTargetStudentYear] = useState<'all' | '1' | '2' | '3' | '4'>('all');
  const [attendeesLabel, setAttendeesLabel] = useState('Viongozi wote wa UDOSO-CNMS');
  const [agendasText, setAgendasText] = useState(
    'Ufunguzi na utambulisho\nTaarifa za utekelezaji\nMengineyo na kufunga kikao',
  );
  const [expectedRowsCount, setExpectedRowsCount] = useState(25);
  const [alsoCreateDirective, setAlsoCreateDirective] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [responses, setResponses] = useState<MeetingResponseDoc[]>([]);
  const [meetingQrDataUrl, setMeetingQrDataUrl] = useState('');
  const [prefillLeaders, setPrefillLeaders] = useState(true);
  const [prefillRsvps, setPrefillRsvps] = useState(true);
  const [pendingDeleteMeeting, setPendingDeleteMeeting] = useState<MeetingDoc | null>(null);
  const [waGroupsConfig, setWaGroupsConfig] = useState<WhatsAppGroupsConfig | null>(null);
  const [leadersAlertDispatch, setLeadersAlertDispatch] = useState<{
    heading: string;
    subheading: string;
    message: string;
    qrDataUrl?: string;
    meetingId?: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const q = isAdmin
      ? collection(db, 'meetings')
      : query(
          collection(db, 'meetings'),
          where('allowedEmails', 'array-contains', userAccount.emailLower),
        );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MeetingDoc)
          .filter((m) =>
            isAdmin && effectiveOfficeId !== 'ofisi_ya_gavana'
              ? m.officeId === effectiveOfficeId
              : true,
          )
          .sort((a, b) => b.meetingDate.localeCompare(a.meetingDate) || b.id.localeCompare(a.id));
        setMeetings(list);
        if (list.length > 0 && !list.some((m) => m.id === selectedMeetingId)) {
          setSelectedMeetingId(list[0].id);
        }
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'meetings'),
    );
    const unsubWa = onSnapshot(
      doc(db, 'settings', 'whatsappGroups'),
      (snap) => {
        setWaGroupsConfig(snap.exists() ? (snap.data() as WhatsAppGroupsConfig) : null);
      },
      () => {},
    );
    return () => {
      unsub();
      unsubWa();
    };
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin, effectiveOfficeId, selectedMeetingId]);

  const selectedMeeting = useMemo(
    () => meetings.find((m) => m.id === selectedMeetingId) || null,
    [meetings, selectedMeetingId],
  );

  const selectedMeetingUrl = useMemo(() => {
    if (!selectedMeeting) return '';
    return buildMeetingQrUrl(selectedMeeting.id, branding.publicPortalUrl);
  }, [selectedMeeting, branding.publicPortalUrl]);

  useEffect(() => {
    if (!selectedMeetingUrl) {
      setMeetingQrDataUrl('');
      return;
    }
    let cancelled = false;
    void generateQrDataUrl(selectedMeetingUrl).then((url) => {
      if (!cancelled) setMeetingQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedMeetingUrl]);

  useEffect(() => {
    if (!selectedMeeting) {
      setResponses([]);
      return;
    }
    const unsub = onSnapshot(
      collection(db, 'meetings', selectedMeeting.id, 'responses'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as MeetingResponseDoc)
          .sort((a, b) => b.id.localeCompare(a.id));
        setResponses(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `meetings/${selectedMeeting.id}/responses`),
    );
    return () => unsub();
  }, [selectedMeeting]);

  const handleAudienceChange = (nextType: MeetingAudienceType) => {
    setAudienceType(nextType);
    if (nextType === 'leaders') {
      setAttendeesLabel('Viongozi wote wa UDOSO-CNMS');
    } else if (nextType === 'students') {
      setAttendeesLabel('Wanafunzi wote wa CNMS (au CRs wa darasa husika)');
    } else {
      setAttendeesLabel('Viongozi wa UDOSO-CNMS pamoja na Wanafunzi / Wajumbe Waalikwa');
    }
  };

  const handleCreateMeeting = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount || !currentOffice) return;
    if (!title.trim() || !venue.trim() || !attendeesLabel.trim()) {
      setErrorMsg('Tafadhali jaza kichwa cha kikao, mahali na wahusika.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const id = `mtg_${Date.now()}`;
    const agendas = agendasText
      .split('\n')
      .map((a) => a.trim())
      .filter(Boolean)
      .slice(0, 25);

    const allowedEmails = computeAllowedEmails({
      scope: 'office',
      targetOfficeId: effectiveOfficeId,
      targetLeaderId: '',
      creatorEmail: userAccount.emailLower,
      emailBindings,
    });

    const resolvedYear: MeetingDoc['targetStudentYear'] =
      audienceType === 'leaders' ? 'all' : targetStudentYear;

    const meetingDoc: Record<string, unknown> = {
      id,
      officeId: effectiveOfficeId,
      officeName: currentOffice.name,
      title: title.trim(),
      description: description.trim(),
      venue: venue.trim(),
      meetingDate,
      meetingTime: meetingTime.trim() || '16:00',
      audienceType,
      targetStudentYear: resolvedYear,
      attendeesLabel: attendeesLabel.trim(),
      agendas,
      expectedRowsCount: Math.max(5, Math.min(250, Number(expectedRowsCount) || 25)),
      status: 'upcoming',
      createdByUid: firebaseUser.uid,
      createdByEmail: userAccount.emailLower,
      createdByName: userAccount.fullName,
      allowedEmails,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    const publicDoc: Record<string, unknown> = {
      id,
      officeId: effectiveOfficeId,
      officeName: currentOffice.name,
      organizerName: userAccount.fullName,
      title: title.trim(),
      description: description.trim(),
      venue: venue.trim(),
      meetingDate,
      meetingTime: meetingTime.trim() || '16:00',
      audienceType,
      targetStudentYear: resolvedYear,
      attendeesLabel: attendeesLabel.trim(),
      agendas,
      status: 'upcoming',
      academicYear: branding.academicYear || '2026/2027',
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'meetings', id), meetingDoc);
      await setDoc(doc(db, 'publicMeetings', id), publicDoc);

      if (alsoCreateDirective) {
        const meetingUrl = buildMeetingQrUrl(id, branding.publicPortalUrl);
        const dirId = `dir_mtg_${Date.now()}`;
        const allAllowed = computeAllowedEmails({
          scope: 'all',
          targetOfficeId: 'all',
          targetLeaderId: '',
          creatorEmail: userAccount.emailLower,
          emailBindings,
        });
        const agendaLines = agendas.map((a, idx) => `${idx + 1}. ${a}`).join('\n');
        await setDoc(doc(db, 'directives', dirId), {
          id: dirId,
          title: `WITO WA KIKAO: ${title.trim()}`,
          summary: `Ofisi: ${currentOffice.name}\nTarehe: ${formatDateDisplay(meetingDate)} · Muda: Saa ${meetingTime}\nMahali: ${venue.trim()}\nWahusika: ${attendeesLabel.trim()}\n\nAgenda:\n${agendaLines}\n\nLink ya Taarifa, Uthibitisho wa Kuhudhuria au Kuomba Ruhusa:\n${meetingUrl}`,
          scope: 'all',
          targetOfficeId: 'all',
          targetLeaderId: '',
          sourceType: 'text_notice',
          attachmentName: '',
          attachmentMime: '',
          attachmentDataUrl: '',
          createdByUid: firebaseUser.uid,
          createdByEmail: userAccount.emailLower,
          createdByName: userAccount.fullName,
          createdByOfficeId: effectiveOfficeId,
          allowedEmails: allAllowed,
          waYear1Shared: false,
          waYear1SharedBy: '',
          waYear1SharedAt: '',
          waYear1Mode: '',
          waYear2Shared: false,
          waYear2SharedBy: '',
          waYear2SharedAt: '',
          waYear2Mode: '',
          waYear3Shared: false,
          waYear3SharedBy: '',
          waYear3SharedAt: '',
          waYear3Mode: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      const meetingUrl = buildMeetingQrUrl(id, branding.publicPortalUrl);
      const qrImg = await generateQrDataUrl(meetingUrl).catch(() => '');
      const alertText = buildLeadersMeetingAlertText({
        title: title.trim(),
        officeName: currentOffice.name,
        meetingDate,
        meetingTime: meetingTime.trim() || '16:00',
        venue: venue.trim(),
        attendeesLabel: attendeesLabel.trim(),
        agendas,
        description: description.trim(),
        meetingUrl,
      });

      setLeadersAlertDispatch({
        heading: 'Kikao Kimeundwa! Tuma Taarifa Kwenye Group la Viongozi',
        subheading:
          'Taarifa fupi ya kikao (tarehe, muda, mahali, agenda na link/QR ya uthibitisho) iko tayari kutumwa kwenye Group la Viongozi Wote.',
        message: alertText,
        qrDataUrl: qrImg || undefined,
        meetingId: id,
      });

      setSelectedMeetingId(id);
      setShowCreateForm(false);
      setTitle('');
      setDescription('');
      setVenue('');
      setStatusMsg(
        'Kikao kimeundwa rasmi pamoja na QR Code ya RSVP/Ruhusa na Fomu za Mahudhurio.',
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi kikao.');
    } finally {
      setSubmitting(false);
    }
  };

  const openLeadersAlertForMeeting = (mtg: MeetingDoc) => {
    const meetingUrl = buildMeetingQrUrl(mtg.id, branding.publicPortalUrl);
    const alertText = buildLeadersMeetingAlertText({
      title: mtg.title,
      officeName: mtg.officeName,
      meetingDate: mtg.meetingDate,
      meetingTime: mtg.meetingTime,
      venue: mtg.venue,
      attendeesLabel: mtg.attendeesLabel,
      agendas: mtg.agendas,
      description: mtg.description,
      meetingUrl,
    });
    setLeadersAlertDispatch({
      heading: `Taarifa ya Kikao · ${mtg.title}`,
      subheading:
        'Tuma taarifa hii fupi yenye maelezo ya msingi ya kikao na QR Code moja kwa moja kwa viongozi.',
      message: alertText,
      qrDataUrl: meetingQrDataUrl || undefined,
      meetingId: mtg.id,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleUpdateMeetingStatus = async (status: MeetingStatus) => {
    if (!selectedMeeting) return;
    try {
      await updateDoc(doc(db, 'meetings', selectedMeeting.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'publicMeetings', selectedMeeting.id), {
        status,
        updatedAt: serverTimestamp(),
      });
      setStatusMsg(`Hali ya kikao imesasishwa.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kubadili hali ya kikao.');
    }
  };

  const handleReviewResponse = async (
    resp: MeetingResponseDoc,
    reviewStatus: MeetingResponseDoc['reviewStatus'],
  ) => {
    if (!selectedMeeting) return;
    try {
      await updateDoc(doc(db, 'meetings', selectedMeeting.id, 'responses', resp.id), {
        reviewStatus,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kusasisha ombi.');
    }
  };

  const handleDeleteMeeting = async (mtg: MeetingDoc) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'meetings', mtg.id));
      await deleteDoc(doc(db, 'publicMeetings', mtg.id)).catch(() => {});
      setStatusMsg('Kikao kimefutwa.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kufuta kikao.');
    }
  };

  const handleSendToAnnouncementStudio = () => {
    if (!selectedMeeting || !onOpenAnnouncementStudio || !meetingQrDataUrl) return;
    const agendaHtml =
      selectedMeeting.agendas.length > 0
        ? `<p><b>Agenda za Kikao:</b></p><ol>${selectedMeeting.agendas
            .map((a) => `<li>${a}</li>`)
            .join('')}</ol>`
        : '';
    const descHtml = selectedMeeting.description
      ? `<p>${selectedMeeting.description.replace(/\n/g, '<br/>')}</p>`
      : '';
    const htmlBody = `<p>Ofisi ya <b>${selectedMeeting.officeName}</b> inapenda kuwajulisha na kuwaita wahusika wote kwenye kikao muhimu kama ifuatavyo:</p>${descHtml}<ul><li><b>Tarehe:</b> ${formatDateDisplay(selectedMeeting.meetingDate)}</li><li><b>Muda:</b> Kuanzia saa ${selectedMeeting.meetingTime}</li><li><b>Mahali:</b> ${selectedMeeting.venue}</li><li><b>Wanaopaswa Kuhudhuria:</b> ${selectedMeeting.attendeesLabel}</li></ul>${agendaHtml}<p><b>ANGALIZO:</b> Scan QR Code iliyo chini kulia mwa tangazo hili ili kupata ajenda kamili, kuthibitisha kuhudhuria kwako, au kuomba ruhusa ya kutofika mapema kabla ya kikao.</p>`;

    onOpenAnnouncementStudio({
      title: `WITO WA KIKAO: ${selectedMeeting.title}`,
      htmlBody,
      customQrDataUrl: meetingQrDataUrl,
      customQrCaption: 'Scan QR: Taarifa & Ruhusa za Kikao',
    });
  };

  const attendingList = useMemo(
    () => responses.filter((r) => r.rsvpStatus === 'attending'),
    [responses],
  );
  const excusedList = useMemo(
    () => responses.filter((r) => r.rsvpStatus === 'excused'),
    [responses],
  );

  const attendancePreviewSpecs = useMemo(() => {
    if (!selectedMeeting || !currentOffice) return [];
    return buildAttendanceTableSpecs({
      meeting: selectedMeeting,
      branding,
      officeHeaderLine: currentOffice.name,
      academicYear: branding.academicYear,
      officeLeaders,
      attendingRsvps: attendingList,
      prefillLeaders,
      prefillConfirmedRsvps: prefillRsvps,
    });
  }, [
    selectedMeeting,
    currentOffice,
    branding,
    officeLeaders,
    attendingList,
    prefillLeaders,
    prefillRsvps,
  ]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Vikao, Agenda, Fomu za Mahudhurio &amp; Live Presentation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Itisha vikao vya ofisi yako, chapisha QR Code ya uthibitisho/ruhusa za wajumbe, pakua fomu za mahudhurio za PDF/Word moja kwa moja, na endesha wasilisho Live.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowCreateForm((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg self-start whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {showCreateForm ? 'Funga Fomu' : 'Itisha Kikao Kipya'}
        </button>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}
      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {leadersAlertDispatch && (
        <LeadersGroupDispatchPanel
          heading={leadersAlertDispatch.heading}
          subheading={leadersAlertDispatch.subheading}
          defaultMessage={leadersAlertDispatch.message}
          targetGroups={
            normalizeGroupUrl(waGroupsConfig?.leadersGroupUrl)
              ? [
                  {
                    id: 'leaders_group',
                    label:
                      waGroupsConfig?.leadersGroupName || 'Group la Viongozi Wote',
                    url: normalizeGroupUrl(waGroupsConfig?.leadersGroupUrl) || '',
                  },
                ]
              : []
          }
          attachmentDataUrl={leadersAlertDispatch.qrDataUrl}
          attachmentName={
            leadersAlertDispatch.meetingId
              ? `QR_Kikao_${leadersAlertDispatch.meetingId}.png`
              : 'QR_Kikao.png'
          }
          attachmentMime={leadersAlertDispatch.qrDataUrl ? 'image/png' : undefined}
          onClose={() => setLeadersAlertDispatch(null)}
          onAfterAction={(msg) => setStatusMsg(msg)}
        />
      )}

      {/* Create Meeting Form */}
      {showCreateForm && (
        <form
          onSubmit={handleCreateMeeting}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Andaa Maelezo ya Kikao Kipya ({currentOffice?.shortName})
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kichwa cha Kikao *
              </label>
              <input
                type="text"
                required
                placeholder="Mfano: Kikao cha Dharura cha Maandalizi ya Mtihani / Bunge"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Mahali Kikao Kitakapofanyika *
              </label>
              <input
                type="text"
                required
                placeholder="Mfano: Ukumbi wa LRA-01 / Ofisi ya Gavana CNMS"
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tarehe ya Kikao *
              </label>
              <input
                type="date"
                required
                value={meetingDate}
                onChange={(e) => setMeetingDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Muda wa Kuanza *
              </label>
              <input
                type="time"
                required
                value={meetingTime}
                onChange={(e) => setMeetingTime(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Aina ya Walengwa (Kwa Fomu ya Mahudhurio) *
              </label>
              <select
                value={audienceType}
                onChange={(e) => handleAudienceChange(e.target.value as MeetingAudienceType)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="leaders">Viongozi Pekee (S/N, Majina, Cheo, Sahihi)</option>
                <option value="students">Wanafunzi Pekee (Programu, Mwaka, Reg No, Sahihi)</option>
                <option value="mixed">Mchanganyiko: Viongozi &amp; Wanafunzi (Sehemu 2)</option>
              </select>
            </div>

            {audienceType !== 'leaders' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Mwaka wa Wanafunzi Wanaohusika
                </label>
                <select
                  value={targetStudentYear}
                  onChange={(e) =>
                    setTargetStudentYear(e.target.value as 'all' | '1' | '2' | '3' | '4')
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="all">Miaka Yote (Weka safu ya Mwaka kwenye Fomu)</option>
                  <option value="1">Mwaka wa 1 Pekee (Ondoa safu ya Mwaka)</option>
                  <option value="2">Mwaka wa 2 Pekee (Ondoa safu ya Mwaka)</option>
                  <option value="3">Mwaka wa 3 Pekee (Ondoa safu ya Mwaka)</option>
                  <option value="4">Mwaka wa 4 Pekee (Ondoa safu ya Mwaka)</option>
                </select>
              </div>
            )}

            <div className={audienceType === 'leaders' ? 'lg:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Wahusika Wanaopaswa Kuhudhuria *
              </label>
              <input
                type="text"
                required
                value={attendeesLabel}
                onChange={(e) => setAttendeesLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Idadi ya Mistari ya Kusaini (Fomu)
              </label>
              <input
                type="number"
                min={5}
                max={200}
                value={expectedRowsCount}
                onChange={(e) => setExpectedRowsCount(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Maelezo ya Kikao
              </label>
              <textarea
                rows={4}
                placeholder="Eleza lengo la kikao, mavazi au nyaraka za kuja nazo..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Agenda za Kikao (Andika agenda 1 kwa kila mstari)
              </label>
              <textarea
                rows={4}
                value={agendasText}
                onChange={(e) => setAgendasText(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-200">
            <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={alsoCreateDirective}
                onChange={(e) => setAlsoCreateDirective(e.target.checked)}
              />
              <span>
                Pia chapisha kiotomatiki kwenye &ldquo;Matangazo &amp; Magroup ya WhatsApp (CRs)&rdquo;
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-60"
            >
              <Plus className="w-4 h-4" />
              {submitting ? 'Inaunda Kikao...' : 'Hifadhi & Tengeneza QR + Fomu'}
            </button>
          </div>
        </form>
      )}

      {/* Meetings List + Active Workspace */}
      {meetings.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <Calendar className="w-8 h-8 text-blue-900 mx-auto" />
          <p className="text-sm font-semibold text-slate-900">
            Hakuna vikao vilivyoitishwa katika ofisi hii bado
          </p>
          <p className="text-xs text-slate-500">
            Bofya &ldquo;Itisha Kikao Kipya&rdquo; kuandaa kikao, QR code ya RSVP/Ruhusa, na Fomu ya Mahudhurio ya PDF/Word.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
          {/* Left: Meetings Selector List */}
          <div className="xl:col-span-4 space-y-2.5">
            {meetings.map((mtg) => {
              const active = mtg.id === selectedMeetingId;
              return (
                <button
                  key={mtg.id}
                  type="button"
                  onClick={() => setSelectedMeetingId(mtg.id)}
                  className={`w-full text-left p-4 rounded-xl border transition-colors space-y-1.5 ${
                    active
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-900 border-slate-200 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className={active ? 'text-blue-100' : 'text-blue-900 font-semibold'}>
                      {mtg.officeName}
                    </span>
                    <span className={`font-mono-tabular ${active ? 'text-blue-100' : 'text-slate-500'}`}>
                      {formatDateDisplay(mtg.meetingDate)}
                    </span>
                  </div>
                  <p className="text-sm font-bold leading-snug">{mtg.title}</p>
                  <p className={`text-xs truncate ${active ? 'text-blue-100' : 'text-slate-600'}`}>
                    {mtg.venue} · Saa {mtg.meetingTime}
                  </p>
                </button>
              );
            })}
          </div>

          {/* Right: Selected Meeting Workspace */}
          {selectedMeeting && (
            <div className="xl:col-span-8 space-y-5">
              {/* Sub-navigation for selected meeting */}
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-blue-900">
                      {selectedMeeting.officeName} · Iliitishwa na {selectedMeeting.createdByName}
                    </p>
                    <h2 className="text-lg font-bold text-slate-900 mt-0.5">
                      {selectedMeeting.title}
                    </h2>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <select
                      value={selectedMeeting.status}
                      onChange={(e) =>
                        void handleUpdateMeetingStatus(e.target.value as MeetingStatus)
                      }
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="upcoming">Kinakuja</option>
                      <option value="live">Kinaendelea (Live)</option>
                      <option value="completed">Kimekamilika</option>
                      <option value="cancelled">Kimeahirishwa</option>
                    </select>
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => setPendingDeleteMeeting(selectedMeeting)}
                        className="p-1.5 text-red-700 border border-slate-200 rounded-lg hover:bg-red-50"
                        title="Futa kikao"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg w-fit">
                  {(
                    [
                      { id: 'details', label: 'Taarifa & QR ya Kikao', icon: QrCode },
                      { id: 'attendance', label: 'Fomu ya Mahudhurio', icon: ClipboardCheck },
                      {
                        id: 'rsvps',
                        label: `Waliojibu & Ruhusa (${responses.length})`,
                        icon: Users,
                      },
                      { id: 'live', label: 'Live Presentation', icon: MonitorPlay },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setWorkspaceTab(t.id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                          workspaceTab === t.id
                            ? 'bg-white text-slate-900 shadow-sm'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {t.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tab 1: Details + Meeting QR Code + Announcement Shortcuts */}
              {workspaceTab === 'details' && (
                <div className="grid grid-cols-1 md:grid-cols-12 gap-5">
                  <div className="md:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                    <div className="grid grid-cols-2 gap-3 text-xs">
                      <div className="border border-slate-200 rounded-lg p-3">
                        <p className="inline-flex items-center gap-1 text-slate-500">
                          <Calendar className="w-3.5 h-3.5 text-blue-900" />
                          Tarehe &amp; Muda
                        </p>
                        <p className="font-bold text-slate-900 mt-1 font-mono-tabular">
                          {formatDateDisplay(selectedMeeting.meetingDate)} · Saa{' '}
                          {selectedMeeting.meetingTime}
                        </p>
                      </div>
                      <div className="border border-slate-200 rounded-lg p-3">
                        <p className="inline-flex items-center gap-1 text-slate-500">
                          <MapPin className="w-3.5 h-3.5 text-blue-900" />
                          Mahali
                        </p>
                        <p className="font-bold text-slate-900 mt-1">{selectedMeeting.venue}</p>
                      </div>
                    </div>

                    <div>
                      <p className="text-xs font-bold text-slate-800">Wahusika:</p>
                      <p className="text-xs text-slate-700 mt-0.5">
                        {selectedMeeting.attendeesLabel}
                      </p>
                    </div>

                    {selectedMeeting.description && (
                      <div>
                        <p className="text-xs font-bold text-slate-800">Maelezo:</p>
                        <p className="text-xs text-slate-700 mt-0.5 whitespace-pre-line leading-relaxed">
                          {selectedMeeting.description}
                        </p>
                      </div>
                    )}

                    <div>
                      <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800">
                        <ListChecks className="w-3.5 h-3.5 text-blue-900" />
                        Agenda za Kikao ({selectedMeeting.agendas.length})
                      </p>
                      <ol className="list-decimal pl-5 mt-1.5 space-y-1 text-xs text-slate-700">
                        {selectedMeeting.agendas.map((ag, idx) => (
                          <li key={idx}>{ag}</li>
                        ))}
                      </ol>
                    </div>

                    <div className="pt-3 border-t border-slate-200 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openLeadersAlertForMeeting(selectedMeeting)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                      >
                        <BellRing className="w-3.5 h-3.5" />
                        Arifu Group la Viongozi (WhatsApp)
                      </button>
                      {onOpenAnnouncementStudio && (
                        <button
                          type="button"
                          onClick={handleSendToAnnouncementStudio}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
                        >
                          <Megaphone className="w-3.5 h-3.5" />
                          Andaa Tangazo Rasmi (Studio + QR Hii)
                        </button>
                      )}
                      {onNavigateDirectives && (
                        <button
                          type="button"
                          onClick={onNavigateDirectives}
                          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
                        >
                          Tuma Kwenye Magroup ya CRs
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Meeting QR Code Card */}
                  <div className="md:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center justify-between space-y-3">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900">
                        QR Code ya Taarifa &amp; Ruhusa za Kikao
                      </h3>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Yeyote akiscan QR hii atapata taarifa zote za kikao, na ataweza kuthibitisha kufika au kuomba ruhusa ya kutofika moja kwa moja kwako.
                      </p>
                    </div>

                    {meetingQrDataUrl && (
                      <img
                        src={meetingQrDataUrl}
                        alt="QR Code ya Kikao"
                        className="w-44 h-44 object-contain border border-slate-200 rounded-lg p-2 bg-white"
                      />
                    )}

                    <div className="w-full space-y-2">
                      <p className="text-[10px] font-mono-tabular text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 break-all">
                        {selectedMeetingUrl}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          copyTextWithFallback(selectedMeetingUrl);
                          setStatusMsg('Link ya QR ya kikao imenakiliwa.');
                        }}
                        className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 border border-slate-300 rounded-lg hover:bg-slate-50"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        Nakili Link ya Kikao
                      </button>
                      {meetingQrDataUrl && (
                        <a
                          href={meetingQrDataUrl}
                          download={`QR_Kikao_${selectedMeeting.meetingDate}_${selectedMeeting.id}.png`}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Pakua Picha ya QR Code
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 2: Auto-Generated Attendance Sheet Preview + PDF/Word Download */}
              {workspaceTab === 'attendance' && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-4">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        Fomu ya Mahudhurio Iliyotengenezwa Kiotomatiki
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {selectedMeeting.audienceType === 'leaders'
                          ? 'Muundo wa Viongozi: S/N, Majina, Cheo, Sahihi.'
                          : selectedMeeting.audienceType === 'students'
                            ? selectedMeeting.targetStudentYear === 'all'
                              ? 'Muundo wa Wanafunzi (Miaka Yote): S/N, Majina, Programu, Mwaka, Reg. No., Sahihi.'
                              : `Muundo wa Wanafunzi wa Mwaka wa ${selectedMeeting.targetStudentYear}: S/N, Majina, Programu, Reg. No., Sahihi.`
                            : 'Muundo wa Mchanganyiko: Sehemu A (Viongozi) na Sehemu B (Wanafunzi / Wajumbe Wengine).'}
                      </p>
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          exportAttendanceSheetPdf({
                            meeting: selectedMeeting,
                            branding,
                            officeHeaderLine: currentOffice?.name || selectedMeeting.officeName,
                            academicYear: branding.academicYear,
                            officeLeaders,
                            attendingRsvps: attendingList,
                            prefillLeaders,
                            prefillConfirmedRsvps: prefillRsvps,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Pakua Fomu ya PDF
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void exportAttendanceSheetDocx({
                            meeting: selectedMeeting,
                            branding,
                            officeHeaderLine: currentOffice?.name || selectedMeeting.officeName,
                            academicYear: branding.academicYear,
                            officeLeaders,
                            attendingRsvps: attendingList,
                            prefillLeaders,
                            prefillConfirmedRsvps: prefillRsvps,
                          })
                        }
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
                      >
                        <FileText className="w-3.5 h-3.5" />
                        Pakua Word (.docx)
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700 bg-slate-50 border border-slate-200 rounded-lg px-4 py-2.5">
                    {selectedMeeting.audienceType !== 'students' && (
                      <label className="flex items-center gap-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={prefillLeaders}
                          onChange={(e) => setPrefillLeaders(e.target.checked)}
                        />
                        <span>Jaza majina ya viongozi wa ofisi hii ({officeLeaders.length})</span>
                      </label>
                    )}
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={prefillRsvps}
                        onChange={(e) => setPrefillRsvps(e.target.checked)}
                      />
                      <span>
                        Jaza waliokwisha thibitisha kuhudhuria kupitia QR ({attendingList.length})
                      </span>
                    </label>
                  </div>

                  <div className="space-y-5">
                    {attendancePreviewSpecs.map((spec, idx) => (
                      <div key={idx} className="space-y-2">
                        {spec.sectionTitle && (
                          <p className="text-xs font-bold text-slate-900">{spec.sectionTitle}</p>
                        )}
                        <div className="overflow-x-auto border border-slate-300 rounded-lg">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead className="bg-slate-100 border-b border-slate-300 text-slate-900">
                              <tr>
                                {spec.columns.map((col, cIdx) => (
                                  <th
                                    key={cIdx}
                                    className={`px-3 py-2 font-bold border-r last:border-r-0 border-slate-300 ${
                                      col.center ? 'text-center' : ''
                                    }`}
                                  >
                                    {col.label}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200">
                              {spec.rows.slice(0, 12).map((rowVals, rIdx) => (
                                <tr key={rIdx}>
                                  {rowVals.map((val, cIdx) => (
                                    <td
                                      key={cIdx}
                                      className={`px-3 py-2 border-r last:border-r-0 border-slate-200 ${
                                        spec.columns[cIdx].center ? 'text-center font-mono-tabular' : ''
                                      }`}
                                    >
                                      {val || ' '}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                        {spec.rows.length > 12 && (
                          <p className="text-[11px] text-slate-500">
                            Inaonyesha mistari 12 ya mwanzo kati ya {spec.rows.length} — pakua PDF au Word kupata fomu kamili.
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Tab 3: RSVPs & Excuse Requests Queue */}
              {workspaceTab === 'rsvps' && (
                <div className="space-y-5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-emerald-900">
                          Waliothibitisha Kuhudhuria
                        </p>
                        <p className="text-2xl font-bold font-mono-tabular text-emerald-950 mt-0.5">
                          {attendingList.length}
                        </p>
                      </div>
                      <UserCheck className="w-7 h-7 text-emerald-700" />
                    </div>
                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-amber-900">
                          Walioomba Ruhusa ya Kutofika
                        </p>
                        <p className="text-2xl font-bold font-mono-tabular text-amber-950 mt-0.5">
                          {excusedList.length}
                        </p>
                      </div>
                      <UserX className="w-7 h-7 text-amber-700" />
                    </div>
                  </div>

                  {responses.length === 0 ? (
                    <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
                      Bado hakuna aliyejibu kupitia QR Code ya kikao hiki.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {responses.map((resp) => (
                        <div
                          key={resp.id}
                          className={`bg-white border rounded-xl p-4 space-y-2.5 ${
                            resp.rsvpStatus === 'excused'
                              ? 'border-amber-200'
                              : 'border-emerald-200'
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-slate-900">
                                  {resp.fullName}
                                </span>
                                <span
                                  className={`text-[11px] font-bold px-2 py-0.5 rounded ${
                                    resp.rsvpStatus === 'excused'
                                      ? 'bg-amber-100 text-amber-900'
                                      : 'bg-emerald-100 text-emerald-900'
                                  }`}
                                >
                                  {resp.rsvpStatus === 'excused'
                                    ? 'OMBI LA RUHUSA'
                                    : 'ATAHUDHURIA'}
                                </span>
                                <span className="text-[11px] text-slate-500">
                                  {resp.attendeeType === 'leader' ? 'Kiongozi' : 'Mwanafunzi'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-700 mt-1">
                                {resp.attendeeType === 'leader'
                                  ? `Cheo: ${resp.leaderTitle}`
                                  : `Programu: ${resp.program} · ${resp.studyYear} · Reg. No: ${resp.regNo}`}
                              </p>
                            </div>

                            <a
                              href={`tel:${resp.phone}`}
                              className="inline-flex items-center gap-1 text-xs font-mono-tabular font-semibold text-blue-900 hover:underline"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              {resp.phone}
                            </a>
                          </div>

                          {resp.reason && (
                            <div className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800">
                              <span className="font-semibold">
                                {resp.rsvpStatus === 'excused' ? 'Sababu: ' : 'Maelezo: '}
                              </span>
                              {resp.reason}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-[11px] text-slate-500">
                              Hali ya Ukaguzi:{' '}
                              <span className="font-semibold text-slate-800">
                                {resp.reviewStatus === 'approved'
                                  ? 'Ruhusa Imeidhinishwa'
                                  : resp.reviewStatus === 'declined'
                                    ? 'Haijaidhinishwa'
                                    : resp.reviewStatus === 'noted'
                                      ? 'Imepokelewa'
                                      : 'Inasubiri Mapitio'}
                              </span>
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {resp.rsvpStatus === 'excused' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleReviewResponse(resp, 'approved')}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md hover:bg-emerald-100"
                                  >
                                    Idhinisha Ruhusa
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleReviewResponse(resp, 'declined')}
                                    className="px-2.5 py-1 text-[11px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100"
                                  >
                                    Kataa
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => void handleReviewResponse(resp, 'noted')}
                                  className="px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
                                >
                                  Thibitisha Imepokelewa
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: Live Agenda & Wireless Mobile Projector */}
              {workspaceTab === 'live' && <LivePresentationStudio meeting={selectedMeeting} />}
            </div>
          )}
        </div>
      )}

      <AdminPasswordModal
        open={pendingDeleteMeeting !== null}
        mode="confirm_delete"
        title="Thibitisha Kufuta Kikao"
        description="Kikao hiki na maelezo yake ya umma vitafutwa. Weka nywila ya Admin kuendelea."
        itemCountLabel={pendingDeleteMeeting?.title}
        onClose={() => setPendingDeleteMeeting(null)}
        onVerified={async () => {
          if (pendingDeleteMeeting) {
            await handleDeleteMeeting(pendingDeleteMeeting);
          }
        }}
      />
    </div>
  );
};
