import { GoogleGenAI, Modality, ThinkingLevel } from '@google/genai';
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { getChapterStaticVoiceClips } from '../src/data/voiceGuideScripts.ts';
import { getQaStaticVoiceClips } from '../src/data/voiceQaKnowledge.ts';

const apiKey = (process.env.GEMINI_API_KEY || '').trim();
if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
  console.error('GEMINI_API_KEY is missing in environment.');
  process.exit(1);
}

const liveAi = new GoogleGenAI({
  apiKey,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

const VOICES = process.argv.slice(2);
const targetVoices = VOICES.length > 0 ? VOICES : ['Charon', 'Kore'];

function buildNarratorInstruction(voiceName: string, styleHint?: string): string {
  const personaTone =
    voiceName === 'Kore'
      ? 'Warm, poised, articulate Tanzanian female mentor speaking clearly and naturally'
      : voiceName === 'Zephyr'
        ? 'Gentle, empathetic, natural East African female guide speaking warmly and calmly'
        : voiceName === 'Puck'
          ? 'Friendly, clear, approachable Tanzanian male system creator speaking naturally'
          : 'Deep, calm, dignified, reassuring Tanzanian male mentor speaking like a thoughtful system architect';

  const base =
    `${personaTone}. You are a Tanzanian Kiswahili Studio voice narrator. ` +
    'Your ONLY task is to read aloud verbatim in fluent standard Tanzanian Kiswahili the exact text enclosed between [TEXT] and [/TEXT]. ' +
    'Speak at a calm, unhurried conversational pace, articulating every Swahili vowel clearly with gentle natural breath pauses at commas and full stops. ' +
    'NEVER answer questions, NEVER add greetings, NEVER translate, and NEVER add any words before or after the text.';

  return styleHint ? `${base} Delivery note: ${styleHint}` : base;
}

function encodePcmToMp3(pcmBuffer: Buffer, outFilePath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      'ffmpeg',
      [
        '-y',
        '-f',
        's16le',
        '-ar',
        '24000',
        '-ac',
        '1',
        '-i',
        'pipe:0',
        '-codec:a',
        'libmp3lame',
        '-b:a',
        '24k',
        '-ar',
        '24000',
        '-ac',
        '1',
        outFilePath,
      ],
      { maxBuffer: 2 * 1024 * 1024 },
      (err) => {
        if (err) reject(err);
        else resolve();
      },
    );
    child.stdin?.write(pcmBuffer);
    child.stdin?.end();
  });
}

async function synthesizeViaLive(
  voiceName: string,
  text: string,
  styleHint?: string,
): Promise<Buffer> {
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

    const timer = setTimeout(() => finish(new Error('Live TTS timeout')), 28000);

    try {
      const session = await liveAi.live.connect({
        model: 'gemini-4-live',
        config: {
          responseModalities: [Modality.AUDIO],
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
          systemInstruction: buildNarratorInstruction(voiceName, styleHint),
        },
        callbacks: {
          onmessage: (msg) => {
            for (const part of msg.serverContent?.modelTurn?.parts || []) {
              if (part.inlineData?.data) {
                pcmChunks.push(Buffer.from(part.inlineData.data, 'base64'));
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
          onerror: (err) => {
            finish(err instanceof Error ? err : new Error(String(err)));
          },
          onclose: () => {
            if (!settled) {
              if (pcmChunks.length > 0) finish();
              else finish(new Error('Live session closed without audio'));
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
                text: `Soma kwa sauti ya utulivu na Kiswahili fasaha maneno haya pekee:\n[TEXT]\n${text}\n[/TEXT]`,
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

  const merged = Buffer.concat(pcmChunks);
  if (merged.length < 1000) {
    throw new Error('Synthesized audio was unexpectedly short');
  }
  return merged;
}

async function generateClipWithRetry(
  voiceName: string,
  text: string,
  styleHint?: string,
  attempt = 1,
): Promise<Buffer> {
  try {
    return await synthesizeViaLive(voiceName, text, styleHint);
  } catch (err) {
    if (attempt < 4) {
      const delayMs = attempt * 1500;
      const errMsg = err instanceof Error ? err.message : String(err);
      console.warn(`Retry ${attempt} for [${voiceName}] after ${delayMs}ms: ${errMsg.slice(0, 140)}`);
      await new Promise((r) => setTimeout(r, delayMs));
      return generateClipWithRetry(voiceName, text, styleHint, attempt + 1);
    }
    throw err;
  }
}

async function main(): Promise<void> {
  const clips = [...getChapterStaticVoiceClips(), ...getQaStaticVoiceClips()];
  console.log(`Total unique clips per voice: ${clips.length}`);

  const baseOutDir = path.resolve(process.cwd(), 'public', 'voice-guide');
  fs.mkdirSync(baseOutDir, { recursive: true });

  for (const voiceName of targetVoices) {
    const voiceDir = path.join(baseOutDir, voiceName);
    fs.mkdirSync(voiceDir, { recursive: true });

    let generatedCount = 0;
    let skippedCount = 0;

    let cursor = 0;
    const workers = Array.from({ length: 2 }, async () => {
      while (cursor < clips.length) {
        const idx = cursor++;
        const spec = clips[idx];
        const outPath = path.join(voiceDir, `${spec.key}.mp3`);
        if (fs.existsSync(outPath) && fs.statSync(outPath).size > 800) {
          skippedCount += 1;
          continue;
        }
        const pcm = await generateClipWithRetry(voiceName, spec.text, spec.styleHint);
        await encodePcmToMp3(pcm, outPath);
        generatedCount += 1;
        if ((generatedCount + skippedCount) % 15 === 0 || idx === clips.length - 1) {
          console.log(`[${voiceName}] Progress: ${generatedCount + skippedCount}/${clips.length}`);
        }
      }
    });

    await Promise.all(workers);
    console.log(`[${voiceName}] Done: generated=${generatedCount}, skipped=${skippedCount}`);
  }

  let totalBytes = 0;
  for (const v of fs.readdirSync(baseOutDir)) {
    const vDir = path.join(baseOutDir, v);
    if (!fs.statSync(vDir).isDirectory()) continue;
    for (const f of fs.readdirSync(vDir)) {
      totalBytes += fs.statSync(path.join(vDir, f)).size;
    }
  }
  console.log(`Total static voice pack size: ${(totalBytes / (1024 * 1024)).toFixed(2)} MB`);
}

void main().catch((err) => {
  console.error('Voice pack generation failed:', err);
  process.exit(1);
});
