import React, { useState } from 'react';
import { LogIn, LogOut, ShieldAlert, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { UdomEmblem, UdosoEmblem } from './InstitutionalEmblems';
import { OfficialHeaderBar } from './OfficialHeaderBar';

export const LoginGate: React.FC = () => {
  const {
    firebaseUser,
    authError,
    signingIn,
    signInWithGoogle,
    logout,
    branding,
  } = useAuth();
  const [localError, setLocalError] = useState<string | null>(null);

  const handleLogin = async () => {
    if (signingIn) return;
    setLocalError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      setLocalError(
        err instanceof Error
          ? err.message
          : 'Imeshindwa kufungua dirisha la Google Sign-In.',
      );
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-3 sm:p-6 md:p-10">
      <div className="max-w-3xl w-full mx-auto my-auto bg-white border border-slate-200 rounded-xl overflow-hidden">
        {/* Institutional Header Strip */}
        <div className="px-4 sm:px-6 py-5 sm:py-6 bg-white">
          <div className="max-w-2xl mx-auto flex items-center justify-center gap-2 sm:gap-4">
            <div className="shrink-0">
              <UdomEmblem
                dataUrl={branding.udomLogoDataUrl}
                alt="Nembo ya UDOM"
                size={0}
                className="w-16 h-16 sm:w-[90px] sm:h-[90px]"
              />
            </div>
            <div className="text-center min-w-0">
              <p className="font-official-doc font-bold text-xs sm:text-sm md:text-base tracking-wide text-slate-900">
                CHUO KIKUU CHA DODOMA
              </p>
              <p className="font-official-doc font-bold text-[11px] sm:text-xs md:text-sm text-slate-900 mt-0.5">
                SERIKALI YA WANAFUNZI (UDOSO)
              </p>
              <p className="font-official-doc font-bold text-[11px] sm:text-xs md:text-sm text-slate-900 mt-0.5">
                OFISI YA GAVANA CNMS · {branding.academicYear}
              </p>
            </div>
            <div className="shrink-0">
              <UdosoEmblem
                dataUrl={branding.udosoLogoDataUrl}
                alt="Nembo ya UDOSO"
                size={0}
                className="w-[70px] h-[70px] sm:w-[98px] sm:h-[98px]"
              />
            </div>
          </div>
          <div className="mt-4">
            <OfficialHeaderBar
              colors={branding.headerBarColors}
              heightPx={branding.headerBarHeightPx ?? 3}
              widthPct={branding.headerBarWidthPct ?? 92}
            />
          </div>
        </div>

        <div className="p-4 sm:p-6 md:p-8 border-t border-slate-100">
          {!firebaseUser ? (
            <div className="max-w-md mx-auto text-center space-y-5">
              <div className="inline-flex items-center justify-center w-12 h-12 rounded-lg bg-blue-950 text-white">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div className="space-y-2">
                <h1 className="text-xl font-bold text-slate-900">
                  Mfumo wa Uongozi UDOSO-CNMS
                </h1>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Tovuti maalumu kwa viongozi 13 wa Ofisi ya Gavana CNMS na Sekretarieti 7 za CNMS.
                  Ingia kwa barua pepe MOJA ya Google iliyosajiliwa na Katibu Mkuu Mtendaji pekee.
                </p>
              </div>

              {(authError || localError) && (
                <div className="text-left text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg p-3">
                  {authError || localError}
                </div>
              )}

              <button
                type="button"
                disabled={signingIn}
                onClick={() => void handleLogin()}
                className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-3 text-sm font-semibold text-white bg-blue-900 hover:bg-blue-950 rounded-lg transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
              >
                <LogIn className="w-4 h-4" />
                {signingIn
                  ? 'Inathibitisha kupitia Google...'
                  : 'Ingia na Google (Viongozi wa CNMS)'}
              </button>

              <p className="text-xs text-slate-500">
                Akaunti zisizosajiliwa na Admin hazitaruhusiwa kuingia kwenye mfumo.
              </p>
            </div>
          ) : (
            <div className="max-w-lg mx-auto space-y-5">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Ufikiaji Umekataliwa
                  </h2>
                  <p className="text-xs text-slate-600 mt-1">
                    Umejaribu kuingia na:{' '}
                    <span className="font-medium text-slate-900">{firebaseUser.email}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-50 shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Toka
                </button>
              </div>

              <div className="bg-red-50 border border-red-200 rounded-lg p-5 space-y-2.5">
                <div className="flex items-center gap-2 text-red-900 font-semibold text-sm">
                  <ShieldAlert className="w-4 h-4 shrink-0" />
                  Barua Pepe Haijaruhusiwa Kwenye Mfumo
                </div>
                <p className="text-xs text-red-800 leading-relaxed">
                  {authError ||
                    `Barua pepe "${firebaseUser.email}" haijasajiliwa kwa nafasi yoyote ya uongozi wa UDOSO-CNMS.`}
                </p>
                <p className="text-xs text-red-800 leading-relaxed">
                  Kila kiongozi anaruhusiwa kutumia barua pepe <span className="font-semibold">MOJA pekee</span> iliyowekwa na Katibu Mkuu Mtendaji (Admin). Tafadhali toka na uingie kwa barua pepe yako rasmi iliyosajiliwa, au wasiliana na Katibu Mkuu Mtendaji.
                </p>
              </div>

              <button
                type="button"
                onClick={() => void logout()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
              >
                <LogOut className="w-4 h-4" />
                Toka na Jaribu Barua Pepe Rasmi
              </button>
            </div>
          )}
        </div>
      </div>

      <footer className="text-center text-xs text-slate-500 mt-6">
        {branding.footerLine1} · {branding.footerLine2}
      </footer>
    </div>
  );
};
