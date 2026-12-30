import React, { useEffect, useState } from 'react';
import {
  Bot,
  CheckCircle2,
  FileText,
  Megaphone,
  RotateCcw,
  Save,
  ShieldAlert,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import {
  DEFAULT_AI_TRAINING,
  loadAiTrainingConfig,
  saveAiTrainingConfig,
  type AiTrainingFields,
} from '../lib/aiTrainingStore';

export const AiTrainingPanel: React.FC = () => {
  const { firebaseUser, userAccount, isAdmin } = useAuth();
  const [fields, setFields] = useState<AiTrainingFields>(DEFAULT_AI_TRAINING);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    let active = true;
    loadAiTrainingConfig()
      .then((loaded) => {
        if (active) setFields(loaded);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (!isAdmin) {
    return (
      <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-xl mx-auto">
        <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-extrabold text-slate-900">
          Sehemu ya Katibu Mkuu Mtendaji Pekee
        </h2>
        <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
          Miongozo ya kufundisha Msaidizi wa AI inasimamiwa na Katibu Mkuu Mtendaji pekee ili
          kuhakikisha ripoti, matangazo na barua zote zinafuata utaratibu mmoja rasmi.
        </p>
      </div>
    );
  }

  const updateField = (key: keyof AiTrainingFields, value: string) => {
    setFields((prev) => ({ ...prev, [key]: value }));
    if (statusMessage) setStatusMessage(null);
  };

  const handleSave = async () => {
    if (!firebaseUser) return;
    setSaving(true);
    setStatusMessage(null);
    try {
      await saveAiTrainingConfig({
        fields,
        uid: firebaseUser.uid,
        fullName: userAccount?.fullName || 'Katibu Mkuu Mtendaji',
      });
      setStatusMessage({
        type: 'success',
        text: 'Mafunzo ya AI yamehifadhiwa! Kuanzia sasa Msaidizi wa AI atatumia miongozo hii kwenye ripoti, matangazo, barua na majibu yote.',
      });
    } catch {
      setStatusMessage({
        type: 'error',
        text: 'Imeshindwa kuhifadhi miongozo ya AI kwa sasa. Tafadhali hakikisha mtandao upo kisha jaribu tena.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleReset = () => {
    setFields(DEFAULT_AI_TRAINING);
    setStatusMessage({
      type: 'success',
      text: 'Miongozo ya msingi imerejeshwa kwenye fomu. Bonyeza "Hifadhi Mafunzo" ili kuthibitisha.',
    });
  };

  return (
    <div className="space-y-5 max-w-5xl mx-auto">
      {/* Header Banner */}
      <div className="bg-[#0B1F3A] text-white rounded-2xl p-6 border border-[#1E3A5F] shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-amber-400 text-[#0B1F3A] flex items-center justify-center shrink-0">
              <Bot className="w-6 h-6" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                Mafunzo ya Msaidizi wa AI
              </h1>
              <p className="text-sm text-slate-200 mt-1 max-w-2xl leading-relaxed">
                Fundisha AI namna ofisi ya UDOSO-CNMS inavyotaka matangazo rasmi, barua rasmi,
                ripoti za kila siku na majibu ya mwongozo yaandikwe. Kila kitu utakachohifadhi hapa
                kitatumika mara moja kwa viongozi wote.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReset}
              disabled={loading || saving}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold border border-white/20 transition cursor-pointer disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Rejesha Msingi
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={loading || saving}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#0B1F3A] text-xs font-extrabold transition cursor-pointer disabled:opacity-50 shadow-sm"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Inahifadhi...' : 'Hifadhi Mafunzo'}
            </button>
          </div>
        </div>
      </div>

      {statusMessage && (
        <div
          className={`flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm font-semibold border ${
            statusMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{statusMessage.text}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
          Inapakia miongozo ya AI...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* General Rules */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#1D4ED8] flex items-center justify-center">
                <Sparkles className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  1. Miongozo ya Jumla &amp; Majibu (Q&amp;A)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Sauti, heshima na namna AI anavyojibu maswali ya viongozi.
                </p>
              </div>
            </div>
            <textarea
              value={fields.generalRules}
              onChange={(e) => updateField('generalRules', e.target.value)}
              maxLength={2500}
              rows={5}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              placeholder="Andika maelekezo ya jumla ya AI..."
            />
            <div className="text-[11px] text-slate-400 text-right">
              {fields.generalRules.length} / 2500
            </div>
          </div>

          {/* Daily Reports Rules */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <FileText className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  2. Muundo wa Ripoti za Kila Siku
                </h2>
                <p className="text-[11px] text-slate-500">
                  Kanuni za kuandaa TUKIO, UTEKELEZAJI na HATUA kutoka kwa maelezo ya kiongozi.
                </p>
              </div>
            </div>
            <textarea
              value={fields.reportRules}
              onChange={(e) => updateField('reportRules', e.target.value)}
              maxLength={2500}
              rows={5}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              placeholder="Andika kanuni za uandishi wa ripoti..."
            />
            <div className="text-[11px] text-slate-400 text-right">
              {fields.reportRules.length} / 2500
            </div>
          </div>

          {/* Announcements Rules */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Megaphone className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  3. Muundo wa Matangazo Rasmi
                </h2>
                <p className="text-[11px] text-slate-500">
                  Namna matangazo ya wanafunzi na viongozi yanavyotakiwa kupangiliwa.
                </p>
              </div>
            </div>
            <textarea
              value={fields.announcementRules}
              onChange={(e) => updateField('announcementRules', e.target.value)}
              maxLength={2500}
              rows={5}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              placeholder="Andika kanuni za uandishi wa matangazo..."
            />
            <div className="text-[11px] text-slate-400 text-right">
              {fields.announcementRules.length} / 2500
            </div>
          </div>

          {/* Official Letters Rules */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-700 flex items-center justify-center">
                <BookOpen className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  4. Muundo wa Barua Rasmi
                </h2>
                <p className="text-[11px] text-slate-500">
                  Mtiririko wa barua za kiofisi za UDOSO-CNMS / UDOM.
                </p>
              </div>
            </div>
            <textarea
              value={fields.letterRules}
              onChange={(e) => updateField('letterRules', e.target.value)}
              maxLength={2500}
              rows={5}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              placeholder="Andika muundo wa barua rasmi..."
            />
            <div className="text-[11px] text-slate-400 text-right">
              {fields.letterRules.length} / 2500
            </div>
          </div>

          {/* Reference Templates */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-xs space-y-2.5 lg:col-span-2">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-800 flex items-center justify-center">
                <Bot className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900">
                  5. Mifano &amp; Templates za Kiofisi (Hiari)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Bandika mifano halisi ya vichwa vya habari, hitimisho, au sentensi unazopenda AI
                  aziige.
                </p>
              </div>
            </div>
            <textarea
              value={fields.referenceTemplates}
              onChange={(e) => updateField('referenceTemplates', e.target.value)}
              maxLength={3500}
              rows={5}
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-800 leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]/30 focus:border-[#1D4ED8]"
              placeholder="Mfano: TAARIFA KWA WANAFUNZI WOTE WA CNMS..."
            />
            <div className="flex items-center justify-between text-[11px] text-slate-400">
              <span>Mifano hii inatumiwa moja kwa moja na AI inapokuandalia ripoti au tangazo.</span>
              <span>{fields.referenceTemplates.length} / 3500</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
