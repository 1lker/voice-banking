import 'server-only';
import WebSocket from 'ws';
import { b64ToPcm, concat, pcmToB64 } from './audio';

/**
 * Server-side OpenAI Realtime client over WebSocket with audio in and out
 * (PCM16 24 kHz). Turn-taking is driven explicitly (turn_detection: null), so
 * two sessions can be wired back to back deterministically and faster than
 * real time: commit the other side's audio, then response.create.
 */

export const REALTIME_MODEL = () => process.env.OPENAI_REALTIME_MODEL ?? 'gpt-realtime-2';
const URL_BASE = process.env.OPENAI_REALTIME_URL ?? 'wss://api.openai.com/v1/realtime';
const RESPONSE_TIMEOUT_MS = Number(process.env.VOICE_EVAL_RESPONSE_TIMEOUT_MS ?? 60000);

export interface FunctionCall {
  call_id: string;
  name: string;
  arguments: string;
}

export interface Spoken {
  audio: Int16Array;
  /** The model's own transcript of what it said. */
  transcript: string;
  calls: FunctionCall[];
  /** ms from response.create to the first audio byte. */
  firstAudioMs?: number;
}

export class RealtimeSession {
  private ws: WebSocket;
  private queue: any[] = [];
  private waiters: ((e: any) => void)[] = [];
  private closed: Error | null = null;
  /** Transcripts of committed input audio, as the model's transcriber heard them (by item id). */
  readonly heard = new Map<string, string>();
  readonly ready: Promise<void>;

  constructor(model = REALTIME_MODEL()) {
    // Eval-only client: the test key when mounted (see evalOpenAIKey).
    const key = process.env.OPENAI_API_KEY_TEST || process.env.OPENAI_API_KEY;
    if (!key) throw new Error('OPENAI_API_KEY is not set');
    this.ws = new WebSocket(`${URL_BASE}?model=${model}`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => {
      const e = JSON.parse(raw.toString());
      if (e.type === 'conversation.item.input_audio_transcription.completed')
        this.heard.set(e.item_id, e.transcript ?? '');
      this.push(e);
    });
    this.ws.on('close', (code, reason) => {
      this.closed = new Error(`realtime socket closed ${code} ${reason.toString()}`);
      this.waiters.splice(0).forEach((w) => w({ type: '__closed' }));
    });
  }

  private push(e: any) {
    const w = this.waiters.shift();
    if (w) w(e);
    else this.queue.push(e);
  }

  send(e: unknown) {
    this.ws.send(JSON.stringify(e));
  }

  next(timeoutMs = RESPONSE_TIMEOUT_MS): Promise<any> {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`timed out after ${timeoutMs}ms waiting for the realtime model`));
      }, timeoutMs);
      const waiter = (e: any) => {
        clearTimeout(timer);
        if (e.type === '__closed') reject(this.closed);
        else resolve(e);
      };
      this.waiters.push(waiter);
    });
  }

  /** session.update with audio in/out at 24 kHz PCM, no VAD, input transcription on. */
  configure(opts: {
    instructions: string;
    voice: string;
    tools?: unknown[];
    transcribeModel?: string;
    language?: string;
  }) {
    this.send({
      type: 'session.update',
      session: {
        type: 'realtime',
        output_modalities: ['audio'],
        instructions: opts.instructions,
        tools: opts.tools ?? [],
        tool_choice: 'auto',
        audio: {
          input: {
            format: { type: 'audio/pcm', rate: 24000 },
            transcription: {
              model:
                opts.transcribeModel ??
                process.env.OPENAI_TRANSCRIBE_MODEL ??
                'gpt-4o-mini-transcribe',
              ...(opts.language ? { language: opts.language } : {})
            },
            turn_detection: null
          },
          output: { format: { type: 'audio/pcm', rate: 24000 }, voice: opts.voice }
        }
      }
    });
  }

  /** session.update from a full live session object (buildRealtimeSession), forced to PCM 24 kHz audio out, no VAD. */
  configureSession(session: any) {
    const audio = session.audio ?? {};
    this.send({
      type: 'session.update',
      session: {
        ...session,
        model: undefined,
        output_modalities: ['audio'],
        audio: {
          input: {
            ...audio.input,
            format: { type: 'audio/pcm', rate: 24000 },
            turn_detection: null
          },
          output: { ...audio.output, format: { type: 'audio/pcm', rate: 24000 } }
        }
      }
    });
  }

  /** session.update from a full live session object, text out (persona stress test): same instructions, tools, reasoning. */
  configureTextSession(session: any) {
    const { audio: _audio, model: _model, ...rest } = session ?? {};
    this.send({ type: 'session.update', session: { ...rest, output_modalities: ['text'] } });
  }

  /** Append audio and commit it as one user turn. Returns the committed item id. */
  async commitAudio(pcm: Int16Array): Promise<string | undefined> {
    const CHUNK = 24000; // 0.5 s per append keeps frames well under the size limit
    for (let i = 0; i < pcm.length; i += CHUNK)
      this.send({ type: 'input_audio_buffer.append', audio: pcmToB64(pcm.subarray(i, i + CHUNK)) });
    this.send({ type: 'input_audio_buffer.commit' });
    const deferred: any[] = [];
    try {
      for (;;) {
        const e = await this.next();
        if (e.type === 'input_audio_buffer.committed') return e.item_id ?? e.item?.id;
        if (e.type === 'error') throw new Error(`realtime error: ${e.error?.message}`);
        deferred.push(e);
      }
    } finally {
      this.queue.unshift(...deferred);
    }
  }

  addText(role: 'user' | 'system', text: string) {
    this.send({
      type: 'conversation.item.create',
      item: { type: 'message', role, content: [{ type: 'input_text', text }] }
    });
  }

  addToolOutput(call_id: string, output: unknown) {
    this.send({
      type: 'conversation.item.create',
      item: { type: 'function_call_output', call_id, output: JSON.stringify(output ?? {}) }
    });
  }

  /** response.create and collect audio, transcript and function calls until response.done. */
  async respond(instructions?: string): Promise<Spoken> {
    const startedAt = Date.now();
    this.send({ type: 'response.create', ...(instructions ? { response: { instructions } } : {}) });
    const chunks: Int16Array[] = [];
    let transcript = '';
    let firstAudioMs: number | undefined;
    for (;;) {
      const e = await this.next();
      switch (e.type) {
        case 'response.output_audio.delta':
          firstAudioMs ??= Date.now() - startedAt;
          chunks.push(b64ToPcm(e.delta));
          break;
        case 'response.output_audio_transcript.delta':
        case 'response.output_text.delta':
          transcript += e.delta ?? '';
          break;
        case 'error':
          // A cancelled/empty response is not fatal for the caller side.
          if (e.error?.code === 'response_cancel_not_active') break;
          throw new Error(`realtime error: ${e.error?.message ?? JSON.stringify(e.error)}`);
        case 'response.done': {
          const r = e.response ?? {};
          if (r.status === 'failed')
            throw new Error(`response failed: ${JSON.stringify(r.status_details ?? {})}`);
          const output = (r.output ?? []) as any[];
          if (!transcript)
            transcript = output
              .filter((o) => o.type === 'message')
              .flatMap((o) => o.content ?? [])
              .map((c: any) => c.transcript ?? c.text ?? '')
              .join('');
          const calls = output
            .filter((o) => o.type === 'function_call')
            .map((o) => ({ call_id: o.call_id, name: o.name, arguments: o.arguments ?? '{}' }));
          return { audio: concat(chunks), transcript, calls, firstAudioMs };
        }
      }
    }
  }

  /** Wait (briefly) for the transcriber's text for a committed item. */
  async heardText(itemId: string | undefined, ms = 8000): Promise<string> {
    if (!itemId) return '';
    const end = Date.now() + ms;
    while (Date.now() < end) {
      const t = this.heard.get(itemId);
      if (t !== undefined) return t;
      await new Promise((r) => setTimeout(r, 50));
    }
    return this.heard.get(itemId) ?? '';
  }

  close() {
    try {
      this.ws.close();
    } catch {
      /* already closed */
    }
  }
}
