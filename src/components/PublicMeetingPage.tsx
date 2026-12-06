import React, { useEffect, useState } from 'react';
import {
  Calendar,
  CheckCircle2,
  Clock,
  ListChecks,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { PublicMeetingDoc } from '../types/udoso';

interface PublicMeetingPageProps {
  meetingId: string;
  onOpenPortalLogin: () => void;
}

function formatDateSw(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const PublicMeetingPage: React.FC<PublicMeetingPageProps> = ({
  meetingId,
  onOpenPortalLogin,
}) => {
  const [meeting, setMeeting] = useState<PublicMeetingDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  const [rsvpStatus, setRsvpStatus] = useState<'attending' | 'excused'>('attending');
  const [attendeeType, setAttendeeType] = useState<'leader' | 'student'>('student');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [leaderTitle, setLeaderTitle] = useState('');
  const [program, setProgram] = useState('');
  const [studyYear, setStudyYear] = useState('Mwaka wa 1');
  const [regNo, setRegNo] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    fullName: string;
    rsvpStatus: 'attending' | 'excused';
    attendeeType: 'leader' | 'student';
    submittedAt: string;
  } | null>(() => {
    try {
      const saved = localStorage.getItem(`udoso_meeting_rsvp_${meetingId}`);
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!meetingId) {
      setNotFound(true);
      setLoading(false);
      return;
    }
    const unsub = onSnapshot(
      doc(db, 'publicMeetings', meetingId),
      (snap) => {
        if (!snap.exists()) {
          setMeeting(null);
          setNotFound(true);
          setLoading(false);
          return;
        }
        const data = snap.data() as PublicMeetingDoc;
        setMeeting(data);
        setNotFound(false);
        setLoading(false);
        if (data.audienceType === 'leaders') {
          setAttendeeType('leader');
        } else if (data.audienceType === 'students') {
          setAttendeeType('student');
        }
        if (data.targetStudentYear !== 'all') {
          setStudyYear(`Mwaka wa ${data.targetStudentYear}`);
        }
      },
      () => {
        setNotFound(true);
        setLoading(false);
      },
    );
    return () => unsub();
  }, [meetingId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!meeting) return;
    setErrorMsg(null);

    if (fullName.trim().length < 2) {
      setErrorMsg('Tafadhali jaza majina yako kamili.');
      return;
    }
    if (phone.trim().length < 6) {
      setErrorMsg('Tafadhali weka namba yako ya simu inayopatikana kwa mawasiliano.');
      return;
    }
    if (attendeeType === 'leader' && leaderTitle.trim().length < 2) {
      setErrorMsg('Tafadhali taja cheo chako cha uongozi.');
      return;
    }
    if (attendeeType === 'student') {
      if (program.trim().length < 2) {
        setErrorMsg('Tafadhali jaza programu unayosoma (mfano: BSc in Mathematics).');
        return;
      }
      if (regNo.trim().length < 3) {
        setErrorMsg('Tafadhali jaza Registration Number (Reg. No.) yako sahihi.');
        return;
      }
    }
    if (rsvpStatus === 'excused' && reason.trim().length < 3) {
      setErrorMsg('Tafadhali eleza sababu fupi ya kuomba ruhusa ya kutohudhuria.');
      return;
    }

    setSubmitting(true);
    const responseId = `resp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'meetings', meeting.id, 'responses', responseId), {
        id: responseId,
        meetingId: meeting.id,
        officeId: meeting.officeId,
        rsvpStatus,
        attendeeType,
        fullName: fullName.trim(),
        phone: phone.trim(),
        leaderTitle: attendeeType === 'leader' ? leaderTitle.trim() : '',
        program: attendeeType === 'student' ? program.trim() : '',
        studyYear: attendeeType === 'student' ? studyYear.trim() : '',
        regNo: attendeeType === 'student' ? regNo.trim().toUpperCase() : '',
        reason: reason.trim(),
        reviewStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const receipt = {
        fullName: fullName.trim(),
        rsvpStatus,
        attendeeType,
        submittedAt: new Date().toLocaleString(),
      };
      try {
        localStorage.setItem(`udoso_meeting_rsvp_${meeting.id}`, JSON.stringify(receipt));
      } catch {
        // ignore storage limits
      }
      setSubmittedReceipt(receipt);
    } catch (err) {
      console.error('Failed submitting meeting RSVP:', err);
      setErrorMsg('Imeshindwa kutuma taarifa yako. Hakikisha intaneti iko sawa na jaribu tena.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="bg-white border border-slate-200 rounded-xl px-8 py-6 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">Inapakia Taarifa za Kikao...</p>
          <p className="text-xs text-slate-500">UDOSO-CNMS · Chuo Kikuu cha Dodoma</p>
        </div>
      </div>
    );
  }

  if (notFound || !meeting) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-slate-200 rounded-xl p-6 text-center space-y-4">
          <p className="text-base font-bold text-slate-900">Kikao Hakijapatikana</p>
          <p className="text-xs text-slate-600 leading-relaxed">
            Link au QR code hii inaweza kuwa imebadilishwa au kikao kimefutwa.
          </p>
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
          >
            Fungua Portal ya Uongozi
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-6 px-3 sm:px-6">
      <div className="max-w-3xl mx-auto space-y-5">
        {/* Official Header */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
          <div className="text-center space-y-1 border-b border-slate-200 pb-4">
            <p className="text-xs font-bold uppercase tracking-wider text-blue-900">
              Chuo Kikuu cha Dodoma · Ndaki ya CNMS
            </p>
            <p className="text-sm font-bold text-slate-900 uppercase">
              Serikali ya Wanafunzi (UDOSO) — {meeting.officeName}
            </p>
            <p className="text-[11px] text-slate-500">
              Mwaka wa Masomo {meeting.academicYear} · Imeitishwa na {meeting.organizerName}
            </p>
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wide text-blue-900">
                Taarifa Rasmi ya Kikao
              </span>
              {meeting.status === 'cancelled' && (
                <span className="text-xs font-bold text-red-700 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded">
                  Kikao Kimeahirishwa / Kimefutwa
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900">{meeting.title}</h1>
            {meeting.description && (
              <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                {meeting.description}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Calendar className="w-3.5 h-3.5 text-blue-900" />
                Tarehe
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 font-mono-tabular">
                {formatDateSw(meeting.meetingDate)}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <Clock className="w-3.5 h-3.5 text-blue-900" />
                Muda
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1 font-mono-tabular">
                Saa {meeting.meetingTime}
              </p>
            </div>
            <div className="border border-slate-200 rounded-lg p-3 bg-slate-50/70">
              <p className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500">
                <MapPin className="w-3.5 h-3.5 text-blue-900" />
                Mahali
              </p>
              <p className="text-sm font-bold text-slate-900 mt-1">{meeting.venue}</p>
            </div>
          </div>

          <div className="border border-slate-200 rounded-lg p-3.5 bg-blue-50/50">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-950">
              <Users className="w-3.5 h-3.5 text-blue-900" />
              Wanaopaswa Kuhudhuria (Walengwa)
            </p>
            <p className="text-xs text-slate-800 mt-1">{meeting.attendeesLabel}</p>
          </div>

          {meeting.agendas.length > 0 && (
            <div className="border border-slate-200 rounded-lg p-4 space-y-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
                <ListChecks className="w-4 h-4 text-blue-900" />
                Agenda za Kikao ({meeting.agendas.length})
              </p>
              <ol className="list-decimal pl-5 space-y-1.5 text-sm text-slate-800">
                {meeting.agendas.map((ag, idx) => (
                  <li key={idx}>{ag}</li>
                ))}
              </ol>
            </div>
          )}
        </div>

        {/* RSVP & Excuse Request Form */}
        {submittedReceipt ? (
          <div className="bg-white border border-emerald-200 rounded-xl p-6 space-y-3">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-bold text-emerald-950">
                  Taarifa Yako Imepokelewa na Ofisi ya {meeting.officeName}
                </h2>
                <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                  Asante <span className="font-semibold">{submittedReceipt.fullName}</span>. Uthibitisho wako wa{' '}
                  <span className="font-semibold">
                    {submittedReceipt.rsvpStatus === 'attending'
                      ? 'Kuhudhuria Kikao'
                      : 'Kuomba Ruhusa ya Kutofika'}
                  </span>{' '}
                  umetumwa moja kwa moja kwenye akaunti ya aliyeitisha kikao kwa ufuatiliaji.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSubmittedReceipt(null)}
              className="px-3.5 py-1.5 text-xs font-semibold text-blue-900 border border-blue-200 rounded-lg hover:bg-blue-50"
            >
              Tuma Taarifa Nyingine / Badilisha
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Thibitisha Kuhudhuria au Omba Ruhusa ya Kutofika
              </h2>
              <p className="text-xs text-slate-600 mt-1">
                Taarifa zako zitatumwa moja kwa moja kwa aliyeitisha kikao ({meeting.officeName}) kwa ajili ya maandalizi na mawasiliano zaidi.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setRsvpStatus('attending')}
                className={`p-3.5 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                  rsvpStatus === 'attending'
                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <UserCheck className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold">Nitahudhuria Kikao</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Thibitisha uwepo wako mapema.
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => setRsvpStatus('excused')}
                className={`p-3.5 rounded-xl border text-left transition-colors flex items-start gap-3 ${
                  rsvpStatus === 'excused'
                    ? 'bg-amber-50 border-amber-400 text-amber-950'
                    : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                <UserX className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
                <div>
                  <p className="text-xs font-bold">Naomba Ruhusa ya Kutofika</p>
                  <p className="text-[11px] text-slate-600 mt-0.5">
                    Tuma udhuru wako na mawasiliano rasmi.
                  </p>
                </div>
              </button>
            </div>

            {meeting.audienceType === 'mixed' && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  Wewe ni nani katika kikao hiki?
                </label>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setAttendeeType('leader')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                      attendeeType === 'leader'
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Kiongozi (UDOSO / CR)
                  </button>
                  <button
                    type="button"
                    onClick={() => setAttendeeType('student')}
                    className={`px-3.5 py-2 text-xs font-semibold rounded-lg border ${
                      attendeeType === 'student'
                        ? 'bg-blue-900 text-white border-blue-900'
                        : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    Mwanafunzi
                  </button>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Majina Kamili *
                </label>
                <input
                  type="text"
                  required
                  placeholder="Mfano: Juma Hassan Mwinyi"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <Phone className="w-3 h-3" />
                    Namba ya Simu Inayopatikana *
                  </span>
                </label>
                <input
                  type="tel"
                  required
                  placeholder="07... au 06..."
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
                />
              </div>

              {attendeeType === 'leader' ? (
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cheo Chako cha Uongozi *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Mfano: Waziri wa Elimu / CR BSc Chemistry Mwaka wa 2"
                    value={leaderTitle}
                    onChange={(e) => setLeaderTitle(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Programu Unayosoma *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Mfano: BSc in Mathematics / Physics"
                      value={program}
                      onChange={(e) => setProgram(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mwaka wa Masomo *
                    </label>
                    <select
                      value={studyYear}
                      onChange={(e) => setStudyYear(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="Mwaka wa 1">Mwaka wa 1</option>
                      <option value="Mwaka wa 2">Mwaka wa 2</option>
                      <option value="Mwaka wa 3">Mwaka wa 3</option>
                      <option value="Mwaka wa 4">Mwaka wa 4</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Registration Number (Reg. No.) *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Mfano: T/UDOM/2025/01234"
                      value={regNo}
                      onChange={(e) => setRegNo(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono-tabular uppercase border border-slate-300 rounded-lg"
                    />
                  </div>
                </>
              )}

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {rsvpStatus === 'excused'
                    ? 'Sababu ya Kuomba Ruhusa ya Kutofika *'
                    : 'Maelezo ya Ziada / Swali (Hiari)'}
                </label>
                <textarea
                  rows={3}
                  required={rsvpStatus === 'excused'}
                  placeholder={
                    rsvpStatus === 'excused'
                      ? 'Eleza sababu kamili itakayomsaidia mratibu wa kikao kufahamu...'
                      : 'Andika swali au maoni yako kama unayo...'
                  }
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            {errorMsg && (
              <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
                {errorMsg}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200">
              <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-700" />
                Taarifa zinahifadhiwa kwa siri na ofisi iliyoitisha kikao.
              </span>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-60"
              >
                <Send className="w-3.5 h-3.5" />
                {submitting
                  ? 'Inatuma...'
                  : rsvpStatus === 'excused'
                    ? 'Tuma Ombi la Ruhusa'
                    : 'Thibitisha Kuhudhuria'}
              </button>
            </div>
          </form>
        )}

        <div className="text-center pb-4">
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="text-xs font-medium text-slate-500 hover:text-blue-900 underline"
          >
            Je, wewe ni Kiongozi wa UDOSO-CNMS? Ingia Portal Kuu
          </button>
        </div>
      </div>
    </div>
  );
};
