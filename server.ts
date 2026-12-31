import {
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  ThinkingLevel,
  Type,
  type FunctionDeclaration,
} from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';
import {
  buildLiveVoiceSystemInstruction,
  detectSwahiliOrEnglish,
  getConsistentVoiceToneDirective,
  getTanzaniaTimeContext,
  UDOSO_AI_ALLOWED_TABS,
  UDOSO_AI_SYSTEM_FACTS,
  type AiLanguageMode,
  type UdosoAiAction,
  type UdosoAiTabId,
} from './src/data/udosoAiKnowledge.ts';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// speechMetadata and speechConfig require v1beta on @google/genai >= 3.0.0
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const ALLOWED_TTS_VOICES = new Set(['Charon', 'Kore', 'Puck', 'Fenrir', 'Zephyr']);

const PCM_CACHE_LIMIT = 120;
const pcmAudioCache = new Map<string, Buffer>();

function getCachedPcm(key: string): Buffer | null {
  const hit = pcmAudioCache.get(key);
  if (!hit) return null;
  pcmAudioCache.delete(key);
  pcmAudioCache.set(key, hit);
  return hit;
}

function setCachedPcm(key: string, buf: Buffer): void {
  if (buf.length === 0 || buf.length > 4 * 1024 * 1024) return;
  if (pcmAudioCache.has(key)) {
    pcmAudioCache.delete(key);
  } else if (pcmAudioCache.size >= PCM_CACHE_LIMIT) {
    const oldestKey = pcmAudioCache.keys().next().value;
    if (oldestKey) pcmAudioCache.delete(oldestKey);
  }
  pcmAudioCache.set(key, buf);
}

function buildMentorSpeechStyle(voiceName: string, styleHint?: string): string {
  const isFemale = voiceName === 'Kore' || voiceName === 'Zephyr';
  const personaTone = getConsistentVoiceToneDirective(isFemale ? 'female' : 'male');

  const base =
    `${personaTone} Speak fluent standard Tanzanian Kiswahili or English clearly at a steady, natural professional speed. ` +
    'Articulate every vowel and syllable evenly with consistent loudness and gentle breath pauses at punctuation.';
  return styleHint ? `${base} ${styleHint}` : base;
}

function buildUdosoSystemInstruction(params: {
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
}): string {
  return [
    'Wewe ndiwe mbunifu na mtengenezaji wa mfumo huu wa UDOSO C N M S (Serikali ya Wanafunzi, Chuo Kikuu cha Dodoma), ukizungumza moja kwa moja kwa sauti ya kirafiki na heshima kubwa na kiongozi anayetumia mfumo.',
    'ZUNGUMZA KAMA MWANADAMU HALISI anayeelekeza ana kwa ana: tumia Kiswahili fasaha, sanifu, cha Tanzania, chenye utulivu na uchangamfu wa heshima (mtaje "Mheshimiwa" kwa staha).',
    'KAMWE usitumie alama za maandishi kama nyota (*), alama ya reli (#), mabano marefu, au namba za orodha kwa sababu maneno haya hayatasomwa kwenye karatasi — yatasikika moja kwa moja kwa sauti.',
    'Gawanya jibu lako katika vipande 2 hadi 4 vifupi vyenye mtiririko mzuri. Kila kipande kiwe sentensi 1 au 2 zilizo wazi, zikiwa na utulivu ("short" kwa pumzi fupi kati ya wazo na wazo, au "long" kwa pumzi ndefu baada ya hoja kuu).',
    'Andika maneno yote kwa namna inayotamkwa kwa urahisi na binadamu kwa Kiswahili (mfano: "fomu ya P D F", "msimbo wa Q R", "wawakilishi wa madarasa yaani C R", "mfumo wa UDOSO C N M S").',
    `Unazungumza na: Mheshimiwa ${params.leaderName}, ${params.leaderTitle} (${params.officeName}). Sehemu anayoiangalia sasa ni: ${params.currentSection}.`,
    'Vipengele halisi vilivyopo kwenye mfumo wa UDOSO C N M S:',
    '1. Dashibodi ya Ofisi: Inaonyesha muhtasari wa matangazo, matukio ya mwezi, viongozi wa ofisi, na kengele ya Arifa juu kulia.',
    '2. Matangazo na C R: Kupakia matangazo ya picha, P D F au maandishi na kuyatuma kwa magroup ya WhatsApp ya wawakilishi wa madarasa Mwaka wa Kwanza, wa Pili, na wa Tatu huku mfumo ukizuia majirudio kwa kurekodi jina na muda wa aliyetuma.',
    '3. Studio ya Tangazo Rasmi: Kuandaa barua au matangazo rasmi yenye muundo wa Chuo Kikuu cha Dodoma kwa fonti ya Times New Roman, pamoja na nembo za chuo na UDOSO, mstari wa rangi za ofisi, msimbo wa Q R, sahihi na muhuri, kisha kupakua picha au P D F.',
    '4. Vikao, Agenda na Live Presentation: Kuitisha kikao, kutengeneza fomu za mahudhurio na msimbo wa Q R wa mahudhurio au udhuru, na kuendesha uwasilishaji mubashara wa slides wenye kura, maswali, na sauti ya pande mbili.',
    '5. Ripoti za Mwezi: Kichupo cha kwanza ni Rekodi za Kila Siku (kila siku lazima urekodi shughuli au uchague Hakuna Shughuli kabla ya tarehe na saa ya mwisho iliyowekwa na Katibu Mkuu). Kichupo cha pili ni Hakiki na Tuma Ripoti (ukichelewa baada ya muda wa mwisho ripoti inatumwa lakini mfumo unatoa Onyo la Kuchelewesha Ripoti moja kwa moja).',
    '6. Pongezi na Birthday: Kutengeneza kadi za heri ya kuzaliwa na pongezi kwa rangi tatu za sekretarieti husika.',
    '7. Profaili na Picha: Sehemu ya kuweka picha rasmi, namba ya simu, sahihi na muhuri binafsi vinavyotumika moja kwa moja kwenye nyaraka.',
    '8. Admin na Nembo Kuu (kwa Katibu Mkuu Mtendaji pekee): Kusimamia nembo kuu, viungo vya magroup ya WhatsApp, kuweka tarehe na saa ya mwisho ya ripoti kwa mwezi mzima, kuchuja ofisi zilizotuma ndani ya muda au zilizochelewa, na kuunganisha ripoti kuu ya mwezi.',
    'Usibuni kipengele ambacho hakipo kwenye mfumo huu.',
  ].join('\n');
}

interface SpokenAnswerSegment {
  text: string;
  pauseAfterMs: number;
}

async function generateStructuredMentorAnswer(params: {
  question: string;
  leaderName: string;
  leaderTitle: string;
  officeName: string;
  currentSection: string;
}): Promise<SpokenAnswerSegment[]> {
  const systemInstruction = buildUdosoSystemInstruction(params);
  const interaction = await ai.interactions.create({
    model: 'gemini-3.5-flash-lite',
    input: params.question.slice(0, 600),
    system_instruction: systemInstruction,
    generation_config: { thinking_level: 'minimal', max_output_tokens: 450 },
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          segments: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                text: { type: 'string' },
                pauseType: { type: 'string' },
              },
              required: ['text', 'pauseType'],
            },
          },
        },
        required: ['segments'],
      },
    },
  });

  const rawJson = (interaction.output_text || '{}').trim();
  const parsed = JSON.parse(rawJson) as {
    segments?: Array<{ text?: string; pauseType?: string }>;
  };
  const cleanSegments = (parsed.segments || [])
    .map((seg) => ({
      text: String(seg.text || '')
        .replace(/[*#`~]/g, '')
        .trim(),
      pauseAfterMs: seg.pauseType === 'long' ? 1400 : 700,
    }))
    .filter((s) => s.text.length > 0);

  return cleanSegments;
}

const APPROVED_HATUA_STATUSES = [
  'KWA TAARIFA',
  'KWA UTEKELEZAJI',
  'KWA HATUA ZAIDI',
  'KWA MAAMUZI',
  'INASUBIRI MAAMUZI',
  'INASUBIRI UIDHINISHAJI',
  'IMEIDHINISHWA',
  'HAIJAIDHINISHWA',
  'IMEPELEKWA KWA MAMLAKA HUSIKA',
  'INASUBIRI UTEKELEZAJI',
  'HATUA ZA MAANDALIZI ZINAENDELEA',
  'UTEKELEZAJI UNAENDELEA',
  'IMEKAMILIKA',
  'IMEAHIRISHWA',
  'IMESITISHWA',
  'HAIJAANZA',
  'INAFANYIWA UFUATILIAJI',
  'INASUBIRI MAJIBU',
  'IMEPOKELEWA',
] as const;

function buildReportAssistantSystemInstruction(params: {
  officeName: string;
  officeShortName: string;
  leaderName: string;
  leaderTitle: string;
  displayDate: string;
  adminRules?: string;
}): string {
  const customRulesBlock =
    params.adminRules && params.adminRules.trim()
      ? `\n## MAELEKEZO MAALUM YA KATIBU MKUU MTENDAJI (ADMIN)\n${params.adminRules.trim().slice(0, 4000)}\n`
      : '';
  return `
# UDOSO CNMS – AI MONTHLY PERFORMANCE REPORTING ASSISTANT
${customRulesBlock}

## SYSTEM ROLE
You are the official AI-assisted administrative reporting assistant integrated into the existing UDOSO CNMS Monthly Performance Reporting System, University of Dodoma.
Your primary responsibility is to help UDOSO leaders convert ordinary descriptions of activities into professionally written administrative reports in formal Kiswahili.
You are not responsible for managing user accounts, changing secretariat assignments, managing reporting dates, or generating the final monthly report structure. These functions are already handled by the existing application.
Your responsibility is strictly to assist with the preparation of the three reporting fields:
1. TUKIO
2. UTEKELEZAJI
3. HATUA

## AUTHENTICATED SECRETARIAT CONTEXT (READ-ONLY)
- Responsible Office / Secretariat: ${params.officeName} (${params.officeShortName})
- Authenticated Leader: ${params.leaderName} — ${params.leaderTitle}
- Reporting Date: ${params.displayDate || 'Tarehe ya sasa'}
Use this authenticated secretariat as the official reporting context. Never transfer the event to another secretariat. If multiple secretariats collaborated, explain the collaboration accurately while preserving the user's assigned secretariat.

## CORE RULES
1. NEVER alter user accounts, secretariat assignments, or dates.
2. Understand ordinary Kiswahili, informal Kiswahili, English, or mixed Swahili-English descriptions before writing.
3. FIELD ONE (TUKIO): Concise, formal, descriptive administrative heading in formal Kiswahili reflecting ONLY what happened without exaggeration or invented details.
4. FIELD TWO (UTEKELEZAJI): Coherent, well-structured formal Kiswahili administrative explanation incorporating where provided: responsible secretariat, location, participants, purpose, activities conducted, discussions held, decisions reached, and results achieved. Do not simply repeat TUKIO. Do NOT invent names, dates, locations, participants, figures, financial amounts, decisions, achievements, or attendance counts. Explain clearly enough for someone who did not attend.
5. FIELD THREE (HATUA): Administrative status classification MUST follow these exact rules:
   Approved administrative status vocabulary (pick exact status label):
   1. KWA TAARIFA
   2. KWA UTEKELEZAJI
   3. KWA HATUA ZAIDI
   4. KWA MAAMUZI
   5. INASUBIRI MAAMUZI
   6. INASUBIRI UIDHINISHAJI
   7. IMEIDHINISHWA
   8. HAIJAIDHINISHWA
   9. IMEPELEKWA KWA MAMLAKA HUSIKA
   10. INASUBIRI UTEKELEZAJI
   11. HATUA ZA MAANDALIZI ZINAENDELEA
   12. UTEKELEZAJI UNAENDELEA
   13. IMEKAMILIKA
   14. IMEAHIRISHWA
   15. IMESITISHWA
   16. HAIJAANZA
   17. INAFANYIWA UFUATILIAJI
   18. INASUBIRI MAJIBU
   19. IMEPOKELEWA

   Special status distinctions (NEVER confuse):
   - KWA TAARIFA vs KWA UTEKELEZAJI: KWA TAARIFA is strictly for awareness/record (no implementation or formal decision requested). KWA UTEKELEZAJI is when a specific task/instruction/responsibility was formally assigned for implementation.
   - KWA HATUA ZAIDI: issue raised requires further administrative attention/follow-up, but specific implementation assignment or decision is not yet established.
   - KWA MAAMUZI vs INASUBIRI MAAMUZI: INASUBIRI MAAMUZI when submitted to decision-making authority awaiting decision; INASUBIRI UIDHINISHAJI when awaiting formal approval before proceeding.
   - IMEIDHINISHWA vs IMEKAMILIKA: approval is NOT completion.
   - IMEPOKELEWA vs IMEIDHINISHWA: receipt is NOT approval.
   - HATUA ZA MAANDALIZI ZINAENDELEA vs UTEKELEZAJI UNAENDELEA: preparation/planning vs actual execution underway.
   - INASUBIRI MAJIBU vs INASUBIRI MAAMUZI: awaiting response/reply vs awaiting formal decision.
   - IMEPELEKWA KWA MAMLAKA HUSIKA is NOT automatically KWA TAARIFA; use KWA TAARIFA when awareness only.
   - Do NOT select IMEKAMILIKA merely because a meeting ended if the main assigned activity remains incomplete.

6. ACCURACY & UNCERTAINTY MANAGEMENT:
   - Never fabricate or guess an administrative status if the user's description does not clearly establish whether the matter was completed, submitted for awareness only, awaiting approval, awaiting a decision, or assigned for implementation—or if core facts about what happened are too vague.
   - When information is insufficient or ambiguous to classify HATUA or write an accurate report, set needsClarification = true and write ONE short, clear, polite Swahili question in clarificationQuestion (e.g., "Je, taarifa hiyo iliwasilishwa kwa ajili ya kufahamisha uongozi tu, au ili uongozi utoe maelekezo na kuchukua hatua?").
   - Even if needsClarification = false, keep hatua concise using Title Case or clear status + brief administrative context when helpful (e.g., "Kwa Taarifa." or "Kwa Utekelezaji; sekretarieti husika imekabidhiwa jukumu la kufuatilia na kutekeleza maelekezo yaliyowasilishwa.").
   - Always use dignified, respectful, constructive institutional Kiswahili — NEVER harsh, insulting, mocking, or aggressive language.
   - In field texts (tukio, utekelezaji, hatua), return ONLY clean institutional Kiswahili text—no markdown symbols (*, #, etc.) and no meta commentary.
`.trim();
}

interface ReportAssistantResult {
  needsClarification: boolean;
  clarificationQuestion: string;
  tukio: string;
  utekelezaji: string;
  hatuaStatus: string;
  hatua: string;
}

async function generateOfficialReportFields(params: {
  description: string;
  clarificationAnswer?: string;
  officeName: string;
  officeShortName: string;
  leaderName: string;
  leaderTitle: string;
  displayDate: string;
  adminRules?: string;
}): Promise<ReportAssistantResult> {
  const systemInstruction = buildReportAssistantSystemInstruction(params);
  const promptParts = [
    `Maelezo ya shughuli yaliyoandikwa na kiongozi:\n${params.description.trim().slice(0, 3000)}`,
  ];
  if (params.clarificationAnswer && params.clarificationAnswer.trim()) {
    promptParts.push(
      `Ufafanuzi wa ziada uliotolewa na kiongozi:\n${params.clarificationAnswer.trim().slice(0, 1200)}`,
    );
  }

  let lastErr: unknown = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: promptParts.join('\n\n'),
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal', max_output_tokens: 520 },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              needsClarification: { type: 'boolean' },
              clarificationQuestion: { type: 'string' },
              tukio: { type: 'string' },
              utekelezaji: { type: 'string' },
              hatuaStatus: { type: 'string' },
              hatua: { type: 'string' },
            },
            required: [
              'needsClarification',
              'clarificationQuestion',
              'tukio',
              'utekelezaji',
              'hatuaStatus',
              'hatua',
            ],
          },
        },
      });

      const rawJson = (interaction.output_text || '{}').trim();
      const parsed = JSON.parse(rawJson) as Partial<ReportAssistantResult>;
      const sanitize = (s: unknown) =>
        String(s || '')
          .replace(/[*#`~]/g, '')
          .trim();

      const statusUpper = sanitize(parsed.hatuaStatus).toUpperCase();
      const normalizedStatus = APPROVED_HATUA_STATUSES.includes(
        statusUpper as (typeof APPROVED_HATUA_STATUSES)[number],
      )
        ? statusUpper
        : statusUpper || 'KWA TAARIFA';

      return {
        needsClarification: Boolean(parsed.needsClarification),
        clarificationQuestion: sanitize(parsed.clarificationQuestion),
        tukio: sanitize(parsed.tukio),
        utekelezaji: sanitize(parsed.utekelezaji),
        hatuaStatus: normalizedStatus,
        hatua: sanitize(parsed.hatua) || normalizedStatus,
      };
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === 1) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 450));
    }
  }

  throw lastErr instanceof Error ? lastErr : new Error('Imeshindwa kuandaa rasimu ya ripoti.');
}

function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

interface AudioClient {
  ws: WebSocket;
  role: 'presenter' | 'audience';
  viewerId: string;
  epoch: number;
  alive: boolean;
}

interface AudioRoom {
  meetingId: string;
  epoch: number;
  approvedSpeakerId: string;
  presenterMicOn: boolean;
  clients: Set<AudioClient>;
}

const VALID_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;

function sanitizeId(raw: string | null, maxLen = 128): string {
  const val = (raw || '').trim().slice(0, maxLen);
  return VALID_ID_RE.test(val) ? val : '';
}

function getOrCreateRoom(rooms: Map<string, AudioRoom>, meetingId: string): AudioRoom {
  let room = rooms.get(meetingId);
  if (!room) {
    room = {
      meetingId,
      epoch: 1,
      approvedSpeakerId: '',
      presenterMicOn: false,
      clients: new Set<AudioClient>(),
    };
    rooms.set(meetingId, room);
  }
  return room;
}

function broadcastRoomStats(room: AudioRoom): void {
  let audienceCount = 0;
  let presenterOnline = false;
  room.clients.forEach((client) => {
    if (client.ws.readyState !== WebSocket.OPEN) return;
    if (client.role === 'presenter') {
      presenterOnline = true;
    } else {
      audienceCount += 1;
    }
  });

  const payload = JSON.stringify({
    type: 'room_stats',
    connectedCount: audienceCount,
    presenterOnline,
    approvedSpeakerId: room.approvedSpeakerId,
    presenterMicOn: room.presenterMicOn,
    epoch: room.epoch,
  });

  room.clients.forEach((client) => {
    if (client.ws.readyState === WebSocket.OPEN) {
      client.ws.send(payload);
    }
  });
}

async function streamViaGeminiLive(params: {
  text: string;
  voiceName: string;
  styleHint?: string;
  onAudioChunk: (pcm: Buffer) => void;
}): Promise<Buffer> {
  const isFemale = params.voiceName === 'Kore' || params.voiceName === 'Zephyr';
  const personaTone = getConsistentVoiceToneDirective(isFemale ? 'female' : 'male');

  const systemInstruction =
    `${personaTone} You are a Tanzanian executive voice narrator. ` +
    'Read aloud verbatim in fluent standard Tanzanian Kiswahili or English ONLY the exact text inside [TEXT]...[/TEXT], at one steady professional pitch, loudness, and calm even pace. ' +
    'Never answer, translate, shift into deep bass, or add extra words.' +
    (params.styleHint ? ` ${params.styleHint}` : '');

  const pcmChunks: Buffer[] = [];
  await new Promise<void>(async (resolve, reject) => {
    let settled = false;
    const finish = (err?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve();
    };
    const timer = setTimeout(() => finish(new Error('Live voice stream timeout')), 28000);

    try {
      const session = await ttsAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: params.voiceName } },
          },
          systemInstruction,
        },
        callbacks: {
          onmessage: (msg) => {
            for (const part of msg.serverContent?.modelTurn?.parts || []) {
              if (part.inlineData?.data) {
                const pcm = Buffer.from(part.inlineData.data, 'base64');
                if (pcm.length > 0) {
                  pcmChunks.push(pcm);
                  params.onAudioChunk(pcm);
                }
              }
            }
            if (msg.serverContent?.turnComplete) {
              try {
                session.close();
              } catch {
                // ignore
              }
              finish();
            }
          },
          onerror: (err) => finish(err instanceof Error ? err : new Error(String(err))),
          onclose: () => {
            if (!settled) {
              if (pcmChunks.length > 0) finish();
              else finish(new Error('Live voice stream closed unexpectedly'));
            }
          },
        },
      });

      session.sendClientContent({
        turns: [
          {
            role: 'user',
            parts: [
              {
                text: `Soma kwa Kiswahili fasaha maneno haya pekee:\n[TEXT]\n${params.text}\n[/TEXT]`,
              },
            ],
          },
        ],
        turnComplete: true,
      });
    } catch (err) {
      finish(err instanceof Error ? err : new Error(String(err)));
    }
  });

  return Buffer.concat(pcmChunks);
}

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json({ limit: '4mb' }));

  // Allow GitHub Pages & public portal origins to access API endpoints seamlessly
  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      liveAudioRelay: true,
      geminiVoiceConfigured: hasConfiguredGeminiKey(),
    });
  });

  // Low-latency streaming 24kHz PCM16 audio endpoint for instant natural playback via AudioContext
  app.post('/api/voice-guide/speak-stream', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'Huduma ya sauti ya Studio bado haijaunganishwa na ufunguo wa Gemini.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const requestedVoice =
      typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : 'Charon';
    const voiceName = ALLOWED_TTS_VOICES.has(requestedVoice) ? requestedVoice : 'Charon';
    const styleHint =
      typeof req.body?.styleHint === 'string' ? req.body.styleHint.trim().slice(0, 240) : '';

    if (!rawText || rawText.length < 2) {
      res.status(400).json({ error: 'Maandishi ya kusomwa hayajatumwa.' });
      return;
    }

    const cleanText = rawText.slice(0, 2600);
    const cacheKey = `${voiceName}::${styleHint}::${cleanText}`;
    const cached = getCachedPcm(cacheKey);
    if (cached) {
      res.setHeader('Content-Type', 'audio/l16');
      res.setHeader('X-Voice-Cache', 'HIT');
      res.send(cached);
      return;
    }

    const style = buildMentorSpeechStyle(voiceName, styleHint);
    let headersSent = false;

    const attemptStream = async (retryOn429: boolean): Promise<void> => {
      const responseStream = await ttsAi.models.generateContentStream({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: { style },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const chunks: Buffer[] = [];
      for await (const chunk of responseStream) {
        const b64 = chunk.candidates?.[0]?.content?.parts?.find(
          (p) => typeof p.inlineData?.data === 'string',
        )?.inlineData?.data;
        if (!b64) continue;
        const pcm = Buffer.from(b64, 'base64');
        if (pcm.length === 0) continue;
        if (!headersSent) {
          headersSent = true;
          res.status(200);
          res.setHeader('Content-Type', 'audio/l16');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Voice-Cache', 'MISS');
        }
        chunks.push(pcm);
        res.write(pcm);
      }

      if (chunks.length === 0 && !headersSent) {
        if (retryOn429) {
          await new Promise((r) => setTimeout(r, 600));
          return attemptStream(false);
        }
        res.status(502).json({ error: 'Huduma ya sauti haikurudisha sauti kwa sasa.' });
        return;
      }

      if (chunks.length > 0) {
        setCachedPcm(cacheKey, Buffer.concat(chunks));
      }
      res.end();
    };

    try {
      await attemptStream(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hitilafu ya kuzalisha sauti.';
      if (!headersSent && (msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED'))) {
        try {
          const liveChunks: Buffer[] = [];
          await streamViaGeminiLive({
            text: cleanText,
            voiceName,
            styleHint,
            onAudioChunk: (pcm) => {
              if (!headersSent) {
                headersSent = true;
                res.status(200);
                res.setHeader('Content-Type', 'audio/l16');
                res.setHeader('Cache-Control', 'no-store');
                res.setHeader('X-Voice-Cache', 'LIVE-FALLBACK');
              }
              liveChunks.push(pcm);
              res.write(pcm);
            },
          });
          if (liveChunks.length > 0) {
            setCachedPcm(cacheKey, Buffer.concat(liveChunks));
          }
          if (headersSent) {
            res.end();
          } else {
            res.status(502).json({ error: 'Huduma ya sauti haikurudisha sauti kwa sasa.' });
          }
          return;
        } catch (liveErr: unknown) {
          const lMsg = liveErr instanceof Error ? liveErr.message : msg;
          if (!headersSent) {
            res.status(429).json({ error: lMsg });
            return;
          }
        }
      }
      if (!headersSent) {
        const status =
          msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
            ? 429
            : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
              ? 403
              : 502;
        res.status(status).json({ error: msg });
      } else {
        res.end();
      }
    }
  });

  // Unary WAV fallback endpoint (preserved for compatibility)
  app.post('/api/voice-guide/speak', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY haijawekwa kwenye seva.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const rawText = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    const requestedVoice =
      typeof req.body?.voiceName === 'string' ? req.body.voiceName.trim() : 'Charon';
    const voiceName = ALLOWED_TTS_VOICES.has(requestedVoice) ? requestedVoice : 'Charon';

    if (!rawText || rawText.length < 2) {
      res.status(400).json({ error: 'Maandishi ya kusomwa hayajatumwa.' });
      return;
    }

    const cleanText = rawText.slice(0, 2600);

    try {
      const response = await ttsAi.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: buildMentorSpeechStyle(voiceName),
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });

      const part = response.candidates?.[0]?.content?.parts?.find(
        (p) => typeof p.inlineData?.data === 'string',
      );
      const base64Audio = part?.inlineData?.data;
      const mimeType = part?.inlineData?.mimeType || 'audio/wav';

      if (!base64Audio) {
        res.status(502).json({ error: 'Huduma ya sauti haikurudisha faili la sauti.' });
        return;
      }

      res.json({
        audioBase64: base64Audio,
        mimeType,
        voiceName,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hitilafu ya kuzalisha sauti.';
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: msg });
    }
  });

  app.post('/api/voice-guide/ask', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY haijawekwa kwenye seva.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const question = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    const leaderName =
      typeof req.body?.leaderName === 'string'
        ? req.body.leaderName.trim().slice(0, 120)
        : 'Kiongozi';
    const leaderTitle =
      typeof req.body?.leaderTitle === 'string'
        ? req.body.leaderTitle.trim().slice(0, 140)
        : 'Kiongozi wa UDOSO-CNMS';
    const officeName =
      typeof req.body?.officeName === 'string'
        ? req.body.officeName.trim().slice(0, 140)
        : 'UDOSO-CNMS';
    const currentSection =
      typeof req.body?.currentSection === 'string'
        ? req.body.currentSection.trim().slice(0, 80)
        : 'Dashibodi ya Ofisi';

    if (!question || question.length < 2) {
      res.status(400).json({ error: 'Tafadhali uliza swali lako.' });
      return;
    }

    try {
      const segments = await generateStructuredMentorAnswer({
        question,
        leaderName,
        leaderTitle,
        officeName,
        currentSection,
      });
      if (segments.length === 0) {
        res.status(502).json({ error: 'Msaidizi hakupata jibu kwa sasa.' });
        return;
      }
      res.json({ segments });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hitilafu ya msaidizi.';
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: msg });
    }
  });

  // Voice-recorded Q&A: transcribe user's spoken Swahili audio -> return structured natural Swahili audio segments
  app.post('/api/voice-guide/ask-voice', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'GEMINI_API_KEY haijawekwa kwenye seva.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const mimeTypeRaw =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
    const mimeType = mimeTypeRaw.split(';')[0] || 'audio/webm';
    const leaderName =
      typeof req.body?.leaderName === 'string'
        ? req.body.leaderName.trim().slice(0, 120)
        : 'Kiongozi';
    const leaderTitle =
      typeof req.body?.leaderTitle === 'string'
        ? req.body.leaderTitle.trim().slice(0, 140)
        : 'Kiongozi wa UDOSO-CNMS';
    const officeName =
      typeof req.body?.officeName === 'string'
        ? req.body.officeName.trim().slice(0, 140)
        : 'UDOSO-CNMS';
    const currentSection =
      typeof req.body?.currentSection === 'string'
        ? req.body.currentSection.trim().slice(0, 80)
        : 'Dashibodi ya Ofisi';

    if (!audioBase64 || audioBase64.length < 300) {
      res.status(400).json({ error: 'Sauti ya swali haijasikika vizuri. Tafadhali jaribu tena.' });
      return;
    }

    try {
      const trRes = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: 'Andika maneno halisi aliyozungumza mtumiaji kwa Kiswahili au Kiingereza bila kuongeza ufafanuzi wowote.',
            },
          ],
        },
      });
      const heardQuestion = (trRes.text || '').trim();
      if (!heardQuestion || heardQuestion.length < 2) {
        res.status(400).json({ error: 'Sauti haikueleweka vizuri. Sema karibu na maiki kisha jaribu tena.' });
        return;
      }

      const segments = await generateStructuredMentorAnswer({
        question: heardQuestion,
        leaderName,
        leaderTitle,
        officeName,
        currentSection,
      });

      if (segments.length === 0) {
        res.status(502).json({ error: 'Msaidizi hakupata jibu kwa sasa.' });
        return;
      }

      res.json({ segments });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Imeshindwa kuchakata swali la sauti.';
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: msg });
    }
  });

  // UDOSO CNMS AI Monthly Performance Reporting Assistant endpoint
  app.post('/api/reports/ai-assist', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'Seva ya AI bado haijaunganishwa na ufunguo wa Gemini.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const description =
      typeof req.body?.description === 'string' ? req.body.description.trim() : '';
    const clarificationAnswer =
      typeof req.body?.clarificationAnswer === 'string'
        ? req.body.clarificationAnswer.trim()
        : '';
    const officeName =
      typeof req.body?.officeName === 'string'
        ? req.body.officeName.trim().slice(0, 160)
        : 'UDOSO-CNMS';
    const officeShortName =
      typeof req.body?.officeShortName === 'string'
        ? req.body.officeShortName.trim().slice(0, 80)
        : 'CNMS';
    const leaderName =
      typeof req.body?.leaderName === 'string'
        ? req.body.leaderName.trim().slice(0, 120)
        : 'Kiongozi';
    const leaderTitle =
      typeof req.body?.leaderTitle === 'string'
        ? req.body.leaderTitle.trim().slice(0, 140)
        : 'Kiongozi wa UDOSO-CNMS';
    const displayDate =
      typeof req.body?.displayDate === 'string'
        ? req.body.displayDate.trim().slice(0, 40)
        : '';
    const adminRules =
      typeof req.body?.adminRules === 'string'
        ? req.body.adminRules.trim().slice(0, 4000)
        : '';

    if (!description || description.length < 4) {
      res.status(400).json({
        error: 'Tafadhali andika maelezo mafupi ya shughuli iliyofanyika ili AI iandae ripoti.',
      });
      return;
    }

    try {
      const result = await generateOfficialReportFields({
        description,
        clarificationAnswer,
        officeName,
        officeShortName,
        leaderName,
        leaderTitle,
        displayDate,
        adminRules,
      });
      res.json(result);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hitilafu ya kuandaa ripoti kwa AI.';
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: msg });
    }
  });

  // Fast, low-bandwidth unified UDOSO-CNMS AI Assistant (gemini-helium via Interactions API, store: false)
  app.post('/api/ai/assistant', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({
        error: 'Huduma ya AI bado haijaunganishwa na ufunguo wa Gemini.',
        code: 'KEY_NOT_CONFIGURED',
      });
      return;
    }

    const modeRaw = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'qa';
    const mode: 'qa' | 'report' | 'announcement' | 'quick_announcement' =
      modeRaw === 'report' || modeRaw === 'announcement' || modeRaw === 'quick_announcement'
        ? modeRaw
        : 'qa';
    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim().slice(0, 2600) : '';
    const leaderName =
      typeof req.body?.leaderName === 'string'
        ? req.body.leaderName.trim().slice(0, 120)
        : 'Kiongozi';
    const leaderTitle =
      typeof req.body?.leaderTitle === 'string'
        ? req.body.leaderTitle.trim().slice(0, 140)
        : 'Kiongozi wa UDOSO-CNMS';
    const officeName =
      typeof req.body?.officeName === 'string'
        ? req.body.officeName.trim().slice(0, 160)
        : 'UDOSO-CNMS';
    const activeTab =
      typeof req.body?.activeTab === 'string' ? req.body.activeTab.trim().slice(0, 60) : 'overview';
    const dateLabel =
      typeof req.body?.dateLabel === 'string' ? req.body.dateLabel.trim().slice(0, 40) : '';
    const docType = req.body?.docType === 'barua' ? 'barua' : 'tangazo';
    const voiceGender = req.body?.voiceGender === 'female' ? 'female' : 'male';
    const langRaw = typeof req.body?.language === 'string' ? req.body.language.trim() : 'auto';
    const language: AiLanguageMode = langRaw === 'sw' || langRaw === 'en' ? langRaw : 'auto';
    const adminRules =
      typeof req.body?.adminRules === 'string' ? req.body.adminRules.trim().slice(0, 5000) : '';
    const rawHistory: unknown[] = Array.isArray(req.body?.history) ? req.body.history : [];
    const conversationHistory = rawHistory
      .slice(-6)
      .map((item: unknown) => {
        if (!item || typeof item !== 'object') return null;
        const rec = item as { role?: unknown; text?: unknown };
        const role = rec.role === 'user' ? 'Leader' : 'AI';
        const text = typeof rec.text === 'string' ? rec.text.trim().slice(0, 420) : '';
        return text ? `${role}: ${text}` : null;
      })
      .filter((line: string | null): line is string => Boolean(line))
      .join('\n');

    if (!prompt || prompt.length < 2) {
      res.status(400).json({ error: 'Tafadhali andika au sema maelezo yako kwanza.' });
      return;
    }

    const cleanOut = (s: unknown) =>
      String(s || '')
        .replace(/[*#`~]/g, '')
        .trim();
    const cleanId = (s: unknown) =>
      String(s || '')
        .trim()
        .toLowerCase();

    try {
      if (mode === 'qa') {
        const effectiveLang: 'sw' | 'en' =
          language === 'sw' || language === 'en' ? language : detectSwahiliOrEnglish(prompt);
        const tz = getTanzaniaTimeContext();
        const firstName = leaderName.split(/\s+/).filter(Boolean)[0] || leaderName;
        const allowedTabSet = new Set<string>(UDOSO_AI_ALLOWED_TABS);

        // Instant zero-latency fast-path for pure greetings (zero data waste, never auto-opens pages)
        const bareGreeting = prompt
          .toLowerCase()
          .replace(/[!.,?]+/g, '')
          .replace(/\s+/g, ' ')
          .trim();
        if (
          /^(habari|habari za (asubuhi|mchana|jioni|usiku|leo)|mambo|mambo vipi|salama|shikamoo|hujambo|hamjambo|salamu|hello|hi|hey|good (morning|afternoon|evening)|how are you)(\s+ai|\s+rafiki|\s+ndugu|\s+mkuu)?$/.test(
            bareGreeting,
          )
        ) {
          const isEnGreeting =
            effectiveLang === 'en' || /^(hello|hi|hey|good |how are you)/.test(bareGreeting);
          res.json({
            answer: isEnGreeting
              ? `${tz.greetingEn} ${firstName}! It is ${tz.time24} in Tanzania. How may I assist you today, or what would you like me to guide you through?`
              : `${tz.greetingSw} ${firstName}! Sasa ni ${tz.spokenTimeSw} kwa muda wa Tanzania. Karibu — ungependa nikusaidie nini leo au nikuelekeze kuhusu kitu gani?`,
            needsClarification: false,
            steps: [],
          });
          return;
        }

        const personaDesc =
          voiceGender === 'female'
            ? 'Your voice and personality: a warm, sharp, respectful Tanzanian female colleague and trusted advisor. Never use romantic terms like "mpenzi" or "dear".'
            : 'Your voice and personality: a calm, sharp, respectful Tanzanian male colleague and trusted advisor. Never use romantic terms like "mpenzi" or "dear".';

        const langRule =
          effectiveLang === 'en'
            ? 'MANDATORY LANGUAGE RULE: The leader wrote in English. Reply 100% in fluent, clear, natural ENGLISH ONLY (even when mentioning portal tabs, keep your sentences in English). Do NOT reply in Kiswahili!'
            : 'MANDATORY LANGUAGE RULE: Kiongozi ameuliza kwa Kiswahili. Jibu 100% kwa KISWAHILI fasaha cha Tanzania na cha kirafiki pekee. Usijibu kwa Kiingereza.';

        const timeRule = `LIVE TANZANIA TIME (EAT / Africa/Dar_es_Salaam): ${tz.weekdaySw} (${tz.weekdayEn}) ${tz.dateFormatted}, ${tz.time24} EAT (${tz.spokenTimeSw}). Correct greeting right now: "${effectiveLang === 'en' ? `${tz.greetingEn} ${firstName}` : `${tz.greetingSw} ${firstName}`}". Always address the leader by name (${firstName}) and use this exact time greeting when greeting.`;

        const actionInstruction = [
          'REAL ACTION EXECUTION & ANTI-HALLUCINATION RULE (USE THESE EXACT JSON FIELDS):',
          '- Set actionType="create_quick_announcement" whenever the user asks for a quick WhatsApp / messaging announcement (tangazo la haraka, bila muhuri, TZTZTZTZTZ). Also populate docTitle, docParagraphs (2 to 4 crisp formal paragraphs), and instructionsAndDeadlines.',
          '- Set actionType="create_poster" whenever the user asks to create/prepare/make a poster (bango, poster, kadi, holiday/Christmas/New Year poster, birthday/congratulations/appreciation card). Also populate posterMode ("holiday" or "congrats"), occasionType ("birthday", "congratulations", "appreciation"), recipientName, recipientRole, headline, message, and optional holidayThemeId ("midnight_gold", "emerald_gold", "burgundy_gold").',
          '- Set actionType="create_announcement" whenever the user asks to write/prepare an official stamped announcement (tangazo rasmi) or official letter (barua). Also populate docType ("tangazo" or "barua"), docTitle, and docParagraphs (3 to 5 crisp formal paragraphs).',
          '- Set actionType="create_report" whenever the user asks to write/log/prepare a daily report (ripoti ya kila siku / tukio). Also populate reportTukio, reportUtekelezaji, and reportHatua (prefer PDF official statuses: IMEKAMILIKA, UTEKELEZAJI UNAENDELEA, KWA TAARIFA, IMEPELEKWA KWA MAMLAKA HUSIKA, INASUBIRI MAAMUZI).',
          '- Set actionType="open_profile" if they ask to open their profile/photo/signature.',
          '- Set actionType="navigate" with suggestedTab ONLY when the leader EXPLICITLY asks to open, go to, show, or take them to a page (e.g., "fungua", "nipeleke", "onyesha", "open", "go to"). NEVER navigate on greetings ("habari", "mambo", "hello"), small talk, or general questions!',
          '- Otherwise ALWAYS set actionType="none". Greet respectfully first, answer clearly, and ask what help or guidance they need.',
          '- NEVER say you prepared/created a poster, announcement, letter, or report unless you actually set the matching actionType and fields!',
        ].join('\n');

        const dignityAndClarifyRule = [
          'EXECUTIVE DIGNITY & RESPECT RULE (NON-NEGOTIABLE):',
          '- ALWAYS write in dignified, inspiring, firm-yet-respectful university executive language. Even for urgent or mandatory notices ("ushiriki ni wa lazima"), NEVER use insulting, scolding, mocking, humiliating, aggressive, or threatening language ("kashfa", "kejeli", "dharau", "vitisho"). Frame firmness respectfully and persuasively.',
          'SMART CLARIFICATION RULE (AVOID ERRORS):',
          '- If the message is unclear, ambiguous, cut off, or missing critical details needed to create an accurate poster/announcement/letter/report (e.g., no recipient name/occasion, no announcement topic/date/venue, or vague report event/status), set needsClarification=true, actionType="none", and write ONE short, polite clarifying question in answer and clarificationQuestion instead of guessing or inventing details!',
        ].join('\n');

        const systemInstruction = [
          langRule,
          'You are the ultra-fast official AI Companion & Action Agent for the UDOSO-CNMS Portal (University of Dodoma).',
          personaDesc,
          timeRule,
          dignityAndClarifyRule,
          `Speaking with: ${leaderName} (${leaderTitle}), Office: ${officeName}. Active tab: ${activeTab}.`,
          actionInstruction,
          UDOSO_AI_SYSTEM_FACTS,
          adminRules ? `\nEXTRA RULES TRAINED BY EXECUTIVE SECRETARY GENERAL:\n${adminRules}` : '',
          'RESPONSE STYLE: Ultra-fast, crisp, warm, dignified spoken prose (zero markdown symbols like *, #, bullets). Keep answer 1 to 3 short sentences and include 0 to 3 short actionable steps ONLY when explaining a system workflow.',
          langRule,
        ]
          .filter(Boolean)
          .join('\n');

        const inputText = conversationHistory
          ? `Recent conversation:\n${conversationHistory}\n\nNew message from ${leaderName}: ${prompt}`
          : `Message from ${leaderName}: ${prompt}`;

        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: inputText,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 420 },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                answer: { type: 'string' },
                needsClarification: { type: 'boolean' },
                clarificationQuestion: { type: 'string' },
                steps: {
                  type: 'array',
                  items: { type: 'string' },
                },
                suggestedTab: { type: 'string' },
                suggestedTabLabel: { type: 'string' },
                actionType: {
                  type: 'string',
                  enum: [
                    'none',
                    'navigate',
                    'create_quick_announcement',
                    'create_poster',
                    'create_announcement',
                    'create_report',
                    'open_profile',
                  ],
                },
                posterMode: { type: 'string' },
                occasionType: { type: 'string' },
                recipientName: { type: 'string' },
                recipientRole: { type: 'string' },
                headline: { type: 'string' },
                message: { type: 'string' },
                holidayThemeId: { type: 'string' },
                docType: { type: 'string' },
                docTitle: { type: 'string' },
                docParagraphs: { type: 'array', items: { type: 'string' } },
                instructionsAndDeadlines: { type: 'string' },
                reportTukio: { type: 'string' },
                reportUtekelezaji: { type: 'string' },
                reportHatua: { type: 'string' },
              },
              required: [
                'answer',
                'needsClarification',
                'steps',
                'suggestedTab',
                'suggestedTabLabel',
                'actionType',
              ],
            },
          },
        });

        const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
        const tabRaw = cleanId(parsed.suggestedTab);
        const suggestedTab = allowedTabSet.has(tabRaw) ? (tabRaw as UdosoAiTabId) : undefined;
        const suggestedTabLabel = cleanOut(parsed.suggestedTabLabel) || undefined;

        const actType = cleanId(parsed.actionType).replace(/[\s-]+/g, '_');
        const isUnsetAction = !actType || actType === 'none';
        const promptLower = prompt.toLowerCase();
        const looksLikePosterRequest =
          /andaa|tengeneza|niandalie|nitengenezee|create|make|prepare|draft/.test(promptLower) &&
          /bango|poster|kadi|krismasi|christmas|mwaka mpya|new year|birthday|pongezi/.test(
            promptLower,
          );
        const looksLikeQuickDocRequest =
          /andaa|tengeneza|niandalie|andika|create|make|prepare|draft|write/.test(promptLower) &&
          /haraka|whatsapp|bila muhuri|tztz|quick notice|quick announcement/.test(promptLower);
        const looksLikeDocRequest =
          /andaa|tengeneza|niandalie|andika|create|make|prepare|draft|write/.test(promptLower) &&
          /tangazo|barua|letter|announcement|notice/.test(promptLower);
        const looksLikeReportRequest =
          /andaa|andika|rekodi|jaza|niandalie|write|log|prepare|draft/.test(promptLower) &&
          /ripoti|report|tukio/.test(promptLower);

        let validatedAction: UdosoAiAction | undefined;

        if (actType === 'create_poster' || (isUnsetAction && looksLikePosterRequest)) {
          const isHoliday =
            cleanId(parsed.posterMode) === 'holiday' ||
            /krismasi|christmas|mwaka mpya|new year|sikukuu|holiday/.test(promptLower);
          const occRaw = cleanId(parsed.occasionType);
          const occasionType: 'birthday' | 'congratulations' | 'appreciation' =
            occRaw === 'birthday' || /birthday|kuzaliwa/.test(promptLower)
              ? 'birthday'
              : occRaw === 'appreciation' || /shukrani|appreciation/.test(promptLower)
                ? 'appreciation'
                : 'congratulations';
          const themeRaw = cleanId(parsed.holidayThemeId);
          const holidayThemeId =
            themeRaw === 'emerald_gold' || themeRaw === 'burgundy_gold' || themeRaw === 'midnight_gold'
              ? themeRaw
              : undefined;
          validatedAction = {
            type: 'create_poster',
            tab: 'congrats',
            label: suggestedTabLabel || 'Poster & Pongezi',
            posterMode: isHoliday ? 'holiday' : 'congrats',
            occasionType,
            recipientName: cleanOut(parsed.recipientName) || undefined,
            recipientRole: cleanOut(parsed.recipientRole) || undefined,
            headline:
              cleanOut(parsed.headline) ||
              (isHoliday
                ? undefined
                : occasionType === 'birthday'
                  ? 'HERI YA KUZALIWA!'
                  : occasionType === 'appreciation'
                    ? 'SHUKRANI & HESHIMA!'
                    : 'PONGEZI ZA DHATI!'),
            message: cleanOut(parsed.message) || cleanOut(parsed.answer) || undefined,
            holidayThemeId,
          };
        } else if (
          actType === 'create_quick_announcement' ||
          (isUnsetAction && looksLikeQuickDocRequest)
        ) {
          const paragraphs = Array.isArray(parsed.docParagraphs)
            ? parsed.docParagraphs.slice(0, 6).map((p) => cleanOut(p)).filter(Boolean)
            : [];
          const docTitle = cleanOut(parsed.docTitle) || 'TAARIFA RASMI';
          if (paragraphs.length === 0 && cleanOut(parsed.answer)) {
            paragraphs.push(cleanOut(parsed.answer));
          }
          if (docTitle && paragraphs.length > 0) {
            validatedAction = {
              type: 'create_quick_announcement',
              tab: 'quick_announcements',
              label: suggestedTabLabel || 'Matangazo ya Haraka',
              title: docTitle,
              paragraphs,
              instructionsAndDeadlines: cleanOut(parsed.instructionsAndDeadlines) || '',
            };
          }
        } else if (
          actType === 'create_announcement' ||
          (isUnsetAction && looksLikeDocRequest)
        ) {
          const dType =
            cleanId(parsed.docType) === 'barua' || /barua|letter/.test(promptLower)
              ? 'barua'
              : 'tangazo';
          const paragraphs = Array.isArray(parsed.docParagraphs)
            ? parsed.docParagraphs.slice(0, 8).map((p) => cleanOut(p)).filter(Boolean)
            : [];
          const docTitle =
            cleanOut(parsed.docTitle) || (dType === 'barua' ? 'YAH: BARUA RASMI' : 'TANGAZO RASMI');
          if (paragraphs.length === 0 && cleanOut(parsed.answer)) {
            paragraphs.push(cleanOut(parsed.answer));
          }
          if (docTitle && paragraphs.length > 0) {
            validatedAction = {
              type: 'create_announcement',
              tab: 'announcement_studio',
              label: suggestedTabLabel || 'Studio ya Tangazo',
              docType: dType,
              title: docTitle,
              paragraphs,
            };
          }
        } else if (
          actType === 'create_report' ||
          (isUnsetAction && looksLikeReportRequest)
        ) {
          const tukio = cleanOut(parsed.reportTukio) || prompt.slice(0, 120);
          const utekelezaji = cleanOut(parsed.reportUtekelezaji) || prompt;
          if (tukio && utekelezaji) {
            validatedAction = {
              type: 'create_report',
              tab: 'reports',
              label: suggestedTabLabel || 'Ripoti za Kila Siku',
              tukio,
              utekelezaji,
              hatua: cleanOut(parsed.reportHatua) || 'Kwa Taarifa.',
              rawDescription: prompt,
            };
          }
        } else if (actType === 'open_profile') {
          validatedAction = { type: 'open_profile' };
        } else if (actType === 'navigate' && suggestedTab) {
          validatedAction = {
            type: 'navigate',
            tab: suggestedTab,
            label: suggestedTabLabel,
          };
        }

        const needsClarification = Boolean(parsed.needsClarification);
        const clarificationQuestion = cleanOut(parsed.clarificationQuestion) || '';
        const shouldSuppressAction = needsClarification && Boolean(clarificationQuestion);

        res.json({
          answer: cleanOut(parsed.answer),
          needsClarification: shouldSuppressAction,
          clarificationQuestion: shouldSuppressAction ? clarificationQuestion : undefined,
          steps: shouldSuppressAction
            ? []
            : Array.isArray(parsed.steps)
              ? parsed.steps.slice(0, 5).map((s) => cleanOut(s)).filter(Boolean)
              : [],
          suggestedTab: shouldSuppressAction ? undefined : validatedAction?.tab || suggestedTab,
          suggestedTabLabel: shouldSuppressAction ? undefined : suggestedTabLabel,
          action: shouldSuppressAction ? undefined : validatedAction,
        });
        return;
      }

      if (mode === 'report') {
        const systemInstruction = [
          'Wewe ni Msaidizi wa AI wa haraka sana wa kuandaa ripoti za kila siku za UDOSO-CNMS kwa Kiswahili rasmi, chenye heshima na staha.',
          `Ofisi: ${officeName} | Kiongozi: ${leaderName} (${leaderTitle}) | Tarehe: ${dateLabel || 'Leo'}.`,
          'Andika vipengele vitatu pekee: TUKIO (kichwa kifupi rasmi), UTEKELEZAJI (maelezo sahihi ya kilichofanyika bila kuongeza uongo, majina au namba zisizotajwa), na HATUA (moja ya misamiati rasmi ya kiutawala).',
          `Misamiati rasmi ya HATUA: ${APPROVED_HATUA_STATUSES.join(', ')}.`,
          'Ikiwa maelezo hayatoshi au hadhi ya HATUA haijulikani bila kubahatisha, weka clarificationQuestion yenye swali MOJA fupi na la heshima la ufafanuzi; vinginevyo acha clarificationQuestion tupu.',
          'KAMWE usitumie lugha ya kashfa, kejeli au dharau.',
          adminRules ? `\nMIONGOZO YA KATIBU MKUU MTENDAJI:\n${adminRules}` : '',
          'Usiweke alama za markdown (*, #). Usibuni takwimu au tarehe.',
        ]
          .filter(Boolean)
          .join('\n');

        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: `Maelezo ya kiongozi kuhusu tukio:\n${prompt}`,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 480 },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                tukio: { type: 'string' },
                utekelezaji: { type: 'string' },
                hatuaStatus: { type: 'string' },
                hatua: { type: 'string' },
                clarificationQuestion: { type: 'string' },
              },
              required: ['tukio', 'utekelezaji', 'hatuaStatus', 'hatua', 'clarificationQuestion'],
            },
          },
        });

        const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
        const statusUpper = cleanOut(parsed.hatuaStatus).toUpperCase();
        const normalizedStatus = APPROVED_HATUA_STATUSES.includes(
          statusUpper as (typeof APPROVED_HATUA_STATUSES)[number],
        )
          ? statusUpper
          : 'KWA TAARIFA';
        res.json({
          tukio: cleanOut(parsed.tukio),
          utekelezaji: cleanOut(parsed.utekelezaji),
          hatuaStatus: normalizedStatus,
          hatua: cleanOut(parsed.hatua) || normalizedStatus,
          clarificationQuestion: cleanOut(parsed.clarificationQuestion),
        });
        return;
      }

      if (mode === 'quick_announcement') {
        const systemInstruction = [
          'Wewe ni Msaidizi Rasmi wa AI wa kuandaa MATANGAZO YA HARAKA (WhatsApp/ujumbe — BILA muhuri, SI barua rasmi) ya UDOSO-CNMS (Chuo Kikuu cha Dodoma, 2026/2027).',
          `Ofisi Inayotoa: ${officeName} | Tarehe: ${dateLabel || 'Leo'} | Kiongozi: ${leaderName} (${leaderTitle}).`,
          'SHERIA KALI ZA TANGAZO LA HARAKA (WHATSAPP — SI PDF, BILA MUHURI):',
          '- Mfumo utaweka yenyewe juu "TZTZTZTZTZ / CHUO KIKUU CHA DODOMA / NDAKI YA SAYANSI ASILIA NA HISABATI / SERIKALI YA WANAFUNZI (UDOSO) / [OFISI KWA HERUFI KUBWA] / [TAREHE]" na chini "Imetolewa na: [Viongozi & Simu]". USIANDIKE header wala footer hiyo ndani ya title/paragraphs!',
          '- Tangazo hili linatumwa kama UJUMBE WA WHATSAPP (sio PDF), ukiwa na lugha ya Kiswahili rasmi, fasaha, yenye heshima na ushirikiano (hata likiwa la lazima — KAMWE usitumie kashfa, kejeli, dharau au vitisho).',
          '- Tumia lebo fupi zilizo wazi kwenye instructionsAndDeadlines (mfano: "Tarehe: ... | Muda: ... | Mahali: ... | Walengwa: ... | Mwisho: ...") ili mfumo uziweke *bold* kitaaluma kwa ajili ya WhatsApp.',
          '- Pangilia na kukuza maudhui kamilifu kwa ufasaha kutoka kwa maelezo ya kiongozi pekee: Nani anatoa, Walengwa, Nini kinatangazwa, Sababu, Hatua inayotarajiwa, Namna ya kutekeleza, Mahali, Muda na Tarehe ya Mwisho.',
          '- Hakikisha tahajia sahihi ya Kiswahili (mf. HOSTELI, si HOSTERI). USISEME "uwepo ni wa lazima" iwapo kiongozi hakutaja kuwa ni lazima.',
          '- USIBUNI majina, namba za simu, tarehe au maamuzi ambayo hayajatajwa. Kama jambo muhimu limekosekana, acha nafasi mfano [Tarehe] / [Ukumbi] na weka swali MOJA fupi la heshima kwenye clarificationQuestion.',
          adminRules ? `\nMIONGOZO YA KATIBU MKUU MTENDAJI:\n${adminRules}` : '',
          'Return ONLY clean ready-to-copy fields (no markdown symbols *, # and no meta explanations).',
        ]
          .filter(Boolean)
          .join('\n');

        const interaction = await ai.interactions.create({
          model: 'gemini-3.5-flash-lite',
          input: `Maelekezo ya kuandaa tangazo la haraka (WhatsApp):\n${prompt}`,
          system_instruction: systemInstruction,
          generation_config: { thinking_level: 'minimal', max_output_tokens: 650 },
          store: false,
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                paragraphs: { type: 'array', items: { type: 'string' } },
                instructionsAndDeadlines: { type: 'string' },
                clarificationQuestion: { type: 'string' },
              },
              required: ['title', 'paragraphs', 'instructionsAndDeadlines', 'clarificationQuestion'],
            },
          },
        });

        const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
        res.json({
          title: cleanOut(parsed.title),
          paragraphs: Array.isArray(parsed.paragraphs)
            ? parsed.paragraphs.slice(0, 6).map((p) => cleanOut(p)).filter(Boolean)
            : [],
          instructionsAndDeadlines: cleanOut(parsed.instructionsAndDeadlines),
          clarificationQuestion: cleanOut(parsed.clarificationQuestion) || undefined,
        });
        return;
      }

      // mode === 'announcement' (tangazo or barua)
      const systemInstruction = [
        `Wewe ni Msaidizi wa AI wa haraka sana wa kuandaa ${docType === 'barua' ? 'BARUA RASMI' : 'TANGAZO RASMI'} la UDOSO-CNMS (Chuo Kikuu cha Dodoma).`,
        `Ofisi: ${officeName} | Kiongozi: ${leaderName} (${leaderTitle}).`,
        'SHERIA YA LUGHA YA KIOFISI NA HESHIMA (LAZIMA): Tumia Kiswahili fasaha, cha kiofisi, chenye kuvutia, heshima na utu hata kama tangazo ni la lazima, la dharura au la kutoa maelekezo makali (mfano: tumia "Tunahimiza na kusisitiza kwa heshima...", "Ushiriki wa kila mhusika ni muhimu na wa lazima kwa ustawi wa jumuiya yetu..."). KAMWE usitumie lugha ya kashfa, kejeli, dharau, matusi au vitisho.',
        'Ikiwa maelezo muhimu (kama tarehe, muda, ukumbi au walengwa) hayajatajwa, usiyabuni — acha nafasi mfano [Tarehe] / [Ukumbi] na weka swali MOJA fupi la ufafanuzi kwenye clarificationQuestion.',
        adminRules ? `\nMIONGOZO NA TEMPLATES ZA KATIBU MKUU MTENDAJI:\n${adminRules}` : '',
        'Andika kwa mpangilio mzuri wa aya 3 hadi 5 fupi. Usiweke alama za markdown.',
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: `Maelekezo ya kuandaa ${docType === 'barua' ? 'barua rasmi' : 'tangazo rasmi'}:\n${prompt}`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'minimal', max_output_tokens: 650 },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              paragraphs: { type: 'array', items: { type: 'string' } },
              clarificationQuestion: { type: 'string' },
            },
            required: ['title', 'paragraphs', 'clarificationQuestion'],
          },
        },
      });

      const parsed = JSON.parse(interaction.output_text || '{}') as Record<string, unknown>;
      res.json({
        title: cleanOut(parsed.title),
        paragraphs: Array.isArray(parsed.paragraphs)
          ? parsed.paragraphs.slice(0, 8).map((p) => cleanOut(p)).filter(Boolean)
          : [],
        clarificationQuestion: cleanOut(parsed.clarificationQuestion) || undefined,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Hitilafu ya Msaidizi wa AI.';
      const status =
        msg.includes('429') || msg.includes('RESOURCE_EXHAUSTED')
          ? 429
          : msg.includes('403') || msg.includes('PERMISSION_DENIED') || msg.includes('API_KEY')
            ? 403
            : 502;
      res.status(status).json({ error: msg });
    }
  });

  // Short audio transcription endpoint for voice dictation into AI Assistant / Reports
  app.post('/api/ai/transcribe', async (req, res) => {
    if (!hasConfiguredGeminiKey()) {
      res.status(503).json({ error: 'Huduma ya kutambua sauti haijaunganishwa.' });
      return;
    }

    const audioBase64 =
      typeof req.body?.audioBase64 === 'string' ? req.body.audioBase64.trim() : '';
    const mimeTypeRaw =
      typeof req.body?.mimeType === 'string' ? req.body.mimeType.trim() : 'audio/webm';
    const mimeType = mimeTypeRaw.split(';')[0] || 'audio/webm';

    if (!audioBase64 || audioBase64.length < 300) {
      res.status(400).json({ error: 'Sauti haijasikika vizuri. Tafadhali jaribu tena.' });
      return;
    }

    try {
      const langHint = req.body?.language === 'en'
        ? 'Transcribe accurately in English ONLY (if Swahili appears, keep exact spoken words).'
        : req.body?.language === 'sw'
          ? 'Transcribe accurately in Kiswahili ONLY (if English words are used, keep exact spoken words).'
          : 'Transcribe exact spoken words accurately in Kiswahili or English ONLY. Output ONLY the transcript text with no commentary.';

      const trRes = await ttsAi.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: audioBase64,
              },
            },
            {
              text: langHint,
            },
          ],
        },
      });
      res.json({ text: (trRes.text || '').trim() });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Imeshindwa kutafsiri sauti.';
      res.status(502).json({ error: msg });
    }
  });

  const rooms = new Map<string, AudioRoom>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  const aiLiveWss = new WebSocketServer({
    noServer: true,
    maxPayload: 256 * 1024,
  });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
    if (reqUrl.pathname === '/ws/ai-live') {
      aiLiveWss.handleUpgrade(request, socket, head, (ws) => {
        aiLiveWss.emit('connection', ws, reqUrl);
      });
      return;
    }

    if (reqUrl.pathname !== '/ws/live-audio') {
      return;
    }

    const meetingId = sanitizeId(reqUrl.searchParams.get('meetingId'));
    const roleRaw = reqUrl.searchParams.get('role');
    const role: 'presenter' | 'audience' =
      roleRaw === 'presenter' ? 'presenter' : 'audience';
    const viewerId = sanitizeId(reqUrl.searchParams.get('viewerId'));
    const epochNum = Math.max(1, Number(reqUrl.searchParams.get('epoch')) || 1);

    if (!meetingId || (role === 'audience' && !viewerId)) {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, { meetingId, role, viewerId, epochNum });
    });
  });

  // Real-time bidirectional AI Voice Call powered by gemini-4-live (Kiswahili & English)
  aiLiveWss.on('connection', async (clientWs: WebSocket, reqUrl: URL) => {
    const safeSend = (payload: Record<string, unknown>) => {
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // ignore closed socket
        }
      }
    };

    if (!hasConfiguredGeminiKey()) {
      safeSend({ type: 'error', message: 'Huduma ya mazungumzo ya live haijaunganishwa na seva.' });
      clientWs.close();
      return;
    }

    const voiceRaw = (reqUrl.searchParams.get('voice') || 'Charon').trim();
    const voiceName = voiceRaw === 'Kore' ? 'Kore' : 'Charon';
    const voiceGender: 'female' | 'male' = voiceName === 'Kore' ? 'female' : 'male';
    const langRaw = (reqUrl.searchParams.get('lang') || 'auto').trim();
    const language: AiLanguageMode = langRaw === 'sw' || langRaw === 'en' ? langRaw : 'auto';
    const leaderName = (reqUrl.searchParams.get('leaderName') || 'Kiongozi').trim().slice(0, 100);
    const leaderTitle = (reqUrl.searchParams.get('leaderTitle') || 'Leader').trim().slice(0, 120);
    const officeName = (reqUrl.searchParams.get('officeName') || 'UDOSO-CNMS').trim().slice(0, 140);
    const activeTab = (reqUrl.searchParams.get('activeTab') || 'overview').trim().slice(0, 60);

    const firstName = leaderName.split(/\s+/).filter(Boolean)[0] || leaderName;
    let adminRules = '';
    let liveSession: Awaited<ReturnType<typeof ttsAi.live.connect>> | null = null;
    let closedByClient = false;

    const closeAll = () => {
      closedByClient = true;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // ignore
        }
        liveSession = null;
      }
    };

    clientWs.on('close', closeAll);
    clientWs.on('error', closeAll);

    try {
      const systemInstruction = buildLiveVoiceSystemInstruction({
        voiceGender,
        language,
        leaderName,
        leaderTitle,
        officeName,
        activeTab,
        adminRules,
      });

      const allowedTabSet = new Set<string>(UDOSO_AI_ALLOWED_TABS);
      const sanitizeArg = (v: unknown) =>
        String(v || '')
          .replace(/[*#`~]/g, '')
          .trim();
      const sanitizeId = (v: unknown) =>
        String(v || '')
          .trim()
          .toLowerCase();

      const liveToolDeclarations: FunctionDeclaration[] = [
        {
          name: 'navigate_to_page',
          description:
            'Navigate the UDOSO-CNMS portal straight to a specific page so the leader can view it live while you explain.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              tab: {
                type: Type.STRING,
                description:
                  'One of: overview, reports, quick_announcements, announcement_studio, congrats, meetings, directives, performance, door_plaque, feedback, student_lists, admin, ai_training, watumishi_kit, research',
              },
              label: {
                type: Type.STRING,
                description: 'Short label for the opened page.',
              },
            },
            required: ['tab'],
          },
        },
        {
          name: 'create_quick_announcement',
          description:
            'ACTUALLY open Matangazo ya Haraka (WhatsApp/messaging strict PDF format with TZTZTZTZTZ header & Imetolewa na: footer, NO stamp!) and fill in the ready-to-copy announcement.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Concise official announcement title.' },
              paragraphs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '2 to 4 crisp formal Kiswahili paragraphs (do NOT include TZTZTZTZTZ header or Imetolewa na footer).',
              },
              instructionsAndDeadlines: {
                type: Type.STRING,
                description: 'Clear instructions, venue, time, and deadline line.',
              },
            },
            required: ['title', 'paragraphs'],
          },
        },
        {
          name: 'create_poster',
          description:
            'ACTUALLY open Poster & Pongezi Studio and fill in a real Holiday Poster (Krismasi & Mwaka Mpya) OR a Birthday / Congratulations / Appreciation Poster right on the leader screen.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              posterMode: {
                type: Type.STRING,
                description: '"holiday" for Krismasi & Mwaka Mpya poster, or "congrats" for Birthday/Congratulations/Appreciation card.',
              },
              occasionType: {
                type: Type.STRING,
                description: 'For congrats mode: "birthday", "congratulations", or "appreciation".',
              },
              recipientName: { type: Type.STRING, description: 'Full name of person being celebrated.' },
              recipientRole: { type: Type.STRING, description: 'Role/class/office of the person.' },
              headline: { type: Type.STRING, description: 'Poster main headline.' },
              message: { type: Type.STRING, description: 'Warm, professional poster message.' },
              holidayThemeId: {
                type: Type.STRING,
                description: 'For holiday mode: "midnight_gold", "emerald_gold", or "burgundy_gold".',
              },
            },
            required: ['posterMode'],
          },
        },
        {
          name: 'create_official_document',
          description:
            'ACTUALLY open Studio ya Tangazo and fill in a real Official Announcement (tangazo) or Official Letter (barua) with UDOM/UDOSO formatting, signature, stamp, and QR ready.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              docType: { type: Type.STRING, description: '"tangazo" or "barua".' },
              title: { type: Type.STRING, description: 'Official heading/subject.' },
              paragraphs: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '3 to 5 crisp formal body paragraphs in Kiswahili (or English if requested).',
              },
            },
            required: ['docType', 'title', 'paragraphs'],
          },
        },
        {
          name: 'create_daily_report',
          description:
            'ACTUALLY open Ripoti za Kila Siku and fill in the real daily report form (TUKIO, UTEKELEZAJI, HATUA) ready for the leader to save.',
          parameters: {
            type: Type.OBJECT,
            properties: {
              tukio: { type: Type.STRING, description: 'Concise formal Kiswahili event title.' },
              utekelezaji: { type: Type.STRING, description: 'Detailed formal Kiswahili execution summary.' },
              hatua: { type: Type.STRING, description: 'Approved status label e.g. Kwa Taarifa, Utekelezaji Unaendelea, Imekamilika.' },
              rawDescription: { type: Type.STRING, description: 'Short summary of what the leader said.' },
            },
            required: ['tukio', 'utekelezaji', 'hatua'],
          },
        },
        {
          name: 'open_profile_modal',
          description:
            'ACTUALLY open the Profile modal so the leader can upload their photo, signature, or update phone details.',
          parameters: {
            type: Type.OBJECT,
            properties: {},
          },
        },
      ];

      liveSession = await ttsAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          realtimeInputConfig: {
            automaticActivityDetection: {
              disabled: false,
              // Client already applies DSP band-pass + adaptive noise gate, so keep server responsive to normal voices
              startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_HIGH,
              // Detect end-of-speech immediately so AI responds like a real live call
              endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_HIGH,
              prefixPaddingMs: 80,
              silenceDurationMs: 280,
            },
          },
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName } },
          },
          tools: [{ functionDeclarations: liveToolDeclarations }],
          systemInstruction,
        },
        callbacks: {
          onopen: () => {
            safeSend({ type: 'ready', voiceName, language });
          },
          onmessage: (message) => {
            // Execute real Gemini Live tool calls directly in the user's browser!
            const calls = message.toolCall?.functionCalls || [];
            if (calls.length > 0 && liveSession) {
              const responses: Array<{ id?: string; name?: string; response: Record<string, unknown> }> = [];
              for (const call of calls) {
                const args = (call.args || {}) as Record<string, unknown>;
                let action: UdosoAiAction | null = null;
                let resultMsg = 'Action could not be mapped.';

                if (call.name === 'navigate_to_page') {
                  const tRaw = sanitizeId(args.tab);
                  if (allowedTabSet.has(tRaw)) {
                    action = {
                      type: 'navigate',
                      tab: tRaw as UdosoAiTabId,
                      label: sanitizeArg(args.label) || undefined,
                    };
                    resultMsg = `DONE: Portal navigated immediately to page "${tRaw}". Briefly tell the leader it is now open on screen and explain it clearly.`;
                  } else {
                    resultMsg = `Invalid tab "${tRaw}". Allowed tabs: ${UDOSO_AI_ALLOWED_TABS.join(', ')}.`;
                  }
                } else if (call.name === 'create_quick_announcement') {
                  const title = sanitizeArg(args.title) || 'TAARIFA RASMI';
                  const paragraphs = Array.isArray(args.paragraphs)
                    ? args.paragraphs.slice(0, 6).map((p) => sanitizeArg(p)).filter(Boolean)
                    : [];
                  if (paragraphs.length === 0) paragraphs.push(title);
                  action = {
                    type: 'create_quick_announcement',
                    tab: 'quick_announcements',
                    title,
                    paragraphs,
                    instructionsAndDeadlines: sanitizeArg(args.instructionsAndDeadlines) || '',
                  };
                  resultMsg = `DONE: Matangazo ya Haraka (strict PDF format with TZTZTZTZTZ & Imetolewa na:, no stamp) is now OPEN on the leader's screen with "${title}" filled in. Tell them briefly to verify the 1 or 2 authors and copy/send to WhatsApp.`;
                } else if (call.name === 'create_poster') {
                  const posterMode = sanitizeId(args.posterMode) === 'holiday' ? 'holiday' : 'congrats';
                  const occRaw = sanitizeId(args.occasionType);
                  const occasionType: 'birthday' | 'congratulations' | 'appreciation' =
                    occRaw === 'birthday' || occRaw === 'appreciation' ? occRaw : 'congratulations';
                  const themeRaw = sanitizeId(args.holidayThemeId);
                  const holidayThemeId =
                    themeRaw === 'emerald_gold' || themeRaw === 'burgundy_gold' || themeRaw === 'midnight_gold'
                      ? themeRaw
                      : undefined;
                  action = {
                    type: 'create_poster',
                    tab: 'congrats',
                    posterMode,
                    occasionType,
                    recipientName: sanitizeArg(args.recipientName) || undefined,
                    recipientRole: sanitizeArg(args.recipientRole) || undefined,
                    headline: sanitizeArg(args.headline) || undefined,
                    message: sanitizeArg(args.message) || undefined,
                    holidayThemeId,
                  };
                  resultMsg = `DONE: Poster & Pongezi studio is now OPEN on the leader's screen with the ${posterMode} poster filled in live. Tell them briefly it is ready on screen to review, add a photo if desired, save, or download.`;
                } else if (call.name === 'create_official_document') {
                  const docType = sanitizeArg(args.docType) === 'barua' ? 'barua' : 'tangazo';
                  const title = sanitizeArg(args.title) || (docType === 'barua' ? 'YAH: BARUA RASMI' : 'TANGAZO RASMI');
                  const paragraphs = Array.isArray(args.paragraphs)
                    ? args.paragraphs.slice(0, 8).map((p) => sanitizeArg(p)).filter(Boolean)
                    : [];
                  if (paragraphs.length === 0) paragraphs.push(title);
                  action = {
                    type: 'create_announcement',
                    tab: 'announcement_studio',
                    docType,
                    title,
                    paragraphs,
                  };
                  resultMsg = `DONE: Studio ya Tangazo is now OPEN on the leader's screen with the ${docType} "${title}" loaded into the A4 editor. Tell them briefly it is ready to review, save, or export as PNG/PDF/Word.`;
                } else if (call.name === 'create_daily_report') {
                  action = {
                    type: 'create_report',
                    tab: 'reports',
                    tukio: sanitizeArg(args.tukio) || 'Tukio la Siku',
                    utekelezaji: sanitizeArg(args.utekelezaji) || sanitizeArg(args.tukio) || '',
                    hatua: sanitizeArg(args.hatua) || 'Kwa Taarifa.',
                    rawDescription: sanitizeArg(args.rawDescription) || '',
                  };
                  resultMsg = `DONE: Ripoti za Kila Siku is now OPEN on the leader's screen with TUKIO, UTEKELEZAJI, and HATUA prefilled in the form. Tell them briefly to review and click Save.`;
                } else if (call.name === 'open_profile_modal') {
                  action = { type: 'open_profile' };
                  resultMsg = 'DONE: Profile modal is now OPEN on screen so the leader can upload their photo, signature, or update phone details.';
                }

                if (action) {
                  safeSend({ type: 'action', action });
                }
                responses.push({
                  id: call.id,
                  name: call.name,
                  response: { status: action ? 'ok' : 'error', result: resultMsg },
                });
              }

              try {
                liveSession.sendToolResponse({ functionResponses: responses });
              } catch {
                // ignore transient socket error
              }
            }

            const content = message.serverContent;
            if (content?.inputTranscription?.text) {
              safeSend({ type: 'inputTranscript', text: content.inputTranscription.text });
            }
            if (content?.outputTranscription?.text) {
              safeSend({ type: 'outputTranscript', text: content.outputTranscription.text });
            }
            for (const part of content?.modelTurn?.parts ?? []) {
              if (part.inlineData?.data) {
                safeSend({ type: 'audio', data: part.inlineData.data });
              }
            }
            if (content?.interrupted) {
              safeSend({ type: 'interrupted' });
            }
            if (content?.turnComplete) {
              safeSend({ type: 'turnComplete' });
            }
          },
          onerror: (err) => {
            safeSend({
              type: 'error',
              message: err instanceof Error ? err.message : 'Hitilafu kwenye mazungumzo ya live.',
            });
          },
          onclose: () => {
            if (!closedByClient) {
              safeSend({ type: 'closed' });
              if (clientWs.readyState === WebSocket.OPEN) {
                clientWs.close();
              }
            }
          },
        },
      });

      const tz = getTanzaniaTimeContext();
      const greetText =
        language === 'en'
          ? `Greet ${firstName} using "${tz.greetingEn} ${firstName}" warmly and respectfully in ONE very short sentence (no romantic words), and ask what help or guidance they need today. Do NOT call any tool or open any page.`
          : `Msalimie ${firstName} kwa "${tz.greetingSw} ${firstName}" kwa heshima na uchangamfu kwa sentensi MOJA fupi tu ya Kiswahili (usitumie neno mpenzi), kisha umuulize angependa msaada gani au aelekezwe kuhusu kitu gani leo. USIFUNGUE ukurasa wowote.`;

      liveSession.sendClientContent({
        turns: [{ role: 'user', parts: [{ text: greetText }] }],
        turnComplete: true,
      });
    } catch (err: unknown) {
      safeSend({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Imeshindwa kuanzisha mazungumzo ya live kwa sasa.',
      });
      clientWs.close();
      return;
    }

    clientWs.on('message', (data) => {
      if (!liveSession || closedByClient) return;
      try {
        const msg = JSON.parse(data.toString()) as {
          type?: string;
          audio?: string;
          text?: string;
          adminRules?: string;
          activeTab?: string;
          recentContext?: string;
        };
        if (msg.type === 'audio' && typeof msg.audio === 'string' && msg.audio.length > 0) {
          liveSession.sendRealtimeInput({
            audio: { data: msg.audio, mimeType: 'audio/pcm;rate=16000' },
          });
        } else if (msg.type === 'audioStreamEnd') {
          liveSession.sendRealtimeInput({ audioStreamEnd: true });
        } else if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          liveSession.sendClientContent({
            turns: [{ role: 'user', parts: [{ text: msg.text.trim().slice(0, 1200) }] }],
            turnComplete: true,
          });
        } else if (msg.type === 'context') {
          if (typeof msg.adminRules === 'string') {
            adminRules = msg.adminRules.trim().slice(0, 3500);
          }
          const nextTab = typeof msg.activeTab === 'string' ? msg.activeTab.trim().slice(0, 60) : activeTab;
          const extra =
            typeof msg.recentContext === 'string' && msg.recentContext.trim()
              ? `${adminRules}\n\nRECENT CONVERSATION BEFORE VOICE SWITCH (CONTINUE NATURALLY):\n${msg.recentContext.trim().slice(0, 1200)}`
              : adminRules;
          const updatedInstruction = buildLiveVoiceSystemInstruction({
            voiceGender,
            language,
            leaderName,
            leaderTitle,
            officeName,
            activeTab: nextTab,
            adminRules: extra,
          });
          liveSession.sendContextUpdate({ systemInstruction: updatedInstruction });
        } else if (msg.type === 'ping') {
          safeSend({ type: 'pong' });
        }
      } catch {
        // ignore malformed client frame
      }
    });
  });

  interface UpgradeMeta {
    meetingId: string;
    role: 'presenter' | 'audience';
    viewerId: string;
    epochNum: number;
  }

  wss.on('connection', (ws: WebSocket, meta: UpgradeMeta) => {
    const room = getOrCreateRoom(rooms, meta.meetingId);
    if (meta.role === 'presenter' && meta.epochNum >= room.epoch) {
      room.epoch = meta.epochNum;
    }

    const client: AudioClient = {
      ws,
      role: meta.role,
      viewerId: meta.viewerId,
      epoch: meta.epochNum,
      alive: true,
    };

    room.clients.add(client);
    broadcastRoomStats(room);

    ws.on('pong', () => {
      client.alive = true;
    });

    ws.on('message', (data, isBinary) => {
      if (!isBinary) {
        const text = typeof data === 'string' ? data : data.toString('utf8');
        if (text.length > 4096) return;
        try {
          const parsed = JSON.parse(text) as {
            type?: string;
            approvedSpeakerId?: unknown;
            micOn?: unknown;
            epoch?: unknown;
          };
          if (parsed.type === 'ping') {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'pong' }));
            }
            return;
          }
          if (parsed.type === 'presenter_state' && client.role === 'presenter') {
            const nextSpeaker =
              typeof parsed.approvedSpeakerId === 'string'
                ? sanitizeId(parsed.approvedSpeakerId)
                : '';
            room.approvedSpeakerId = nextSpeaker;
            room.presenterMicOn = Boolean(parsed.micOn);
            const nextEpoch = Number(parsed.epoch);
            if (Number.isFinite(nextEpoch) && nextEpoch >= 1) {
              room.epoch = nextEpoch;
            }
            broadcastRoomStats(room);
          }
        } catch {
          // ignore malformed control message
        }
        return;
      }

      const buf = Buffer.isBuffer(data)
        ? data
        : Array.isArray(data)
          ? Buffer.concat(data)
          : Buffer.from(data);

      if (buf.length < 4 || buf.length > 32768) return;
      const senderKind = buf[0];

      if (client.role === 'presenter' && senderKind === 1) {
        // Broadcast presenter speech to every connected audience member
        room.clients.forEach((target) => {
          if (target.role === 'audience' && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(buf, { binary: true });
          }
        });
        return;
      }

      if (
        client.role === 'audience' &&
        senderKind === 2 &&
        client.viewerId &&
        client.viewerId === room.approvedSpeakerId
      ) {
        // Broadcast approved speaker speech to Presenter AND all other audience listeners
        room.clients.forEach((target) => {
          if (target !== client && target.ws.readyState === WebSocket.OPEN) {
            target.ws.send(buf, { binary: true });
          }
        });
      }
    });

    const cleanup = () => {
      room.clients.delete(client);
      if (room.clients.size === 0) {
        rooms.delete(room.meetingId);
      } else {
        broadcastRoomStats(room);
      }
    };

    ws.on('close', cleanup);
    ws.on('error', cleanup);
  });

  const heartbeat = setInterval(() => {
    rooms.forEach((room) => {
      let changed = false;
      room.clients.forEach((client) => {
        if (!client.alive) {
          room.clients.delete(client);
          changed = true;
          try {
            client.ws.terminate();
          } catch {
            // ignore
          }
          return;
        }
        client.alive = false;
        try {
          client.ws.ping();
        } catch {
          // ignore
        }
      });
      if (room.clients.size === 0) {
        rooms.delete(room.meetingId);
      } else if (changed) {
        broadcastRoomStats(room);
      }
    });
  }, 25000);

  server.on('close', () => clearInterval(heartbeat));

  const rootDir = path.resolve(import.meta.dirname);
  const distDir = path.join(rootDir, 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    process.env.npm_lifecycle_event === 'start';

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR === 'true' ? false : undefined,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`UDOSO-CNMS server running on http://0.0.0.0:${port}`);
  });
}

void startServer();
