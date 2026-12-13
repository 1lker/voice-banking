import 'server-only';
import WebSocket from 'ws';
import { b64ToPcm, concat, pcmToB64, RATE } from './audio';

/**
 * Server-side ElevenLabs Agents client for the voice evals (agent side), the
 * same Conversational AI protocol the browser SDK speaks, over a WebSocket:
 * conversation_initiation_client_data (per-call prompt/language/voice
 * overrides) -> user audio as a continuous PCM stream -> audio, agent_response,
 * user_transcript and client_tool_call events back.
 *
 * Unlike the OpenAI/Gemini transports there are no manual turns: ElevenLabs
 * decides when the caller has finished (its own VAD + turn model), so the
 * caller's audio is streamed in real time followed by line silence, exactly
 * like a phone line. First-audio latency therefore INCLUDES end-of-turn
 * detection, which the other two stacks skip in the evals.
 */

const API = 'https://api.elevenlabs.io';
const CHUNK_MS = 100;
/** Agent turn is over when audio has been idle this long after it spoke. */
const IDLE_MS = Number(process.env.VOICE_EVAL_EL_IDLE_MS ?? 1800);
const TIMEOUT_MS = Number(process.env.VOICE_EVAL_RESPONSE_TIMEOUT_MS ?? 45000);

export interface ElevenCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
}

const rateOf = (fmt?: string) => {
  const m = /pcm_(\d+)/.exec(fmt ?? '');
  return m ? Number(m[1]) : 16000;
};

/** Linear resampler (enough for speech). */
export function resample(pcm: Int16Array, from: number, to: number): Int16Array {
  if (from === to) return pcm;
  const n = Math.floor((pcm.length * to) / from);
  const out = new Int16Array(n);
  const step = from / to;
  for (let i = 0; i < n; i++) {
    const x = i * step;
    const i0 = Math.floor(x);
    const f = x - i0;
    out[i] = Math.round((pcm[i0] ?? 0) * (1 - f) + (pcm[i0 + 1] ?? pcm[i0] ?? 0) * f);
  }
  return out;
}

/** Audio tags ([warmly], [short pause]) are delivery hints, not words. */
const stripTags = (s: string) =>
  s
    .replace(/\[[^\]]{1,40}\]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

export class ElevenSession {
  private ws!: WebSocket;
  private queue: any[] = [];
  private waiters: (() => void)[] = [];
  private closed: Error | null = null;
  private inRate = 16000;
  private outRate = 16000;
  private pending: Int16Array[] = [];
  private drained: (() => void)[] = [];
  private pump?: ReturnType<typeof setInterval>;
  private heard = new Map<string, string>();
  private currentHear?: string;
  private seq = 0;
  /** When the agent's next speech is measured from (end of caller speech, text or tool results). */
  private mark = Date.now();
  conversationId?: string;
  readonly ready: Promise<void>;

  constructor(agentId: string, override: unknown) {
    this.ready = this.open(agentId, override);
  }

  private async open(agentId: string, override: unknown) {
    const key = process.env.ELEVENLABS_API_KEY;
    if (!key) throw new Error('ELEVENLABS_API_KEY is not set');
    const r = await fetch(
      `${API}/v1/convai/conversation/get-signed-url?agent_id=${encodeURIComponent(agentId)}`,
      { headers: { 'xi-api-key': key } }
    );
    if (!r.ok)
      throw new Error(`ElevenLabs signed url ${r.status}: ${(await r.text()).slice(0, 300)}`);
    const { signed_url } = (await r.json()) as { signed_url: string };
    this.ws = new WebSocket(signed_url);
    this.ws.on('message', (raw) => {
      let m: any;
      try {
        m = JSON.parse(raw.toString());
      } catch {
        return;
      }
      if (m.type === 'ping') {
        const id = m.ping_event?.event_id;
        setTimeout(() => this.send({ type: 'pong', event_id: id }), m.ping_event?.ping_ms ?? 0);
        return;
      }
      if (m.type === 'user_transcript') {
        const t = m.user_transcription_event?.user_transcript ?? '';
        if (this.currentHear && t)
          this.heard.set(
            this.currentHear,
            [this.heard.get(this.currentHear), t].filter(Boolean).join(' ')
          );
        return;
      }
      if (m.type === 'vad_score' || m.type === 'internal_tentative_agent_response') return;
      this.queue.push({ ...m, at: Date.now() });
      this.waiters.splice(0).forEach((w) => w());
    });
    this.ws.on('close', (code, reason) => {
      this.closed = new Error(`elevenlabs socket closed ${code} ${reason.toString()}`);
      if (this.pump) clearInterval(this.pump);
      this.waiters.splice(0).forEach((w) => w());
      this.drained.splice(0).forEach((w) => w());
    });
    await new Promise<void>((resolve, reject) => {
      this.ws.once('error', reject);
      this.ws.once('open', () => resolve());
    });
    this.send({
      type: 'conversation_initiation_client_data',
      conversation_config_override: override
    });
    const started = Date.now();
    for (;;) {
      const m = await this.next(Math.max(1, 20000 - (Date.now() - started)));
      if (!m) throw this.closed ?? new Error('elevenlabs: no conversation metadata');
      if (m.type === 'conversation_initiation_metadata') {
        const e = m.conversation_initiation_metadata_event ?? {};
        this.conversationId = e.conversation_id;
        this.inRate = rateOf(e.user_input_audio_format);
        this.outRate = rateOf(e.agent_output_audio_format);
        break;
      }
    }
    // A phone line never goes quiet: stream queued caller audio in real time, silence otherwise.
    const chunk = Math.round((this.inRate * CHUNK_MS) / 1000);
    const quiet = new Int16Array(chunk);
    this.pump = setInterval(() => {
      if (this.closed) return;
      let out: Int16Array = quiet;
      const head = this.pending[0];
      if (head) {
        out = head.subarray(0, chunk);
        if (head.length > chunk) this.pending[0] = head.subarray(chunk);
        else this.pending.shift();
        if (!this.pending.length) {
          this.mark = Date.now();
          this.drained.splice(0).forEach((w) => w());
        }
      }
      this.send({ user_audio_chunk: pcmToB64(out) });
    }, CHUNK_MS);
  }

  private send(m: unknown) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private async next(ms: number): Promise<any | undefined> {
    if (this.queue.length) return this.queue.shift();
    if (this.closed) return undefined;
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, ms);
      this.waiters.push(() => {
        clearTimeout(t);
        resolve();
      });
    });
    return this.queue.shift();
  }

  /** A text turn from the caller side (used for the "[call connected]" greeting cue). */
  sendText(text: string) {
    this.mark = Date.now();
    this.send({ type: 'user_message', text });
  }

  /** One caller turn as audio (24 kHz), streamed in real time. Resolves when it has been sent. */
  async sendAudio(pcm24k: Int16Array): Promise<string> {
    // Anything the agent said into the silence since its last turn (e.g. "are you still there?") is dropped.
    this.queue.length = 0;
    const id = `h${++this.seq}`;
    this.currentHear = id;
    const done = new Promise<void>((resolve) => this.drained.push(resolve));
    this.pending.push(resample(pcm24k, RATE, this.inRate));
    await done;
    return id;
  }

  /** What ElevenLabs' ASR heard for that caller turn (arrives once it ends the turn). */
  async heardText(id: string, ms = 8000): Promise<string> {
    const until = Date.now() + ms;
    while (!this.heard.has(id) && Date.now() < until && !this.closed)
      await new Promise((r) => setTimeout(r, 100));
    return this.heard.get(id) ?? '';
  }

  sendToolResults(outs: { id: string; result: unknown; error?: boolean }[]) {
    this.mark = Date.now();
    for (const o of outs)
      this.send({
        type: 'client_tool_result',
        tool_call_id: o.id,
        result: typeof o.result === 'string' ? o.result : JSON.stringify(o.result ?? {}),
        is_error: !!o.error
      });
  }

  /**
   * Collect the agent's next stretch of speech: until it asks for tools
   * (client_tool_call) or its audio has gone idle after it spoke.
   */
  async collect(): Promise<{
    audio: Int16Array;
    transcript: string;
    calls: ElevenCall[];
    firstAudioMs?: number;
  }> {
    const since = this.mark;
    const audio: Int16Array[] = [];
    const text: string[] = [];
    const calls: ElevenCall[] = [];
    let firstAudioMs: number | undefined;
    let lastAudio = 0;
    let lastCall = 0;
    let spoke = false;
    let complete = false;
    const deadline = Date.now() + TIMEOUT_MS;
    for (;;) {
      const now = Date.now();
      if (now > deadline || this.closed) break;
      if (calls.length && now - lastCall > 400) break;
      const idleFor = IDLE_MS / (complete ? 3 : 1);
      if (spoke && lastAudio && now - lastAudio > idleFor) break;
      // Text without any audio (rare): give the audio a moment, then stop.
      if (spoke && !lastAudio && now - since > IDLE_MS * 4) break;
      const m = await this.next(100);
      if (!m) continue;
      switch (m.type) {
        case 'audio': {
          const b = m.audio_event?.audio_base_64;
          if (!b) break;
          if (firstAudioMs === undefined) firstAudioMs = m.at - since;
          audio.push(resample(b64ToPcm(b), this.outRate, RATE));
          lastAudio = m.at;
          spoke = true;
          break;
        }
        case 'agent_response': {
          const t = stripTags(m.agent_response_event?.agent_response ?? '');
          if (t) text.push(t);
          spoke = true;
          break;
        }
        case 'agent_response_correction': {
          const t = stripTags(m.agent_response_correction_event?.corrected_agent_response ?? '');
          if (t && text.length) text[text.length - 1] = t;
          break;
        }
        case 'agent_response_complete':
          complete = true;
          break;
        case 'client_tool_call': {
          const c = m.client_tool_call ?? {};
          calls.push({ id: c.tool_call_id, name: c.tool_name, args: c.parameters ?? {} });
          lastCall = m.at;
          break;
        }
        default:
          break;
      }
    }
    return { audio: concat(audio), transcript: text.join(' '), calls, firstAudioMs };
  }

  close() {
    if (this.pump) clearInterval(this.pump);
    try {
      this.ws?.close();
    } catch {
      /* already closed */
    }
  }
}
