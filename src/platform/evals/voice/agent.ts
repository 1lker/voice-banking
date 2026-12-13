import 'server-only';
import { addTranscript, startCall } from '../../runtime/calls';
import { handleToolCall } from '../../runtime/orchestrator';
import { getBank, rt, setActiveBank } from '../../runtime/state';
import { adapterFactory, studio } from '../../studio/store';
import { buildRealtimeSession } from '../../voice/tuning';
import { concat } from './audio';
import { RealtimeSession } from './realtime';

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
  ended: boolean;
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

export async function openAgent(bankId: string, customerIndex: number, lang: 'tr' | 'en') {
  ensureBank(bankId);
  setActiveBank(bankId);
  const bank = getBank(bankId);
  const customer = bank.demoCustomers[customerIndex] ?? bank.demoCustomers[0];
  const { call, instructions, tools } = await startCall({
    customerId: customer.id,
    lang,
    channel: 'phone',
    mode: 'hands-free'
  });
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
  s.configureSession(session);

  /** One agent turn: respond, run any tool calls through the platform, respond again, until it speaks without tools. */
  async function turn(): Promise<AgentTurn> {
    const audio: Int16Array[] = [];
    const tools: ToolStep[] = [];
    let transcript = '';
    let firstAudioMs: number | undefined;
    let ended = false;
    let elapsed = 0;
    let toolMs = 0;
    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const t0 = Date.now();
      const r = await s.respond();
      if (firstAudioMs === undefined && r.firstAudioMs !== undefined)
        firstAudioMs = elapsed + r.firstAudioMs;
      elapsed += Date.now() - t0;
      if (r.audio.length) audio.push(r.audio);
      if (r.transcript) {
        transcript += (transcript ? ' ' : '') + r.transcript;
        addTranscript(call.id, 'agent', r.transcript);
      }
      if (!r.calls.length) break;
      for (const fc of r.calls) {
        let args: unknown = {};
        try {
          args = JSON.parse(fc.arguments || '{}');
        } catch {
          args = {};
        }
        let result: any;
        if (fc.name === 'end_call') {
          ended = true;
          result = { status: 'ended' };
        } else {
          const t1 = Date.now();
          try {
            result = await handleToolCall(call.id, fc.name, args, fc.call_id);
          } catch (err) {
            result = { error: err instanceof Error ? err.message : String(err) };
          }
          elapsed += Date.now() - t1;
          toolMs += Date.now() - t1;
        }
        tools.push({ name: fc.name, args, result });
        s.addToolOutput(fc.call_id, result ?? { error: 'no result' });
      }
      if (ended) break;
    }
    return { audio: concat(audio), transcript, tools, firstAudioMs, toolMs, ended };
  }

  return { call, bank, customer, session: s, turn };
}
