import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  DoorClosed,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  ShieldAlert,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { DEFAULT_HEADER_BAR_COLORS } from '../data/cnmsConstants';
import { db } from '../lib/firebase';
import {
  buildDoorContactGreeting,
  buildSmsUrl,
  buildTelUrl,
  buildWhatsAppDirectUrl,
  formatPhoneDisplay,
} from '../lib/phoneUtils';
import type { LeaderDoorPlaqueDoc } from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

interface PublicLeaderContactPageProps {
  leaderId: string;
  onOpenPortalLogin: () => void;
}

export const PublicLeaderContactPage: React.FC<PublicLeaderContactPageProps> = ({
  leaderId,
  onOpenPortalLogin,
}) => {
  const [plaque, setPlaque] = useState<LeaderDoorPlaqueDoc | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    void getDoc(doc(db, 'publicLeaderPlaques', leaderId))
      .then((snap) => {
        if (cancelled) return;
        if (!snap.exists()) {
          setNotFound(true);
          setPlaque(null);
        } else {
          setPlaque(snap.data() as LeaderDoorPlaqueDoc);
        }
      })
      .catch(() => {
        if (!cancelled) setNotFound(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [leaderId]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center max-w-sm w-full space-y-2 shadow-sm">
          <p className="text-sm font-bold text-slate-900">Inapakia Mawasiliano ya Kiongozi...</p>
          <p className="text-xs text-slate-500">Tafadhali subiri sekunde chache.</p>
        </div>
      </div>
    );
  }

  if (notFound || !plaque) {
    return (
      <div className="min-h-screen bg-[#F3F6FB] flex items-center justify-center p-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-6 text-center max-w-sm w-full space-y-3 shadow-sm">
          <AlertCircle className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-base font-bold text-slate-900">
            Bango Halijapatikana
          </h1>
          <p className="text-xs text-slate-600 leading-relaxed">
            Kiongozi huyu bado hajahifadhi bango lake la chumba kwenye mfumo wa UDOSO-CNMS au kiungo hiki si sahihi.
          </p>
          <button
            type="button"
            onClick={onOpenPortalLogin}
            className="w-full px-4 py-2.5 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 rounded-xl"
          >
            Fungua Mfumo wa UDOSO-CNMS
          </button>
        </div>
      </div>
    );
  }

  const greeting = buildDoorContactGreeting();
  const waUrl = buildWhatsAppDirectUrl(plaque.phone, greeting);
  const telUrl = buildTelUrl(plaque.phone);
  const smsUrl = buildSmsUrl(plaque.phone, greeting);
  const displayPhone = formatPhoneDisplay(plaque.phone);

  const handleCopyPhone = () => {
    void navigator.clipboard.writeText(displayPhone || plaque.phone).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="min-h-screen bg-[#EDF2F9] py-6 px-4 flex items-center justify-center">
      <div className="max-w-md w-full bg-white rounded-3xl overflow-hidden shadow-xl border border-slate-200/90">
        {/* Top Institutional Header */}
        <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] px-5 pt-5 pb-6 text-white text-center space-y-3">
          <div className="flex items-center justify-center gap-4">
            <div className="bg-white rounded-full p-1 shadow">
              <UdomEmblem alt="UDOM" size={40} />
            </div>
            <div className="text-center leading-tight">
              <p className="text-[11px] font-bold tracking-wider text-amber-300 uppercase">
                Chuo Kikuu cha Dodoma
              </p>
              <p className="text-sm font-display font-bold tracking-tight">
                UDOSO — CNMS
              </p>
              <p className="text-[10px] text-blue-100">{plaque.academicYear}</p>
            </div>
            <div className="bg-white rounded-full p-1 shadow">
              <UdosoEmblem alt="UDOSO" size={40} />
            </div>
          </div>

          <OfficialHeaderBar
            colors={[...DEFAULT_HEADER_BAR_COLORS]}
            heightPx={3}
            widthPct={100}
          />

          <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400 text-slate-950 text-[11px] font-bold tracking-wide uppercase">
            <DoorClosed className="w-3.5 h-3.5" />
            Block {plaque.blockNumber} · Chumba {plaque.roomNumber}
          </p>
        </div>

        <div className="p-5 space-y-4">
          {/* Leader Identity */}
          <div className="flex flex-col items-center text-center space-y-2 -mt-2">
            {plaque.showPhoto && plaque.photoDataUrl ? (
              <img
                src={plaque.photoDataUrl}
                alt={plaque.fullName}
                className="w-24 h-24 rounded-full object-cover border-4 border-white shadow-lg bg-slate-100"
              />
            ) : (
              <div className="w-20 h-20 rounded-full bg-[#0B1F3A] text-amber-300 font-display font-bold text-2xl flex items-center justify-center border-4 border-white shadow-lg">
                {plaque.fullName
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((p) => p[0])
                  .join('')
                  .toUpperCase()}
              </div>
            )}
            <div>
              <h1 className="text-lg font-display font-bold text-slate-900">
                {plaque.fullName}
              </h1>
              <p className="text-xs font-bold text-blue-800">{plaque.title}</p>
              <p className="text-[11px] text-slate-500 mt-0.5">{plaque.officeName}</p>
            </div>
          </div>

          {/* Door Permission Notice */}
          <div className="bg-amber-50 border border-amber-300 rounded-2xl p-3.5 flex items-start gap-2.5 text-left">
            <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="text-xs font-bold text-amber-950 uppercase tracking-wide">
                {plaque.warningHeadline}
              </p>
              <p className="text-[11px] text-amber-900 leading-relaxed">
                {plaque.warningInstruction}
              </p>
            </div>
          </div>

          {/* Direct Phone Number Row */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                Namba ya Simu
              </p>
              <p className="text-sm font-bold font-mono-tabular text-slate-900">
                {displayPhone || plaque.phone}
              </p>
            </div>
            <button
              type="button"
              onClick={handleCopyPhone}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" />
                  Imenakiliwa
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Nakili
                </>
              )}
            </button>
          </div>

          {/* 3 Instant Contact Action Buttons */}
          <div className="space-y-2.5 pt-1">
            {waUrl && (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full inline-flex items-center justify-center gap-2.5 px-4 py-3.5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-sm transition-colors"
              >
                <MessageCircle className="w-5 h-5" />
                Mtafute WhatsApp Moja kwa Moja
              </a>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              {telUrl && (
                <a
                  href={telUrl}
                  className="inline-flex items-center justify-center gap-2 px-3 py-3 rounded-2xl bg-[#0B1F3A] hover:bg-blue-950 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <PhoneCall className="w-4 h-4 text-amber-300" />
                  Piga Simu
                </a>
              )}
              {smsUrl && (
                <a
                  href={smsUrl}
                  className="inline-flex items-center justify-center gap-2 px-3 py-3 rounded-2xl bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold shadow-sm transition-colors"
                >
                  <MessageSquare className="w-4 h-4" />
                  Tuma SMS
                </a>
              )}
            </div>
          </div>

          <div className="pt-2 border-t border-slate-100 text-center">
            <p className="text-[11px] font-semibold text-slate-500">
              UDOSO-CNMS · Chuo Kikuu cha Dodoma
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
