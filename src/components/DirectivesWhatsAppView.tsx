import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Lock,
  Plus,
  Send,
  ShieldAlert,
  Trash2,
  Users,
  AlertOctagon,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { useAuth } from '../contexts/AuthContext';
import { computeAllowedEmails } from '../lib/accessHelpers';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { compressImageToDataUrl, readPdfAsDataUrl } from '../lib/imageUtils';
import { resolvePublicPortalBaseUrl } from '../lib/portalUrl';
import {
  buildDirectiveWhatsAppText,
  buildLeadersDirectiveAlertText,
  copyTextWithFallback,
  normalizeGroupUrl,
} from '../lib/whatsappDispatch';
import type {
  DirectiveAnnouncement,
  DirectiveScope,
  DirectiveSourceType,
  WhatsAppGroupsConfig,
} from '../types/udoso';
import { AdminPasswordModal } from './AdminPasswordModal';
import { LeadersGroupDispatchPanel } from './LeadersGroupDispatchPanel';

type YearGroupKey = 'year1' | 'year2' | 'year3';

const CR_GROUPS: Array<{ key: YearGroupKey; label: string; shortLabel: string }> = [
  { key: 'year1', label: 'Group la CRs Mwaka wa Kwanza', shortLabel: 'Mwaka wa 1' },
  { key: 'year2', label: 'Group la CRs Mwaka wa Pili', shortLabel: 'Mwaka wa 2' },
  { key: 'year3', label: 'Group la CRs Mwaka wa Tatu', shortLabel: 'Mwaka wa 3' },
];

function formatNowSw(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const min = String(now.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

export const DirectivesWhatsAppView: React.FC = () => {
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

  const [directives, setDirectives] = useState<DirectiveAnnouncement[]>([]);
  const [filterScope, setFilterScope] = useState<'all_visible' | DirectiveScope>('all_visible');
  const [showComposer, setShowComposer] = useState(false);

  // Composer state
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [scope, setScope] = useState<DirectiveScope>('all');
  const [targetOfficeId, setTargetOfficeId] = useState<string>(effectiveOfficeId);
  const [targetLeaderId, setTargetLeaderId] = useState<string>(leaders[0]?.id || '');
  const [sourceType, setSourceType] = useState<DirectiveSourceType>('text_notice');
  const [attachmentName, setAttachmentName] = useState('');
  const [attachmentMime, setAttachmentMime] = useState('');
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // WhatsApp anti-duplication guard & group links state
  const [waGroupsConfig, setWaGroupsConfig] = useState<WhatsAppGroupsConfig | null>(null);
  const [shareModal, setShareModal] = useState<{
    directive: DirectiveAnnouncement;
    initialGroupId?: string;
  } | null>(null);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [confirmedNotSharedExternally, setConfirmedNotSharedExternally] = useState(false);
  const [externalSharerMode, setExternalSharerMode] = useState(false);
  const [externalSharerName, setExternalSharerName] = useState('');
  const [externalSharedTime, setExternalSharedTime] = useState('');
  const [processingShare, setProcessingShare] = useState(false);
  const [activeDispatch, setActiveDispatch] = useState<{
    heading: string;
    subheading: string;
    message: string;
    targetGroups: Array<{ id: string; label: string; url?: string }>;
    attachmentDataUrl?: string;
    attachmentName?: string;
    attachmentMime?: string;
  } | null>(null);
  const [pendingDeleteDirective, setPendingDeleteDirective] =
    useState<DirectiveAnnouncement | null>(null);

  useEffect(() => {
    setTargetOfficeId(effectiveOfficeId);
  }, [effectiveOfficeId]);

  useEffect(() => {
    if (!firebaseUser || !userAccount?.active) return;
    const colRef = collection(db, 'directives');
    const q = isAdmin
      ? query(colRef, orderBy('createdAt', 'desc'), limit(60))
      : query(
          colRef,
          where('allowedEmails', 'array-contains', userAccount.emailLower),
          limit(60),
        );

    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as DirectiveAnnouncement)
          .sort((a, b) => b.id.localeCompare(a.id));
        setDirectives(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'directives'),
    );
    const unsubWa = onSnapshot(
      doc(db, 'settings', 'whatsappGroups'),
      (snap) => {
        if (snap.exists()) {
          setWaGroupsConfig(snap.data() as WhatsAppGroupsConfig);
        } else {
          setWaGroupsConfig(null);
        }
      },
      () => {},
    );
    return () => {
      unsub();
      unsubWa();
    };
  }, [firebaseUser, userAccount?.active, userAccount?.emailLower, isAdmin]);

  const integratedGroups = useMemo(() => {
    const base: Array<{
      id: string;
      yearKey?: YearGroupKey;
      label: string;
      shortLabel: string;
      url: string;
    }> = [
      {
        id: 'year1',
        yearKey: 'year1',
        label: waGroupsConfig?.year1Name || CR_GROUPS[0].label,
        shortLabel: 'Mwaka wa 1',
        url: normalizeGroupUrl(waGroupsConfig?.year1Url) || '',
      },
      {
        id: 'year2',
        yearKey: 'year2',
        label: waGroupsConfig?.year2Name || CR_GROUPS[1].label,
        shortLabel: 'Mwaka wa 2',
        url: normalizeGroupUrl(waGroupsConfig?.year2Url) || '',
      },
      {
        id: 'year3',
        yearKey: 'year3',
        label: waGroupsConfig?.year3Name || CR_GROUPS[2].label,
        shortLabel: 'Mwaka wa 3',
        url: normalizeGroupUrl(waGroupsConfig?.year3Url) || '',
      },
    ];
    for (const extra of waGroupsConfig?.extraGroups || []) {
      if (extra.id && extra.label) {
        base.push({
          id: extra.id,
          label: extra.label,
          shortLabel: extra.label,
          url: normalizeGroupUrl(extra.url) || '',
        });
      }
    }
    return base;
  }, [waGroupsConfig]);

  const leadersGroupInfo = useMemo(
    () => ({
      id: 'leaders_group',
      label: waGroupsConfig?.leadersGroupName || 'Group la Viongozi Wote',
      shortLabel: waGroupsConfig?.leadersGroupName || 'Group la Viongozi Wote',
      url: normalizeGroupUrl(waGroupsConfig?.leadersGroupUrl) || '',
    }),
    [waGroupsConfig],
  );

  const portalUrl = useMemo(
    () => resolvePublicPortalBaseUrl(branding.publicPortalUrl),
    [branding.publicPortalUrl],
  );

  const visibleDirectives = useMemo(() => {
    return directives.filter((d) => {
      // Also enforce scoped office view when Admin is previewing a specific office
      const matchesOfficePreview =
        !isAdmin ||
        effectiveOfficeId === 'ofisi_ya_gavana' ||
        d.scope === 'all' ||
        d.targetOfficeId === effectiveOfficeId ||
        d.createdByOfficeId === effectiveOfficeId;

      if (!matchesOfficePreview) return false;
      if (filterScope === 'all_visible') return true;
      return d.scope === filterScope;
    });
  }, [directives, filterScope, isAdmin, effectiveOfficeId]);

  const handleFileUpload = async (file: File | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    try {
      if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
        const dataUrl = await readPdfAsDataUrl(file);
        setSourceType('uploaded_pdf');
        setAttachmentName(file.name);
        setAttachmentMime('application/pdf');
        setAttachmentDataUrl(dataUrl);
      } else if (file.type.startsWith('image/')) {
        const dataUrl = await compressImageToDataUrl(file, {
          maxDim: 1400,
          maxBytes: 620_000,
          preserveAlpha: false,
        });
        setSourceType('uploaded_image');
        setAttachmentName(file.name);
        setAttachmentMime('image/jpeg');
        setAttachmentDataUrl(dataUrl);
      } else {
        setErrorMsg('Tafadhali pakia picha (PNG/JPG) au faili la PDF pekee.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Imeshindwa kupakia faili.');
    }
  };

  const handleCreateDirective = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !userAccount) return;
    if (!title.trim()) {
      setErrorMsg('Tafadhali andika kichwa cha tangazo au taarifa.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setStatusMsg(null);

    const id = `dir_${Date.now()}`;
    const resolvedOfficeId = scope === 'office' ? targetOfficeId : scope === 'all' ? 'all' : effectiveOfficeId;
    const resolvedLeaderId = scope === 'personal' ? targetLeaderId : '';

    const allowedEmails = computeAllowedEmails({
      scope,
      targetOfficeId: resolvedOfficeId,
      targetLeaderId: resolvedLeaderId,
      creatorEmail: userAccount.emailLower,
      emailBindings,
    });

    const payload: Record<string, unknown> = {
      id,
      title: title.trim(),
      summary: summary.trim(),
      scope,
      targetOfficeId: resolvedOfficeId,
      targetLeaderId: resolvedLeaderId,
      sourceType,
      attachmentName,
      attachmentMime,
      attachmentDataUrl,
      createdByUid: firebaseUser.uid,
      createdByEmail: userAccount.emailLower,
      createdByName: userAccount.fullName,
      createdByOfficeId: effectiveOfficeId,
      allowedEmails,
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
    };

    try {
      await setDoc(doc(db, 'directives', id), payload);
      const targetOfficeLabel =
        scope === 'all'
          ? 'Viongozi Wote 13'
          : scope === 'office'
            ? offices.find((o) => o.id === resolvedOfficeId)?.shortName || resolvedOfficeId
            : leaders.find((l) => l.id === resolvedLeaderId)?.fullName || 'Kiongozi Husika';

      const createdItem: DirectiveAnnouncement = {
        id,
        title: title.trim(),
        summary: summary.trim(),
        scope,
        targetOfficeId: resolvedOfficeId,
        targetLeaderId: resolvedLeaderId,
        sourceType,
        attachmentName,
        attachmentMime,
        attachmentDataUrl,
        createdByUid: firebaseUser.uid,
        createdByEmail: userAccount.emailLower,
        createdByName: userAccount.fullName,
        createdByOfficeId: effectiveOfficeId,
        allowedEmails,
        waYear1Shared: false,
        waYear2Shared: false,
        waYear3Shared: false,
      };

      const alertMsg = buildLeadersDirectiveAlertText({
        directive: createdItem,
        targetOfficeLabel,
        portalUrl,
      });

      setActiveDispatch({
        heading: 'Tangazo Limechapishwa! Arifu Group la Viongozi Sasa',
        subheading:
          'Tuma taarifa hii fupi (yenye maelezo ya msingi na kiambatanisho kama kipo) kwenye Group la Viongozi Wote au WhatsApp moja kwa moja:',
        message: alertMsg,
        targetGroups: leadersGroupInfo.url ? [leadersGroupInfo] : [],
        attachmentDataUrl: attachmentDataUrl || undefined,
        attachmentName: attachmentName || undefined,
        attachmentMime: attachmentMime || undefined,
      });

      setTitle('');
      setSummary('');
      setAttachmentName('');
      setAttachmentMime('');
      setAttachmentDataUrl('');
      setSourceType('text_notice');
      setShowComposer(false);
      setStatusMsg(
        'Taarifa/Tangazo limechapishwa kikamilifu. Tumia kituo hapo chini kutuma taarifa kwenye Group la Viongozi au CRs.',
      );
    } catch (err) {
      console.error('Failed creating directive:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuchapisha tangazo. Hakikisha ukubwa wa faili ni sahihi na jaribu tena.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const openLeadersAlertForDirective = (item: DirectiveAnnouncement) => {
    const targetOfficeLabel =
      item.scope === 'all'
        ? 'Viongozi Wote 13'
        : item.scope === 'office'
          ? offices.find((o) => o.id === item.targetOfficeId)?.shortName || item.targetOfficeId
          : leaders.find((l) => l.id === item.targetLeaderId)?.fullName || 'Kiongozi Husika';

    const alertMsg = buildLeadersDirectiveAlertText({
      directive: item,
      targetOfficeLabel,
      portalUrl,
    });

    setActiveDispatch({
      heading: `Arifu ${leadersGroupInfo.label} · ${item.title}`,
      subheading:
        'Taarifa fupi yenye kichwa, walengwa, muhtasari na link ya portal imeandaliwa kwa viongozi wote.',
      message: alertMsg,
      targetGroups: leadersGroupInfo.url ? [leadersGroupInfo] : [],
      attachmentDataUrl: item.attachmentDataUrl || undefined,
      attachmentName: item.attachmentName || undefined,
      attachmentMime: item.attachmentMime || undefined,
    });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const getGroupState = (d: DirectiveAnnouncement, key: YearGroupKey) => {
    if (key === 'year1') {
      return {
        shared: d.waYear1Shared,
        by: d.waYear1SharedBy || '',
        at: d.waYear1SharedAt || '',
        mode: d.waYear1Mode || '',
      };
    }
    if (key === 'year2') {
      return {
        shared: d.waYear2Shared,
        by: d.waYear2SharedBy || '',
        at: d.waYear2SharedAt || '',
        mode: d.waYear2Mode || '',
      };
    }
    return {
      shared: d.waYear3Shared,
      by: d.waYear3SharedBy || '',
      at: d.waYear3SharedAt || '',
      mode: d.waYear3Mode || '',
    };
  };

  const isGroupShared = (d: DirectiveAnnouncement, groupId: string) => {
    if (groupId === 'year1') return d.waYear1Shared;
    if (groupId === 'year2') return d.waYear2Shared;
    if (groupId === 'year3') return d.waYear3Shared;
    return Array.isArray(d.waExtraSharedIds) && d.waExtraSharedIds.includes(groupId);
  };

  const triggerExternalUrl = (url: string) => {
    const link = document.createElement('a');
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const openShareGuard = (directive: DirectiveAnnouncement, initialGroupId?: string) => {
    const preselected: string[] = [];
    if (initialGroupId && !isGroupShared(directive, initialGroupId)) {
      preselected.push(initialGroupId);
    } else {
      for (const grp of integratedGroups) {
        if (!isGroupShared(directive, grp.id)) {
          preselected.push(grp.id);
        }
      }
    }
    setShareModal({ directive, initialGroupId });
    setSelectedGroupIds(preselected);
    setConfirmedNotSharedExternally(false);
    setExternalSharerMode(false);
    setExternalSharerName('');
    setExternalSharedTime(formatNowSw());
  };

  const toggleGroupSelection = (groupId: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
    );
  };

  const applyGroupsPatch = (
    directive: DirectiveAnnouncement,
    groupIds: string[],
    sharerName: string,
    timeLabel: string,
    mode: 'system' | 'external',
  ) => {
    const updatePatch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };
    const extraToAdd: string[] = [];

    for (const gid of groupIds) {
      if (gid === 'year1' && !directive.waYear1Shared) {
        updatePatch.waYear1Shared = true;
        updatePatch.waYear1SharedBy = sharerName;
        updatePatch.waYear1SharedAt = timeLabel;
        updatePatch.waYear1Mode = mode;
      } else if (gid === 'year2' && !directive.waYear2Shared) {
        updatePatch.waYear2Shared = true;
        updatePatch.waYear2SharedBy = sharerName;
        updatePatch.waYear2SharedAt = timeLabel;
        updatePatch.waYear2Mode = mode;
      } else if (gid === 'year3' && !directive.waYear3Shared) {
        updatePatch.waYear3Shared = true;
        updatePatch.waYear3SharedBy = sharerName;
        updatePatch.waYear3SharedAt = timeLabel;
        updatePatch.waYear3Mode = mode;
      } else if (gid !== 'year1' && gid !== 'year2' && gid !== 'year3') {
        extraToAdd.push(gid);
      }
    }

    if (extraToAdd.length > 0) {
      const existingExtras = Array.isArray(directive.waExtraSharedIds)
        ? directive.waExtraSharedIds
        : [];
      updatePatch.waExtraSharedIds = Array.from(
        new Set([...existingExtras, ...extraToAdd]),
      ).slice(0, 10);
    }

    return updatePatch;
  };

  const handleConfirmSystemShare = async () => {
    if (!shareModal || !userAccount) return;
    if (!confirmedNotSharedExternally) return;

    const { directive } = shareModal;
    const validTargetIds = selectedGroupIds.filter((gid) => !isGroupShared(directive, gid));
    if (validTargetIds.length === 0) return;

    // IMPORTANT: Copy text synchronously inside the click gesture BEFORE any async Firestore calls
    const targetGroups = integratedGroups.filter((g) => validTargetIds.includes(g.id));
    const groupLabels = targetGroups.map((g) => g.label);
    const whatsappMessage = buildDirectiveWhatsAppText(directive, groupLabels);
    copyTextWithFallback(whatsappMessage);

    setProcessingShare(true);
    const nowLabel = formatNowSw();
    const updatePatch = applyGroupsPatch(
      directive,
      validTargetIds,
      userAccount.fullName,
      nowLabel,
      'system',
    );

    try {
      await updateDoc(doc(db, 'directives', directive.id), updatePatch);

      setActiveDispatch({
        heading: `Kituo cha Kutuma Tangazo (${groupLabels.join(', ')})`,
        subheading: directive.attachmentDataUrl
          ? 'Tangazo lina kiambatanisho (Picha/PDF)! Tumia "Tuma Picha/PDF + Ujumbe (Share)" kwenye simu, au "Nakili Picha" + "Tuma Ujumbe Tayari".'
          : 'Ujumbe umenakiliwa tayari! Bofya "Tuma Ujumbe Tayari (WhatsApp)" kufungua WhatsApp ikiwa na ujumbe, au "Nakili & Fungua Group" kuubandika ndani ya group.',
        message: whatsappMessage,
        targetGroups: targetGroups.map((g) => ({
          id: g.id,
          label: g.shortLabel,
          url: g.url,
        })),
        attachmentDataUrl: directive.attachmentDataUrl || undefined,
        attachmentName: directive.attachmentName || undefined,
        attachmentMime: directive.attachmentMime || undefined,
      });

      setStatusMsg(
        `Imethibitishwa kwa ${groupLabels.join(', ')}. Tumia Kituo cha Kutuma hapo juu kukamilisha kutuma ujumbe${
          directive.attachmentDataUrl ? ' na faili' : ''
        } kwenye WhatsApp.`,
      );
      setShareModal(null);

      // If single group has no file attachment and has a saved invite URL, still open only if user prefers;
      // keeping dispatch bar visible guarantees user can also send pre-filled text via api.whatsapp.com/send.
      if (targetGroups.length === 1 && targetGroups[0].url && !directive.attachmentDataUrl) {
        triggerExternalUrl(targetGroups[0].url);
      }
    } catch (err) {
      console.error('Failed confirming system share:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kusajili usambazaji wa WhatsApp. Jaribu tena.',
      );
    } finally {
      setProcessingShare(false);
    }
  };

  const handleRecordExternalShare = async () => {
    if (!shareModal || !externalSharerName.trim()) return;
    const { directive } = shareModal;
    const validTargetIds = selectedGroupIds.filter((gid) => !isGroupShared(directive, gid));
    if (validTargetIds.length === 0) return;

    setProcessingShare(true);
    const sharer = externalSharerName.trim();
    const timeLabel = externalSharedTime.trim() || formatNowSw();
    const updatePatch = applyGroupsPatch(directive, validTargetIds, sharer, timeLabel, 'external');

    try {
      await updateDoc(doc(db, 'directives', directive.id), updatePatch);
      const labels = integratedGroups
        .filter((g) => validTargetIds.includes(g.id))
        .map((g) => g.shortLabel)
        .join(', ');
      setStatusMsg(
        `Kumbukumbu imefungwa (${labels}): Tayari lilitumwa nje ya mfumo na ${sharer} (${timeLabel}).`,
      );
      setShareModal(null);
    } catch (err) {
      console.error('Failed recording external share:', err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuhifadhi kumbukumbu ya usambazaji wa nje.',
      );
    } finally {
      setProcessingShare(false);
    }
  };

  const handleDeleteDirective = async (id: string) => {
    if (!isAdmin) return;
    setErrorMsg(null);
    try {
      await deleteDoc(doc(db, 'directives', id));
      setStatusMsg('Tangazo limefutwa rasmi baada ya uthibitisho wa nywila ya Admin.');
    } catch (err) {
      console.error('Failed deleting directive:', err);
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kufuta tangazo hili.',
      );
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            Matangazo, Maelekezo &amp; Udhibiti wa WhatsApp CRs
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Pakia tangazo (Picha/PDF) au tuma taarifa binafsi, za ofisi, au za viongozi wote 13, na hakikisha halijirudii kwenye magroup ya CRs (Mwaka 1, 2, 3).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowComposer((v) => !v)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg self-start whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          {showComposer ? 'Funga Fomu' : 'Pakia Tangazo / Tuma Taarifa'}
        </button>
      </div>

      {/* Scope Filter Bar */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit">
        {(
          [
            { id: 'all_visible', label: 'Zote Zinazonihusu' },
            { id: 'personal', label: 'Binafsi Kwangu' },
            { id: 'office', label: 'Ofisi / Sekretarieti Yetu' },
            { id: 'all', label: 'Viongozi Wote (13)' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilterScope(tab.id)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              filterScope === tab.id
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Integrated WhatsApp Groups Quick-Access Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Link2 className="w-4 h-4 text-emerald-700" />
            <h2 className="text-xs font-bold text-slate-900">
              Magroup ya WhatsApp Yaliyounganishwa (Viongozi Wote &amp; CRs Mwaka 1–3{integratedGroups.length > 3 ? ` + ${integratedGroups.length - 3}` : ''})
            </h2>
          </div>
          {!leadersGroupInfo.url && !waGroupsConfig?.year1Url && !waGroupsConfig?.year2Url && !waGroupsConfig?.year3Url && (
            <span className="text-[11px] text-amber-800">
              {isAdmin
                ? 'Admin: Fungua Admin & Nembo Kuu -> Magroup ya WhatsApp uweke link za Group la Viongozi na CRs.'
                : 'Admin hajaweka link za magroup bado — unaweza kutuma kupitia WhatsApp ya kawaida.'}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {[leadersGroupInfo, ...integratedGroups].map((grp) => (
            <div
              key={grp.id}
              className={`border rounded-lg px-3 py-2 flex items-center justify-between gap-2 ${
                grp.id === 'leaders_group'
                  ? 'border-emerald-300 bg-emerald-50/70'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 truncate">
                  {grp.shortLabel}
                </p>
                <p className="text-[10px] text-slate-500 truncate">
                  {grp.url ? 'Link Imeunganishwa' : 'Link haijawekwa'}
                </p>
              </div>
              {grp.url ? (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      copyTextWithFallback(grp.url);
                      setStatusMsg(`Link ya ${grp.shortLabel} imenakiliwa.`);
                    }}
                    title="Nakili link ya group"
                    className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100"
                  >
                    <Copy className="w-3 h-3" />
                  </button>
                  <a
                    href={grp.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Fungua
                  </a>
                </div>
              ) : (
                <span className="text-[10px] text-slate-400 shrink-0">—</span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Upgraded WhatsApp & Leaders Dispatch Panel (supports pre-filled text, Web Share images/PDFs, clipboard PNG, and group links) */}
      {activeDispatch && (
        <LeadersGroupDispatchPanel
          heading={activeDispatch.heading}
          subheading={activeDispatch.subheading}
          defaultMessage={activeDispatch.message}
          targetGroups={activeDispatch.targetGroups}
          attachmentDataUrl={activeDispatch.attachmentDataUrl}
          attachmentName={activeDispatch.attachmentName}
          attachmentMime={activeDispatch.attachmentMime}
          onClose={() => setActiveDispatch(null)}
          onAfterAction={(msg) => setStatusMsg(msg)}
        />
      )}

      {statusMsg && (
        <div className="flex items-center gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {errorMsg && !showComposer && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMsg}
        </div>
      )}

      {showComposer && (
        <form
          onSubmit={handleCreateDirective}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-900">
            Chapisha Tangazo Jipya au Maelekezo
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Walengwa wa Taarifa
              </label>
              <select
                value={scope}
                onChange={(e) => setScope(e.target.value as DirectiveScope)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="all">Viongozi Wote 13 (Dashboard ya Wote)</option>
                <option value="office">Ofisi / Sekretarieti Husika</option>
                <option value="personal">Kiongozi Mmoja Pekee (Binafsi)</option>
              </select>
            </div>

            {scope === 'office' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chagua Ofisi / Sekretarieti
                </label>
                <select
                  value={targetOfficeId}
                  onChange={(e) => setTargetOfficeId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {offices.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scope === 'personal' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Chagua Kiongozi Mhusika
                </label>
                <select
                  value={targetLeaderId}
                  onChange={(e) => setTargetLeaderId(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {leaders.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.fullName} — {l.title}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className={scope === 'all' ? 'md:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kichwa cha Tangazo / Maelekezo
              </label>
              <input
                type="text"
                required
                placeholder="Mfano: Tangazo la Usajili wa NHIF Mwaka wa Kwanza"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Maelezo / Ujumbe wa WhatsApp
            </label>
            <textarea
              rows={3}
              placeholder="Andika maelezo mafupi au ujumbe utakaotumwa kwa viongozi na CRs..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-300 rounded-lg hover:bg-slate-100 cursor-pointer">
                <ImageIcon className="w-4 h-4 text-blue-900" />
                Pakia Picha au PDF ya Tangazo
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  className="hidden"
                  onChange={(e) => void handleFileUpload(e.target.files?.[0])}
                />
              </label>
              {attachmentName && (
                <span className="text-xs text-slate-700 font-medium">
                  Faili: {attachmentName}
                </span>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-60"
            >
              <Send className="w-3.5 h-3.5" />
              {submitting ? 'Inachapisha...' : 'Chapisha Tangazo'}
            </button>
          </div>

          {errorMsg && (
            <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {errorMsg}
            </div>
          )}
        </form>
      )}

      {/* Directives Feed */}
      {visibleDirectives.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-semibold text-slate-900">
            Hakuna matangazo au taarifa katika sehemu hii bado
          </p>
          <p className="text-xs text-slate-500">
            Bofya &ldquo;Pakia Tangazo / Tuma Taarifa&rdquo; kuanza au badilisha kichujio hapo juu.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleDirectives.map((item) => {
            const targetOfficeName =
              item.scope === 'all'
                ? 'Viongozi Wote 13'
                : item.scope === 'office'
                  ? offices.find((o) => o.id === item.targetOfficeId)?.shortName ||
                    item.targetOfficeId
                  : `Binafsi: ${leaders.find((l) => l.id === item.targetLeaderId)?.fullName || ''}`;

            return (
              <div
                key={item.id}
                className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 mb-1">
                      <span className="font-semibold text-blue-900">{targetOfficeName}</span>
                      <span aria-hidden="true">·</span>
                      <span>Kutoka kwa: {item.createdByName}</span>
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{item.title}</h3>
                  </div>

                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => setPendingDeleteDirective(item)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs text-red-700 hover:bg-red-50 border border-slate-200 rounded-lg self-start"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Futa
                    </button>
                  )}
                </div>

                {item.summary && (
                  <p className="text-sm text-slate-700 whitespace-pre-line leading-relaxed">
                    {item.summary}
                  </p>
                )}

                {item.attachmentDataUrl && (
                  <div className="border border-slate-200 rounded-lg p-3 bg-slate-50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      {item.sourceType === 'uploaded_image' ||
                      item.attachmentMime?.startsWith('image/') ||
                      item.attachmentDataUrl.startsWith('data:image/') ? (
                        <img
                          src={item.attachmentDataUrl}
                          alt={item.attachmentName || item.title}
                          referrerPolicy="no-referrer"
                          className="w-20 h-20 object-cover rounded border border-slate-200 bg-white shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                          <FileText className="w-6 h-6" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-slate-900 truncate">
                          {item.attachmentName || 'Kiambatanisho cha Tangazo'}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {item.sourceType === 'uploaded_pdf' ? 'Hati ya PDF' : 'Picha ya Tangazo'}
                        </p>
                      </div>
                    </div>

                    <a
                      href={item.attachmentDataUrl}
                      download={item.attachmentName || `${item.id}.png`}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 rounded-lg hover:bg-slate-100 whitespace-nowrap self-start sm:self-center"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Pakua Faili
                    </a>
                  </div>
                )}

                {/* WhatsApp CR Group Anti-Duplication Status & Selective Multi-Group Share Controls */}
                <div className="pt-3 border-t border-slate-200">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <p className="text-xs font-semibold text-slate-800">
                      Hali ya Usambazaji kwenye Magroup ya WhatsApp (Mwaka 1, 2, 3{integratedGroups.length > 3 ? ` + ${integratedGroups.length - 3}` : ''})
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openLeadersAlertForDirective(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg"
                      >
                        <BellRing className="w-3 h-3" />
                        Arifu Group la Viongozi
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          copyTextWithFallback(buildDirectiveWhatsAppText(item));
                          setStatusMsg('Maandishi ya tangazo yamenakiliwa.');
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-slate-900"
                      >
                        <Copy className="w-3 h-3" />
                        Nakili Ujumbe
                      </button>
                      {integratedGroups.some((g) => !isGroupShared(item, g.id)) && (
                        <button
                          type="button"
                          onClick={() => openShareGuard(item)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
                        >
                          <Users className="w-3.5 h-3.5" />
                          Chagua Magroup &amp; Tuma
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {CR_GROUPS.map((grp) => {
                      const state = getGroupState(item, grp.key);
                      const configuredGrp = integratedGroups.find((g) => g.id === grp.key);

                      return (
                        <div
                          key={grp.key}
                          className={`rounded-lg border p-3 flex flex-col justify-between gap-2.5 ${
                            state.shared
                              ? 'bg-emerald-50/70 border-emerald-200'
                              : 'bg-slate-50 border-slate-200'
                          }`}
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-bold text-slate-900">
                                {grp.shortLabel}
                              </span>
                              {state.shared ? (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  Tayari Imetumwa
                                </span>
                              ) : (
                                <span className="text-[11px] font-medium text-amber-800">
                                  Bado Haijatumwa
                                </span>
                              )}
                            </div>

                            {state.shared ? (
                              <p className="text-[11px] text-emerald-900 mt-1.5 leading-snug">
                                Aliyeshare: <span className="font-semibold">{state.by}</span>
                                <br />
                                Muda: <span className="font-mono-tabular">{state.at}</span>
                                {state.mode === 'external' ? ' (Nje ya mfumo)' : ''}
                              </p>
                            ) : (
                              <p className="text-[11px] text-slate-500 mt-1">
                                Bado hakuna kiongozi aliyetuma kwenye kundi hili.
                              </p>
                            )}
                          </div>

                          {state.shared ? (
                            <button
                              type="button"
                              disabled
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-emerald-900 bg-emerald-100 border border-emerald-200 rounded-lg cursor-not-allowed"
                            >
                              <Lock className="w-3.5 h-3.5" />
                              Imefungwa (Kuzuia Majirudio)
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => openShareGuard(item, grp.key)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                              {configuredGrp?.url ? `Tuma (${grp.shortLabel})` : 'Tuma Kwenye WhatsApp'}
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {integratedGroups.length > 3 && (
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {integratedGroups.slice(3).map((extra) => {
                        const shared = isGroupShared(item, extra.id);
                        return shared ? (
                          <span
                            key={extra.id}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {extra.label}: Tayari
                          </span>
                        ) : (
                          <button
                            key={extra.id}
                            type="button"
                            onClick={() => openShareGuard(item, extra.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-md hover:bg-slate-100"
                          >
                            <ExternalLink className="w-3 h-3" />
                            Tuma {extra.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Selective Multi-Group Share & Anti-Duplication Verification Modal */}
      {shareModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="max-w-lg w-full max-h-[92vh] overflow-y-auto bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Chagua Magroup ya WhatsApp &amp; Uhakiki
                </h2>
                <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                  Chagua group moja au zaidi unayotaka kutuma tangazo hili. Mfumo utakunakilia ujumbe na kufungua group ulilolichagua moja kwa moja, huku ukizuia majirudio.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs text-slate-800">
              Tangazo: <span className="font-semibold">{shareModal.directive.title}</span>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-bold text-slate-900">
                Magroup Yatakayopokea Tangazo Hili:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {integratedGroups.map((grp) => {
                  const alreadyShared = isGroupShared(shareModal.directive, grp.id);
                  const checked = !alreadyShared && selectedGroupIds.includes(grp.id);
                  return (
                    <label
                      key={grp.id}
                      className={`flex items-center justify-between gap-2 p-2.5 border rounded-lg text-xs ${
                        alreadyShared
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900 opacity-75 cursor-not-allowed'
                          : checked
                            ? 'bg-blue-50 border-blue-300 text-slate-900 cursor-pointer'
                            : 'bg-white border-slate-200 text-slate-700 cursor-pointer hover:bg-slate-50'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          disabled={alreadyShared}
                          checked={checked}
                          onChange={() => toggleGroupSelection(grp.id)}
                        />
                        <span className="font-semibold truncate">{grp.shortLabel}</span>
                      </span>
                      <span className="text-[10px] shrink-0">
                        {alreadyShared ? 'Tayari' : grp.url ? 'Link ipo' : 'WA'}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="space-y-3">
              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="shareVerifyMode"
                  checked={!externalSharerMode}
                  onChange={() => {
                    setExternalSharerMode(false);
                  }}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">
                    Nimefuatilia kwenye magroup yaliyochaguliwa na halijatumwa bado
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    Thibitisha hapa chini ili uweze kulisambaza na jina lako lisajiliwe.
                  </p>
                </div>
              </label>

              <label className="flex items-start gap-2.5 p-3 border border-slate-200 rounded-lg cursor-pointer hover:bg-slate-50">
                <input
                  type="radio"
                  name="shareVerifyMode"
                  checked={externalSharerMode}
                  onChange={() => {
                    setExternalSharerMode(true);
                    setConfirmedNotSharedExternally(false);
                  }}
                  className="mt-0.5"
                />
                <div className="text-xs">
                  <p className="font-semibold text-slate-900">
                    Tayari lilitumwa kwenye magroup haya nje ya mfumo
                  </p>
                  <p className="text-slate-500 mt-0.5">
                    Sajili jina la aliyetuma na muda wake ili viongozi wengine wazuiwe kulirudia.
                  </p>
                </div>
              </label>
            </div>

            {!externalSharerMode ? (
              <div className="space-y-4">
                <label className="flex items-start gap-2.5 p-3 bg-blue-50/70 border border-blue-200 rounded-lg cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmedNotSharedExternally}
                    onChange={(e) => setConfirmedNotSharedExternally(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span className="text-xs font-medium text-blue-950">
                    Nimejiridhisha kuwa tangazo hili halijatumwa kwenye magroup {selectedGroupIds.length} niliyoyachagua, na nikilituma liandikwe kwa jina langu ({userAccount?.fullName}).
                  </span>
                </label>

                <div className="flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShareModal(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Ghairi
                  </button>
                  <button
                    type="button"
                    disabled={
                      !confirmedNotSharedExternally ||
                      selectedGroupIds.length === 0 ||
                      processingShare
                    }
                    onClick={() => void handleConfirmSystemShare()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    {(!confirmedNotSharedExternally || selectedGroupIds.length === 0) && (
                      <Lock className="w-3.5 h-3.5" />
                    )}
                    {processingShare
                      ? 'Inatuma...'
                      : `Thibitisha & Tuma (${selectedGroupIds.length})`}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jina la Kiongozi Aliyetuma Nje ya Mfumo
                  </label>
                  <input
                    type="text"
                    placeholder="Mfano: Sabato S. Magendo"
                    value={externalSharerName}
                    onChange={(e) => setExternalSharerName(e.target.value)}
                    className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Muda Lililotumwa
                  </label>
                  <input
                    type="text"
                    value={externalSharedTime}
                    onChange={(e) => setExternalSharedTime(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono-tabular border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="flex items-center justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setShareModal(null)}
                    className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
                  >
                    Ghairi
                  </button>
                  <button
                    type="button"
                    disabled={
                      !externalSharerName.trim() ||
                      selectedGroupIds.length === 0 ||
                      processingShare
                    }
                    onClick={() => void handleRecordExternalShare()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-amber-700 hover:bg-amber-800 rounded-lg disabled:opacity-50"
                  >
                    <AlertOctagon className="w-3.5 h-3.5" />
                    Funga Magroup ({selectedGroupIds.length})
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      <AdminPasswordModal
        open={pendingDeleteDirective !== null}
        mode="confirm_delete"
        title="Thibitisha Kufuta Tangazo"
        description="Tangazo hili na rekodi zake za WhatsApp CRs zitafutwa kabisa. Weka nywila ya Admin kuendelea."
        itemCountLabel={pendingDeleteDirective?.title}
        onClose={() => setPendingDeleteDirective(null)}
        onVerified={async () => {
          if (pendingDeleteDirective) {
            await handleDeleteDirective(pendingDeleteDirective.id);
          }
        }}
      />
    </div>
  );
};
