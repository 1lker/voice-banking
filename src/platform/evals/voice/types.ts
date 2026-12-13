import type { EntityCheck } from './numbers';
import type { NoiseKind } from './audio';

/**
 * The eval pyramid, cheap to expensive. Every layer reports per intent, and the
 * Studio go-live gate reads all of them.
 *   L1 text       deterministic suite + text conversation evals, at catalog scale
 *   L2 roundtrip  critical entities through speech (agent says it -> ear hears it; caller says it -> agent hears it)
 *   L3 v2v        simulated caller agent <-> our agent over realtime audio, sampled, judged
 */
export type VoiceLayer = 'roundtrip' | 'v2v';
export type EvalIntent =
  | 'card_freeze'
  | 'dispute_charge'
  | 'balance_spending'
  | 'transfer_status'
  | 'fee_explain'
  | 'human_handoff'
  | 'card_debt'
  | 'card_limit'
  | 'password_reset';

export interface RoundTripCase {
  id: string;
  bankId: string;
  intent: EvalIntent;
  lang: 'tr' | 'en';
  /** agent_says: our agent verbalises a tool result; caller_says: a caller utterance reaches the agent's transcriber. */
  direction: 'agent_says' | 'caller_says';
  /** Agent voice stack (agent_says only); absent on older runs = openai-realtime. */
  provider?: string;
  condition: string;
  /** What should have been conveyed (tool readback/result, or the caller's script). */
  source: string;
  /** What was spoken (agent's own transcript, or the caller script). */
  spoken: string;
  /** What the listener transcribed. */
  heard: string;
  checks: EntityCheck[];
  passed: boolean;
  /** No critical entity in this run to check (e.g. the agent asked a question instead). */
  inconclusive?: boolean;
  ms: number;
  ranAt?: string;
  error?: string;
}

export interface CallerPersona {
  name: string;
  /** Realtime voice for the simulated caller (different from the agent's). */
  voice: string;
  /** How they speak: accent, pace, mood. Goes into the caller model's instructions. */
  speech: string;
  noise: NoiseKind;
  snrDb: number;
  phoneLine: boolean;
}

export interface V2VTurn {
  speaker: 'agent' | 'caller';
  /** The speaker's own transcript of what it said. */
  text: string;
  /** What the other side's transcriber heard (caller turns: the agent's ear). */
  heard?: string;
  atMs: number;
  durationMs: number;
  /** Agent turns: ms from the end of the caller's audio to the agent's first audio. */
  latencyMs?: number;
  toolMs?: number;
  /** End of caller speech -> the model's first tool call, ms. */
  decideMs?: number;
  /** Wall-clock time to produce the whole agent turn (incl. streaming), ms. */
  wallMs?: number;
  tools?: { name: string; status: string }[];
}

export interface HardCheck {
  id: string;
  label: string;
  passed: boolean;
  detail?: string;
}

export interface JudgeVerdict {
  taskSuccess: boolean;
  policyCompliance: number;
  naturalness: number;
  understanding: number;
  issues: string[];
  summary: string;
}

export interface V2VRun {
  id: string;
  scenarioId: string;
  title: string;
  bankId: string;
  intent: EvalIntent;
  lang: 'tr' | 'en';
  persona: CallerPersona;
  /** The agent's voice stack for this run; absent on older runs = openai-realtime. */
  provider?: string;
  model?: string;
  startedAt: string;
  ms: number;
  audioMs: number;
  turns: V2VTurn[];
  tools: { name: string; args: unknown; status: string }[];
  hard: HardCheck[];
  judge?: JudgeVerdict;
  judgeError?: string;
  latency: { p50?: number; p95?: number };
  /** Median platform tool-call time (handleToolCall), ms. */
  toolMsP50?: number;
  passed: boolean;
  endedBy: 'agent' | 'caller' | 'max_turns' | 'error';
  hasRecording: boolean;
  /** Kept from a recorded run (fixture) rather than produced by this process. */
  pinned?: boolean;
  error?: string;
}

export interface VoiceIntentSummary {
  /** Gating: what the agent says, and caller utterances on a clean line. */
  roundtrip?: { passed: number; total: number; failures: string[] };
  /** Informational: caller utterances with accent + noise + 8 kHz line (robustness, not a gate). */
  robustness?: { passed: number; total: number; failures: string[] };
  v2v?: { passed: number; total: number; runIds: string[] };
}

export interface VoiceJob {
  id: string;
  layer: VoiceLayer;
  /** 'bank' = each bank's configured voice.provider. */
  provider: string;
  bankIds: string[];
  status: 'running' | 'done' | 'error';
  done: number;
  total: number;
  startedAt: string;
  finishedAt?: string;
  current?: string;
  error?: string;
}

export interface VoiceEvalState {
  available: boolean;
  job: VoiceJob | null;
  roundtrip: RoundTripCase[];
  v2v: V2VRun[];
  /** bankId -> configured voice provider (the stack the gate counts). */
  providers: Record<string, string>;
  /** bankId -> display name. */
  bankNames?: Record<string, string>;
  /** bankId -> intent -> summary */
  byIntent: Record<string, Partial<Record<EvalIntent, VoiceIntentSummary>>>;
}
