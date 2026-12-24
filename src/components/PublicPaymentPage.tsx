import React, { useState } from 'react';
import {
  Check,
  Copy,
  Phone,
  ShieldCheck,
  Smartphone,
} from 'lucide-react';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';

interface PublicPaymentPageProps {
  lipaNamba?: string;
  onOpenPortalLogin?: () => void;
}

const DEFAULT_LIPA = '23528254';
const DEFAULT_NAME = 'Michael Fabian Jibulika';
const DEFAULT_NETWORK = 'Halotel (HaloPesa)';
const PRESET_AMOUNTS = [10000, 15000, 20000, 30000];

export const PublicPaymentPage: React.FC<PublicPaymentPageProps> = ({
  lipaNamba = DEFAULT_LIPA,
}) => {
  const cleanLipa = lipaNamba.replace(/\D/g, '') || DEFAULT_LIPA;
  const [copied, setCopied] = useState(false);
  const [selectedAmount, setSelectedAmount] = useState<number>(10000);
  const [activeTab, setActiveTab] = useState<'halopesa' | 'other'>('halopesa');

  const handleCopyLipa = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(cleanLipa);
      } else {
        const input = document.createElement('input');
        input.value = cleanLipa;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2600);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F3F6FB] py-6 px-4 flex flex-col items-center justify-center">
      <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-[0_8px_30px_rgba(11,31,58,0.08)] overflow-hidden">
        {/* Institutional Header */}
        <div className="bg-[#0B1F3A] text-white px-5 py-5 text-center">
          <div className="flex items-center justify-center gap-3 mb-3">
            <div className="p-1 bg-white rounded-full">
              <UdomEmblem alt="UDOM" size={40} />
            </div>
            <div className="p-1 bg-white rounded-full">
              <UdosoEmblem alt="UDOSO" size={40} />
            </div>
          </div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-300">
            Chuo Kikuu cha Dodoma · UDOSO CNMS
          </p>
          <h1 className="mt-1 text-lg font-display font-bold leading-snug">
            Malipo ya Mchango wa Michezo CNMS
          </h1>
          <p className="mt-1 text-xs text-blue-100/90">
            Ofisi ya Gavana — Wasilisha mchango wako moja kwa moja
          </p>
        </div>

        {/* Payment Details Card */}
        <div className="p-5 space-y-4">
          <div className="rounded-xl border-2 border-slate-900 bg-slate-50 p-4 text-center space-y-1.5">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
              {DEFAULT_NETWORK} · Lipa Namba
            </p>
            <p className="text-3xl font-mono font-extrabold tracking-widest text-black select-all">
              {cleanLipa}
            </p>
            <p className="text-sm font-bold text-slate-900">{DEFAULT_NAME}</p>
            <p className="text-[11px] text-slate-600">
              Kiasi kinachopendekezwa: <strong>kuanzia Tsh 10,000/= na kuendelea</strong>
            </p>
          </div>

          {/* Primary Actions */}
          <div className="grid grid-cols-1 gap-2.5">
            <button
              type="button"
              onClick={handleCopyLipa}
              className={`w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold transition-all shadow-sm ${
                copied
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[#0B1F3A] hover:bg-[#16345c] text-white'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4" />
                  Lipa Namba {cleanLipa} Imenakiliwa!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-amber-300" />
                  Nakili Lipa Namba ({cleanLipa})
                </>
              )}
            </button>

            <a
              href="tel:*150*88%23"
              className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-bold bg-amber-400 hover:bg-amber-300 text-slate-950 transition-colors shadow-sm"
            >
              <Phone className="w-4 h-4" />
              Fungua HaloPesa (*150*88#)
            </a>
          </div>

          {/* Quick Amount Reminder */}
          <div className="space-y-1.5">
            <p className="text-[11px] font-bold text-slate-600 uppercase tracking-wide">
              Chagua Kumbusho la Kiasi (Tsh)
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {PRESET_AMOUNTS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setSelectedAmount(amt)}
                  className={`py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                    selectedAmount === amt
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {amt.toLocaleString('en-US')}
                </button>
              ))}
            </div>
          </div>

          {/* Network Guide Tabs */}
          <div className="rounded-xl border border-slate-200 overflow-hidden">
            <div className="grid grid-cols-2 bg-slate-100 border-b border-slate-200">
              <button
                type="button"
                onClick={() => setActiveTab('halopesa')}
                className={`py-2 text-xs font-bold transition-colors ${
                  activeTab === 'halopesa'
                    ? 'bg-white text-black border-b-2 border-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Kwa Halotel (HaloPesa)
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('other')}
                className={`py-2 text-xs font-bold transition-colors ${
                  activeTab === 'other'
                    ? 'bg-white text-black border-b-2 border-black'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Mitandao Mingine / Benki
              </button>
            </div>

            <div className="p-3.5 text-xs text-slate-800 space-y-2 leading-relaxed">
              {activeTab === 'halopesa' ? (
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Bonyeza <strong>“Nakili Lipa Namba”</strong> ({cleanLipa}).
                  </li>
                  <li>
                    Bonyeza <strong>“Fungua HaloPesa (*150*88#)”</strong> au fungua HaloPesa App.
                  </li>
                  <li>
                    Chagua <strong>Lipa kwa Simu / Lipa Mfanyabiashara</strong>, kisha bandika namba{' '}
                    <strong>{cleanLipa}</strong>.
                  </li>
                  <li>
                    Ingiza kiasi cha <strong>Tsh {selectedAmount.toLocaleString('en-US')}/=</strong>{' '}
                    (au zaidi), hakiki jina <strong>{DEFAULT_NAME}</strong>, kisha weka <strong>PIN</strong> yako.
                  </li>
                </ol>
              ) : (
                <ol className="list-decimal pl-4 space-y-1.5">
                  <li>
                    Fungua <strong>M-Pesa / Mixx by Yas / Airtel Money</strong> au app ya benki yako.
                  </li>
                  <li>
                    Chagua <strong>Lipa kwa Simu → Mtandao Mwingine → Halotel (HaloPesa)</strong>.
                  </li>
                  <li>
                    Ingiza Lipa Namba: <strong>{cleanLipa}</strong>.
                  </li>
                  <li>
                    Ingiza kiasi cha <strong>Tsh {selectedAmount.toLocaleString('en-US')}/=</strong>{' '}
                    (au zaidi), hakiki jina <strong>{DEFAULT_NAME}</strong>, kisha thibitisha kwa{' '}
                    <strong>PIN</strong> yako.
                  </li>
                </ol>
              )}
            </div>
          </div>

          <div className="flex items-start gap-2 rounded-xl bg-emerald-50 border border-emerald-200 p-3 text-[11px] text-emerald-950">
            <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" />
            <p className="leading-snug">
              Hakikisha jina linaloonekana kabla ya kuweka PIN ni{' '}
              <strong>{DEFAULT_NAME}</strong>. Asante kwa kuunga mkono mashindano ya michezo CNMS.
            </p>
          </div>
        </div>

        <div className="bg-slate-50 border-t border-slate-200 px-5 py-3 flex items-center justify-center gap-1.5 text-[11px] text-slate-500">
          <Smartphone className="w-3.5 h-3.5" />
          Ofisi ya Gavana · UDOSO CNMS
        </div>
      </div>
    </div>
  );
};
