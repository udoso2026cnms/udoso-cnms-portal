import React, { useEffect, useState } from 'react';
import { reauthenticateWithPopup } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { Eye, EyeOff, KeyRound, Lock, ShieldAlert, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { hashDeletePassword, verifyDeletePassword } from '../lib/adminSecurity';
import { db, googleProvider, safePopupResolver } from '../lib/firebase';
import type { AdminSecurityConfig } from '../types/udoso';

interface AdminPasswordModalProps {
  open: boolean;
  title: string;
  description: string;
  itemCountLabel?: string;
  mode?: 'confirm_delete' | 'change_password';
  onClose: () => void;
  onVerified: () => Promise<void> | void;
}

export const AdminPasswordModal: React.FC<AdminPasswordModalProps> = ({
  open,
  title,
  description,
  itemCountLabel,
  mode = 'confirm_delete',
  onClose,
  onVerified,
}) => {
  const { firebaseUser } = useAuth();
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [config, setConfig] = useState<AdminSecurityConfig | null>(null);
  const [step, setStep] = useState<'verify' | 'setup' | 'change'>('verify');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPwd, setShowPwd] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reauthedByGoogle, setReauthedByGoogle] = useState(false);

  useEffect(() => {
    if (!open) return;
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPwd(false);
    setErrorMsg(null);
    setReauthedByGoogle(false);
    setLoadingConfig(true);

    const load = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'adminSecurity'));
        if (snap.exists()) {
          const data = snap.data() as AdminSecurityConfig;
          setConfig(data);
          setStep(mode === 'change_password' ? 'change' : 'verify');
        } else {
          setConfig(null);
          setStep('setup');
        }
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'Imeshindwa kusoma mipangilio ya nywila ya Admin.',
        );
      } finally {
        setLoadingConfig(false);
      }
    };
    void load();
  }, [open, mode]);

  if (!open) return null;

  const handleSaveNewPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    setErrorMsg(null);

    if (newPassword.trim().length < 6) {
      setErrorMsg('Nywila lazima iwe na angalau herufi au namba 6.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('Nywila mbili ulizoingiza hazifanani.');
      return;
    }

    if (step === 'change' && config && !reauthedByGoogle) {
      const ok = await verifyDeletePassword(currentPassword, config);
      if (!ok) {
        setErrorMsg('Nywila ya sasa si sahihi.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const { salt, hash } = await hashDeletePassword(newPassword);
      const nextConfig: AdminSecurityConfig = {
        deletePinSalt: salt,
        deletePinHash: hash,
        updatedByUid: firebaseUser.uid,
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'settings', 'adminSecurity'), nextConfig);
      setConfig(nextConfig);
      if (mode === 'confirm_delete') {
        await onVerified();
      }
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kuhifadhi nywila mpya.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyAndExecute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setErrorMsg(null);

    if (!currentPassword) {
      setErrorMsg('Tafadhali weka nywila yako ya kufuta kumbukumbu.');
      return;
    }

    setSubmitting(true);
    try {
      const valid = await verifyDeletePassword(currentPassword, config);
      if (!valid) {
        setErrorMsg('Nywila si sahihi. Hakuna kumbukumbu iliyofutwa.');
        return;
      }
      await onVerified();
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Imeshindwa kutekeleza ufutaji.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetViaGoogle = async () => {
    if (!firebaseUser) return;
    setErrorMsg(null);
    setSubmitting(true);
    try {
      await reauthenticateWithPopup(firebaseUser, googleProvider, safePopupResolver);
      setReauthedByGoogle(true);
      setStep('change');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kuthibitisha tena kwa Google.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-5 sm:p-6 space-y-4 shadow-xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div
              className={`w-10 h-10 rounded-lg flex items-center justify-center shrink-0 ${
                mode === 'confirm_delete'
                  ? 'bg-red-100 text-red-700'
                  : 'bg-blue-100 text-blue-900'
              }`}
            >
              {mode === 'confirm_delete' ? (
                <ShieldAlert className="w-5 h-5" />
              ) : (
                <KeyRound className="w-5 h-5" />
              )}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">{title}</h2>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                {description}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-slate-100"
            aria-label="Funga"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {itemCountLabel && (
          <div className="bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5 text-xs text-red-900 font-medium">
            {itemCountLabel}
          </div>
        )}

        {errorMsg && (
          <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {errorMsg}
          </div>
        )}

        {loadingConfig ? (
          <div className="py-6 text-center text-xs text-slate-500">
            Inakagua mpangilio wa usalama wa Admin...
          </div>
        ) : step === 'setup' || step === 'change' ? (
          <form onSubmit={(e) => void handleSaveNewPassword(e)} className="space-y-3.5">
            <div className="bg-blue-50 border border-blue-200 rounded-lg px-3.5 py-2.5 text-xs text-blue-950 leading-relaxed">
              {step === 'setup'
                ? 'Hii ni mara yako ya kwanza kuthibitisha ufutaji. Weka Nywila Maalumu ya Admin (angalau herufi/namba 6) itakayolinda kumbukumbu zote dhidi ya kubofya kimakosa.'
                : reauthedByGoogle
                  ? 'Akaunti ya Google imethibitishwa. Sasa weka Nywila Mpya ya Kufuta Kumbukumbu.'
                  : 'Weka nywila ya sasa kisha andika nywila mpya.'}
            </div>

            {step === 'change' && !reauthedByGoogle && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Nywila ya Sasa
                </label>
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  required
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nywila Mpya (angalau herufi 6)
              </label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Andika nywila yako maalumu"
                  className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                  required
                  minLength={6}
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Thibitisha Nywila Mpya
              </label>
              <input
                type={showPwd ? 'text' : 'password'}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Rudia nywila"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-900"
                required
                minLength={6}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Ghairi
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {submitting
                  ? 'Inahifadhi...'
                  : mode === 'confirm_delete'
                    ? 'Hifadhi Nywila & Futa'
                    : 'Hifadhi Nywila'}
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={(e) => void handleVerifyAndExecute(e)} className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Weka Nywila ya Admin Ili Kuthibitisha Kufuta
              </label>
              <div className="relative">
                <input
                  type={showPwd ? 'text' : 'password'}
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  placeholder="Nywila yako ya kufuta kumbukumbu"
                  autoFocus
                  className="w-full px-3 py-2 pr-10 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-700"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPwd((v) => !v)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                >
                  {showPwd ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleResetViaGoogle()}
                className="text-[11px] font-medium text-blue-900 hover:underline disabled:opacity-50"
              >
                Umesahau nywila? Weka upya kwa Google
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50"
              >
                Ghairi
              </button>
              <button
                type="submit"
                disabled={submitting || !currentPassword}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-red-700 hover:bg-red-800 rounded-lg disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                {submitting ? 'Inafuta...' : 'Thibitisha & Futa'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
