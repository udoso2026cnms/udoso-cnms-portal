import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { WebSocket, WebSocketServer } from 'ws';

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

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, liveAudioRelay: true });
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
