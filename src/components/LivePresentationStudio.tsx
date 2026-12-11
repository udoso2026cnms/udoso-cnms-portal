import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Award,
  BarChart3,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Copy,
  CopyPlus,
  Download,
  Eye,
  EyeOff,
  FileUp,
  Hand,
  Image as ImageIcon,
  Lock,
  Maximize2,
  MessageSquareText,
  Mic,
  MicOff,
  Minimize2,
  MonitorPlay,
  Play,
  Plus,
  QrCode,
  Radio,
  Save,
  ShieldCheck,
  Sparkles,
  Square,
  StickyNote,
  Trash2,
  Users,
  Volume2,
  X,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { PresenterAudioBroadcaster } from '../lib/audioRoom';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { buildLivePresentationQrUrl } from '../lib/portalUrl';
import { compressPresentationImageFile, parsePptxFileToSlides } from '../lib/pptxParser';
import { generateQrDataUrl } from '../lib/qrContacts';
import type {
  AudioHandDoc,
  AudioPeerDoc,
  MeetingDoc,
  PresentationSlide,
  PresentationThemeId,
  PresentationTransitionEffect,
  PresentationViewerDoc,
  PresenterPrivateSlide,
  PublicPresentationState,
  SlideInteractionMode,
  SlideResponseDoc,
} from '../types/udoso';
import { PresentationSlideStage, TRANSITION_OPTIONS } from './PresentationSlideStage';

interface LivePresentationStudioProps {
  meeting: MeetingDoc;
}

const PRESENTATION_THEMES: Array<{ id: PresentationThemeId; label: string }> = [
  { id: 'navy', label: 'Navy Dark' },
  { id: 'slate', label: 'Slate Studio' },
  { id: 'emerald', label: 'Emerald UDOM' },
  { id: 'crimson', label: 'Crimson Hall' },
  { id: 'clean', label: 'White Paper' },
];

function formatDateDisplay(dateKey: string): string {
  const m = dateKey.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return dateKey;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

export const LivePresentationStudio: React.FC<LivePresentationStudioProps> = ({ meeting }) => {
  const { userAccount, branding, leaders } = useAuth();

  const [presState, setPresState] = useState<PublicPresentationState | null>(null);
  const [privateSlides, setPrivateSlides] = useState<PresenterPrivateSlide[]>([]);
  const [publicSlidesDocs, setPublicSlidesDocs] = useState<PresentationSlide[]>([]);
  const [slides, setSlides] = useState<PresentationSlide[]>([]);
  const [viewers, setViewers] = useState<PresentationViewerDoc[]>([]);
  const [slideResponses, setSlideResponses] = useState<SlideResponseDoc[]>([]);
  const [audioHands, setAudioHands] = useState<AudioHandDoc[]>([]);

  const broadcasterRef = useRef<PresenterAudioBroadcaster | null>(null);
  const audioStartedByClickRef = useRef(false);
  const [audioConnectedCount, setAudioConnectedCount] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioNeedsUnlock, setAudioNeedsUnlock] = useState(false);

  const [themeId, setThemeId] = useState<PresentationThemeId>('navy');
  const [transitionEffect, setTransitionEffect] =
    useState<PresentationTransitionEffect>('drop');
  const [dimPreviousPoints, setDimPreviousPoints] = useState<boolean>(false);
  const [presenterName, setPresenterName] = useState(userAccount?.fullName || '');

  const [editingIndex, setEditingIndex] = useState(0);
  const [presenterSlideIndex, setPresenterSlideIndex] = useState(0);
  const [stageMode, setStageMode] = useState<'live' | 'editor_preview'>('live');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showNotesInFullscreen, setShowNotesInFullscreen] = useState(true);
  const [resultsSlideFilter, setResultsSlideFilter] = useState<string>('active');

  const [liveQrDataUrl, setLiveQrDataUrl] = useState('');
  const [savingDeck, setSavingDeck] = useState(false);
  const [importingFile, setImportingFile] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const liveShareUrl = useMemo(
    () => buildLivePresentationQrUrl(meeting.id, branding.publicPortalUrl),
    [meeting.id, branding.publicPortalUrl],
  );

  useEffect(() => {
    let cancelled = false;
    void generateQrDataUrl(liveShareUrl).then((url) => {
      if (!cancelled) setLiveQrDataUrl(url);
    });
    return () => {
      cancelled = true;
    };
  }, [liveShareUrl]);

  useEffect(() => {
    const unsubState = onSnapshot(
      doc(db, 'publicPresentations', meeting.id),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as PublicPresentationState;
          setPresState(data);
          setThemeId(data.themeId);
          if (data.transitionEffect) setTransitionEffect(data.transitionEffect);
          if (typeof data.dimPreviousPoints === 'boolean') {
            setDimPreviousPoints(data.dimPreviousPoints);
          }
          setPresenterName(data.presenterName);
        } else {
          setPresState(null);
        }
      },
      () => {},
    );

    const unsubPrivateSlides = onSnapshot(
      query(
        collection(db, 'meetings', meeting.id, 'presenterSlides'),
        orderBy('index', 'asc'),
      ),
      (snap) => {
        setPrivateSlides(snap.docs.map((d) => d.data() as PresenterPrivateSlide));
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `meetings/${meeting.id}/presenterSlides`),
    );

    const unsubPublicSlides = onSnapshot(
      query(
        collection(db, 'publicPresentations', meeting.id, 'slides'),
        orderBy('index', 'asc'),
      ),
      (snap) => {
        setPublicSlidesDocs(snap.docs.map((d) => d.data() as PresentationSlide));
      },
      () => {},
    );

    const unsubViewers = onSnapshot(
      collection(db, 'meetings', meeting.id, 'presentationViewers'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as PresentationViewerDoc)
          .sort((a, b) => b.id.localeCompare(a.id));
        setViewers(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `meetings/${meeting.id}/presentationViewers`),
    );

    const unsubResponses = onSnapshot(
      collection(db, 'meetings', meeting.id, 'slideResponses'),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as SlideResponseDoc);
        list.sort((a, b) => {
          const at =
            typeof (a.createdAt as { toMillis?: () => number })?.toMillis === 'function'
              ? (a.createdAt as { toMillis: () => number }).toMillis()
              : 0;
          const bt =
            typeof (b.createdAt as { toMillis?: () => number })?.toMillis === 'function'
              ? (b.createdAt as { toMillis: () => number }).toMillis()
              : 0;
          return bt - at;
        });
        setSlideResponses(list);
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `meetings/${meeting.id}/slideResponses`),
    );

    const unsubHands = onSnapshot(
      collection(db, 'meetings', meeting.id, 'audioHands'),
      (snap) => {
        setAudioHands(snap.docs.map((d) => d.data() as AudioHandDoc));
      },
      (err) =>
        handleFirestoreError(err, OperationType.LIST, `meetings/${meeting.id}/audioHands`),
    );

    return () => {
      unsubState();
      unsubPrivateSlides();
      unsubPublicSlides();
      unsubViewers();
      unsubResponses();
      unsubHands();
    };
  }, [meeting.id]);

  // Attach & keep PresenterAudioBroadcaster synchronized whenever live audio session is active
  useEffect(() => {
    if (!presState?.audioSessionActive || !presState?.isLive) {
      if (broadcasterRef.current) {
        broadcasterRef.current.stop();
        broadcasterRef.current = null;
      }
      audioStartedByClickRef.current = false;
      setAudioNeedsUnlock(false);
      setAudioConnectedCount(0);
      return;
    }

    if (!broadcasterRef.current) {
      const passiveBroadcaster = new PresenterAudioBroadcaster((cnt) =>
        setAudioConnectedCount(cnt),
      );
      broadcasterRef.current = passiveBroadcaster;
      void passiveBroadcaster
        .start(
          presState.audioSessionEpoch || 1,
          false,
          meeting.id,
          presState.approvedSpeakerId || '',
        )
        .then(() => {
          if (!audioStartedByClickRef.current) {
            setAudioNeedsUnlock(true);
          }
        })
        .catch(() => {});
    }

    const unsubPeers = onSnapshot(
      collection(db, 'meetings', meeting.id, 'audioPeers'),
      (snap) => {
        snap.docs.forEach((d) => {
          const peer = d.data() as AudioPeerDoc;
          if (peer.status === 'offering') {
            void broadcasterRef.current?.handleOfferDoc(meeting.id, peer);
          }
        });
      },
      () => {},
    );
    return () => unsubPeers();
  }, [
    meeting.id,
    presState?.audioSessionActive,
    presState?.isLive,
    presState?.audioSessionEpoch,
    presState?.approvedSpeakerId,
  ]);

  // Sync approvedSpeakerId directly into active WebAudio/WS mixer
  useEffect(() => {
    broadcasterRef.current?.setApprovedSpeaker(presState?.approvedSpeakerId || '');
  }, [presState?.approvedSpeakerId]);

  useEffect(() => {
    return () => {
      broadcasterRef.current?.stop();
      broadcasterRef.current = null;
    };
  }, []);

  // Prefer authenticated privateSlides master list; fall back cleanly to legacy public slides if present
  useEffect(() => {
    if (privateSlides.length > 0) {
      setSlides(privateSlides);
    } else if (publicSlidesDocs.length > 0) {
      setSlides(publicSlidesDocs);
    } else {
      setSlides([]);
    }
  }, [privateSlides, publicSlidesDocs]);

  // Visible public subset derived in order
  const publicVisibleSlides = useMemo(
    () => slides.filter((s) => !s.isSlideHidden),
    [slides],
  );

  const officeConvenersLines = useMemo(() => {
    const officeLeaders = leaders.filter((l) => l.officeId === meeting.officeId && l.active);
    const creatorLeader = leaders.find(
      (l) => l.fullName.toLowerCase() === meeting.createdByName.trim().toLowerCase(),
    );
    const ordered: string[] = [];
    if (creatorLeader) {
      ordered.push(`Mwitisha Kikao: ${creatorLeader.fullName} (${creatorLeader.title})`);
    } else if (meeting.createdByName) {
      ordered.push(`Mwitisha Kikao: ${meeting.createdByName} (${meeting.officeName})`);
    }
    officeLeaders.forEach((l) => {
      if (creatorLeader && l.id === creatorLeader.id) return;
      ordered.push(`${l.fullName} — ${l.title}`);
    });
    ordered.push(`Walengwa: ${meeting.attendeesLabel}`);
    return ordered;
  }, [leaders, meeting.officeId, meeting.createdByName, meeting.officeName, meeting.attendeesLabel]);

  const buildWelcomeCoverSlide = useCallback(
    (index: number): PresentationSlide => ({
      id: `slide_welcome_${Date.now()}`,
      index,
      meetingId: meeting.id,
      title: meeting.title,
      subtitle: `${meeting.officeName} · Tarehe ${formatDateDisplay(meeting.meetingDate)} · Saa ${meeting.meetingTime} · ${meeting.venue}`,
      points: officeConvenersLines,
      privatePoints: [],
      notes: `Karibisha wajumbe kwenye "${meeting.title}", taja walioitisha kikao na vyeo vyao, kisha pitia muhtasari wa agenda.`,
      isSlideHidden: false,
      layout: 'title_cover',
    }),
    [meeting, officeConvenersLines],
  );

  const buildThankYouSlide = useCallback(
    (index: number): PresentationSlide => {
      const organizerLead =
        officeConvenersLines[0] || `Imeitishwa na: ${meeting.createdByName} (${meeting.officeName})`;
      return {
        id: `slide_thanks_${Date.now() + 1}`,
        index,
        meetingId: meeting.id,
        title: 'ASANTENI KWA KUSHIRIKI · THANK YOU',
        subtitle: `${meeting.title} · ${meeting.officeName}`,
        points: [
          `Tunawashukuru wajumbe wote kwa ushiriki wenu, michango yenu na muda wenu katika kikao hiki.`,
          `Utekelezaji wa maazimio utaratibiwa kupitia ${meeting.officeName}.`,
          organizerLead,
          `UDOSO-CNMS · Chuo Kikuu cha Dodoma (${branding.academicYear || '2026/2027'})`,
        ],
        privatePoints: [],
        notes: `Shukuru wajumbe wote walioshiriki "${meeting.title}", kumbusha maazimio muhimu na funga kikao rasmi.`,
        isSlideHidden: false,
        layout: 'thank_you',
      };
    },
    [meeting, officeConvenersLines, branding.academicYear],
  );

  const ensureParentPresentationDoc = async (
    nextPublicSlidesCount: number,
    sourceMode: PublicPresentationState['sourceMode'] = presState?.sourceMode || 'builder',
  ) => {
    await setDoc(doc(db, 'publicPresentations', meeting.id), {
      meetingId: meeting.id,
      officeId: meeting.officeId,
      officeName: meeting.officeName,
      title: meeting.title,
      presenterName: presenterName.trim() || userAccount?.fullName || 'Mtoa Mada',
      sourceMode,
      themeId,
      transitionEffect,
      dimPreviousPoints,
      slideCount: nextPublicSlidesCount,
      isLive: presState?.isLive ?? false,
      currentSlideIndex: Math.min(
        presState?.currentSlideIndex ?? 0,
        Math.max(0, nextPublicSlidesCount - 1),
      ),
      visiblePointCount: presState?.visiblePointCount ?? 0,
      updatedAt: serverTimestamp(),
    });
  };

  /**
   * Persist full master slides (including privatePoints, notes, isSlideHidden)
   * strictly inside `/meetings/{meetingId}/presenterSlides/{slideId}` (leader-only),
   * while publishing ONLY sanitized, visible slides to `/publicPresentations/{meetingId}/slides/{slideId}`.
   */
  const persistSlidesBatch = async (
    newSlides: PresentationSlide[],
    sourceMode: PublicPresentationState['sourceMode'],
    keepIndex?: number,
  ) => {
    setSavingDeck(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const nextPublicSlides = newSlides.filter((s) => !s.isSlideHidden);
      await ensureParentPresentationDoc(nextPublicSlides.length, sourceMode);

      const batch = writeBatch(db);

      // 1. Delete obsolete presenterSlides
      for (const oldPriv of privateSlides) {
        if (!newSlides.some((ns) => ns.id === oldPriv.id)) {
          batch.delete(doc(db, 'meetings', meeting.id, 'presenterSlides', oldPriv.id));
        }
      }

      // 2. Delete hidden or obsolete public slides
      for (const oldPub of publicSlidesDocs) {
        if (!nextPublicSlides.some((ps) => ps.id === oldPub.id)) {
          batch.delete(doc(db, 'publicPresentations', meeting.id, 'slides', oldPub.id));
        }
      }

      // 3. Write full master slides (with privatePoints, notes, isSlideHidden & interaction config) to private subcollection
      newSlides.forEach((s, idx) => {
        const cleanPublicPoints = (s.points || [])
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(0, 28);
        const cleanPrivatePoints = (s.privatePoints || [])
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(0, 28);
        const cleanOptions = (s.interactionOptions || [])
          .map((o) => o.trim())
          .filter(Boolean)
          .slice(0, 12);
        const intMode: SlideInteractionMode = s.interactionMode || 'none';

        const privPayload: Record<string, unknown> = {
          id: s.id,
          index: idx,
          meetingId: meeting.id,
          officeId: meeting.officeId,
          title: (s.title || `Slide ${idx + 1}`).slice(0, 230),
          points: cleanPublicPoints,
          privatePoints: cleanPrivatePoints,
          notes: (s.notes || '').trim().slice(0, 1450),
          isSlideHidden: Boolean(s.isSlideHidden),
          layout: s.layout || 'bullets',
          interactionMode: intMode,
          interactionQuestion: (s.interactionQuestion || '').trim().slice(0, 290),
          interactionOptions: cleanOptions,
          interactionOpen: Boolean(s.interactionOpen ?? true),
          showResultsToAudience: Boolean(s.showResultsToAudience ?? false),
          updatedAt: serverTimestamp(),
        };
        if (s.subtitle?.trim()) privPayload.subtitle = s.subtitle.trim().slice(0, 290);
        if (s.imageDataUrl) privPayload.imageDataUrl = s.imageDataUrl;
        if (s.transitionEffect) privPayload.transitionEffect = s.transitionEffect;

        batch.set(doc(db, 'meetings', meeting.id, 'presenterSlides', s.id), privPayload);
      });

      // 4. Write STRICTLY SANITIZED visible slides (ZERO notes, ZERO privatePoints, ZERO hidden slides) to publicPresentations
      nextPublicSlides.forEach((s, pubIdx) => {
        const cleanPublicPoints = (s.points || [])
          .map((p) => p.trim())
          .filter(Boolean)
          .slice(0, 28);
        const cleanOptions = (s.interactionOptions || [])
          .map((o) => o.trim())
          .filter(Boolean)
          .slice(0, 12);
        const intMode: SlideInteractionMode = s.interactionMode || 'none';
        const showAudienceTallies = Boolean(s.showResultsToAudience);

        const matchingResponses = slideResponses.filter((r) => r.slideId === s.id);
        const counts = cleanOptions.map(
          (_, oIdx) => matchingResponses.filter((r) => r.selectedOptionIndex === oIdx).length,
        );

        const pubPayload: Record<string, unknown> = {
          id: s.id,
          index: pubIdx,
          meetingId: meeting.id,
          title: (s.title || `Slide ${pubIdx + 1}`).slice(0, 230),
          points: cleanPublicPoints,
          layout: s.layout || 'bullets',
          interactionMode: intMode,
          interactionQuestion: (s.interactionQuestion || '').trim().slice(0, 290),
          interactionOptions: cleanOptions,
          interactionOpen: Boolean(s.interactionOpen ?? true),
          showResultsToAudience: showAudienceTallies,
          pollCounts: showAudienceTallies ? counts : [],
          totalResponsesCount: showAudienceTallies ? matchingResponses.length : 0,
          updatedAt: serverTimestamp(),
        };
        if (s.subtitle?.trim()) pubPayload.subtitle = s.subtitle.trim().slice(0, 290);
        if (s.imageDataUrl) pubPayload.imageDataUrl = s.imageDataUrl;
        if (s.transitionEffect) pubPayload.transitionEffect = s.transitionEffect;

        batch.set(doc(db, 'publicPresentations', meeting.id, 'slides', s.id), pubPayload);
      });

      await batch.commit();
      const targetIdx =
        typeof keepIndex === 'number'
          ? Math.max(0, Math.min(newSlides.length - 1, keepIndex))
          : 0;
      setEditingIndex(targetIdx);
      setPresenterSlideIndex(targetIdx);
      setStatusMsg(
        `Slides ${newSlides.length} zimehifadhiwa (maelezo yako ya siri yamehifadhiwa salama kwa msemaji pekee).`,
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kuhifadhi slides.');
    } finally {
      setSavingDeck(false);
    }
  };

  const handleGenerateFromAgendas = async () => {
    const agendaList =
      meeting.agendas.length > 0
        ? meeting.agendas
        : ['Kufungua kikao', 'Agenda kuu ya mjadala', 'Mengineyo na kufunga kikao'];

    const generated: PresentationSlide[] = [
      { ...buildWelcomeCoverSlide(0), id: 'slide_0' },
      {
        id: 'slide_1',
        index: 1,
        meetingId: meeting.id,
        title: 'Agenda za Kikao',
        subtitle: `Mpangilio wa Mjadala · ${meeting.venue}`,
        points: agendaList,
        privatePoints: [],
        notes: '',
        isSlideHidden: false,
        layout: 'bullets',
      },
      ...agendaList.map((ag, i) => ({
        id: `slide_${i + 2}`,
        index: i + 2,
        meetingId: meeting.id,
        title: `Agenda ${i + 1}: ${ag}`,
        subtitle: meeting.title,
        points: ['Hoja ya msingi — bofya hariri kuongeza maelezo', 'Maazimio / Utekelezaji'],
        privatePoints: [],
        notes: '',
        isSlideHidden: false,
        layout: 'bullets' as const,
      })),
      { ...buildThankYouSlide(agendaList.length + 2), id: `slide_thanks_${agendaList.length + 2}` },
    ];
    await persistSlidesBatch(generated, 'builder');
  };

  const handleAddWelcomeAndThankYou = async () => {
    const next = [...slides];
    let added = 0;
    if (next.length === 0 || next[0].layout !== 'title_cover') {
      next.unshift(buildWelcomeCoverSlide(0));
      added += 1;
    }
    if (next.length === 0 || next[next.length - 1].layout !== 'thank_you') {
      next.push(buildThankYouSlide(next.length));
      added += 1;
    }
    if (added === 0) {
      setStatusMsg('Tayari una slide ya Ukaribisho mwanzoni na ya Shukrani mwishoni.');
      return;
    }
    const reindexed = next.map((s, idx) => ({ ...s, index: idx }));
    await persistSlidesBatch(reindexed, presState?.sourceMode || 'builder', 0);
  };

  const handleUploadPptx = async (file: File | undefined) => {
    if (!file) return;
    setImportingFile(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const parsed = await parsePptxFileToSlides(file);
      const formatted: PresentationSlide[] = parsed.map((s, idx) => ({
        id: `slide_${idx}_${Date.now().toString().slice(-4)}`,
        index: idx,
        meetingId: meeting.id,
        title: s.title,
        subtitle: s.subtitle,
        points: s.points,
        privatePoints: [],
        notes: '',
        isSlideHidden: false,
        imageDataUrl: s.imageDataUrl,
        layout: s.layout,
      }));
      await persistSlidesBatch(formatted, 'pptx');
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kusoma faili la PowerPoint (.pptx).',
      );
    } finally {
      setImportingFile(false);
    }
  };

  const handleUploadSlideImages = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setImportingFile(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const list: PresentationSlide[] = [];
      const count = Math.min(files.length, 40);
      for (let i = 0; i < count; i += 1) {
        const dataUrl = await compressPresentationImageFile(files[i]);
        list.push({
          id: `slide_${i}_${Date.now().toString().slice(-4)}`,
          index: i,
          meetingId: meeting.id,
          title: `Slide ${i + 1}`,
          points: [],
          privatePoints: [],
          notes: '',
          isSlideHidden: false,
          imageDataUrl: dataUrl,
          layout: 'image_focus',
        });
      }
      await persistSlidesBatch(list, 'images');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakia picha za slides.');
    } finally {
      setImportingFile(false);
    }
  };

  const handleAttachImageToEditingSlide = async (file: File | undefined) => {
    if (!file || !editingSlide) return;
    setImportingFile(true);
    try {
      const dataUrl = await compressPresentationImageFile(file);
      setSlides((prev) =>
        prev.map((s, idx) =>
          idx === editingIndex
            ? {
                ...s,
                imageDataUrl: dataUrl,
                layout: s.layout === 'bullets' ? 'split' : s.layout,
              }
            : s,
        ),
      );
      setStatusMsg('Picha imeongezwa kwenye slide — bofya "Hifadhi Slide" kuithibitisha.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakia picha.');
    } finally {
      setImportingFile(false);
    }
  };

  const handleAddBlankSlide = async () => {
    const nextIdx = slides.length;
    if (nextIdx >= 60) return;
    const newSlide: PresentationSlide = {
      id: `slide_${Date.now()}`,
      index: nextIdx,
      meetingId: meeting.id,
      title: `Slide ${nextIdx + 1}`,
      points: ['Hoja ya kwanza'],
      privatePoints: [],
      notes: '',
      isSlideHidden: false,
      layout: 'bullets',
    };
    const next = [...slides, newSlide];
    await persistSlidesBatch(next, presState?.sourceMode || 'builder', nextIdx);
    setStageMode('editor_preview');
  };

  const handleDuplicateSlide = async (idx: number) => {
    if (slides.length >= 60 || !slides[idx]) return;
    const src = slides[idx];
    const copy: PresentationSlide = {
      ...src,
      id: `slide_${Date.now()}`,
      title: `${src.title} (Nakala)`,
    };
    const next = [...slides];
    next.splice(idx + 1, 0, copy);
    const reindexed = next.map((s, i) => ({ ...s, index: i }));
    await persistSlidesBatch(reindexed, presState?.sourceMode || 'builder', idx + 1);
  };

  const handleMoveSlide = async (idx: number, direction: -1 | 1) => {
    const target = idx + direction;
    if (target < 0 || target >= slides.length) return;
    const next = [...slides];
    const [moved] = next.splice(idx, 1);
    next.splice(target, 0, moved);
    const reindexed = next.map((s, i) => ({ ...s, index: i }));
    await persistSlidesBatch(reindexed, presState?.sourceMode || 'builder', target);
  };

  const handleSaveSingleSlide = async (slide: PresentationSlide) => {
    const next = slides.map((s) => (s.id === slide.id ? slide : s));
    await persistSlidesBatch(next, presState?.sourceMode || 'builder', editingIndex);
  };

  const handleDeleteSlide = async (slide: PresentationSlide) => {
    if (slides.length <= 1) return;
    const remaining = slides
      .filter((s) => s.id !== slide.id)
      .map((s, i) => ({ ...s, index: i }));
    await persistSlidesBatch(
      remaining,
      presState?.sourceMode || 'builder',
      Math.max(0, editingIndex - 1),
    );
  };

  const updateLiveControl = useCallback(
    async (patch: Partial<PublicPresentationState>) => {
      if (!presState) {
        await setDoc(doc(db, 'publicPresentations', meeting.id), {
          meetingId: meeting.id,
          officeId: meeting.officeId,
          officeName: meeting.officeName,
          title: meeting.title,
          presenterName: presenterName.trim() || userAccount?.fullName || 'Mtoa Mada',
          sourceMode: 'builder',
          themeId,
          transitionEffect,
          dimPreviousPoints,
          slideCount: publicVisibleSlides.length,
          isLive: false,
          currentSlideIndex: 0,
          visiblePointCount: 0,
          ...patch,
          updatedAt: serverTimestamp(),
        });
        return;
      }
      await updateDoc(doc(db, 'publicPresentations', meeting.id), {
        themeId,
        transitionEffect,
        dimPreviousPoints,
        presenterName: presenterName.trim() || userAccount?.fullName || 'Mtoa Mada',
        slideCount: publicVisibleSlides.length,
        ...patch,
        updatedAt: serverTimestamp(),
      });
    },
    [
      presState,
      meeting.id,
      meeting.officeId,
      meeting.officeName,
      meeting.title,
      presenterName,
      userAccount?.fullName,
      themeId,
      transitionEffect,
      dimPreviousPoints,
      publicVisibleSlides.length,
    ],
  );

  const safePresenterIdx = Math.max(
    0,
    Math.min(Math.max(0, slides.length - 1), presenterSlideIndex),
  );
  const currentPresenterSlide = slides[safePresenterIdx] || null;
  const currentPublicPointsTotal =
    currentPresenterSlide?.points?.filter((p) => p.trim().length > 0).length || 0;
  const visiblePoints = presState?.visiblePointCount ?? 0;

  const initialPointCountForSlide = (slide: PresentationSlide | undefined): number => {
    if (!slide) return 0;
    const pts = slide.points.filter((p) => p.trim().length > 0).length;
    if (pts === 0) return 0;
    if (slide.layout === 'title_cover') return pts;
    return 1;
  };

  const pushSlideToPublicIfVisible = useCallback(
    async (masterIdx: number, pointCountOverride?: number) => {
      const target = slides[masterIdx];
      if (!target) return;
      if (target.isSlideHidden) {
        // Hidden slide: keep presenter viewing it privately; leave public screen untouched!
        return;
      }
      const pubIdx = publicVisibleSlides.findIndex((ps) => ps.id === target.id);
      if (pubIdx >= 0) {
        await updateLiveControl({
          currentSlideIndex: pubIdx,
          visiblePointCount:
            typeof pointCountOverride === 'number'
              ? pointCountOverride
              : initialPointCountForSlide(target),
        });
      }
    },
    [slides, publicVisibleSlides, updateLiveControl],
  );

  const handleStartLive = async () => {
    if (slides.length === 0) return;
    const startIdx = Math.max(0, Math.min(slides.length - 1, safePresenterIdx));
    const startSlide = slides[startIdx];
    const firstPublicIdx = startSlide && !startSlide.isSlideHidden
      ? Math.max(0, publicVisibleSlides.findIndex((ps) => ps.id === startSlide.id))
      : 0;
    const targetPublicSlide = publicVisibleSlides[firstPublicIdx];
    setStageMode('live');
    setPresenterSlideIndex(startIdx);
    await updateLiveControl({
      isLive: true,
      currentSlideIndex: firstPublicIdx,
      visiblePointCount: initialPointCountForSlide(targetPublicSlide),
    });
  };

  const handleJumpToSlide = useCallback(
    async (idx: number) => {
      if (idx < 0 || idx >= slides.length) return;
      setEditingIndex(idx);
      setPresenterSlideIndex(idx);
      if (presState?.isLive && stageMode === 'live') {
        await pushSlideToPublicIfVisible(idx);
      }
    },
    [slides.length, presState?.isLive, stageMode, pushSlideToPublicIfVisible],
  );

  const handleLiveNextStep = useCallback(async () => {
    if (slides.length === 0) return;
    if (!presState?.isLive) {
      const next = Math.min(slides.length - 1, editingIndex + 1);
      setEditingIndex(next);
      setPresenterSlideIndex(next);
      return;
    }
    if (
      currentPresenterSlide &&
      !currentPresenterSlide.isSlideHidden &&
      visiblePoints < currentPublicPointsTotal
    ) {
      await updateLiveControl({ visiblePointCount: visiblePoints + 1 });
      return;
    }
    if (safePresenterIdx + 1 < slides.length) {
      const nextIdx = safePresenterIdx + 1;
      setEditingIndex(nextIdx);
      setPresenterSlideIndex(nextIdx);
      await pushSlideToPublicIfVisible(nextIdx);
    }
  }, [
    slides.length,
    presState?.isLive,
    editingIndex,
    currentPresenterSlide,
    visiblePoints,
    currentPublicPointsTotal,
    safePresenterIdx,
    updateLiveControl,
    pushSlideToPublicIfVisible,
  ]);

  const handleLivePrevStep = useCallback(async () => {
    if (slides.length === 0) return;
    if (!presState?.isLive) {
      const prev = Math.max(0, editingIndex - 1);
      setEditingIndex(prev);
      setPresenterSlideIndex(prev);
      return;
    }
    if (
      currentPresenterSlide &&
      !currentPresenterSlide.isSlideHidden &&
      visiblePoints > 1 &&
      currentPresenterSlide.layout !== 'title_cover'
    ) {
      await updateLiveControl({ visiblePointCount: visiblePoints - 1 });
      return;
    }
    if (safePresenterIdx > 0) {
      const prevIdx = safePresenterIdx - 1;
      const prevPts =
        slides[prevIdx]?.points?.filter((p) => p.trim().length > 0).length || 0;
      setEditingIndex(prevIdx);
      setPresenterSlideIndex(prevIdx);
      await pushSlideToPublicIfVisible(prevIdx, prevPts);
    }
  }, [
    slides,
    presState?.isLive,
    editingIndex,
    currentPresenterSlide,
    visiblePoints,
    safePresenterIdx,
    updateLiveControl,
    pushSlideToPublicIfVisible,
  ]);

  const openFullscreenMode = () => {
    setIsFullscreen(true);
    try {
      void document.documentElement.requestFullscreen?.().catch(() => {});
    } catch {
      // ignore iframe fullscreen restriction
    }
  };

  const closeFullscreenMode = useCallback(() => {
    setIsFullscreen(false);
    try {
      if (document.fullscreenElement) {
        void document.exitFullscreen?.().catch(() => {});
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!isFullscreen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }
      if (e.key === 'ArrowRight' || e.key === ' ' || e.key === 'PageDown' || e.key === 'ArrowDown') {
        e.preventDefault();
        void handleLiveNextStep();
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp' || e.key === 'ArrowUp') {
        e.preventDefault();
        void handleLivePrevStep();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeFullscreenMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, handleLiveNextStep, handleLivePrevStep, closeFullscreenMode]);

  const editingSlide = slides[editingIndex] || null;
  const stageShowsLive = stageMode === 'live' && Boolean(presState?.isLive);
  const displayedSlide = stageShowsLive ? currentPresenterSlide : editingSlide || currentPresenterSlide;
  const displayedSlideIndex = stageShowsLive ? safePresenterIdx : editingIndex;
  const displayedVisiblePoints = stageShowsLive
    ? displayedSlide?.isSlideHidden
      ? displayedSlide.points?.length || 0
      : visiblePoints
    : displayedSlide?.points?.length || 0;

  // Live poll tallies for displayedSlide (presenter always sees live counts)
  const displayedPollSummary = useMemo(() => {
    if (!displayedSlide) return { counts: [] as number[], total: 0 };
    const opts = (displayedSlide.interactionOptions || []).filter((o) => o.trim().length > 0);
    const matching = slideResponses.filter((r) => r.slideId === displayedSlide.id);
    const counts = opts.map(
      (_, idx) => matching.filter((r) => r.selectedOptionIndex === idx).length,
    );
    return { counts, total: matching.length };
  }, [displayedSlide, slideResponses]);

  // Debounced sync of anonymized pollCounts to public slide ONLY when showResultsToAudience is enabled
  useEffect(() => {
    if (!presState?.isLive || !currentPresenterSlide || currentPresenterSlide.isSlideHidden) return;
    if (currentPresenterSlide.interactionMode !== 'poll' || !currentPresenterSlide.showResultsToAudience) {
      return;
    }
    const opts = (currentPresenterSlide.interactionOptions || []).filter((o) => o.trim().length > 0);
    if (opts.length === 0) return;

    const matching = slideResponses.filter((r) => r.slideId === currentPresenterSlide.id);
    const nextCounts = opts.map(
      (_, idx) => matching.filter((r) => r.selectedOptionIndex === idx).length,
    );
    const existingPub = publicSlidesDocs.find((ps) => ps.id === currentPresenterSlide.id);
    if (!existingPub) return;

    const existingCounts = existingPub.pollCounts || [];
    const sameCounts =
      existingCounts.length === nextCounts.length &&
      nextCounts.every((v, i) => existingCounts[i] === v) &&
      existingPub.totalResponsesCount === matching.length;
    if (sameCounts) return;

    const timer = window.setTimeout(() => {
      void updateDoc(
        doc(db, 'publicPresentations', meeting.id, 'slides', currentPresenterSlide.id),
        {
          pollCounts: nextCounts,
          totalResponsesCount: matching.length,
          updatedAt: serverTimestamp(),
        },
      ).catch(() => {});
    }, 1000);

    return () => window.clearTimeout(timer);
  }, [
    meeting.id,
    presState?.isLive,
    currentPresenterSlide,
    slideResponses,
    publicSlidesDocs,
  ]);

  const handleToggleSlideInteractionOpen = async (slide: PresentationSlide) => {
    const nextOpen = !slide.interactionOpen;
    setSlides((prev) =>
      prev.map((s) => (s.id === slide.id ? { ...s, interactionOpen: nextOpen } : s)),
    );
    try {
      await updateDoc(doc(db, 'meetings', meeting.id, 'presenterSlides', slide.id), {
        interactionOpen: nextOpen,
        updatedAt: serverTimestamp(),
      });
      if (!slide.isSlideHidden) {
        await updateDoc(doc(db, 'publicPresentations', meeting.id, 'slides', slide.id), {
          interactionOpen: nextOpen,
          updatedAt: serverTimestamp(),
        });
      }
      setStatusMsg(
        nextOpen
          ? 'Dirisha la majibu/kura kwenye slide hii limefunguliwa.'
          : 'Dirisha la majibu/kura kwenye slide hii limefungwa.',
      );
    } catch {
      setErrorMsg('Imeshindwa kubadilisha hali ya ushiriki wa slide.');
    }
  };

  const handleToggleSlideResultsVisibility = async (slide: PresentationSlide) => {
    const nextShow = !slide.showResultsToAudience;
    const opts = (slide.interactionOptions || []).filter((o) => o.trim().length > 0);
    const matching = slideResponses.filter((r) => r.slideId === slide.id);
    const counts = opts.map(
      (_, idx) => matching.filter((r) => r.selectedOptionIndex === idx).length,
    );
    setSlides((prev) =>
      prev.map((s) => (s.id === slide.id ? { ...s, showResultsToAudience: nextShow } : s)),
    );
    try {
      await updateDoc(doc(db, 'meetings', meeting.id, 'presenterSlides', slide.id), {
        showResultsToAudience: nextShow,
        updatedAt: serverTimestamp(),
      });
      if (!slide.isSlideHidden) {
        await updateDoc(doc(db, 'publicPresentations', meeting.id, 'slides', slide.id), {
          showResultsToAudience: nextShow,
          pollCounts: nextShow ? counts : [],
          totalResponsesCount: nextShow ? matching.length : 0,
          updatedAt: serverTimestamp(),
        });
      }
      setStatusMsg(
        nextShow
          ? 'Matokeo ya jumla sasa yanaonekana kwenye skrini za wajumbe.'
          : 'Matokeo ya kura sasa yamefichwa — yanaonekana kwako pekee.',
      );
    } catch {
      setErrorMsg('Imeshindwa kubadilisha mwonekano wa matokeo.');
    }
  };

  const handleToggleAudioSession = async () => {
    if (audioBusy) return;
    setErrorMsg(null);
    setAudioBusy(true);
    try {
      if (presState?.audioSessionActive) {
        broadcasterRef.current?.stop();
        broadcasterRef.current = null;
        audioStartedByClickRef.current = false;
        setAudioNeedsUnlock(false);
        await updateLiveControl({
          audioSessionActive: false,
          presenterMicOn: false,
          approvedSpeakerId: '',
          approvedSpeakerName: '',
        });
        setStatusMsg('Sauti ya kikao mtandaoni imezimwa.');
      } else {
        const nextEpoch = (presState?.audioSessionEpoch || 0) + 1;
        const broadcaster = new PresenterAudioBroadcaster((cnt) => setAudioConnectedCount(cnt));
        const res = await broadcaster.start(nextEpoch, true, meeting.id, '');
        broadcasterRef.current = broadcaster;
        audioStartedByClickRef.current = true;
        setAudioNeedsUnlock(false);
        await updateLiveControl({
          isLive: true,
          audioSessionActive: true,
          presenterMicOn: res.micActive,
          approvedSpeakerId: '',
          approvedSpeakerName: '',
          audioSessionEpoch: nextEpoch,
        });
        if (!res.micActive && res.micError) {
          setErrorMsg(res.micError);
        }
        setStatusMsg(
          res.micActive
            ? 'Sauti ya kikao imewashwa — wajumbe wanaweza kukusikia wakijiunga.'
            : 'Sauti ya kikao imewashwa (Bofya "Washa Maiki Yangu" na uruhusu kipaza sauti kwenye kivinjari).',
        );
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kuwasha sauti ya kikao.');
    } finally {
      setAudioBusy(false);
    }
  };

  const handleUnlockPresenterAudio = async () => {
    if (!presState?.audioSessionActive) return;
    setErrorMsg(null);
    try {
      if (!broadcasterRef.current) {
        const broadcaster = new PresenterAudioBroadcaster((cnt) => setAudioConnectedCount(cnt));
        await broadcaster.start(
          presState.audioSessionEpoch || 1,
          false,
          meeting.id,
          presState.approvedSpeakerId || '',
        );
        broadcasterRef.current = broadcaster;
      } else {
        await broadcasterRef.current.unlockPlayback();
      }
      audioStartedByClickRef.current = true;
      setAudioNeedsUnlock(false);
      setStatusMsg('Spika na mfumo wa sauti wa mwasilishaji umeunganishwa kikamilifu.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kuunganisha spika.');
    }
  };

  const handleTogglePresenterMic = async () => {
    if (!presState?.audioSessionActive) return;
    const nextMic = !presState.presenterMicOn;
    setErrorMsg(null);
    try {
      if (!broadcasterRef.current) {
        const broadcaster = new PresenterAudioBroadcaster((cnt) => setAudioConnectedCount(cnt));
        const res = await broadcaster.start(
          presState.audioSessionEpoch || 1,
          nextMic,
          meeting.id,
          presState.approvedSpeakerId || '',
        );
        broadcasterRef.current = broadcaster;
        audioStartedByClickRef.current = true;
        setAudioNeedsUnlock(false);
        await updateLiveControl({ presenterMicOn: res.micActive });
        if (!res.micActive && res.micError) {
          setErrorMsg(res.micError);
        } else {
          setStatusMsg(res.micActive ? 'Maiki yako iko hewani.' : 'Maiki yako imezimwa (Mute).');
        }
        return;
      }

      await broadcasterRef.current.unlockPlayback();
      await broadcasterRef.current.setPresenterMic(nextMic);
      audioStartedByClickRef.current = true;
      setAudioNeedsUnlock(false);
      await updateLiveControl({ presenterMicOn: nextMic });
      setStatusMsg(nextMic ? 'Maiki yako iko hewani.' : 'Maiki yako imezimwa (Mute).');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Ruhusu matumizi ya kipaza sauti (Microphone) kwenye kivinjari chako.',
      );
    }
  };

  const handleApproveSpeaker = async (hand: AudioHandDoc) => {
    if (!presState?.audioSessionActive) return;
    setErrorMsg(null);
    try {
      if (!broadcasterRef.current) {
        const broadcaster = new PresenterAudioBroadcaster((cnt) => setAudioConnectedCount(cnt));
        await broadcaster.start(
          presState.audioSessionEpoch || 1,
          false,
          meeting.id,
          hand.viewerId,
        );
        broadcasterRef.current = broadcaster;
      } else {
        broadcasterRef.current.setApprovedSpeaker(hand.viewerId);
        await broadcasterRef.current.unlockPlayback();
      }
      audioStartedByClickRef.current = true;
      setAudioNeedsUnlock(false);
      await updateLiveControl({
        approvedSpeakerId: hand.viewerId,
        approvedSpeakerName: hand.viewerName,
      });
      await updateDoc(doc(db, 'meetings', meeting.id, 'audioHands', hand.viewerId), {
        status: 'speaking',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
      setStatusMsg(`${hand.viewerName} ameruhusiwa kuongea na kusikika kwa wote.`);
    } catch {
      setErrorMsg('Imeshindwa kumruhusu mchangiaji.');
    }
  };

  const handleClearApprovedSpeaker = async () => {
    const prevId = presState?.approvedSpeakerId;
    broadcasterRef.current?.setApprovedSpeaker('');
    await updateLiveControl({
      approvedSpeakerId: '',
      approvedSpeakerName: '',
    });
    if (prevId) {
      await deleteDoc(doc(db, 'meetings', meeting.id, 'audioHands', prevId)).catch(() => {});
    }
    setStatusMsg('Mchangiaji amemaliza — sauti imerudi kwa Mwasilishaji pekee.');
  };

  const handleDismissHand = async (viewerId: string) => {
    await deleteDoc(doc(db, 'meetings', meeting.id, 'audioHands', viewerId)).catch(() => {});
  };

  const handleExportResponsesCsv = (rowsToExport: SlideResponseDoc[]) => {
    const escape = (val: string) => `"${String(val || '').replace(/"/g, '""')}"`;
    const headers = [
      'SN',
      'Slide',
      'Aina',
      'Majina ya Mjumbe',
      'Nafasi / Reg No',
      'Chaguo / Jibu',
    ];
    const lines = [
      headers.map(escape).join(','),
      ...rowsToExport.map((r, i) => {
        const slideTitle = slides.find((s) => s.id === r.slideId)?.title || `Slide ${r.slideIndex + 1}`;
        const val = r.responseType === 'poll' ? r.selectedOption : r.answerText;
        return [
          String(i + 1),
          slideTitle,
          r.responseType === 'poll' ? 'Kura/Uchaguzi' : 'Swali/Mchango',
          r.viewerName,
          r.viewerRoleLabel,
          val,
        ]
          .map(escape)
          .join(',');
      }),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Majibu_Kura_${meeting.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const interactiveSlidesList = useMemo(
    () => slides.filter((s) => (s.interactionMode || 'none') !== 'none'),
    [slides],
  );

  const selectedResultsSlide = useMemo(() => {
    if (resultsSlideFilter === 'all') return null;
    if (resultsSlideFilter === 'active') {
      if (displayedSlide && (displayedSlide.interactionMode || 'none') !== 'none') {
        return displayedSlide;
      }
      return interactiveSlidesList[0] || null;
    }
    return slides.find((s) => s.id === resultsSlideFilter) || null;
  }, [resultsSlideFilter, displayedSlide, interactiveSlidesList, slides]);

  const filteredResponses = useMemo(() => {
    if (!selectedResultsSlide) return slideResponses;
    return slideResponses.filter((r) => r.slideId === selectedResultsSlide.id);
  }, [slideResponses, selectedResultsSlide]);

  return (
    <div className="space-y-6">
      {/* FULLSCREEN CINEMA PRESENTER MODE */}
      {isFullscreen && displayedSlide && (
        <div className="fixed inset-0 z-[100] bg-slate-950 text-white flex flex-col justify-between p-3 sm:p-6 overflow-y-auto">
          <div className="max-w-6xl w-full mx-auto flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex items-center gap-3">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md border ${
                  presState?.isLive
                    ? 'bg-emerald-900/60 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-amber-300 border-amber-500/30'
                }`}
              >
                <Radio className={`w-3.5 h-3.5 ${presState?.isLive ? 'animate-pulse' : ''}`} />
                {presState?.isLive ? 'MUBASHARA (LIVE)' : 'UHAKIKI WA PRESENTER'}
              </span>
              <span className="text-xs font-mono-tabular text-slate-300">
                Slide {displayedSlideIndex + 1} / {slides.length} · Watazamaji: {viewers.length}
              </span>
              {presState?.audioSessionActive && (
                <button
                  type="button"
                  onClick={() => void handleTogglePresenterMic()}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold rounded-md ${
                    presState.presenterMicOn
                      ? 'bg-emerald-600 text-white'
                      : 'bg-slate-800 text-rose-300 border border-rose-500/40'
                  }`}
                >
                  {presState.presenterMicOn ? (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Maiki Hewani
                    </>
                  ) : (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Maiki Imezimwa
                    </>
                  )}
                </button>
              )}
              {presState?.audioSessionActive && presState.approvedSpeakerId && (
                <button
                  type="button"
                  onClick={() => void handleClearApprovedSpeaker()}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-amber-400 text-slate-950 rounded-md"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Mchangiaji: {presState.approvedSpeakerName} (Zima)
                </button>
              )}
              {presState?.audioSessionActive && !presState.approvedSpeakerId && audioHands.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleApproveSpeaker(audioHands[0])}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-bold bg-blue-600 text-white rounded-md"
                >
                  <Hand className="w-3.5 h-3.5 text-amber-300" />
                  Ruhusu {audioHands[0].viewerName} ({audioHands.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowNotesInFullscreen((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-slate-800 hover:bg-slate-700 border border-white/15 rounded-lg"
              >
                <StickyNote className="w-3.5 h-3.5 text-amber-400" />
                {showNotesInFullscreen ? 'Ficha Madondoo' : 'Onyesha Madondoo'}
              </button>
              <button
                type="button"
                onClick={closeFullscreenMode}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-rose-700 hover:bg-rose-800 rounded-lg"
              >
                <Minimize2 className="w-3.5 h-3.5" />
                Punguza Skrini (Esc)
              </button>
            </div>
          </div>

          <div className="max-w-6xl w-full mx-auto my-auto py-4">
            <PresentationSlideStage
              slide={displayedSlide}
              slideIndex={displayedSlideIndex}
              totalSlides={slides.length}
              visiblePointCount={displayedVisiblePoints}
              showAllPoints={!presState?.isLive || Boolean(displayedSlide.isSlideHidden)}
              isPresenterView
              presenterPollCounts={displayedPollSummary.counts}
              presenterTotalResponses={displayedPollSummary.total}
              themeId={themeId}
              globalTransition={transitionEffect}
              dimPreviousPoints={dimPreviousPoints}
              officeName={meeting.officeName}
              presenterName={presenterName || userAccount?.fullName}
              academicYear={branding.academicYear}
              udomLogoDataUrl={branding.udomLogoDataUrl}
              udosoLogoDataUrl={branding.udosoLogoDataUrl}
              headerBarColors={branding.headerBarColors}
              size="fullscreen"
            />
          </div>

          <div className="max-w-6xl w-full mx-auto space-y-3 pt-2">
            {showNotesInFullscreen && displayedSlide.notes && (
              <div className="bg-slate-900/90 border border-amber-400/30 rounded-xl px-4 py-2.5 text-xs text-amber-100">
                <span className="font-bold text-amber-300 uppercase tracking-wider mr-2">
                  Madondoo ya Msemaji (Yako Pekee):
                </span>
                {displayedSlide.notes}
              </div>
            )}

            <div className="bg-slate-900/95 border border-white/15 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
                {slides.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => void handleJumpToSlide(idx)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono-tabular font-bold rounded-md border ${
                      displayedSlideIndex === idx
                        ? 'bg-amber-400 text-slate-950 border-amber-400'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    }`}
                  >
                    {s.isSlideHidden && <EyeOff className="w-3 h-3 text-rose-400" />}
                    {idx + 1}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {!presState?.isLive ? (
                  <button
                    type="button"
                    onClick={() => void handleStartLive()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Anza Live
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void updateLiveControl({ isLive: false })}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold bg-rose-700 hover:bg-rose-800 rounded-lg"
                  >
                    <Square className="w-3.5 h-3.5" />
                    Simamisha
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => void handleLivePrevStep()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 rounded-lg"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Nyuma
                </button>
                {presState?.isLive &&
                  !displayedSlide.isSlideHidden &&
                  visiblePoints < currentPublicPointsTotal && (
                    <button
                      type="button"
                      onClick={() =>
                        void updateLiveControl({ visiblePointCount: currentPublicPointsTotal })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 rounded-lg"
                    >
                      Hoja Zote
                    </button>
                  )}
                <button
                  type="button"
                  onClick={() => void handleLiveNextStep()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg"
                >
                  {presState?.isLive &&
                  !displayedSlide.isSlideHidden &&
                  visiblePoints < currentPublicPointsTotal
                    ? 'Hoja Ijayo'
                    : 'Slide Ijayo'}
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TOP PRESENTER LARGE LIVE STAGE */}
      {slides.length > 0 && displayedSlide && (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 sm:p-5 space-y-4 text-white">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-md border ${
                  presState?.isLive
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-800 text-slate-300 border-slate-700'
                }`}
              >
                <Radio className={`w-3.5 h-3.5 ${presState?.isLive ? 'animate-pulse' : ''}`} />
                {presState?.isLive ? 'SKRINI YA LIVE (MUBASHARA)' : 'SKRINI YA MAANDALIZI'}
              </span>

              {presState?.isLive && (
                <div className="inline-flex p-0.5 bg-slate-800 rounded-lg text-[11px]">
                  <button
                    type="button"
                    onClick={() => setStageMode('live')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      stageMode === 'live' ? 'bg-blue-700 text-white' : 'text-slate-300'
                    }`}
                  >
                    Skrini ya Wajumbe
                  </button>
                  <button
                    type="button"
                    onClick={() => setStageMode('editor_preview')}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      stageMode === 'editor_preview' ? 'bg-blue-700 text-white' : 'text-slate-300'
                    }`}
                  >
                    Hakiki Unayohariri
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!presState?.isLive ? (
                <button
                  type="button"
                  onClick={() => void handleStartLive()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  <Play className="w-3.5 h-3.5" />
                  Anza Wasilisho Live
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void updateLiveControl({ isLive: false })}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg"
                >
                  <Square className="w-3.5 h-3.5" />
                  Simamisha Live
                </button>
              )}

              <button
                type="button"
                onClick={openFullscreenMode}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                <Maximize2 className="w-3.5 h-3.5" />
                Kuza Skrini (Fullscreen)
              </button>
            </div>
          </div>

          <PresentationSlideStage
            slide={displayedSlide}
            slideIndex={displayedSlideIndex}
            totalSlides={slides.length}
            visiblePointCount={displayedVisiblePoints}
            showAllPoints={!stageShowsLive || Boolean(displayedSlide.isSlideHidden)}
            isPresenterView
            presenterPollCounts={displayedPollSummary.counts}
            presenterTotalResponses={displayedPollSummary.total}
            themeId={themeId}
            globalTransition={transitionEffect}
            dimPreviousPoints={dimPreviousPoints}
            officeName={meeting.officeName}
            presenterName={presenterName || userAccount?.fullName}
            academicYear={branding.academicYear}
            udomLogoDataUrl={branding.udomLogoDataUrl}
            udosoLogoDataUrl={branding.udosoLogoDataUrl}
            headerBarColors={branding.headerBarColors}
            size="stage"
          />

          {/* Quick Live Interaction & Audio Floor Control Strip right below the stage */}
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-800/70 border border-slate-700 rounded-xl px-3.5 py-2.5 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={audioBusy}
                onClick={() => void handleToggleAudioSession()}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg ${
                  presState?.audioSessionActive
                    ? 'bg-rose-700 hover:bg-rose-800 text-white'
                    : 'bg-blue-700 hover:bg-blue-600 text-white'
                }`}
              >
                <Volume2 className="w-3.5 h-3.5" />
                {presState?.audioSessionActive
                  ? `Zima Sauti Online (${audioConnectedCount})`
                  : 'Washa Sauti ya Kikao Online'}
              </button>

              {presState?.audioSessionActive && (
                <button
                  type="button"
                  onClick={() => void handleTogglePresenterMic()}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg ${
                    presState.presenterMicOn
                      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                      : 'bg-slate-700 hover:bg-slate-600 text-amber-200'
                  }`}
                >
                  {presState.presenterMicOn ? (
                    <>
                      <Mic className="w-3.5 h-3.5" />
                      Maiki Yangu: IKO HEWANI
                    </>
                  ) : (
                    <>
                      <MicOff className="w-3.5 h-3.5" />
                      Maiki Yangu: IMEZIMWA
                    </>
                  )}
                </button>
              )}

              {presState?.audioSessionActive && audioNeedsUnlock && (
                <button
                  type="button"
                  onClick={() => void handleUnlockPresenterAudio()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg animate-pulse"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  Fungua Spika ya Kifaa Hiki
                </button>
              )}

              {presState?.audioSessionActive && presState.approvedSpeakerId && (
                <button
                  type="button"
                  onClick={() => void handleClearApprovedSpeaker()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 font-bold bg-amber-400 text-slate-950 rounded-lg"
                >
                  <X className="w-3.5 h-3.5" />
                  Maliza Mchangiaji ({presState.approvedSpeakerName})
                </button>
              )}
            </div>

            {displayedSlide.interactionMode && displayedSlide.interactionMode !== 'none' && (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleToggleSlideInteractionOpen(displayedSlide)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold rounded-lg ${
                    displayedSlide.interactionOpen
                      ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                      : 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                  }`}
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                  {displayedSlide.interactionOpen ? 'Ushiriki: WAZI (Funga)' : 'Ushiriki: UMEFUNGWA (Fungua)'}
                </button>
                {displayedSlide.interactionMode === 'poll' && (
                  <button
                    type="button"
                    onClick={() => void handleToggleSlideResultsVisibility(displayedSlide)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 font-semibold bg-slate-700 hover:bg-slate-600 text-white rounded-lg"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    {displayedSlide.showResultsToAudience
                      ? 'Matokeo: YANAONEKANA'
                      : 'Matokeo: SIRI KWAKO'}
                  </button>
                )}
              </div>
            )}
          </div>

          {displayedSlide.notes && (
            <div className="bg-slate-800/80 border border-amber-400/25 rounded-lg px-3.5 py-2 text-xs text-amber-100 flex items-start gap-2">
              <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <span className="font-bold text-amber-300 mr-1.5">
                  Madondoo Yako (Yamelindwa — Hayatumwi Kwa Wajumbe):
                </span>
                {displayedSlide.notes}
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
              {slides.map((s, idx) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => void handleJumpToSlide(idx)}
                  title={s.title}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-mono-tabular font-bold rounded-md border shrink-0 ${
                    displayedSlideIndex === idx
                      ? 'bg-amber-400 text-slate-950 border-amber-400'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                >
                  {s.isSlideHidden && <EyeOff className="w-3 h-3 text-rose-400" />}
                  {idx + 1}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleLivePrevStep()}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 rounded-lg"
              >
                <ChevronLeft className="w-4 h-4" />
                Nyuma
              </button>
              {presState?.isLive && !displayedSlide.isSlideHidden && (
                <button
                  type="button"
                  onClick={() =>
                    void updateLiveControl({ visiblePointCount: currentPublicPointsTotal })
                  }
                  disabled={visiblePoints >= currentPublicPointsTotal}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 rounded-lg disabled:opacity-40"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Hoja Zote
                </button>
              )}
              <button
                type="button"
                onClick={() => void handleLiveNextStep()}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-lg"
              >
                {presState?.isLive &&
                !displayedSlide.isSlideHidden &&
                visiblePoints < currentPublicPointsTotal
                  ? 'Hoja Ijayo'
                  : 'Slide Ijayo'}
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS, DECK IMPORTS & PUBLIC LIVE QR CODE */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
            <div className="flex items-center gap-2">
              <MonitorPlay className="w-4 h-4 text-blue-900" />
              <h3 className="text-sm font-bold text-slate-900">
                Mipangilio ya Wasilisho, Uhuishaji (Animations) &amp; Upakiaji
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
              <ShieldCheck className="w-3.5 h-3.5" />
              Siri za Msemaji Zimelindwa
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Jina la Mtoa Mada
              </label>
              <input
                type="text"
                value={presenterName}
                onChange={(e) => setPresenterName(e.target.value)}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mwonekano (Theme ya Projector)
              </label>
              <select
                value={themeId}
                onChange={(e) => {
                  const val = e.target.value as PresentationThemeId;
                  setThemeId(val);
                  if (presState) {
                    void updateDoc(doc(db, 'publicPresentations', meeting.id), {
                      themeId: val,
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {PRESENTATION_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                Mtindo wa Maandishi Kuingia (Animation)
              </label>
              <select
                value={transitionEffect}
                onChange={(e) => {
                  const val = e.target.value as PresentationTransitionEffect;
                  setTransitionEffect(val);
                  if (presState) {
                    void updateDoc(doc(db, 'publicPresentations', meeting.id), {
                      transitionEffect: val,
                      updatedAt: serverTimestamp(),
                    }).catch(() => {});
                  }
                }}
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
              >
                {TRANSITION_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={dimPreviousPoints}
              onChange={(e) => {
                const checked = e.target.checked;
                setDimPreviousPoints(checked);
                if (presState) {
                  void updateDoc(doc(db, 'publicPresentations', meeting.id), {
                    dimPreviousPoints: checked,
                    updatedAt: serverTimestamp(),
                  }).catch(() => {});
                }
              }}
            />
            <span>
              Fifisha hoja zilizopita ili mjumbe aone kwa urahisi hoja inayozungumzwa sasa
            </span>
          </label>

          {slides.length === 0 && (
            <div className="bg-slate-50 border border-dashed border-slate-300 rounded-xl p-6 text-center space-y-2">
              <p className="text-xs font-semibold text-slate-800">
                Bado hakuna slides za wasilisho kwa kikao hiki.
              </p>
              <p className="text-[11px] text-slate-500">
                Tengeneza moja kwa moja kutoka kwenye Agenda (pamoja na Slide ya Karibuni &amp; Asanteni), au pakia PowerPoint (.pptx) / Picha za slides.
              </p>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-200">
            <button
              type="button"
              disabled={savingDeck || importingFile}
              onClick={() => void handleGenerateFromAgendas()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Tengeneza Kutoka Agenda + Shukrani
            </button>

            <button
              type="button"
              disabled={savingDeck || importingFile}
              onClick={() => void handleAddWelcomeAndThankYou()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-950 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-lg disabled:opacity-50"
            >
              <Award className="w-3.5 h-3.5" />
              Ongeza Ukaribisho &amp; Shukrani
            </button>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer">
              <FileUp className="w-3.5 h-3.5 text-blue-900" />
              {importingFile ? 'Inachakata...' : 'Pakia PowerPoint (.pptx)'}
              <input
                type="file"
                accept=".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation"
                className="hidden"
                onChange={(e) => void handleUploadPptx(e.target.files?.[0])}
              />
            </label>

            <label className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg cursor-pointer">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
              Pakia Picha za Slides
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={(e) => void handleUploadSlideImages(e.target.files)}
              />
            </label>
          </div>
        </div>

        {/* Shareable Live Presentation QR */}
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-5 flex flex-col items-center text-center justify-between space-y-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-900">
              <QrCode className="w-4 h-4 text-blue-900" />
              QR Code ya Kuangalia Live
            </div>
            <p className="text-[11px] text-slate-500">
              Wajumbe wakiscan wanaona slides za umma pekee bila kulogin — hawawezi kuingia portal kuu wala kuona siri zako.
            </p>
          </div>

          {liveQrDataUrl ? (
            <img
              src={liveQrDataUrl}
              alt="QR ya Live Presentation"
              className="w-40 h-40 object-contain border border-slate-200 rounded-lg p-2 bg-white"
            />
          ) : (
            <div className="w-40 h-40 bg-slate-100 rounded-lg flex items-center justify-center text-xs text-slate-400">
              Inatengeneza QR...
            </div>
          )}

          <p className="w-full text-[10px] font-mono-tabular text-slate-500 bg-slate-50 border border-slate-200 rounded-md px-2.5 py-1.5 break-all">
            {liveShareUrl}
          </p>

          <div className="w-full flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(liveShareUrl);
                setStatusMsg('Link ya Live Presentation imenakiliwa.');
              }}
              className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              <Copy className="w-3.5 h-3.5" />
              Nakili Link
            </button>
            {liveQrDataUrl && (
              <a
                href={liveQrDataUrl}
                download={`QR_Live_${meeting.id}.png`}
                className="flex-1 inline-flex items-center justify-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Pakua QR
              </a>
            )}
          </div>
        </div>
      </div>

      {statusMsg && (
        <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">
          {errorMsg}
        </div>
      )}

      {/* SLIDE LIST & FULL EDITOR */}
      {slides.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-900">Slides ({slides.length})</p>
              <button
                type="button"
                onClick={() => void handleAddBlankSlide()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-blue-900 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100"
              >
                <Plus className="w-3 h-3" />
                Slide Mpya
              </button>
            </div>
            <div className="space-y-1.5 max-h-[540px] overflow-y-auto">
              {slides.map((s, idx) => {
                const isLiveNow =
                  presState?.isLive &&
                  !s.isSlideHidden &&
                  publicVisibleSlides[presState.currentSlideIndex]?.id === s.id;
                return (
                  <div
                    key={s.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer ${
                      editingIndex === idx
                        ? 'border-blue-900 bg-blue-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                    onClick={() => {
                      setEditingIndex(idx);
                      setPresenterSlideIndex(idx);
                      if (presState?.isLive && stageMode === 'live') {
                        void pushSlideToPublicIfVisible(idx);
                      }
                    }}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        {s.isSlideHidden && (
                          <span title="Slide hii imefichwa kwa wajumbe" className="inline-flex shrink-0">
                            <EyeOff className="w-3.5 h-3.5 text-rose-600" />
                          </span>
                        )}
                        <p className="font-semibold text-slate-900 truncate">
                          {idx + 1}. {s.title}
                        </p>
                      </div>
                      <p className="text-[10px] text-slate-500">
                        {s.isSlideHidden
                          ? 'SIRI (Kwako Pekee)'
                          : s.layout === 'title_cover'
                            ? 'Ukaribisho'
                            : s.layout === 'thank_you'
                              ? 'Shukrani'
                              : `Hoja ${s.points.length}`}
                        {(s.privatePoints?.length || 0) > 0 ? ` + ${s.privatePoints?.length} Siri` : ''}
                        {isLiveNow ? ' · LIVE SASA' : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-0.5 shrink-0">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMoveSlide(idx, -1);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30"
                        title="Pandisha juu"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === slides.length - 1}
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleMoveSlide(idx, 1);
                        }}
                        className="p-1 text-slate-400 hover:text-slate-800 disabled:opacity-30"
                        title="Shusha chini"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleDuplicateSlide(idx);
                        }}
                        className="p-1 text-slate-400 hover:text-blue-900"
                        title="Nakili slide"
                      >
                        <CopyPlus className="w-3.5 h-3.5" />
                      </button>
                      {slides.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void handleDeleteSlide(s);
                          }}
                          className="p-1 text-slate-400 hover:text-red-700"
                          title="Futa slide"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {editingSlide && (
            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3">
                <h4 className="text-sm font-bold text-slate-900">
                  Hariri Slide #{editingIndex + 1}
                </h4>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer">
                    <ImageIcon className="w-3.5 h-3.5 text-blue-900" />
                    {editingSlide.imageDataUrl ? 'Badilisha Picha' : 'Weka Picha'}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void handleAttachImageToEditingSlide(e.target.files?.[0])}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={savingDeck}
                    onClick={() => void handleSaveSingleSlide(editingSlide)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Hifadhi Slide
                  </button>
                </div>
              </div>

              {/* Hide Whole Slide Toggle */}
              <label className="flex items-center justify-between gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50 cursor-pointer">
                <div className="flex items-center gap-2.5">
                  <EyeOff className="w-4 h-4 text-rose-700 shrink-0" />
                  <div>
                    <p className="text-xs font-bold text-slate-900">
                      Ficha Slide Nzima Kwa Wajumbe (Ionekane Kwako Tu)
                    </p>
                    <p className="text-[11px] text-slate-600">
                      Ukiwasha hii, slide hii haitatumwa kabisa kwenye simu za wajumbe — utaiona kwenye skrini yako pekee.
                    </p>
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={Boolean(editingSlide.isSlideHidden)}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setSlides((prev) =>
                      prev.map((s, idx) =>
                        idx === editingIndex ? { ...s, isSlideHidden: checked } : s,
                      ),
                    );
                  }}
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kichwa cha Slide
                  </label>
                  <input
                    type="text"
                    value={editingSlide.title}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, idx) =>
                          idx === editingIndex ? { ...s, title: e.target.value } : s,
                        ),
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kichwa Kidogo (Subtitle / Mahali / Muda)
                  </label>
                  <input
                    type="text"
                    value={editingSlide.subtitle || ''}
                    placeholder="Mfano: Ukumbi wa LRA-01 · Saa 10:00"
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, idx) =>
                          idx === editingIndex ? { ...s, subtitle: e.target.value } : s,
                        ),
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Mpangilio (Layout)
                  </label>
                  <select
                    value={editingSlide.layout}
                    onChange={(e) =>
                      setSlides((prev) =>
                        prev.map((s, idx) =>
                          idx === editingIndex
                            ? { ...s, layout: e.target.value as PresentationSlide['layout'] }
                            : s,
                        ),
                      )
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="bullets">Hoja Moja Baada ya Nyingine (Bullets)</option>
                    <option value="title_cover">Ukaribisho &amp; Walioitisha Kikao (Cover)</option>
                    <option value="thank_you">Shukrani za Mwisho (Thank You)</option>
                    <option value="split">Hoja + Picha Pembeni (Split)</option>
                    <option value="image_focus">Picha Kubwa (Image Focus)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Uhuishaji Maalumu wa Slide Hii (Hiari)
                  </label>
                  <select
                    value={editingSlide.transitionEffect || ''}
                    onChange={(e) => {
                      const val = e.target.value as PresentationTransitionEffect | '';
                      setSlides((prev) =>
                        prev.map((s, idx) =>
                          idx === editingIndex
                            ? { ...s, transitionEffect: val || undefined }
                            : s,
                        ),
                      );
                    }}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="">Tumia Mtindo wa Wasilisho Lote</option>
                    {TRANSITION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  {editingSlide.layout === 'title_cover'
                    ? 'Wahusika Walioitisha Kikao, Vyeo Vyao & Walengwa (Wanaonekana kwa Wote)'
                    : editingSlide.layout === 'thank_you'
                      ? 'Ujumbe wa Shukrani, Walioitisha & Maazimio (Wanaonekana kwa Wote)'
                      : 'Hoja za Umma (Wajumbe Wote Wataona Hizi Kwenye Simu & Projector)'}
                </label>
                <textarea
                  rows={4}
                  value={editingSlide.points.join('\n')}
                  onChange={(e) =>
                    setSlides((prev) =>
                      prev.map((s, idx) =>
                        idx === editingIndex
                          ? { ...s, points: e.target.value.split('\n') }
                          : s,
                      ),
                    )
                  }
                  placeholder="Andika hoja 1 kwa kila mstari..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-sans"
                />
              </div>

              {/* Interactive Audience Participation (Poll/Election or Q&A) */}
              <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-950">
                    <BarChart3 className="w-4 h-4 text-blue-900" />
                    Ushiriki wa Wajumbe Kwenye Slide Hii (Swali au Kura / Uchaguzi)
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Aina ya Ushiriki
                    </label>
                    <select
                      value={editingSlide.interactionMode || 'none'}
                      onChange={(e) => {
                        const mode = e.target.value as SlideInteractionMode;
                        setSlides((prev) =>
                          prev.map((s, idx) =>
                            idx === editingIndex
                              ? {
                                  ...s,
                                  interactionMode: mode,
                                  interactionOpen: s.interactionOpen ?? true,
                                  interactionOptions:
                                    mode === 'poll' && (!s.interactionOptions || s.interactionOptions.length === 0)
                                      ? ['Ndiyo', 'Hapana', 'Nashauri Turekebishe']
                                      : s.interactionOptions,
                                }
                              : s,
                          ),
                        );
                      }}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                    >
                      <option value="none">Hakuna Ushiriki (Slide ya Kawaida)</option>
                      <option value="poll">Kura / Uchaguzi (Chaguo la Wajumbe)</option>
                      <option value="qa">Swali la Maandishi (Wajumbe Waandike Majibu)</option>
                    </select>
                  </div>

                  {(editingSlide.interactionMode || 'none') !== 'none' && (
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Swali au Maelekezo Kwa Wajumbe
                      </label>
                      <input
                        type="text"
                        value={editingSlide.interactionQuestion || ''}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s, idx) =>
                              idx === editingIndex
                                ? { ...s, interactionQuestion: e.target.value }
                                : s,
                            ),
                          )
                        }
                        placeholder="Mfano: Je, tunapitisha mpango huu?"
                        className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white"
                      />
                    </div>
                  )}
                </div>

                {editingSlide.interactionMode === 'poll' && (
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Machaguo ya Kura / Majina ya Wagombea (Chaguo 1 kwa kila mstari, hadi 12)
                    </label>
                    <textarea
                      rows={3}
                      value={(editingSlide.interactionOptions || []).join('\n')}
                      onChange={(e) =>
                        setSlides((prev) =>
                          prev.map((s, idx) =>
                            idx === editingIndex
                              ? { ...s, interactionOptions: e.target.value.split('\n') }
                              : s,
                          ),
                        )
                      }
                      placeholder={'Mfano:\nNdiyo\nHapana\nKujizuia'}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white font-sans"
                    />
                  </div>
                )}

                {(editingSlide.interactionMode || 'none') !== 'none' && (
                  <div className="flex flex-wrap gap-4 pt-1">
                    <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={editingSlide.interactionOpen ?? true}
                        onChange={(e) =>
                          setSlides((prev) =>
                            prev.map((s, idx) =>
                              idx === editingIndex
                                ? { ...s, interactionOpen: e.target.checked }
                                : s,
                            ),
                          )
                        }
                      />
                      <span>Ruhusu wajumbe wajibu / wapige kura sasa</span>
                    </label>

                    {editingSlide.interactionMode === 'poll' && (
                      <label className="inline-flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(editingSlide.showResultsToAudience)}
                          onChange={(e) =>
                            setSlides((prev) =>
                              prev.map((s, idx) =>
                                idx === editingIndex
                                  ? { ...s, showResultsToAudience: e.target.checked }
                                  : s,
                              ),
                            )
                          }
                        />
                        <span>Onyesha matokeo ya jumla (%) kwenye skrini za wajumbe</span>
                      </label>
                    )}
                  </div>
                )}
              </div>

              {/* Presenter-ONLY Private Points inside the same slide */}
              <div className="bg-amber-50/70 border border-amber-300 rounded-xl p-3.5 space-y-2">
                <label className="flex items-center gap-1.5 text-xs font-bold text-amber-950">
                  <Lock className="w-3.5 h-3.5 text-amber-800" />
                  Maneno ya Siri Kwenye Slide Hii (Yanaonekana Kwenye Skrini Yako TU — Wajumbe Hawaoni!)
                </label>
                <textarea
                  rows={3}
                  value={(editingSlide.privatePoints || []).join('\n')}
                  onChange={(e) =>
                    setSlides((prev) =>
                      prev.map((s, idx) =>
                        idx === editingIndex
                          ? { ...s, privatePoints: e.target.value.split('\n') }
                          : s,
                      ),
                    )
                  }
                  placeholder="Andika maelezo au takwimu za siri unazotaka zionekane kwako pekee juu ya slide hii..."
                  className="w-full px-3 py-2 text-xs border border-amber-300 rounded-lg font-sans bg-white"
                />
              </div>

              <div>
                <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-700 mb-1">
                  <Lock className="w-3.5 h-3.5 text-slate-500" />
                  Madondoo ya Msemaji (Speaker Notes — Zimefichwa Kwa Wajumbe)
                </label>
                <textarea
                  rows={2}
                  value={editingSlide.notes || ''}
                  onChange={(e) =>
                    setSlides((prev) =>
                      prev.map((s, idx) =>
                        idx === editingIndex ? { ...s, notes: e.target.value } : s,
                      ),
                    )
                  }
                  placeholder="Andika vikumbusho vyako vya kuzungumza ukiwa kwenye slide hii..."
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg font-sans bg-slate-50"
                />
              </div>

              {editingSlide.imageDataUrl && (
                <div className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg">
                  <img
                    src={editingSlide.imageDataUrl}
                    alt="Slide media"
                    className="w-24 h-16 object-contain bg-white rounded border border-slate-200"
                  />
                  <span className="text-xs text-slate-600 flex-1">
                    Picha imepakiwa kwenye slide hii.
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setSlides((prev) =>
                        prev.map((s, idx) =>
                          idx === editingIndex ? { ...s, imageDataUrl: undefined } : s,
                        ),
                      )
                    }
                    className="text-xs font-semibold text-red-700 hover:underline"
                  >
                    Ondoa Picha
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ONLINE MEETING AUDIO & SPEAKER FLOOR QUEUE */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-blue-900" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Sauti ya Kikao Mtandaoni &amp; Ruhusa ya Wachangiaji
              </h3>
              <p className="text-[11px] text-slate-500">
                Sauti yako ndiyo pekee inayosikika kwa wajumbe wote — unaweza kuamua kuongea, kunyamazisha, au kumruhusu mchangiaji mmoja aongee kwa zamu.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={audioBusy}
              onClick={() => void handleToggleAudioSession()}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ${
                presState?.audioSessionActive
                  ? 'bg-rose-700 hover:bg-rose-800 text-white'
                  : 'bg-blue-900 hover:bg-blue-950 text-white'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" />
              {presState?.audioSessionActive
                ? `Zima Sauti ya Kikao (${audioConnectedCount} wameunganishwa)`
                : 'Washa Sauti ya Kikao Online'}
            </button>

            {presState?.audioSessionActive && (
              <button
                type="button"
                onClick={() => void handleTogglePresenterMic()}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg ${
                  presState.presenterMicOn
                    ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    : 'bg-slate-200 hover:bg-slate-300 text-slate-800'
                }`}
              >
                {presState.presenterMicOn ? (
                  <>
                    <Mic className="w-3.5 h-3.5" />
                    Nyamazisha Maiki Yangu
                  </>
                ) : (
                  <>
                    <MicOff className="w-3.5 h-3.5" />
                    Washa Maiki Yangu
                  </>
                )}
              </button>
            )}
          </div>
        </div>

        {presState?.audioSessionActive && (
          <div className="space-y-3">
            {audioNeedsUnlock && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-50 border border-blue-300 rounded-lg px-4 py-2.5 text-xs">
                <span className="font-semibold text-blue-950">
                  Sauti ya kikao iliwashwa awali. Bofya kitufe hiki kuwasha spika kwenye kivinjari chako ili usikie wachangiaji.
                </span>
                <button
                  type="button"
                  onClick={() => void handleUnlockPresenterAudio()}
                  className="px-3.5 py-1.5 font-bold text-slate-950 bg-amber-400 hover:bg-amber-300 rounded-md"
                >
                  Fungua Spika Sasa
                </button>
              </div>
            )}

            {presState.approvedSpeakerId && (
              <div className="flex flex-wrap items-center justify-between gap-2 bg-amber-50 border border-amber-300 rounded-lg px-4 py-2.5 text-xs">
                <span className="font-semibold text-amber-950">
                  Mchangiaji Anayeongea Sasa: {presState.approvedSpeakerName} (Wajumbe wote wanamsikia)
                </span>
                <button
                  type="button"
                  onClick={() => void handleClearApprovedSpeaker()}
                  className="px-3 py-1.5 font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md"
                >
                  Maliza / Rudisha Sauti Kwangu
                </button>
              </div>
            )}

            <div>
              <p className="text-xs font-semibold text-slate-700 mb-2">
                Wanaoomba Ruhusa ya Kuongea ({audioHands.length})
              </p>
              {audioHands.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Hakuna aliyeomba ruhusa ya kuongea kwa sasa. Wajumbe wanaweza kubofya &ldquo;Omba Kuongea&rdquo; kwenye skrini zao.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {audioHands.map((hand) => {
                    const isCurrentlySpeaking = presState.approvedSpeakerId === hand.viewerId;
                    return (
                      <div
                        key={hand.viewerId}
                        className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{hand.viewerName}</p>
                          <p className="text-[11px] text-slate-500">{hand.viewerRoleLabel}</p>
                        </div>
                        <div className="flex items-center gap-2">
                          {isCurrentlySpeaking ? (
                            <button
                              type="button"
                              onClick={() => void handleClearApprovedSpeaker()}
                              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md"
                            >
                              <MicOff className="w-3.5 h-3.5" />
                              Zima Mchangiaji
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void handleApproveSpeaker(hand)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                            >
                              <Mic className="w-3.5 h-3.5" />
                              Ruhusu Aongee
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleDismissHand(hand.viewerId)}
                            className="p-1.5 text-slate-400 hover:text-slate-800"
                            title="Ondoa ombi"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* PRESENTER LIVE POLL / ELECTION & Q&A RESPONSES RECORD */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3">
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-blue-900" />
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Majibu ya Wajumbe, Kura &amp; Uchaguzi ({filteredResponses.length})
              </h3>
              <p className="text-[11px] text-slate-500">
                Kura na majibu yote yanarekodiwa moja kwa moja hapa kwenye akaunti yako ya Mwasilishaji.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={resultsSlideFilter}
              onChange={(e) => setResultsSlideFilter(e.target.value)}
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="active">Slide ya Sasa</option>
              <option value="all">Slides Zote ({slideResponses.length})</option>
              {interactiveSlidesList.map((s) => (
                <option key={s.id} value={s.id}>
                  Slide {s.index + 1}: {s.title}
                </option>
              ))}
            </select>
            {filteredResponses.length > 0 && (
              <button
                type="button"
                onClick={() => handleExportResponsesCsv(filteredResponses)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
              >
                <Download className="w-3.5 h-3.5" />
                Pakua CSV
              </button>
            )}
          </div>
        </div>

        {selectedResultsSlide && selectedResultsSlide.interactionMode === 'poll' && (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900">
                Muhtasari wa Kura: {selectedResultsSlide.interactionQuestion || selectedResultsSlide.title}
              </p>
              <span className="text-xs font-mono-tabular text-slate-600">
                Jumla ya Kura: {filteredResponses.length}
              </span>
            </div>
            <div className="space-y-2">
              {(selectedResultsSlide.interactionOptions || [])
                .filter((o) => o.trim().length > 0)
                .map((opt, oIdx) => {
                  const cnt = filteredResponses.filter((r) => r.selectedOptionIndex === oIdx).length;
                  const pct =
                    filteredResponses.length > 0
                      ? Math.round((cnt / filteredResponses.length) * 100)
                      : 0;
                  return (
                    <div key={oIdx} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-semibold text-slate-800">
                          {oIdx + 1}. {opt}
                        </span>
                        <span className="font-mono-tabular font-bold text-blue-900">
                          {cnt} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                        <div
                          className="h-full bg-blue-900 transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {filteredResponses.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Bado hakuna kura au majibu yaliyorekodiwa kwa chaguo hili.
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Mjumbe</th>
                  <th className="px-3 py-2 font-semibold">Cheo / Programu</th>
                  <th className="px-3 py-2 font-semibold">Aina</th>
                  <th className="px-3 py-2 font-semibold">Chaguo / Jibu Lililorekodiwa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredResponses.map((r, idx) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{r.viewerName}</td>
                    <td className="px-3 py-2 text-slate-600">{r.viewerRoleLabel}</td>
                    <td className="px-3 py-2 text-slate-600">
                      {r.responseType === 'poll' ? 'Kura' : 'Swali/Maoni'}
                    </td>
                    <td className="px-3 py-2 font-medium text-slate-900">
                      {r.responseType === 'poll' ? (
                        <span className="inline-flex items-center gap-1 text-blue-900 font-semibold">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                          {r.selectedOption}
                        </span>
                      ) : (
                        r.answerText
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Real-time Presentation Viewer Check-In Analytics */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-blue-900" />
            <h3 className="text-sm font-bold text-slate-900">
              Waliojiunga Kufuatilia Wasilisho Live ({viewers.length})
            </h3>
          </div>
          <span className="text-[11px] text-slate-500">
            Inarekodiwa moja kwa moja baada ya wajumbe kuscan QR
          </span>
        </div>

        {viewers.length === 0 ? (
          <p className="text-xs text-slate-500 py-4 text-center">
            Bado hakuna aliyejiunga kufuatilia wasilisho hili kupitia QR code.
          </p>
        ) : (
          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-700">
                <tr>
                  <th className="px-3 py-2 font-semibold">#</th>
                  <th className="px-3 py-2 font-semibold">Majina</th>
                  <th className="px-3 py-2 font-semibold">Aina</th>
                  <th className="px-3 py-2 font-semibold">Cheo / Programu &amp; Reg. No.</th>
                  <th className="px-3 py-2 font-semibold">Simu</th>
                  <th className="px-3 py-2 font-semibold">Muda</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {viewers.map((v, idx) => (
                  <tr key={v.id}>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">{idx + 1}</td>
                    <td className="px-3 py-2 font-semibold text-slate-900">{v.fullName}</td>
                    <td className="px-3 py-2">
                      {v.attendeeType === 'leader' ? 'Kiongozi' : 'Mwanafunzi'}
                    </td>
                    <td className="px-3 py-2 text-slate-700">
                      {v.attendeeType === 'leader'
                        ? v.leaderTitle
                        : `${v.program} · ${v.studyYear} · ${v.regNo}`}
                    </td>
                    <td className="px-3 py-2 font-mono-tabular">
                      <a href={`tel:${v.phone}`} className="text-blue-900 hover:underline">
                        {v.phone}
                      </a>
                    </td>
                    <td className="px-3 py-2 font-mono-tabular text-slate-500">
                      {v.joinedAtLabel}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
