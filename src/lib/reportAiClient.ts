import { resolveVoiceApiBaseUrl } from './voiceGuideClient';

export const APPROVED_HATUA_OPTIONS: Array<{ code: string; label: string; hint: string }> = [
  {
    code: 'KWA TAARIFA',
    label: 'Kwa Taarifa',
    hint: 'Taarifa imewasilishwa kwa ajili ya kufahamisha uongozi na kumbukumbu pekee.',
  },
  {
    code: 'KWA UTEKELEZAJI',
    label: 'Kwa Utekelezaji',
    hint: 'Jukumu au maelekezo mahususi yamekabidhiwa kwa utekelezaji.',
  },
  {
    code: 'KWA HATUA ZAIDI',
    label: 'Kwa Hatua Zaidi',
    hint: 'Suala linahitaji ufuatiliaji au uangalizi zaidi wa kiutawala.',
  },
  {
    code: 'KWA MAAMUZI',
    label: 'Kwa Maamuzi',
    hint: 'Suala linawasilishwa kwa mamlaka husika ili kutolewa uamuzi.',
  },
  {
    code: 'INASUBIRI MAAMUZI',
    label: 'Inasubiri Maamuzi',
    hint: 'Limefikishwa kwa mamlaka ya uamuzi na bado uamuzi haujatoka.',
  },
  {
    code: 'INASUBIRI UIDHINISHAJI',
    label: 'Inasubiri Uidhinishaji',
    hint: 'Mpango au ombi linasubiri kibali rasmi kabla ya utekelezaji.',
  },
  {
    code: 'IMEIDHINISHWA',
    label: 'Imeidhinishwa',
    hint: 'Kibali rasmi kimetolewa (bado haijakamilika kiutekelezaji).',
  },
  {
    code: 'HAIJAIDHINISHWA',
    label: 'Haijaidhinishwa',
    hint: 'Ombi au pendekezo halijapata kibali rasmi.',
  },
  {
    code: 'IMEPELEKWA KWA MAMLAKA HUSIKA',
    label: 'Imepelekwa Kwa Mamlaka Husika',
    hint: 'Imewasilishwa rasmi kwa ofisi au mamlaka yenye dhamana ya kushughulikia.',
  },
  {
    code: 'INASUBIRI UTEKELEZAJI',
    label: 'Inasubiri Utekelezaji',
    hint: 'Maandalizi au uamuzi upo tayari, inasubiri kuanza kutekelezwa.',
  },
  {
    code: 'HATUA ZA MAANDALIZI ZINAENDELEA',
    label: 'Hatua za Maandalizi Zinaendelea',
    hint: 'Maandalizi ya awali yanaendelea kabla ya utekelezaji halisi.',
  },
  {
    code: 'UTEKELEZAJI UNAENDELEA',
    label: 'Utekelezaji Unaendelea',
    hint: 'Shughuli halisi imeshaanza kutekelezwa lakini bado haijakamilika.',
  },
  {
    code: 'IMEKAMILIKA',
    label: 'Imekamilika',
    hint: 'Shughuli iliyokusudiwa imetekelezwa na kukamilika kikamilifu.',
  },
  {
    code: 'IMEAHIRISHWA',
    label: 'Imeahirishwa',
    hint: 'Shughuli imesogezwa mbele kwa tarehe au muda mwingine.',
  },
  {
    code: 'IMESITISHWA',
    label: 'Imesitishwa',
    hint: 'Shughuli imesimamishwa rasmi.',
  },
  {
    code: 'HAIJAANZA',
    label: 'Haijaanza',
    hint: 'Shughuli iliyopangwa bado haijaanza.',
  },
  {
    code: 'INAFANYIWA UFUATILIAJI',
    label: 'Inafanyiwa Ufuatiliaji',
    hint: 'Ofisi inaendelea kufuatilia maendeleo au utekelezaji wake.',
  },
  {
    code: 'INASUBIRI MAJIBU',
    label: 'Inasubiri Majibu',
    hint: 'Mawasiliano yametumwa na ofisi inasubiri majibu rasmi.',
  },
  {
    code: 'IMEPOKELEWA',
    label: 'Imepokelewa',
    hint: 'Nyaraka au taarifa imepokelewa rasmi ofisini.',
  },
];

export interface ReportAssistantResponse {
  needsClarification: boolean;
  clarificationQuestion: string;
  tukio: string;
  utekelezaji: string;
  hatuaStatus: string;
  hatua: string;
}

export async function generateReportFieldsWithAi(params: {
  description: string;
  clarificationAnswer?: string;
  officeName: string;
  officeShortName: string;
  leaderName: string;
  leaderTitle: string;
  displayDate: string;
  adminRules?: string;
  apiBaseUrl?: string;
}): Promise<{ data?: ReportAssistantResponse; error?: string }> {
  const apiBase = resolveVoiceApiBaseUrl(params.apiBaseUrl);
  if (apiBase === null) {
    return {
      error:
        'Kivinjari hiki kinafungua toleo la GitHub Pages bila URL ya Seva ya AI. Fungua mfumo kupitia link ya seva au mwelekeze Katibu Mkuu aweke URL ya Seva kwenye Admin & Nembo Kuu.',
    };
  }

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(`${apiBase}/api/reports/ai-assist`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: params.description,
        clarificationAnswer: params.clarificationAnswer || '',
        officeName: params.officeName,
        officeShortName: params.officeShortName,
        leaderName: params.leaderName,
        leaderTitle: params.leaderTitle,
        displayDate: params.displayDate,
        adminRules: params.adminRules || '',
      }),
      signal: controller.signal,
    });

    const payload = (await res.json().catch(() => null)) as
      | (ReportAssistantResponse & { error?: string })
      | null;

    if (!res.ok || !payload) {
      return {
        error:
          payload?.error ||
          'Imeshindwa kuwasiliana na Msaidizi wa AI kwa sasa. Tafadhali jaribu tena baada ya sekunde chache.',
      };
    }

    return { data: payload };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      error: isAbort
        ? 'Muda wa kusubiri AI umekwisha. Bonyeza "Tengeneza" tena (au fupisha kidogo maelezo yako).'
        : 'Hitilafu ya mtandao wakati wa kuwasiliana na seva ya AI. Hakikisha mtandao unafanya kazi au endelea kwa kujaza fomu ya kawaida.',
    };
  } finally {
    window.clearTimeout(timer);
  }
}
