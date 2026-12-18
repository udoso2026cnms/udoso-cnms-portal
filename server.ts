import { GoogleGenAI, Modality, ThinkingLevel, Type } from '@google/genai';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';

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
  const personaTone =
    voiceName === 'Kore'
      ? 'Warm, poised, articulate Tanzanian female mentor speaking softly and clearly like an attentive human coach'
      : voiceName === 'Zephyr'
        ? 'Gentle, empathetic, natural East African female guide speaking warmly and calmly'
        : voiceName === 'Puck'
          ? 'Friendly, clear, approachable Tanzanian male system creator speaking naturally like a trusted colleague'
          : 'Deep, calm, dignified, reassuring Tanzanian male mentor speaking like a thoughtful system architect guiding a leader in person';

  const base =
    `${personaTone}. Speak fluent standard Tanzanian Kiswahili at an unhurried, relaxed conversational speed. ` +
    'Articulate every Swahili vowel and syllable naturally as a real human speaker, pausing gently at commas and taking a calm breath pause at full stops.';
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
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: params.question.slice(0, 600),
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          segments: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                text: {
                  type: Type.STRING,
                  description:
                    'Maneno ya Kiswahili fasaha yatakayosomwa kwa sauti bila alama za markdown.',
                },
                pauseType: {
                  type: Type.STRING,
                  description:
                    '"short" kwa pumzi fupi baada ya kipande hiki, au "long" kwa kutulia kidogo kabla ya hoja inayofuata.',
                },
              },
              required: ['text', 'pauseType'],
            },
          },
        },
        required: ['segments'],
      },
    },
  });

  const rawJson = (response.text || '').trim();
  const parsed = JSON.parse(rawJson) as {
    segments?: Array<{ text?: string; pauseType?: string }>;
  };
  const cleanSegments = (parsed.segments || [])
    .map((seg) => ({
      text: String(seg.text || '')
        .replace(/[*#`_~]/g, '')
        .trim(),
      pauseAfterMs: seg.pauseType === 'long' ? 1650 : 800,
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
}): string {
  return `
# UDOSO CNMS – AI MONTHLY PERFORMANCE REPORTING ASSISTANT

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
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptParts.join('\n\n'),
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              needsClarification: {
                type: Type.BOOLEAN,
                description:
                  'True ONLY if critical facts or administrative position (HATUA) cannot be determined without guessing.',
              },
              clarificationQuestion: {
                type: Type.STRING,
                description:
                  'Short, polite clarification question in formal Kiswahili when needsClarification is true; empty string otherwise.',
              },
              tukio: {
                type: Type.STRING,
                description:
                  'Official formal Kiswahili heading for TUKIO (concise, accurate, no markdown).',
              },
              utekelezaji: {
                type: Type.STRING,
                description:
                  'Coherent formal Kiswahili administrative explanation for UTEKELEZAJI (no invented facts, no markdown).',
              },
              hatuaStatus: {
                type: Type.STRING,
                description:
                  'One of the 19 approved statuses in uppercase, or empty string if needsClarification is true.',
              },
              hatua: {
                type: Type.STRING,
                description:
                  'Final formatted HATUA field containing the selected administrative status and brief administrative position if helpful.',
              },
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

      const rawJson = (response.text || '').trim();
      const parsed = JSON.parse(rawJson) as Partial<ReportAssistantResult>;
      const sanitize = (s: unknown) =>
        String(s || '')
          .replace(/[*#`_~]/g, '')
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
        hatua: sanitize(parsed.hatua),
      };
    } catch (err: unknown) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('503') ||
        msg.includes('UNAVAILABLE');
      if (!isTransient || attempt === 2) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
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
  const personaTone =
    params.voiceName === 'Kore'
      ? 'Warm, poised, articulate Tanzanian female mentor speaking clearly and naturally'
      : params.voiceName === 'Zephyr'
        ? 'Gentle, empathetic, natural East African female guide speaking warmly and calmly'
        : params.voiceName === 'Puck'
          ? 'Friendly, clear, approachable Tanzanian male system creator speaking naturally'
          : 'Deep, calm, dignified, reassuring Tanzanian male mentor speaking like a thoughtful system architect';

  const systemInstruction =
    `${personaTone}. You are a Tanzanian Kiswahili Studio voice narrator. ` +
    'Read aloud verbatim in fluent standard Tanzanian Kiswahili ONLY the exact text inside [TEXT]...[/TEXT], at an unhurried human pace with natural pauses. ' +
    'Never answer, translate, or add extra words.' +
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

  const rooms = new Map<string, AudioRoom>();
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 64 * 1024,
  });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost');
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
