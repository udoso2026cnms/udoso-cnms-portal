import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import type { AiTrainingConfig } from '../types/udoso';

export const AI_TRAINING_CACHE_KEY = 'udoso_ai_training_cache_v1';

export type AiTrainingFields = Pick<
  AiTrainingConfig,
  'generalRules' | 'reportRules' | 'announcementRules' | 'letterRules' | 'referenceTemplates'
>;

export const DEFAULT_AI_TRAINING: AiTrainingFields = {
  generalRules: [
    'Jibu kwa Kiswahili fasaha, kifupi, chenye heshima (mtaje kiongozi "Mheshimiwa"), na elekeza hatua kwa hatua bila maneno magumu ya kitaalamu.',
    'Usibuni kipengele, tarehe, majina, kiasi cha fedha au takwimu ambazo hazijatolewa na mtumiaji.',
    'Lengo kuu ni kumsaidia kiongozi kuelewa na kutumia mfumo wa UDOSO-CNMS haraka na kwa urahisi hata akiwa na mtandao hafifu.',
  ].join('\n'),
  reportRules: [
    'TUKIO liwe kichwa kifupi na rasmi kinachoeleza jambo halisi lililofanyika.',
    'UTEKELEZAJI ueleze wazi mahali, washiriki, madhumuni, kilichojadiliwa, maamuzi au matokeo — bila kuongeza uongo.',
    'HATUA itumie misamiati rasmi ya kiutawala pekee (mfano: Kwa Taarifa, Kwa Utekelezaji, Imekamilika, Utekelezaji Unaendelea, Imeahirishwa, Inasubiri Maamuzi).',
    'Ikiwa taarifa muhimu hazijakamilika, uliza swali moja fupi la ufafanuzi badala ya kubashiri.',
  ].join('\n'),
  announcementRules: [
    'Tangazo rasmi lianze na kichwa kifupi chenye uzito (herufi kubwa au sahihi), kisha utambulisho wa ofisi husika ndani ya UDOSO-CNMS.',
    'Lieleze wazi: Nini kinatokea, Lini (siku na tarehe), Saa ngapi, Wapi (Block/Room/Ukumbi), Nani wahusika, na Wito wa ushiriki.',
    'Lugha iwe rasmi, yenye heshima, na fupi ili itoshe vizuri kwenye ukurasa mmoja wa A4 au ujumbe wa WhatsApp.',
  ].join('\n'),
  letterRules: [
    'Barua rasmi itumie mtiririko wa kiutawala wa UDOM / UDOSO-CNMS: Utangulizi (Kichwa cha Habari cha Mada), Aya ya maelezo ya msingi, Aya ya maombi/mapendekezo/utekelezaji, na Hitimisho la shukrani na heshima.',
    'Usiweke namba za kumbukumbu za uongo — acha nafasi kama [Kumb. Na.] ikiwa haijatajwa.',
    'Barua imalizike na salamu rasmi ya heshima na jina la nafasi ya kiongozi anayetoa.',
  ].join('\n'),
  referenceTemplates:
    'Mfano wa kichwa cha tangazo: TAARIFA KWA WANAFUNZI WOTE WA CNMS KUHUSU ...\nMfano wa hitimisho: Umoja wetu ni nguvu yetu, na mshikamano wetu ni mafanikio yetu.',
};

export function readCachedAiTraining(): AiTrainingFields {
  try {
    const raw = window.localStorage.getItem(AI_TRAINING_CACHE_KEY);
    if (!raw) return DEFAULT_AI_TRAINING;
    const parsed = JSON.parse(raw) as Partial<AiTrainingFields>;
    return {
      generalRules: parsed.generalRules?.trim() || DEFAULT_AI_TRAINING.generalRules,
      reportRules: parsed.reportRules?.trim() || DEFAULT_AI_TRAINING.reportRules,
      announcementRules:
        parsed.announcementRules?.trim() || DEFAULT_AI_TRAINING.announcementRules,
      letterRules: parsed.letterRules?.trim() || DEFAULT_AI_TRAINING.letterRules,
      referenceTemplates:
        typeof parsed.referenceTemplates === 'string'
          ? parsed.referenceTemplates
          : DEFAULT_AI_TRAINING.referenceTemplates,
    };
  } catch {
    return DEFAULT_AI_TRAINING;
  }
}

export function cacheAiTraining(fields: AiTrainingFields): void {
  try {
    window.localStorage.setItem(AI_TRAINING_CACHE_KEY, JSON.stringify(fields));
  } catch {
    // ignore storage errors
  }
}

export async function loadAiTrainingConfig(): Promise<AiTrainingFields> {
  try {
    const snap = await getDoc(doc(db, 'settings', 'aiTraining'));
    if (snap.exists()) {
      const data = snap.data() as Partial<AiTrainingConfig>;
      const merged: AiTrainingFields = {
        generalRules: data.generalRules?.trim() || DEFAULT_AI_TRAINING.generalRules,
        reportRules: data.reportRules?.trim() || DEFAULT_AI_TRAINING.reportRules,
        announcementRules:
          data.announcementRules?.trim() || DEFAULT_AI_TRAINING.announcementRules,
        letterRules: data.letterRules?.trim() || DEFAULT_AI_TRAINING.letterRules,
        referenceTemplates:
          typeof data.referenceTemplates === 'string'
            ? data.referenceTemplates
            : DEFAULT_AI_TRAINING.referenceTemplates,
      };
      cacheAiTraining(merged);
      return merged;
    }
  } catch {
    // fallback cleanly to cached/defaults
  }
  return readCachedAiTraining();
}

export async function saveAiTrainingConfig(params: {
  fields: AiTrainingFields;
  uid: string;
  fullName: string;
}): Promise<void> {
  const payload = {
    generalRules: params.fields.generalRules.trim().slice(0, 2500),
    reportRules: params.fields.reportRules.trim().slice(0, 2500),
    announcementRules: params.fields.announcementRules.trim().slice(0, 2500),
    letterRules: params.fields.letterRules.trim().slice(0, 2500),
    referenceTemplates: params.fields.referenceTemplates.trim().slice(0, 3500),
    updatedByUid: params.uid,
    updatedByName: params.fullName.trim().slice(0, 120),
    updatedAt: serverTimestamp(),
  };
  await setDoc(doc(db, 'settings', 'aiTraining'), payload);
  cacheAiTraining({
    generalRules: payload.generalRules,
    reportRules: payload.reportRules,
    announcementRules: payload.announcementRules,
    letterRules: payload.letterRules,
    referenceTemplates: payload.referenceTemplates,
  });
}

export function buildCompactAiRulesSummary(
  fields: AiTrainingFields,
  focus: 'qa' | 'report' | 'announcement',
): string {
  const sections: string[] = [];
  if (fields.generalRules.trim()) {
    sections.push(`MIONGOZO YA JUMLA YA KATIBU MKUU:\n${fields.generalRules.trim()}`);
  }
  if (focus === 'report' && fields.reportRules.trim()) {
    sections.push(`MUUNDO WA RIPOTI ZA KILA SIKU:\n${fields.reportRules.trim()}`);
  }
  if (focus === 'announcement') {
    if (fields.announcementRules.trim()) {
      sections.push(`MUUNDO WA MATANGAZO RASMI:\n${fields.announcementRules.trim()}`);
    }
    if (fields.letterRules.trim()) {
      sections.push(`MUUNDO WA BARUA RASMI:\n${fields.letterRules.trim()}`);
    }
  }
  if (fields.referenceTemplates.trim() && focus !== 'qa') {
    sections.push(`MIFANO NA TEMPLATES:\n${fields.referenceTemplates.trim()}`);
  }
  return sections.join('\n\n').slice(0, 5000);
}
