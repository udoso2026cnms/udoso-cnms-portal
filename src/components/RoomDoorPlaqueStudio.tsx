import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  DoorClosed,
  Download,
  Eye,
  FileDown,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Save,
  ShieldAlert,
  Upload,
  User,
  X,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { DEFAULT_HEADER_BAR_COLORS, INITIAL_LEADERS } from '../data/cnmsConstants';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { captureElementToPng, compressImageToDataUrl } from '../lib/imageUtils';
import {
  DEFAULT_CONTACT_GREETING,
  buildOfflineVCardText,
  buildQrSmsUrl,
  buildSmsUrl,
  buildTelUrl,
  buildWhatsAppDirectUrl,
  extractPrimaryPhone,
  formatPhoneDisplay,
} from '../lib/phoneUtils';
import { buildFeedbackQrUrl, buildLeaderPlaqueQrUrl } from '../lib/portalUrl';
import { generateQrDataUrl } from '../lib/qrContacts';
import type {
  LeaderDoorPlaqueDoc,
  LeaderDoorPlaqueGender,
  LeaderDoorPlaqueQrMode,
  LeaderDoorPlaqueThemeId,
} from '../types/udoso';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';
import { PublicFeedbackPage } from './PublicFeedbackPage';
import { ResponsiveCanvasWrapper } from './ResponsiveCanvasWrapper';

const PLAQUE_WIDTH = 794;
const PLAQUE_HEIGHT = 1123;

const DEFAULT_BADGE = 'CHUMBA CHA KIONGOZI · UDOSO-CNMS';
const DEFAULT_HEADLINE = 'HAIRUHUSIWI KUINGIA BILA RUHUSA';
const DEFAULT_INSTRUCTION =
  'Tafadhali bisha hodi na subiri ruhusa kabla ya kuingia. Kwa mawasiliano ya haraka, changanua (scan) QR Code hapa chini ili kupiga simu, kutuma SMS au WhatsApp moja kwa moja.';

const FEMALE_BLOCKS: Array<'10' | '11'> = ['10', '11'];
const MALE_BLOCKS: Array<'12' | '13' | '14'> = ['12', '13', '14'];

function inferDefaultGender(leaderId: string): LeaderDoorPlaqueGender {
  const femaleIds = new Set(['judemarry_methodius', 'neema_katoto', 'isabela_kalalika', 'muzna_shomary']);
  return femaleIds.has(leaderId) ? 'female' : 'male';
}

interface ThemeStyle {
  label: string;
  outerBg: string;
  frameBorder: string;
  headerBg: string;
  headerText: string;
  subText: string;
  accentPillBg: string;
  accentPillText: string;
  roomPlateBg: string;
  roomPlateText: string;
  roomPlateBorder: string;
  warningBg: string;
  warningBorder: string;
  warningTitle: string;
  warningText: string;
  footerBg: string;
  footerText: string;
}

const PLAQUE_THEMES: Record<LeaderDoorPlaqueThemeId, ThemeStyle> = {
  royal_navy: {
    label: 'Royal Navy & Gold',
    outerBg: '#FFFFFF',
    frameBorder: '#0B1F3A',
    headerBg: 'linear-gradient(135deg, #0B1F3A 0%, #163A6B 100%)',
    headerText: '#FFFFFF',
    subText: '#FCD34D',
    accentPillBg: '#F59E0B',
    accentPillText: '#0F172A',
    roomPlateBg: '#0B1F3A',
    roomPlateText: '#FFFFFF',
    roomPlateBorder: '#F59E0B',
    warningBg: '#FEF3C7',
    warningBorder: '#D97706',
    warningTitle: '#92400E',
    warningText: '#78350F',
    footerBg: '#F1F5F9',
    footerText: '#0F172A',
  },
  emerald_gold: {
    label: 'Emerald Executive',
    outerBg: '#FFFFFF',
    frameBorder: '#064E3B',
    headerBg: 'linear-gradient(135deg, #064E3B 0%, #047857 100%)',
    headerText: '#FFFFFF',
    subText: '#FDE68A',
    accentPillBg: '#FBBF24',
    accentPillText: '#064E3B',
    roomPlateBg: '#064E3B',
    roomPlateText: '#FFFFFF',
    roomPlateBorder: '#FBBF24',
    warningBg: '#FEF2F2',
    warningBorder: '#DC2626',
    warningTitle: '#991B1B',
    warningText: '#7F1D1D',
    footerBg: '#ECFDF5',
    footerText: '#064E3B',
  },
  classic_white: {
    label: 'Classic Formal White',
    outerBg: '#FFFFFF',
    frameBorder: '#1E3A8A',
    headerBg: 'linear-gradient(180deg, #F8FAFC 0%, #EFF6FF 100%)',
    headerText: '#0B1F3A',
    subText: '#1D4ED8',
    accentPillBg: '#1E3A8A',
    accentPillText: '#FFFFFF',
    roomPlateBg: '#FFFFFF',
    roomPlateText: '#0B1F3A',
    roomPlateBorder: '#1E3A8A',
    warningBg: '#FFFBEB',
    warningBorder: '#B45309',
    warningTitle: '#92400E',
    warningText: '#78350F',
    footerBg: '#F8FAFC',
    footerText: '#0F172A',
  },
};

export const RoomDoorPlaqueStudio: React.FC = () => {
  const {
    firebaseUser,
    userAccount,
    branding,
    leaders,
    leaderSignatures,
    isAdmin,
  } = useAuth();

  const [selectedLeaderId, setSelectedLeaderId] = useState<string>(
    userAccount?.leaderId || 'michael_jibulika',
  );
  const targetLeader = useMemo(
    () =>
      leaders.find((l) => l.id === selectedLeaderId) ||
      leaders.find((l) => l.id === userAccount?.leaderId) ||
      leaders[0],
    [leaders, selectedLeaderId, userAccount?.leaderId],
  );

  const [gender, setGender] = useState<LeaderDoorPlaqueGender>(() =>
    inferDefaultGender(userAccount?.leaderId || 'michael_jibulika'),
  );
  const [blockNumber, setBlockNumber] = useState<'10' | '11' | '12' | '13' | '14'>(() =>
    inferDefaultGender(userAccount?.leaderId || 'michael_jibulika') === 'female' ? '10' : '12',
  );
  const [roomNumber, setRoomNumber] = useState<string>('204');
  const [phone, setPhone] = useState<string>('');
  const [showPhoto, setShowPhoto] = useState<boolean>(true);
  const [photoDataUrl, setPhotoDataUrl] = useState<string>('');
  const [themeId, setThemeId] = useState<LeaderDoorPlaqueThemeId>('royal_navy');
  const [qrMode, setQrMode] = useState<LeaderDoorPlaqueQrMode>('direct_three_qr');
  const [qrMessageMode, setQrMessageMode] = useState<'greeting' | 'empty' | 'custom'>('greeting');
  const [customQrMessage, setCustomQrMessage] = useState<string>('');
  const [badgeText, setBadgeText] = useState<string>(DEFAULT_BADGE);
  const [warningHeadline, setWarningHeadline] = useState<string>(DEFAULT_HEADLINE);
  const [warningInstruction, setWarningInstruction] = useState<string>(DEFAULT_INSTRUCTION);

  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [directWaQrUrl, setDirectWaQrUrl] = useState<string>('');
  const [directCallQrUrl, setDirectCallQrUrl] = useState<string>('');
  const [directSmsQrUrl, setDirectSmsQrUrl] = useState<string>('');
  const [includeFeedbackQr, setIncludeFeedbackQr] = useState<boolean>(true);
  const [feedbackQrDataUrl, setFeedbackQrDataUrl] = useState<string>('');
  const [showFeedbackPreviewModal, setShowFeedbackPreviewModal] = useState<boolean>(false);
  const [loadingSaved, setLoadingSaved] = useState<boolean>(false);
  const [saving, setSaving] = useState<boolean>(false);
  const [downloadingPng, setDownloadingPng] = useState<boolean>(false);
  const [downloadingPdf, setDownloadingPdf] = useState<boolean>(false);
  const [showQrPreviewModal, setShowQrPreviewModal] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const plaqueRef = useRef<HTMLDivElement | null>(null);

  const allowedBlocks = gender === 'female' ? FEMALE_BLOCKS : MALE_BLOCKS;
  const activeTheme = PLAQUE_THEMES[themeId];

  // Keep selectedLeaderId locked to self for non-admin
  useEffect(() => {
    if (!isAdmin && userAccount?.leaderId && selectedLeaderId !== userAccount.leaderId) {
      setSelectedLeaderId(userAccount.leaderId);
    }
  }, [isAdmin, userAccount?.leaderId, selectedLeaderId]);

  // Load saved plaque for targetLeader from Firestore (or seed smart defaults)
  useEffect(() => {
    if (!targetLeader) return;
    let cancelled = false;
    setLoadingSaved(true);
    setFeedback(null);
    setErrorMsg(null);

    void getDoc(doc(db, 'publicLeaderPlaques', targetLeader.id))
      .then((snap) => {
        if (cancelled) return;
        if (snap.exists()) {
          const data = snap.data() as LeaderDoorPlaqueDoc;
          setGender(data.gender);
          setBlockNumber(data.blockNumber);
          setRoomNumber(data.roomNumber);
          setPhone(data.phone);
          setShowPhoto(data.showPhoto);
          setPhotoDataUrl(
            data.photoDataUrl || leaderSignatures[targetLeader.id]?.photoDataUrl || '',
          );
          setThemeId(data.themeId);
          setQrMode(data.qrMode);
          setBadgeText(data.badgeText || DEFAULT_BADGE);
          setWarningHeadline(data.warningHeadline || DEFAULT_HEADLINE);
          setWarningInstruction(data.warningInstruction || DEFAULT_INSTRUCTION);
        } else {
          const defaultGender = inferDefaultGender(targetLeader.id);
          const seedLeader = INITIAL_LEADERS.find((l) => l.id === targetLeader.id);
          setGender(defaultGender);
          setBlockNumber(defaultGender === 'female' ? '10' : '12');
          setRoomNumber('');
          setPhone(extractPrimaryPhone(seedLeader?.defaultPhone || ''));
          const existingPhoto = leaderSignatures[targetLeader.id]?.photoDataUrl || '';
          setShowPhoto(Boolean(existingPhoto));
          setPhotoDataUrl(existingPhoto);
          setThemeId('royal_navy');
          setQrMode('direct_three_qr');
          setBadgeText(DEFAULT_BADGE);
          setWarningHeadline(DEFAULT_HEADLINE);
          setWarningInstruction(DEFAULT_INSTRUCTION);
        }
      })
      .catch((err) => {
        console.error('Failed to load door plaque:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingSaved(false);
      });

    return () => {
      cancelled = true;
    };
  }, [targetLeader, leaderSignatures]);

  // Restore saved QR starter message preference per leader (browser-local)
  useEffect(() => {
    if (!targetLeader) return;
    try {
      const raw = window.localStorage.getItem(`udoso_qr_msg_${targetLeader.id}`);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          mode?: 'greeting' | 'empty' | 'custom';
          text?: string;
        };
        if (parsed.mode === 'greeting' || parsed.mode === 'empty' || parsed.mode === 'custom') {
          setQrMessageMode(parsed.mode);
        } else {
          setQrMessageMode('greeting');
        }
        setCustomQrMessage(typeof parsed.text === 'string' ? parsed.text : '');
      } else {
        setQrMessageMode('greeting');
        setCustomQrMessage('');
      }
    } catch {
      setQrMessageMode('greeting');
      setCustomQrMessage('');
    }
  }, [targetLeader]);

  useEffect(() => {
    if (!targetLeader) return;
    try {
      window.localStorage.setItem(
        `udoso_qr_msg_${targetLeader.id}`,
        JSON.stringify({ mode: qrMessageMode, text: customQrMessage }),
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [targetLeader, qrMessageMode, customQrMessage]);

  const effectiveQrMessage = useMemo(() => {
    if (qrMessageMode === 'empty') return '';
    if (qrMessageMode === 'custom') return customQrMessage.trim();
    return DEFAULT_CONTACT_GREETING;
  }, [qrMessageMode, customQrMessage]);

  // Enforce strict block range when gender changes
  const handleGenderChange = (nextGender: LeaderDoorPlaqueGender) => {
    setGender(nextGender);
    if (nextGender === 'female' && !FEMALE_BLOCKS.includes(blockNumber as '10' | '11')) {
      setBlockNumber('10');
    } else if (
      nextGender === 'male' &&
      !MALE_BLOCKS.includes(blockNumber as '12' | '13' | '14')
    ) {
      setBlockNumber('12');
    }
  };

  const liveQrUrl = useMemo(
    () =>
      targetLeader
        ? buildLeaderPlaqueQrUrl(targetLeader.id, branding.publicPortalUrl)
        : '',
    [targetLeader, branding.publicPortalUrl],
  );

  const feedbackQrLink = useMemo(
    () =>
      targetLeader
        ? buildFeedbackQrUrl(targetLeader.officeId, branding.publicPortalUrl)
        : buildFeedbackQrUrl('general_udoso', branding.publicPortalUrl),
    [targetLeader, branding.publicPortalUrl],
  );

  useEffect(() => {
    let cancelled = false;
    void generateQrDataUrl(feedbackQrLink).then((url) => {
      if (!cancelled) setFeedbackQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [feedbackQrLink]);

  // Generate direct zero-portal QR codes (WhatsApp, Call, SMS) plus single selected mode
  useEffect(() => {
    if (!targetLeader) return;
    let cancelled = false;
    const effectivePhone = phone.trim() || '+255700000000';

    const waPayload = buildWhatsAppDirectUrl(effectivePhone, effectiveQrMessage);
    const callPayload = buildTelUrl(effectivePhone);
    const smsPayload = buildQrSmsUrl(effectivePhone, effectiveQrMessage);
    const vcardPayload = buildOfflineVCardText({
      fullName: targetLeader.fullName,
      title: targetLeader.title,
      officeName: targetLeader.officeName,
      blockNumber,
      roomNumber: roomNumber.trim() || '---',
      phone: effectivePhone,
    });

    let singlePayload = waPayload;
    if (qrMode === 'direct_call') singlePayload = callPayload;
    else if (qrMode === 'direct_sms') singlePayload = smsPayload;
    else if (qrMode === 'vcard_offline') singlePayload = vcardPayload;
    else if (qrMode === 'live_card') singlePayload = liveQrUrl;

    void Promise.all([
      generateQrDataUrl(waPayload),
      generateQrDataUrl(callPayload),
      generateQrDataUrl(smsPayload),
      generateQrDataUrl(singlePayload),
    ]).then(([waImg, callImg, smsImg, singleImg]) => {
      if (cancelled) return;
      setDirectWaQrUrl(waImg);
      setDirectCallQrUrl(callImg);
      setDirectSmsQrUrl(smsImg);
      setQrDataUrl(singleImg);
    });

    return () => {
      cancelled = true;
    };
  }, [qrMode, effectiveQrMessage, liveQrUrl, targetLeader, blockNumber, roomNumber, phone]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    try {
      const compressed = await compressImageToDataUrl(file, {
        maxDim: 520,
        maxBytes: 185_000,
      });
      setPhotoDataUrl(compressed);
      setShowPhoto(true);
    } catch (err) {
      console.error('Photo upload failed:', err);
      setErrorMsg('Imeshindikana kupakia picha. Tafadhali jaribu picha nyingine ndogo.');
    } finally {
      e.target.value = '';
    }
  };

  const handleSavePlaque = async () => {
    if (!firebaseUser || !userAccount || !targetLeader) return;
    const cleanRoom = roomNumber.trim();
    const cleanPhone = phone.trim();
    if (!cleanRoom) {
      setErrorMsg('Tafadhali andika namba yako ya chumba kabla ya kuhifadhi.');
      return;
    }
    if (cleanPhone.replace(/\D/g, '').length < 9) {
      setErrorMsg('Tafadhali weka namba sahihi ya simu (angalau tarakimu 9).');
      return;
    }
    setSaving(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const docPayload: Record<string, unknown> = {
        leaderId: targetLeader.id,
        officeId: targetLeader.officeId,
        officeName: targetLeader.officeName,
        fullName: targetLeader.fullName,
        title: targetLeader.title,
        gender,
        blockNumber,
        roomNumber: cleanRoom.slice(0, 24),
        phone: cleanPhone.slice(0, 25),
        showPhoto,
        themeId,
        qrMode,
        badgeText: (badgeText.trim() || DEFAULT_BADGE).slice(0, 80),
        warningHeadline: (warningHeadline.trim() || DEFAULT_HEADLINE).slice(0, 120),
        warningInstruction: (warningInstruction.trim() || DEFAULT_INSTRUCTION).slice(0, 360),
        academicYear: branding.academicYear,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      if (showPhoto && photoDataUrl && photoDataUrl.length <= 220_000) {
        docPayload.photoDataUrl = photoDataUrl;
      }
      await setDoc(doc(db, 'publicLeaderPlaques', targetLeader.id), docPayload);
      setFeedback(
        qrMode === 'live_card'
          ? `Bango la chumba cha ${targetLeader.fullName} (Block ${blockNumber}, Chumba ${cleanRoom}) limehifadhiwa.`
          : `Bango la chumba cha ${targetLeader.fullName} (Block ${blockNumber}, Chumba ${cleanRoom}) limehifadhiwa! Mwanafunzi akiscan QR Code ataunganishwa moja kwa moja kwenye WhatsApp, Simu au SMS bila kupita kwenye mfumo wala kulogin.`,
      );
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.WRITE,
        `publicLeaderPlaques/${targetLeader.id}`,
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPng = async () => {
    if (!plaqueRef.current || !targetLeader) return;
    setDownloadingPng(true);
    setErrorMsg(null);
    try {
      const pngUrl = await captureElementToPng(plaqueRef.current, { pixelRatio: 2.5 });
      const a = document.createElement('a');
      a.href = pngUrl;
      a.download = `Bango_Chumba_${targetLeader.id}_Block${blockNumber}_${roomNumber.trim() || 'room'}.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setFeedback('Bango limepakuliwa kama picha (PNG) tayari kwa kuchapisha na kuweka mlangoni!');
    } catch (err) {
      console.error('PNG export failed:', err);
      setErrorMsg('Imeshindikana kupakua PNG. Tafadhali jaribu tena.');
    } finally {
      setDownloadingPng(false);
    }
  };

  const handleDownloadPdf = async () => {
    if (!plaqueRef.current || !targetLeader) return;
    setDownloadingPdf(true);
    setErrorMsg(null);
    try {
      const pngUrl = await captureElementToPng(plaqueRef.current, { pixelRatio: 2.5 });
      const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
      pdf.addImage(pngUrl, 'PNG', 0, 0, 210, 297);
      pdf.save(
        `Bango_Chumba_${targetLeader.id}_Block${blockNumber}_${roomNumber.trim() || 'room'}.pdf`,
      );
      setFeedback('Bango la A4 limepakuliwa kama PDF tayari kwa kuprint!');
    } catch (err) {
      console.error('PDF export failed:', err);
      setErrorMsg('Imeshindikana kupakua PDF. Tafadhali jaribu tena.');
    } finally {
      setDownloadingPdf(false);
    }
  };

  if (!targetLeader) return null;

  const displayPhone = formatPhoneDisplay(phone);
  const greeting = effectiveQrMessage;

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <div className="bg-gradient-to-br from-[#0B1F3A] via-[#102A4F] to-[#1A3E72] text-white rounded-2xl p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 border border-blue-900/40 shadow-sm">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-amber-300">
            Studio ya Bango la Mlangoni · UDOM CNMS Hostels
          </p>
          <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight flex items-center gap-2">
            <DoorClosed className="w-6 h-6 text-amber-300 shrink-0" />
            Bango la Chumba cha Kiongozi (QR)
          </h1>
          <p className="text-xs text-blue-100/90 max-w-2xl leading-relaxed">
            Tengeneza bango rasmi la kubandika mlangoni mwa chumba chako (Block 10/11 kwa wadada, Block 12/13/14 kwa wanaume), likiwa na picha ya hiari, onyo la kubisha hodi, namba ya simu na QR Code ya WhatsApp, Piga Simu &amp; SMS.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowQrPreviewModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-xl shadow-sm self-start md:self-center whitespace-nowrap"
        >
          <Eye className="w-4 h-4" />
          Hakiki Ukurasa wa QR
        </button>
      </div>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-4 py-3 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl px-4 py-3 text-xs font-medium">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Column */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
          {isAdmin && (
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-800">
                Chagua Kiongozi (Admin anasaidia wote 13):
              </span>
              <select
                value={selectedLeaderId}
                onChange={(e) => setSelectedLeaderId(e.target.value)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {leaders.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.order}. {l.fullName} — {l.title}
                  </option>
                ))}
              </select>
            </label>
          )}

          {loadingSaved && (
            <p className="text-[11px] text-blue-700">Inapakia bango lililohifadhiwa...</p>
          )}

          {/* Gender & Allowed Blocks */}
          <div className="space-y-2">
            <span className="block text-xs font-bold text-slate-800">
              1. Jinsia &amp; Block Unaloishi:
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => handleGenderChange('female')}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  gender === 'female'
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Mdada (Block 10 / 11)
              </button>
              <button
                type="button"
                onClick={() => handleGenderChange('male')}
                className={`px-3 py-2 text-xs font-semibold rounded-xl border transition-colors ${
                  gender === 'male'
                    ? 'bg-blue-900 text-white border-blue-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                Mwanaume (Block 12 / 13 / 14)
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-700">Block</span>
                <select
                  value={blockNumber}
                  onChange={(e) =>
                    setBlockNumber(e.target.value as '10' | '11' | '12' | '13' | '14')
                  }
                  className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white"
                >
                  {allowedBlocks.map((b) => (
                    <option key={b} value={b}>
                      Block {b}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-semibold text-slate-700">
                  Namba ya Chumba
                </span>
                <input
                  type="text"
                  maxLength={24}
                  value={roomNumber}
                  onChange={(e) => setRoomNumber(e.target.value)}
                  placeholder="Mfano: 204 au B-12"
                  className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg"
                />
              </label>
            </div>
          </div>

          {/* Phone Number */}
          <label className="block space-y-1">
            <span className="text-xs font-bold text-slate-800">
              2. Namba ya Simu (WhatsApp / Simu / SMS):
            </span>
            <input
              type="tel"
              maxLength={25}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Mfano: 0774303194"
              className="w-full px-3 py-2 text-sm font-mono-tabular border border-slate-300 rounded-lg"
            />
          </label>

          {/* Optional Photo Choice */}
          <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-slate-800">
                3. Picha ya Kiongozi (Hiari):
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={showPhoto}
                  onChange={(e) => setShowPhoto(e.target.checked)}
                  className="rounded border-slate-300"
                />
                Weka picha
              </label>
            </div>

            {showPhoto && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-900 bg-white border border-blue-200 hover:bg-blue-50 rounded-lg cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  Pakia Picha Mpya
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoUpload}
                    className="hidden"
                  />
                </label>
                {leaderSignatures[targetLeader.id]?.photoDataUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      setPhotoDataUrl(
                        leaderSignatures[targetLeader.id]?.photoDataUrl || '',
                      )
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
                  >
                    <User className="w-3.5 h-3.5" />
                    Tumia ya Profaili
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Theme & QR Mode */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-800">4. Muonekano:</span>
              <select
                value={themeId}
                onChange={(e) => setThemeId(e.target.value as LeaderDoorPlaqueThemeId)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {(Object.keys(PLAQUE_THEMES) as LeaderDoorPlaqueThemeId[]).map((id) => (
                  <option key={id} value={id}>
                    {PLAQUE_THEMES[id].label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-bold text-slate-800">Aina ya QR Code:</span>
              <select
                value={qrMode}
                onChange={(e) =>
                  setQrMode(e.target.value as LeaderDoorPlaqueQrMode)
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              >
                <option value="direct_three_qr">
                  QR 3 za Moja kwa Moja (WhatsApp · Simu · SMS) — Bila Kulogin
                </option>
                <option value="direct_whatsapp">QR Moja: WhatsApp Moja kwa Moja</option>
                <option value="direct_call">QR Moja: Piga Simu Moja kwa Moja</option>
                <option value="direct_sms">QR Moja: Tuma SMS Moja kwa Moja</option>
                <option value="vcard_offline">QR Moja: vCard (Hifadhi Namba Offline)</option>
                <option value="live_card">Ukurasa wa Vitufe 3 (Mtandaoni)</option>
              </select>
            </label>
          </div>

          {qrMode === 'live_card' ? (
            <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-xl px-3 py-2 text-[11px] leading-relaxed">
              <strong>Angalizo:</strong> Chaguo la &ldquo;Ukurasa wa Vitufe 3 (Mtandaoni)&rdquo; linatumia kiungo cha tovuti. Ikiwa tovuti haijasasishwa bado, tumia <strong>QR 3 za Moja kwa Moja</strong> ili wanafunzi wafungue WhatsApp, Simu au SMS moja kwa moja bila kulogin.
            </div>
          ) : (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3 py-2 text-[11px] leading-relaxed">
              <strong>Bila Mfumo &amp; Bila Kulogin:</strong> Mwanafunzi akiscan kwa kamera ya simu anaenda moja kwa moja kwenye {qrMode === 'direct_three_qr' ? 'WhatsApp, Simu au SMS (Simu & SMS zinafanya kazi hata bila intaneti)' : qrMode === 'direct_whatsapp' ? 'WhatsApp yako' : qrMode === 'direct_call' ? 'kupiga simu yako' : qrMode === 'direct_sms' ? 'kutuma SMS kwako' : 'kuhifadhi namba yako kwenye simu'}.
            </div>
          )}

          {/* Starter message selector for WhatsApp & SMS */}
          {(qrMode === 'direct_three_qr' ||
            qrMode === 'direct_whatsapp' ||
            qrMode === 'direct_sms') && (
            <div className="space-y-2 border border-slate-200 rounded-xl p-3 bg-slate-50/70">
              <span className="block text-xs font-bold text-slate-800">
                Ujumbe wa Kuanzia (WhatsApp &amp; SMS):
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => setQrMessageMode('greeting')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    qrMessageMode === 'greeting'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Salamu Fupi
                </button>
                <button
                  type="button"
                  onClick={() => setQrMessageMode('empty')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    qrMessageMode === 'empty'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Tupu (Bila Ujumbe)
                </button>
                <button
                  type="button"
                  onClick={() => setQrMessageMode('custom')}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    qrMessageMode === 'custom'
                      ? 'bg-blue-900 text-white border-blue-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
                  }`}
                >
                  Andika Wako
                </button>
              </div>
              {qrMessageMode === 'custom' && (
                <input
                  type="text"
                  maxLength={140}
                  value={customQrMessage}
                  onChange={(e) => setCustomQrMessage(e.target.value)}
                  placeholder="Mfano: Habari yako kiongozi?"
                  className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                />
              )}
              <p className="text-[11px] text-slate-600 leading-relaxed">
                {effectiveQrMessage ? (
                  <>
                    Itafunguka na ujumbe: <strong className="text-slate-900">&ldquo;{effectiveQrMessage}&rdquo;</strong>
                  </>
                ) : (
                  <>Itafunguka <strong>tupu</strong> ili mwanafunzi aandike ujumbe wake mwenyewe.</>
                )}
              </p>
            </div>
          )}

          {/* Student Feedback QR Toggle */}
          <div className="space-y-2 border border-amber-300/90 rounded-xl p-3 bg-amber-50/70">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-amber-950">
                5. QR ya Maoni ya Wanafunzi:
              </span>
              <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeFeedbackQr}
                  onChange={(e) => setIncludeFeedbackQr(e.target.checked)}
                  className="rounded border-amber-400"
                />
                Weka kwenye bango
              </label>
            </div>
            <p className="text-[11px] text-amber-900/90 leading-relaxed">
              Mwanafunzi akiscan <strong>TOA MAONI</strong> atakaribishwa na Ofisi ya Gavana &amp; Sekretarieti zote kutoa changamoto au maoni bila kulogin (ofisi yako itachaguliwa awali, lakini anaweza kuchagua ofisi nyingine au UDOSO-CNMS kwa ujumla).
            </p>
            <button
              type="button"
              onClick={() => setShowFeedbackPreviewModal(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg"
            >
              <Eye className="w-3.5 h-3.5" />
              Hakiki Fomu ya Maoni
            </button>
          </div>

          {/* Editable Wording */}
          <div className="space-y-2.5">
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">
                Ujumbe wa Juu:
              </span>
              <input
                type="text"
                maxLength={80}
                value={badgeText}
                onChange={(e) => setBadgeText(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">
                Kichwa cha Onyo la Mlango:
              </span>
              <input
                type="text"
                maxLength={120}
                value={warningHeadline}
                onChange={(e) => setWarningHeadline(e.target.value)}
                className="w-full px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-[11px] font-semibold text-slate-700">
                Maelekezo kwa Mgeni:
              </span>
              <textarea
                rows={3}
                maxLength={360}
                value={warningInstruction}
                onChange={(e) => setWarningInstruction(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg resize-none"
              />
            </label>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={handleSavePlaque}
              disabled={saving}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 rounded-xl shadow-sm"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Inahifadhi Bango...' : 'Hifadhi Bango la Chumba'}
            </button>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleDownloadPng}
                disabled={downloadingPng}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#0B1F3A] hover:bg-blue-950 disabled:opacity-50 rounded-xl"
              >
                <Download className="w-3.5 h-3.5 text-amber-300" />
                {downloadingPng ? 'Inaandaa...' : 'Pakua PNG'}
              </button>
              <button
                type="button"
                onClick={handleDownloadPdf}
                disabled={downloadingPdf}
                className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-50 rounded-xl"
              >
                <FileDown className="w-3.5 h-3.5" />
                {downloadingPdf ? 'Inaandaa...' : 'Pakua PDF (A4)'}
              </button>
            </div>
          </div>
        </div>

        {/* Live A4 Printable Door Plaque Canvas */}
        <div className="xl:col-span-7">
          <div className="bg-slate-200/70 border border-slate-300 rounded-2xl p-3 sm:p-5 flex justify-center overflow-hidden">
            <ResponsiveCanvasWrapper baseWidth={PLAQUE_WIDTH} baseHeight={PLAQUE_HEIGHT}>
              <div
                ref={plaqueRef}
                style={{
                  width: `${PLAQUE_WIDTH}px`,
                  height: `${PLAQUE_HEIGHT}px`,
                  backgroundColor: activeTheme.outerBg,
                  border: `10px solid ${activeTheme.frameBorder}`,
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  overflow: 'hidden',
                  fontFamily: 'Georgia, "Times New Roman", serif',
                  boxSizing: 'border-box',
                }}
              >
                {/* Header */}
                <div
                  style={{
                    background: activeTheme.headerBg,
                    color: activeTheme.headerText,
                    padding: qrMode === 'direct_three_qr' ? '24px 40px 18px' : '34px 44px 28px',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: qrMode === 'direct_three_qr' ? '12px' : '18px',
                    }}
                  >
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '9999px',
                        padding: '6px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
                      }}
                    >
                      <UdomEmblem
                        dataUrl={branding.udomLogoDataUrl}
                        alt="UDOM"
                        size={76}
                      />
                    </div>
                    <div style={{ flex: 1, padding: '0 18px' }}>
                      <div
                        style={{
                          fontSize: '18px',
                          fontWeight: 700,
                          letterSpacing: '0.08em',
                          color: activeTheme.subText,
                          textTransform: 'uppercase',
                        }}
                      >
                        Chuo Kikuu cha Dodoma (UDOM)
                      </div>
                      <div
                        style={{
                          fontSize: '28px',
                          fontWeight: 800,
                          letterSpacing: '0.03em',
                          marginTop: '4px',
                        }}
                      >
                        SERIKALI YA WANAFUNZI
                      </div>
                      <div
                        style={{
                          fontSize: '19px',
                          fontWeight: 700,
                          marginTop: '4px',
                          opacity: 0.95,
                        }}
                      >
                        UDOSO — CNMS · {branding.academicYear}
                      </div>
                    </div>
                    <div
                      style={{
                        backgroundColor: '#FFFFFF',
                        borderRadius: '9999px',
                        padding: '6px',
                        boxShadow: '0 4px 12px rgba(0,0,0,0.18)',
                      }}
                    >
                      <UdosoEmblem
                        dataUrl={branding.udosoLogoDataUrl}
                        alt="UDOSO"
                        size={76}
                      />
                    </div>
                  </div>

                  <OfficialHeaderBar
                    colors={
                      branding.headerBarColors && branding.headerBarColors.length === 5
                        ? branding.headerBarColors
                        : [...DEFAULT_HEADER_BAR_COLORS]
                    }
                    heightPx={5}
                    widthPct={100}
                  />

                  <div
                    style={{
                      display: 'inline-block',
                      marginTop: '18px',
                      padding: '8px 26px',
                      borderRadius: '9999px',
                      backgroundColor: activeTheme.accentPillBg,
                      color: activeTheme.accentPillText,
                      fontSize: '15px',
                      fontWeight: 800,
                      letterSpacing: '0.08em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {badgeText || DEFAULT_BADGE}
                  </div>
                </div>

                {/* Middle Content */}
                <div
                  style={{
                    flex: 1,
                    padding: qrMode === 'direct_three_qr' ? '20px 44px 16px' : '32px 48px 24px',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    textAlign: 'center',
                    gap: qrMode === 'direct_three_qr' ? '14px' : '22px',
                  }}
                >
                  {/* Optional Portrait Photo */}
                  {showPhoto && photoDataUrl && (
                    <div
                      style={{
                        width: qrMode === 'direct_three_qr' ? '144px' : '176px',
                        height: qrMode === 'direct_three_qr' ? '144px' : '176px',
                        borderRadius: '9999px',
                        padding: '5px',
                        background: activeTheme.accentPillBg,
                        boxShadow: '0 10px 24px rgba(15,23,42,0.18)',
                        flexShrink: 0,
                      }}
                    >
                      <img
                        src={photoDataUrl}
                        alt={targetLeader.fullName}
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          borderRadius: '9999px',
                          backgroundColor: '#FFFFFF',
                        }}
                      />
                    </div>
                  )}

                  {/* Block & Room Bold Plate */}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '610px',
                      backgroundColor: activeTheme.roomPlateBg,
                      color: activeTheme.roomPlateText,
                      border: `4px solid ${activeTheme.roomPlateBorder}`,
                      borderRadius: '22px',
                      padding: qrMode === 'direct_three_qr' ? '16px 24px' : '22px 28px',
                      boxShadow: '0 10px 22px rgba(11,31,58,0.15)',
                    }}
                  >
                    <div
                      style={{
                        fontSize: '16px',
                        fontWeight: 700,
                        letterSpacing: '0.14em',
                        textTransform: 'uppercase',
                        opacity: 0.9,
                      }}
                    >
                      Makazi Rasmi · Hostel za CNMS
                    </div>
                    <div
                      style={{
                        fontSize:
                          showPhoto && photoDataUrl
                            ? qrMode === 'direct_three_qr'
                              ? '42px'
                              : '46px'
                            : '52px',
                        fontWeight: 900,
                        letterSpacing: '0.04em',
                        marginTop: '5px',
                        lineHeight: 1.05,
                      }}
                    >
                      BLOCK {blockNumber} · CHUMBA {roomNumber.trim() || '___'}
                    </div>
                  </div>

                  {/* Leader Name & Title */}
                  <div style={{ maxWidth: '640px' }}>
                    <div
                      style={{
                        fontSize: qrMode === 'direct_three_qr' ? '31px' : '34px',
                        fontWeight: 900,
                        color: '#0F172A',
                        lineHeight: 1.15,
                      }}
                    >
                      {targetLeader.fullName}
                    </div>
                    <div
                      style={{
                        fontSize: qrMode === 'direct_three_qr' ? '19.5px' : '21px',
                        fontWeight: 700,
                        color: '#1E3A8A',
                        marginTop: '6px',
                      }}
                    >
                      {targetLeader.title}
                    </div>
                    <div
                      style={{
                        fontSize: '14.5px',
                        fontWeight: 600,
                        color: '#475569',
                        marginTop: '4px',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {targetLeader.officeName}
                    </div>
                  </div>

                  {/* Permission & Knocking Warning Box */}
                  <div
                    style={{
                      width: '100%',
                      maxWidth: '640px',
                      backgroundColor: activeTheme.warningBg,
                      border: `3px solid ${activeTheme.warningBorder}`,
                      borderRadius: '18px',
                      padding: qrMode === 'direct_three_qr' ? '14px 24px' : '18px 26px',
                    }}
                  >
                    <div
                      style={{
                        fontSize: qrMode === 'direct_three_qr' ? '18.5px' : '20px',
                        fontWeight: 900,
                        color: activeTheme.warningTitle,
                        letterSpacing: '0.04em',
                        textTransform: 'uppercase',
                      }}
                    >
                      ⚠ {warningHeadline || DEFAULT_HEADLINE}
                    </div>
                    <div
                      style={{
                        fontSize: qrMode === 'direct_three_qr' ? '14.5px' : '15.5px',
                        fontWeight: 600,
                        color: activeTheme.warningText,
                        marginTop: '6px',
                        lineHeight: 1.4,
                      }}
                    >
                      {warningInstruction || DEFAULT_INSTRUCTION}
                    </div>
                  </div>
                </div>

                {/* Footer Contact & QR Scan Bar */}
                {qrMode === 'direct_three_qr' ? (
                  <div
                    style={{
                      backgroundColor: activeTheme.footerBg,
                      color: activeTheme.footerText,
                      borderTop: `3px solid ${activeTheme.frameBorder}`,
                      padding: '16px 28px 20px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'baseline',
                        justifyContent: 'space-between',
                        marginBottom: '12px',
                        paddingBottom: '8px',
                        borderBottom: '1.5px solid rgba(15, 23, 42, 0.14)',
                        gap: '16px',
                      }}
                    >
                      <div
                        style={{
                          fontSize: '12.5px',
                          fontWeight: 800,
                          letterSpacing: '0.08em',
                          textTransform: 'uppercase',
                          opacity: 0.85,
                        }}
                      >
                        Scan Moja kwa Moja · Hakuna Kulogin
                      </div>
                      <div
                        style={{
                          fontSize: '26px',
                          fontWeight: 900,
                          letterSpacing: '0.03em',
                          fontFamily: '"Courier New", monospace',
                          color: '#0B1F3A',
                        }}
                      >
                        {displayPhone || '07XX XXX XXX'}
                      </div>
                    </div>

                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: includeFeedbackQr
                          ? 'repeat(4, minmax(0, 1fr))'
                          : 'repeat(3, minmax(0, 1fr))',
                        gap: includeFeedbackQr ? '11px' : '16px',
                      }}
                    >
                      {[
                        {
                          key: 'whatsapp',
                          title: 'WHATSAPP',
                          subtitle: 'Chat Moja kwa Moja',
                          border: '#059669',
                          headerBg: '#059669',
                          img: directWaQrUrl,
                        },
                        {
                          key: 'call',
                          title: 'PIGA SIMU',
                          subtitle: 'Hata Bila Intaneti',
                          border: '#0B1F3A',
                          headerBg: '#0B1F3A',
                          img: directCallQrUrl,
                        },
                        {
                          key: 'sms',
                          title: 'TUMA SMS',
                          subtitle: 'Hata Bila Intaneti',
                          border: '#1D4ED8',
                          headerBg: '#1D4ED8',
                          img: directSmsQrUrl,
                        },
                        ...(includeFeedbackQr
                          ? [
                              {
                                key: 'feedback',
                                title: 'TOA MAONI',
                                subtitle: 'Siri · Bila Kulogin',
                                border: '#D97706',
                                headerBg: '#B45309',
                                img: feedbackQrDataUrl,
                              },
                            ]
                          : []),
                      ].map((item) => (
                        <div
                          key={item.key}
                          style={{
                            backgroundColor: '#FFFFFF',
                            border: `3px solid ${item.border}`,
                            borderRadius: '15px',
                            overflow: 'hidden',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            boxShadow: '0 4px 12px rgba(15,23,42,0.08)',
                          }}
                        >
                          <div
                            style={{
                              width: '100%',
                              backgroundColor: item.headerBg,
                              color: '#FFFFFF',
                              fontSize: includeFeedbackQr ? '12px' : '13.5px',
                              fontWeight: 900,
                              letterSpacing: '0.07em',
                              textAlign: 'center',
                              padding: '6px 6px',
                              fontFamily: 'Arial, sans-serif',
                            }}
                          >
                            {item.title}
                          </div>
                          <div style={{ padding: includeFeedbackQr ? '8px 6px 5px' : '10px 10px 6px' }}>
                            {item.img ? (
                              <img
                                src={item.img}
                                alt={`QR Code ya ${item.title}`}
                                style={{
                                  width: includeFeedbackQr ? '134px' : '142px',
                                  height: includeFeedbackQr ? '134px' : '142px',
                                  display: 'block',
                                }}
                              />
                            ) : (
                              <div
                                style={{
                                  width: includeFeedbackQr ? '134px' : '142px',
                                  height: includeFeedbackQr ? '134px' : '142px',
                                }}
                              />
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: includeFeedbackQr ? '9.8px' : '10.5px',
                              fontWeight: 700,
                              color: '#334155',
                              padding: '0 5px 8px',
                              textAlign: 'center',
                              fontFamily: 'Arial, sans-serif',
                            }}
                          >
                            {item.subtitle}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div
                    style={{
                      backgroundColor: activeTheme.footerBg,
                      color: activeTheme.footerText,
                      borderTop: `3px solid ${activeTheme.frameBorder}`,
                      padding: '24px 44px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '26px',
                    }}
                  >
                    <div style={{ flex: 1, textAlign: 'left' }}>
                      <div
                        style={{
                          fontSize: '13px',
                          fontWeight: 800,
                          letterSpacing: '0.1em',
                          textTransform: 'uppercase',
                          opacity: 0.75,
                        }}
                      >
                        Mawasiliano ya Moja kwa Moja
                      </div>
                      <div
                        style={{
                          fontSize: '34px',
                          fontWeight: 900,
                          letterSpacing: '0.03em',
                          marginTop: '4px',
                          fontFamily: '"Courier New", monospace',
                        }}
                      >
                        {displayPhone || '07XX XXX XXX'}
                      </div>
                      <div
                        style={{
                          fontSize: '14.5px',
                          fontWeight: 700,
                          marginTop: '8px',
                          lineHeight: 1.4,
                        }}
                      >
                        {qrMode === 'direct_whatsapp'
                          ? 'Scan QR Code pembeni kufungua WhatsApp moja kwa moja:'
                          : qrMode === 'direct_call'
                            ? 'Scan QR Code pembeni kupiga simu moja kwa moja:'
                            : qrMode === 'direct_sms'
                              ? 'Scan QR Code pembeni kutuma SMS moja kwa moja:'
                              : qrMode === 'vcard_offline'
                                ? 'Scan QR Code pembeni kuhifadhi namba kwenye simu:'
                                : 'Scan QR Code pembeni ili uchague:'}
                      </div>
                      <div
                        style={{
                          display: 'flex',
                          gap: '10px',
                          marginTop: '10px',
                          fontSize: '13px',
                          fontWeight: 800,
                        }}
                      >
                        <span
                          style={{
                            padding: '5px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#059669',
                            color: '#FFFFFF',
                            opacity: qrMode === 'direct_whatsapp' || qrMode === 'live_card' || qrMode === 'vcard_offline' ? 1 : 0.35,
                          }}
                        >
                          WhatsApp
                        </span>
                        <span
                          style={{
                            padding: '5px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#0B1F3A',
                            color: '#FFFFFF',
                            opacity: qrMode === 'direct_call' || qrMode === 'live_card' || qrMode === 'vcard_offline' ? 1 : 0.35,
                          }}
                        >
                          Piga Simu
                        </span>
                        <span
                          style={{
                            padding: '5px 12px',
                            borderRadius: '8px',
                            backgroundColor: '#1D4ED8',
                            color: '#FFFFFF',
                            opacity: qrMode === 'direct_sms' || qrMode === 'live_card' || qrMode === 'vcard_offline' ? 1 : 0.35,
                          }}
                        >
                          SMS
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '12px', flexShrink: 0 }}>
                      <div
                        style={{
                          backgroundColor: '#FFFFFF',
                          border: `3px solid ${activeTheme.frameBorder}`,
                          borderRadius: '18px',
                          padding: '9px',
                          textAlign: 'center',
                        }}
                      >
                        {qrDataUrl ? (
                          <img
                            src={qrDataUrl}
                            alt="QR Code ya Mawasiliano"
                            style={{
                              width: includeFeedbackQr ? '130px' : '154px',
                              height: includeFeedbackQr ? '130px' : '154px',
                              display: 'block',
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: includeFeedbackQr ? '130px' : '154px',
                              height: includeFeedbackQr ? '130px' : '154px',
                            }}
                          />
                        )}
                        <div
                          style={{
                            fontSize: '10px',
                            fontWeight: 800,
                            letterSpacing: '0.07em',
                            color: '#0B1F3A',
                            marginTop: '5px',
                            textTransform: 'uppercase',
                          }}
                        >
                          {qrMode === 'direct_whatsapp'
                            ? 'SCAN WHATSAPP'
                            : qrMode === 'direct_call'
                              ? 'SCAN PIGA SIMU'
                              : qrMode === 'direct_sms'
                                ? 'SCAN TUMA SMS'
                                : qrMode === 'vcard_offline'
                                  ? 'HIFADHI NAMBA'
                                  : 'SCAN KUNIPATA'}
                        </div>
                      </div>

                      {includeFeedbackQr && (
                        <div
                          style={{
                            backgroundColor: '#FFFFFF',
                            border: '3px solid #D97706',
                            borderRadius: '18px',
                            padding: '9px',
                            textAlign: 'center',
                          }}
                        >
                          {feedbackQrDataUrl ? (
                            <img
                              src={feedbackQrDataUrl}
                              alt="QR Code ya Maoni ya Wanafunzi"
                              style={{ width: '130px', height: '130px', display: 'block' }}
                            />
                          ) : (
                            <div style={{ width: '130px', height: '130px' }} />
                          )}
                          <div
                            style={{
                              fontSize: '10px',
                              fontWeight: 800,
                              letterSpacing: '0.07em',
                              color: '#B45309',
                              marginTop: '5px',
                              textTransform: 'uppercase',
                            }}
                          >
                            TOA MAONI
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </ResponsiveCanvasWrapper>
          </div>
        </div>
      </div>

      {/* Interactive Phone Preview Modal */}
      {showQrPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full overflow-hidden shadow-2xl border border-slate-200">
            <div className="bg-[#0B1F3A] text-white px-4 py-3 flex items-center justify-between">
              <span className="text-xs font-bold">
                Hakiki Vitendo vya QR (Bila Kulogin)
              </span>
              <button
                type="button"
                onClick={() => setShowQrPreviewModal(false)}
                className="p-1 text-white/80 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3 text-center">
              {showPhoto && photoDataUrl ? (
                <img
                  src={photoDataUrl}
                  alt={targetLeader.fullName}
                  className="w-20 h-20 rounded-full object-cover mx-auto border-2 border-amber-400"
                />
              ) : (
                <div className="w-16 h-16 rounded-full bg-[#0B1F3A] text-amber-300 font-bold text-lg flex items-center justify-center mx-auto">
                  {targetLeader.fullName.slice(0, 2).toUpperCase()}
                </div>
              )}
              <div>
                <p className="text-sm font-bold text-slate-900">{targetLeader.fullName}</p>
                <p className="text-xs font-semibold text-blue-800">{targetLeader.title}</p>
                <p className="text-[11px] font-bold text-amber-800 mt-1">
                  Block {blockNumber} · Chumba {roomNumber.trim() || '___'}
                </p>
              </div>
              <div className="bg-amber-50 border border-amber-300 rounded-xl p-2.5 text-[11px] text-amber-950 flex items-start gap-2 text-left">
                <ShieldAlert className="w-4 h-4 shrink-0 text-amber-700 mt-0.5" />
                <span>{warningHeadline}</span>
              </div>
              <div className="space-y-2 pt-1">
                <a
                  href={buildWhatsAppDirectUrl(phone, greeting) || '#'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold"
                >
                  <MessageCircle className="w-4 h-4" />
                  WhatsApp Moja kwa Moja
                </a>
                <div className="grid grid-cols-2 gap-2">
                  <a
                    href={buildTelUrl(phone) || '#'}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-[#0B1F3A] text-white text-xs font-bold"
                  >
                    <PhoneCall className="w-3.5 h-3.5 text-amber-300" />
                    Piga Simu
                  </a>
                  <a
                    href={buildSmsUrl(phone, greeting) || '#'}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-blue-700 text-white text-xs font-bold"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    Tuma SMS
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Student Feedback Form Preview Modal */}
      {showFeedbackPreviewModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-6">
          <div className="bg-[#EDF2F9] rounded-3xl max-w-3xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-300">
            <div className="sticky top-0 z-10 bg-[#0B1F3A] text-white px-5 py-3 flex items-center justify-between">
              <span className="text-xs font-bold">
                Hakikisho: Fomu ya Maoni ya Wanafunzi (Bila Kulogin)
              </span>
              <button
                type="button"
                onClick={() => setShowFeedbackPreviewModal(false)}
                className="p-1.5 text-white/80 hover:text-white rounded-lg hover:bg-white/10"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 sm:p-5">
              <PublicFeedbackPage
                embeddedPreview
                initialTarget={targetLeader.officeId}
                onClosePreview={() => setShowFeedbackPreviewModal(false)}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
