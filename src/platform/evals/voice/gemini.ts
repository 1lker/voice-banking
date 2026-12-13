import 'server-only';
import { joinChunk } from '../../voice/join-chunk';
import WebSocket from 'ws';
import { b64ToPcm, concat, pcmToB64 } from './audio';

/**
 * Server-side Gemini Live client for the voice evals (agent side), the same
 * BidiGenerateContent protocol the browser hook uses: setup -> audio in as
 * PCM16 16 kHz between activityStart/activityEnd (manual turns), audio out as
 * PCM16 24 kHz, toolCall -> toolResponse, input/output transcriptions.
 */

const URL =
  'wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const TIMEOUT_MS = Number(process.env.VOICE_EVAL_RESPONSE_TIMEOUT_MS ?? 60000);

export interface GeminiFnCall {
  id: string;
  name: string;
  args?: Record<string, unknown>;
}

export interface GeminiChunk {
  audio: Int16Array;
  transcript: string;
  calls: GeminiFnCall[];
  firstAudioMs?: number;
  /** turnComplete arrived (false when the model stopped to call tools). */
  complete: boolean;
}

/** 24 kHz -> 16 kHz, linear interpolation (enough for speech). */
export function to16k(pcm: Int16Array): Int16Array {
  const n = Math.floor((pcm.length * 2) / 3);
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * 1.5;
    const i0 = Math.floor(x);
    const f = x - i0;
    out[i] = Math.round((pcm[i0] ?? 0) * (1 - f) + (pcm[i0 + 1] ?? pcm[i0] ?? 0) * f);
  }
  return out;
}

export class GeminiLiveSession {
  private ws: WebSocket;
  private queue: any[] = [];
  private waiters: ((e: any) => void)[] = [];
  private closed: Error | null = null;
  private inputText = '';
  private heardByTurn = new Map<string, string>();
  private seq = 0;
  readonly ready: Promise<void>;

  constructor(setup: unknown) {
    const key = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
    if (!key) throw new Error('GOOGLE_AI_API_KEY (or GEMINI_API_KEY) is not set');
    this.ws = new WebSocket(`${URL}?key=${encodeURIComponent(key)}`);
    this.ws.on('message', (raw) => {
      const m = JSON.parse(raw.toString());
      const t = m.serverContent?.inputTranscription?.text;
      if (t) this.inputText += t;
      this.push(m);
    });
    this.ws.on('close', (code, reason) => {
      this.closed = new Error(`gemini socket closed ${code} ${reason.toString()}`);
      this.waiters.splice(0).forEach((w) => w({ __closed: true }));
    });
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('error', reject);
      this.ws.once('open', async () => {
        this.send({ setup });
        try {
          for (;;) {
            const m = await this.next();
            if (m.setupComplete) return resolve();
          }
        } catch (e) {
          reject(e);
        }
      });
    });
  }

  private push(m: any) {
    const w = this.waiters.shift();
    if (w) w(m);
    else this.queue.push(m);
  }

  send(m: unknown) {
    this.ws.send(JSON.stringify(m));
  }

  next(ms = TIMEOUT_MS): Promise<any> {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`timed out after ${ms}ms waiting for Gemini Live`));
      }, ms);
      const waiter = (m: any) => {
        clearTimeout(timer);
        if (m.__closed) reject(this.closed);
        else resolve(m);
      };
      this.waiters.push(waiter);
    });
  }

  sendText(text: string) {
    this.send({
      clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: true }
    });
  }

  /** One caller turn as audio (manual activity). Returns an id for heardText(). */
  sendAudio(pcm24k: Int16Array): string {
    this.inputText = '';
    const id = `g${++this.seq}`;
    const pcm = to16k(pcm24k);
    this.send({ realtimeInput: { activityStart: {} } });
    const CHUNK = 16000;
    for (let i = 0; i < pcm.length; i += CHUNK)
      this.send({
        realtimeInput: {
          audio: { mimeType: 'audio/pcm;rate=16000', data: pcmToB64(pcm.subarray(i, i + CHUNK)) }
        }
      });
    this.send({ realtimeInput: { activityEnd: {} } });
    this.heardByTurn.set(id, '');
    this.lastId = id;
    return id;
  }
  private lastId: string | null = null;

  /** What Gemini's input transcription heard for a caller turn (filled while the reply streams). */
  heardText(id: string): string {
    if (id === this.lastId) return this.inputText.trim();
    return this.heardByTurn.get(id) ?? '';
  }

  sendToolResponses(responses: { id: string; name: string; response: unknown }[]) {
    this.send({ toolResponse: { functionResponses: responses } });
  }

  /** Collect model output until turnComplete or a toolCall. */
  async collect(): Promise<GeminiChunk> {
    const t0 = Date.now();
    const chunks: Int16Array[] = [];
    let transcript = '';
    let firstAudioMs: number | undefined;
    for (;;) {
      const m = await this.next();
      if (m.toolCall?.functionCalls?.length)
        return {
          audio: concat(chunks),
          transcript,
          calls: m.toolCall.functionCalls,
          firstAudioMs,
          complete: false
        };
      const sc = m.serverContent;
      if (!sc) continue;
      for (const p of (sc.modelTurn?.parts ?? []) as any[]) {
        const data = p.inlineData?.data;
        if (data && String(p.inlineData?.mimeType ?? 'audio/pcm').startsWith('audio/')) {
          firstAudioMs ??= Date.now() - t0;
          chunks.push(b64ToPcm(data));
        }
      }
      if (sc.outputTranscription?.text)
        transcript = joinChunk(transcript, sc.outputTranscription.text);
      if (sc.turnComplete) {
        if (this.lastId) this.heardByTurn.set(this.lastId, this.inputText.trim());
        return { audio: concat(chunks), transcript, calls: [], firstAudioMs, complete: true };
      }
    }
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* already closed */
    }
  }
}
