import { GoogleGenAI, ThinkingLevel } from '@google/genai';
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

async function startServer(): Promise<void> {
  const app = express();
  const server = http.createServer(app);

  app.use(express.json({ limit: '128kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      liveAudioRelay: true,
      geminiVoiceConfigured: hasConfiguredGeminiKey(),
    });
  });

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

    if (!rawText || rawText.length < 3) {
      res.status(400).json({ error: 'Maandishi ya kusomwa hayajatumwa.' });
      return;
    }

    const cleanText = rawText.slice(0, 3200);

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
                  style:
                    'Warm, respectful, articulate Tanzanian Kiswahili official narrator speaking politely and clearly at a steady pace on behalf of the UDOSO-CNMS Secretary General.',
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
      res.status(400).json({ error: 'Tafadhali andika swali lako.' });
      return;
    }

    const systemInstruction = [
      'Wewe ni Msaidizi Rasmi wa Sauti wa Ofisi ya Katibu Mkuu Mtendaji, Serikali ya Wanafunzi UDOSO-CNMS (Chuo Kikuu cha Dodoma).',
      'Jibu kwa Kiswahili sanifu, heshima kubwa ("Mheshimiwa"), na maelezo mafupi yaliyo wazi ili kiongozi asifanye makosa (sentensi 3 hadi 5 pekee, bila alama za markdown kama * au # kwa sababu jibu litasomwa kwa sauti).',
      `Unazungumza na: Mheshimiwa ${leaderName}, ${leaderTitle} (${officeName}). Sehemu aliyofungua sasa ni: ${currentSection}.`,
      'Sehemu halisi zilizopo kwenye mfumo wa UDOSO-CNMS:',
      '1. Dashibodi ya Ofisi: Inaonyesha muhtasari wa matangazo, matukio ya mwezi, viongozi wa ofisi, na kengele ya Arifa juu kulia.',
      '2. Matangazo & CRs: Kupakia matangazo ya picha/PDF/maandishi na kuyatuma kwa magroup ya CRs Mwaka 1, 2, na 3 huku mfumo ukizuia majirudio (anti-duplication) kwa kurekodi nani alishatuma.',
      '3. Studio ya Tangazo (Times New Roman 12pt): Kuandika barua au matangazo rasmi yenye nembo ya UDOM & UDOSO, sahihi, muhuri, QR code ya ofisi, na kupakua kurasa kama picha au PDF. Sahihi, picha na muhuri vinawekwa kwenye Profaili & Picha chini kushoto au juu kulia.',
      '4. Vikao & Agenda: Kuitisha kikao, kutoa QR ya mahudhurio au udhuru, kupakua fomu za mahudhurio (PDF/Word), na kuendesha Live Presentation ya slides zenye kura/maswali na sauti ya pande mbili.',
      '5. Ripoti za Mwezi: Kichupo cha 1 ni Rekodi za Kila Siku (lazima urekodi shughuli kila siku au uchague Hakuna Shughuli kabla ya tarehe/muda wa mwisho uliowekwa na Katibu Mkuu). Kichupo cha 2 ni Hakiki & Tuma Ripoti (ukichelewa baada ya muda wa mwisho ripoti bado inatumwa lakini mfumo unakupa Onyo la Kuchelewesha Ripoti). Unaweza kupakua PDF au Word.',
      '6. Pongezi & Birthday: Kutengeneza kadi za heri ya kuzaliwa na pongezi kwa rangi 3 za sekretarieti yako.',
      '7. Profaili & Picha: Sehemu ya kuweka picha yako, namba ya simu, sahihi na muhuri binafsi.',
      '8. Admin & Nembo Kuu (kwa Katibu Mkuu pekee): Kusimamia nembo za chuo, viungo vya magroup ya WhatsApp, tarehe/muda wa mwisho wa ripoti, kuchuja ripoti za ofisi zote 8, na kuunganisha ripoti kuu ya mwezi.',
      'Usibuni vipengele ambavyo havipo kwenye orodha hii.',
    ].join('\n');

    try {
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: question.slice(0, 600),
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      });
      const answer = (response.text || '').trim();
      if (!answer) {
        res.status(502).json({ error: 'Msaidizi hakupata jibu kwa sasa.' });
        return;
      }
      res.json({ answer });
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
