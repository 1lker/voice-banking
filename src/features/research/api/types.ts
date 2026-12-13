/**
 * Facts behind the Architecture and Methodology pages. Nothing on those pages is
 * typed by hand: live facts are computed from the running platform on request,
 * codebase facts are computed from the source tree at build time (every deploy).
 */

export type Decision = 'allow' | 'confirm' | 'deny' | 'escalate';

export interface Dist {
  n: number;
  p50: number;
  p95: number;
  max: number;
}

export interface BankFact {
  id: string;
  name: string;
  country: string;
  currency: string;
  languages: string[];
  adapter: string;
  persona: string;
  /** label: the default provider's model and voice as a caller hears it. */
  voice: { provider: string; model: string; voice: string; label: string };
  actions: string[];
  source: 'yaml' | 'studio';
  policy: {
    disputeAutoApproveMax: number;
    disputeMaxAgeDays: number;
    feeWaiversPerYear: number;
    flagsRequiringHuman: string[];
    triggerPhrases: number;
  };
  /** Measured from the exact tool schemas and instructions the voice model receives. */
  context: { tools: number; toolSchemaChars: number; instructionChars: number };
  turn: {
    type: string;
    eagerness: string;
    silenceMs: number;
    prefixPaddingMs: number;
    reasoningEffort: string;
    preambles: boolean;
    interrupt: boolean;
  };
}

export interface TraceStep {
  tool: string;
  decision: Decision | 'invalid';
  rules: { id: string; passed: boolean; detail: string }[];
  latencyMs: number | null;
}

export interface ScenarioRun {
  bankId: string;
  scenario: string;
  area: string;
  title: string;
  passed: boolean;
  ms: number;
  error?: string;
  steps: TraceStep[];
}

export interface ShadowIntent {
  key: string;
  label: string;
  calls: number;
  intentAccuracy: number;
  agreement: number;
  policyAgreement: number;
  suite: { passed: number; total: number };
  recommendation: 'live' | 'shadow';
  reason: string;
}

export interface ShadowFact {
  source: 'studio' | 'reviewed-pack';
  /** How many replayed cases are the bank's own test scenarios (the rest are shared past calls). */
  fromScenarios: number;
  bankId: string;
  bankName: string;
  ranAt: string;
  calls: number;
  agree: number;
  deviations: number;
  mismatches: number;
  suite: { passed: number; total: number };
  intents: ShadowIntent[];
  cases: {
    callId: string;
    language: string;
    humanIntent: string;
    agentIntent: string;
    humanDecision: string;
    agentDecision: string;
    agree: boolean;
    humanDeviation: boolean;
    explanation: string;
  }[];
  gaps: number;
  materials: { transcripts: number; procedures: number; files: number };
}

export interface LiveFacts {
  generatedAt: string;
  activeBankId: string;
  banks: BankFact[];
  actions: { key: string; tool: string; intent: string; description: string }[];
  suite: { ranAt: string; ms: number; scenarios: number; runs: ScenarioRun[] };
  /** In-process micro-benchmark of the server tool path (validate → prepare → policy → execute) on the simulated core. */
  toolPath: { read: Dist };
  shadow: ShadowFact | null;
  /** Voice eval layers (TTS→STT round trip, voice-to-voice), from the voice eval store on this server. */
  voice: {
    roundtrip: { passed: number; total: number; lastRunAt: string | null };
    v2v: { passed: number; total: number; lastRunAt: string | null; pinned: number };
    /** Agent turns in voice-to-voice runs: caller audio committed → agent first audio (server-side, no VAD wait). */
    firstAudio: Dist | null;
    toolMs: Dist | null;
  };
  /** Text conversation eval (real realtime model, scripted customer turns), run once after each server start. */
  textEval: {
    passed: number;
    total: number;
    ranAt: string;
    model: string;
  } | null;
  /** True while that run is in progress. */
  textEvalRunning: boolean;
  /** Blind A/B votes from the Voice lab on this server. */
  voiceLab: {
    total: number;
    candidates: { id: string; label: string; wins: number; losses: number }[];
  };
  /** Guard chain cost, measured in-process: each text guard on a sample utterance, and the full tool path with every guard on vs off. */
  guardBench: { text: Record<string, Dist>; toolPathOff: Dist; toolPathAllOn: Dist } | null;
  /** Intent catalog per bank: size, how it collapses onto capabilities, and held-out routing accuracy of the live router. */
  catalogs: {
    bankId: string;
    intents: number;
    domains: number;
    byCapability: Record<string, number>;
    byStatus: Record<string, number>;
    routing: { n: number; top1: number; top3: number; avgQueryMs: number };
  }[];
  gate: { minCalls: number; minPolicyAgreement: number; minIntentAccuracy: number };
  pipeline: {
    compiled: boolean;
    engine: string | null;
    deployed: boolean;
    rollout: Record<string, string>;
  };
  /** Calls that happened (memory + Postgres; eval scratch calls excluded). Nothing is seeded. */
  traffic: {
    calls: number;
    /** Of `calls`: placed by a simulated caller (persona agent) on the live stack. */
    simulatedCalls: number;
    toolCalls: number;
    decisions: Record<Decision, number>;
    toolLatency: Dist | null;
  };
}

export interface EvalSnapshot {
  tier: string;
  ranAt: string;
  model?: string;
  passed: number;
  total: number;
  scenarios: {
    id: string;
    bank: string;
    passed: boolean;
    reason?: string;
    latencyMs?: { endOfSpeechToFirstAudio?: number; toolRoundTrip?: number; total?: number };
  }[];
}

export interface CodeArea {
  id: string;
  label: string;
  kind: 'shared' | 'per-bank' | 'config' | 'ui' | 'test';
  files: number;
  lines: number;
}

export interface CodebaseFacts {
  builtAt: string;
  commit: string | null;
  areas: CodeArea[];
  bankFiles: { file: string; lines: number }[];
  tests: { files: number; cases: number };
  snapshots: EvalSnapshot[];
  env: string[];
}
