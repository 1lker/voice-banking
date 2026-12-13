import 'server-only';
import { addTranscript, endCall, startCall } from '../../runtime/calls';
import { handleToolCall } from '../../runtime/orchestrator';
import { getBank, rt, setActiveBank } from '../../runtime/state';
import { adapterFactory, studio } from '../../studio/store';
import type { ToolSpec } from '../../agent/build';
import {
  GEMINI_DEFAULT_MODEL,
  GEMINI_DEFAULT_VOICE,
  buildGeminiSetup
} from '../../voice/gemini-setup';
import { buildRealtimeSession, resolveTuning } from '../../voice/tuning';
import { concat } from './audio';
import { GeminiLiveSession } from './gemini';
import { RealtimeSession } from './realtime';
import { ElevenSession } from './elevenlabs';
import { elevenCallPrompt, ensureAgent, ensureVoice } from '../../voice/elevenlabs';

const MAX_TOOL_ROUNDS = 6;

export interface ToolStep {
  name: string;
  args: unknown;
  result: any;
}

export interface AgentTurn {
  audio: Int16Array;
  transcript: string;
  tools: ToolStep[];
  firstAudioMs?: number;
  /** Platform tool time in this turn, ms. */
  toolMs: number;
  /** Time until the model first asked for a tool (end of caller speech -> tool call), ms. */
  decideMs?: number;
  ended: boolean;
  /** The turn in order: what the agent said in each model response, then the tools that response called. */
  segments: { text: string; tools: ToolStep[] }[];
}

export const toolStatus = (r: any) =>
  r?.status ?? (r?.error ? 'error' : r?.denied ? 'denied' : 'ok');

/**
 * Our production agent, server-side: the SAME instructions, tools and tool path
 * (handleToolCall -> policy -> adapter) as a live phone call, with audio out.
 * Must be called inside withIsolatedRuntime.
 * Session config comes from buildRealtimeSession (shared with the live route).
 */
/** Make a bank available in the current (isolated) runtime: deployed banks are there; a Studio candidate pack is injected. */
export function ensureBank(bankId: string) {
  const r = rt();
  if (r.banks.some((b) => b.id === bankId)) return;
  const pack = studio().pack;
  if (pack?.config.id !== bankId)
    throw new Error(`bank ${bankId} is neither deployed nor the Studio candidate`);
  r.banks = r.banks.concat(structuredClone(pack.config));
  r.adapters.set(bankId, adapterFactory(pack)());
}

export type AgentProvider = 'openai-realtime' | 'gemini-live' | 'elevenlabs';
export const AGENT_PROVIDERS: AgentProvider[] = ['openai-realtime', 'gemini-live', 'elevenlabs'];

interface RawResponse {
  audio: Int16Array;
  transcript: string;
  calls: { id: string; name: string; args: unknown }[];
  firstAudioMs?: number;
}

/** Provider-specific transport behind one interface, so the eval drives any voice stack the same way. */
interface Transport {
  provider: AgentProvider;
  model: string;
  say(text: string): void;
  hear(pcm: Int16Array): Promise<string | undefined>;
  heardText(id: string | undefined, ms?: number): Promise<string>;
  respond(): Promise<RawResponse>;
  toolOutputs(outputs: { id: string; name: string; result: unknown }[]): void;
  close(): void;
}

async function openaiTransport(
  bank: ReturnType<typeof getBank>,
  lang: 'tr' | 'en',
  instructions: string,
  tools: unknown[],
  text = false
): Promise<Transport> {
  // The exact session object a live phone call gets (voice, speed, reasoning, transcription, noise reduction).
  const session = buildRealtimeSession({
    bank,
    lang,
    channel: 'phone',
    mode: 'ptt',
    instructions,
    tools,
    env: {
      model: process.env.OPENAI_REALTIME_MODEL,
      transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL
    }
  });
  const s = new RealtimeSession(session.model);
  await s.ready;
  if (text) s.configureTextSession(session);
  else s.configureSession(session);
  return {
    provider: 'openai-realtime',
    model: session.model,
    say: (text) => s.addText('user', text),
    hear: (pcm) => s.commitAudio(pcm),
    heardText: (id, ms) => s.heardText(id, ms),
    async respond() {
      const r = await s.respond();
      return {
        audio: r.audio,
        transcript: r.transcript,
        firstAudioMs: r.firstAudioMs,
        calls: r.calls.map((c) => {
          let args: unknown = {};
          try {
            args = JSON.parse(c.arguments || '{}');
          } catch {
            args = {};
          }
          return { id: c.call_id, name: c.name, args };
        })
      };
    },
    toolOutputs: (outs) => outs.forEach((o) => s.addToolOutput(o.id, o.result)),
    close: () => s.close()
  };
}

async function geminiTransport(
  bank: ReturnType<typeof getBank>,
  lang: 'tr' | 'en',
  instructions: string,
  tools: ToolSpec[]
): Promise<Transport> {
  const tuning = resolveTuning(bank.voice.tuning);
  const model = process.env.GEMINI_LIVE_MODEL || tuning.gemini.model || GEMINI_DEFAULT_MODEL;
  // Same setup the live /api/gemini/session route sends, with manual turns.
  const setup = buildGeminiSetup({
    model,
    instructions:
      lang === 'tr'
        ? `${instructions}\n\nRESPOND IN TURKISH. YOU MUST RESPOND UNMISTAKABLY IN TURKISH unless the customer clearly switches to English.`
        : `${instructions}\n\nRESPOND IN ENGLISH unless the customer clearly switches to Turkish.`,
    tools,
    voice: process.env.GEMINI_LIVE_VOICE || tuning.gemini.voice || GEMINI_DEFAULT_VOICE,
    mode: 'ptt'
  });
  const g = new GeminiLiveSession(setup);
  await g.ready;
  return {
    provider: 'gemini-live',
    model,
    say: (text) => g.sendText(text),
    hear: async (pcm) => g.sendAudio(pcm),
    // Input transcription can trail the model's tool call: wait for it up to `ms`.
    async heardText(id, ms = 0) {
      if (!id) return '';
      const end = Date.now() + ms;
      let text = g.heardText(id);
      while (!text && Date.now() < end) {
        await new Promise((r) => setTimeout(r, 100));
        text = g.heardText(id);
      }
      return text;
    },
    async respond() {
      // The model answers the input (text, audio or tool responses) on its own.
      const r = await g.collect();
      return {
        audio: r.audio,
        transcript: r.transcript,
        firstAudioMs: r.firstAudioMs,
        calls: r.calls.map((c) => ({
          id: c.id,
          name: c.name,
          args: c.args ?? {}
        }))
      };
    },
    toolOutputs(outs) {
      g.sendToolResponses(
        outs.map((o) => ({
          id: o.id,
          name: o.name,
          response: { output: o.result ?? {} }
        }))
      );
    },
    close: () => g.close()
  };
}

/** ElevenLabs Agents: the same agent, client tools and per-call overrides the live /api/elevenlabs/session route uses. */
async function elevenTransport(
  bank: ReturnType<typeof getBank>,
  lang: 'tr' | 'en',
  instructions: string,
  tools: ToolSpec[]
): Promise<Transport> {
  const tuning = resolveTuning(bank.voice.tuning).elevenlabs;
  const [agentId, voiceId] = await Promise.all([ensureAgent(bank, tools), ensureVoice(bank, lang)]);
  const s = new ElevenSession(agentId, {
    agent: {
      prompt: { prompt: elevenCallPrompt(instructions) },
      first_message: '',
      language: lang
    },
    tts: { voice_id: voiceId }
  });
  await s.ready;
  return {
    provider: 'elevenlabs',
    model: `elevenlabs:${tuning.llm}+${tuning.ttsModel}`,
    say: (text) => s.sendText(text),
    hear: (pcm) => s.sendAudio(pcm),
    heardText: async (id, ms) => (id ? s.heardText(id, ms) : ''),
    respond: () => s.collect(),
    toolOutputs: (outs) =>
      s.sendToolResults(
        outs.map((o) => ({ id: o.id, result: o.result, error: !!(o.result as any)?.error }))
      ),
    close: () => s.close()
  };
}

/**
 * Opens the bank's agent on its CONFIGURED voice provider (bank.voice.provider),
 * or the one forced by `provider`.
 */
export async function openAgent(
  bankId: string,
  customerIndex: number,
  lang: 'tr' | 'en',
  provider?: AgentProvider,
  opts: { text?: boolean } = {}
) {
  ensureBank(bankId);
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const customer = bank.demoCustomers[customerIndex] ?? bank.demoCustomers[0];
  const which = provider ?? (bank.voice.provider as string);
  if (!AGENT_PROVIDERS.includes(which as AgentProvider))
    throw new Error(`voice evals do not support provider ${which} yet`);
  const { call, instructions, tools } = await startCall({
    customerId: customer.id,
    lang,
    channel: 'phone',
    mode: 'hands-free',
    provider: which,
    synthetic: true
  });
  const t =
    which === 'gemini-live'
      ? await geminiTransport(bank, lang, instructions, tools)
      : which === 'elevenlabs'
        ? await elevenTransport(bank, lang, instructions, tools)
        : await openaiTransport(bank, lang, instructions, tools, opts.text);

  // What the customer said reaches the call record as on a live call (the client posts the STT text):
  // escalation triggers, the router and the confirm gate all read the customer's own words.
  let heardId: string | undefined;
  let heardLogged = true;
  async function logHeard(ms: number) {
    if (heardLogged) return;
    const text = await t.heardText(heardId, ms);
    if (!text || heardLogged) return;
    heardLogged = true;
    addTranscript(call.id, 'user', text);
  }
  function say(text: string) {
    addTranscript(call.id, 'user', text);
    return t.say(text);
  }
  async function hear(pcm: Int16Array) {
    heardId = await t.hear(pcm);
    heardLogged = false;
    return heardId;
  }

  /** One agent turn: respond, run any tool calls through the platform, respond again, until it speaks without tools. */
  async function turn(): Promise<AgentTurn> {
    const audio: Int16Array[] = [];
    const steps: ToolStep[] = [];
    let transcript = '';
    let firstAudioMs: number | undefined;
    let ended = false;
    let elapsed = 0;
    let toolMs = 0;
    let decideMs: number | undefined;
    let corrected = false;
    const segments: { text: string; tools: ToolStep[] }[] = [];
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const t0 = Date.now();
      const r = await t.respond();
      if (firstAudioMs === undefined && r.firstAudioMs !== undefined)
        firstAudioMs = elapsed + r.firstAudioMs;
      elapsed += Date.now() - t0;
      if (decideMs === undefined && r.calls.length) decideMs = elapsed;
      if (r.audio.length) audio.push(r.audio);
      let correction: string | undefined;
      const seg = { text: r.transcript ?? '', tools: [] as ToolStep[] };
      segments.push(seg);
      if (r.transcript) {
        transcript += (transcript ? ' ' : '') + r.transcript;
        correction = addTranscript(call.id, 'agent', r.transcript).correction;
      }
      // Same speech check as live calls: a claim the platform didn't make gets corrected on air.
      if (!r.calls.length) {
        if (correction && !corrected) {
          corrected = true;
          await t.say(correction);
          continue;
        }
        break;
      }
      // The transcriber has had the model's whole thinking time; give it a little more before the policy runs.
      await logHeard(3000);
      const outs: { id: string; name: string; result: unknown }[] = [];
      let closing = false;
      for (const fc of r.calls) {
        let result: any;
        if (fc.name === 'end_call') {
          ended = true;
          result = { status: 'ended' };
        } else {
          const t1 = Date.now();
          try {
            result = await handleToolCall(call.id, fc.name, fc.args, fc.id);
          } catch (err) {
            result = {
              error: err instanceof Error ? err.message : String(err)
            };
          }
          elapsed += Date.now() - t1;
          toolMs += Date.now() - t1;
        }
        if (result?.then === 'hangup' || result?.hangup) {
          if (result.say) closing = true;
          else ended = true;
        }
        steps.push({ name: fc.name, args: fc.args, result });
        seg.tools.push({ name: fc.name, args: fc.args, result });
        outs.push({
          id: fc.id,
          name: fc.name,
          result: result ?? { error: 'no result' }
        });
      }
      t.toolOutputs(outs);
      if (ended) break;
      // A handoff is a state: the model gets one response for the closing line, then the AI leg is over
      // (the live clients hang up in code the same way).
      if (closing) {
        const last = await t.respond();
        segments.push({ text: last.transcript ?? '', tools: [] });
        if (last.audio.length) audio.push(last.audio);
        if (last.transcript) {
          transcript += (transcript ? ' ' : '') + last.transcript;
          addTranscript(call.id, 'agent', last.transcript);
        }
        ended = true;
        break;
      }
    }
    await logHeard(1500);
    return {
      audio: concat(audio),
      transcript,
      tools: steps,
      firstAudioMs,
      decideMs,
      toolMs,
      ended,
      segments
    };
  }

  /** The phone channel's greet(): the agent speaks first. */
  function greet() {
    if (t.provider === 'gemini-live')
      t.say('[The customer is connected. Greet them now as instructed.]');
    if (t.provider === 'elevenlabs') t.say('[call connected]');
    return turn();
  }

  return {
    call,
    bank,
    customer,
    /** The exact system instructions the agent got (for judges). */
    instructions,
    provider: t.provider,
    model: t.model,
    say,
    hear,
    heardText: t.heardText,
    close: () => {
      t.close();
      endCall(call.id);
    },
    turn,
    greet
  };
}
