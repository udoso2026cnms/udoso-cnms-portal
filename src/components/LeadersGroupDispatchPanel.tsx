import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Send,
  Share2,
  X,
} from 'lucide-react';
import {
  buildWhatsAppSendTextUrl,
  canWebShareFiles,
  copyImageToClipboard,
  copyTextWithFallback,
  dataUrlToFile,
  normalizeGroupUrl,
  shareViaSystemSheet,
} from '../lib/whatsappDispatch';

export interface DispatchTargetGroup {
  id: string;
  label: string;
  url?: string;
}

interface LeadersGroupDispatchPanelProps {
  heading: string;
  subheading?: string;
  defaultMessage: string;
  targetGroups?: DispatchTargetGroup[];
  attachmentDataUrl?: string;
  attachmentName?: string;
  attachmentMime?: string;
  compact?: boolean;
  onClose?: () => void;
  onAfterAction?: (summary: string) => void;
}

export const LeadersGroupDispatchPanel: React.FC<LeadersGroupDispatchPanelProps> = ({
  heading,
  subheading,
  defaultMessage,
  targetGroups = [],
  attachmentDataUrl = '',
  attachmentName = '',
  attachmentMime = '',
  compact = false,
  onClose,
  onAfterAction,
}) => {
  const [messageText, setMessageText] = useState(defaultMessage);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  useEffect(() => {
    setMessageText(defaultMessage);
  }, [defaultMessage]);

  const preparedFile = useMemo(() => {
    if (!attachmentDataUrl) return null;
    return dataUrlToFile(attachmentDataUrl, attachmentName, attachmentMime);
  }, [attachmentDataUrl, attachmentName, attachmentMime]);

  const isImageAttachment = Boolean(
    attachmentDataUrl &&
      (attachmentMime.startsWith('image/') ||
        attachmentDataUrl.startsWith('data:image/')),
  );

  const supportsFileShare = useMemo(
    () => Boolean(preparedFile && canWebShareFiles(preparedFile)),
    [preparedFile],
  );

  const normalizedGroups = useMemo(
    () =>
      targetGroups
        .map((g) => ({
          ...g,
          cleanUrl: normalizeGroupUrl(g.url) || '',
        }))
        .filter((g) => g.cleanUrl.length > 0),
    [targetGroups],
  );

  const notify = (msg: string) => {
    setActionNotice(msg);
    onAfterAction?.(msg);
  };

  const handleCopyText = () => {
    copyTextWithFallback(messageText);
    notify('Ujumbe umenakiliwa — unaweza kuubandika (Paste) kwenye group lolote.');
  };

  const handleCopyImage = async () => {
    if (!attachmentDataUrl) return;
    const ok = await copyImageToClipboard(attachmentDataUrl);
    if (ok) {
      notify(
        'Picha imenakiliwa! Nenda kwenye chat ya WhatsApp Group kisha bonyeza Paste (Ctrl+V) kutuma picha.',
      );
    } else {
      notify(
        'Kivinjari hiki hakiruhusu kunakili picha moja kwa moja. Tumia "Tuma Picha + Ujumbe" au "Pakua Faili".',
      );
    }
  };

  const handleSystemShare = async () => {
    copyTextWithFallback(messageText);
    const res = await shareViaSystemSheet({
      title: heading,
      text: messageText,
      file: preparedFile,
    });
    if (res === 'shared') {
      notify('Faili na ujumbe vimetumwa kupitia dirisha la Share.');
    } else if (res === 'unsupported') {
      notify(
        'Simu au kivinjari hiki hakitumii Web Share ya mafaili; tumia "Tuma Ujumbe Tayari" au "Pakua Faili".',
      );
    }
  };

  const handleOpenWhatsAppComposer = () => {
    copyTextWithFallback(messageText);
    const url = buildWhatsAppSendTextUrl(messageText);
    window.open(url, '_blank', 'noopener,noreferrer');
    notify(
      'WhatsApp imefunguliwa ikiwa na ujumbe tayari — chagua Group unalotaka kisha bonyeza Send.',
    );
  };

  const handleOpenTargetGroup = (grp: { label: string; cleanUrl: string }) => {
    copyTextWithFallback(messageText);
    window.open(grp.cleanUrl, '_blank', 'noopener,noreferrer');
    notify(
      `Ujumbe umenakiliwa! Bandika (Paste) ndani ya ${grp.label} na utume.${
        isImageAttachment ? ' Kwa picha, bofya "Nakili Picha" au pakua faili kisha ambatanisha.' : ''
      }`,
    );
  };

  return (
    <div
      className={`border border-emerald-200 bg-emerald-50/70 rounded-xl ${
        compact ? 'p-3.5 space-y-2.5' : 'p-4 sm:p-5 space-y-3.5'
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-xs sm:text-sm font-bold text-emerald-950">{heading}</h3>
          {subheading && (
            <p className="text-[11px] text-emerald-900 mt-0.5 leading-snug">
              {subheading}
            </p>
          )}
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-emerald-800 hover:bg-emerald-100 rounded-md shrink-0"
            title="Funga"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {attachmentDataUrl && (
        <div className="bg-white border border-emerald-200 rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5 min-w-0">
            {isImageAttachment ? (
              <img
                src={attachmentDataUrl}
                alt={attachmentName || 'Kiambatanisho'}
                className="w-12 h-12 object-cover rounded border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-10 h-10 rounded bg-red-50 border border-red-200 flex items-center justify-center text-red-700 shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900 truncate">
                {attachmentName || 'Kiambatanisho kilichoandaliwa'}
              </p>
              <p className="text-[10px] text-slate-500">
                {isImageAttachment
                  ? 'Tayari kutumwa kama picha kwenye WhatsApp'
                  : 'Faili la PDF tayari kutumwa'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {isImageAttachment && (
              <button
                type="button"
                onClick={() => void handleCopyImage()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-md"
              >
                <ImageIcon className="w-3 h-3" />
                Nakili Picha
              </button>
            )}
            <a
              href={attachmentDataUrl}
              download={attachmentName || (isImageAttachment ? 'Tangazo.jpg' : 'Tangazo.pdf')}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-md"
            >
              <Download className="w-3 h-3" />
              Pakua Faili
            </a>
          </div>
        </div>
      )}

      <div>
        <div className="flex items-center justify-between gap-2 mb-1">
          <label className="text-[11px] font-semibold text-emerald-950">
            Ujumbe wa Kutuma (Unaweza kuhariri kabla ya kutuma):
          </label>
          <button
            type="button"
            onClick={handleCopyText}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 hover:underline"
          >
            <Copy className="w-3 h-3" />
            Nakili Ujumbe
          </button>
        </div>
        <textarea
          rows={compact ? 4 : 6}
          value={messageText}
          onChange={(e) => setMessageText(e.target.value)}
          className="w-full px-3 py-2 text-xs bg-white border border-emerald-200 rounded-lg text-slate-900 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600"
        />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {supportsFileShare && (
          <button
            type="button"
            onClick={() => void handleSystemShare()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg"
          >
            <Share2 className="w-3.5 h-3.5" />
            Tuma {isImageAttachment ? 'Picha' : 'PDF'} + Ujumbe (Share)
          </button>
        )}

        <button
          type="button"
          onClick={handleOpenWhatsAppComposer}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg"
        >
          <Send className="w-3.5 h-3.5" />
          Tuma Ujumbe Tayari (WhatsApp)
        </button>

        {normalizedGroups.map((grp) => (
          <button
            key={grp.id}
            type="button"
            onClick={() => handleOpenTargetGroup(grp)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-emerald-950 bg-white border border-emerald-300 hover:bg-emerald-100 rounded-lg"
          >
            <ExternalLink className="w-3.5 h-3.5 text-emerald-700" />
            Nakili &amp; Fungua {grp.label}
          </button>
        ))}

        {!supportsFileShare && typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
          <button
            type="button"
            onClick={() => void handleSystemShare()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <Share2 className="w-3.5 h-3.5" />
            Share Kwenye Simu
          </button>
        )}
      </div>

      {actionNotice && (
        <div className="flex items-start gap-1.5 text-[11px] font-medium text-emerald-900 bg-white/80 border border-emerald-200 rounded-md px-2.5 py-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700 shrink-0 mt-0.5" />
          <span>{actionNotice}</span>
        </div>
      )}

      <p className="text-[10px] text-emerald-900/80 leading-snug">
        Kwa usalama wa bure wa WhatsApp: &ldquo;Tuma Ujumbe Tayari&rdquo; hufungua WhatsApp ikiwa na ujumbe tayari kuchagua group na kubofya Send; au &ldquo;Nakili &amp; Fungua Group&rdquo; hunakili ujumbe kabla ya kufungua link ya group.
      </p>
    </div>
  );
};
