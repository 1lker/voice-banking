import type { BankConfig } from '../config/schema';
import type { AdapterMapping } from '../adapters/mapped-core/mapping';
import type { IntentCatalog } from '../catalog/schema';

/** Canonical intents the platform can serve; each maps 1:1 to a platform action. */
export const INTENT_KEYS = [
  'card_freeze',
  'dispute_charge',
  'balance_spending',
  'transfer_status',
  'fee_explain',
  'human_handoff'
] as const;
export type IntentKey = (typeof INTENT_KEYS)[number];

export type Decision = 'allow' | 'confirm' | 'deny' | 'escalate' | 'info';

/** One historical human-agent call, as handed over by the bank. */
export interface Transcript {
  file: string;
  callId: string;
  date: string;
  language: 'tr' | 'en';
  customerId: string;
  /** True when the bank's QA disposition headers are present (needed for shadow replay). */
  labelled: boolean;
  outcome: {
    intent: IntentKey | 'out_of_scope';
    decision: Decision;
    amount?: number;
    ageDays?: number;
    feeCode?: string;
    /** Waivers already granted this year (bank scenarios state it; calls derive it from history). */
    priorWaivers?: number;
    note: string;
  };
  turns: { role: 'agent' | 'customer'; text: string }[];
  /** 'call' = historical recording; 'bank_scenario' = labelled synthetic call from the bank's test team. */
  source?: 'call' | 'bank_scenario';
  /** IVR path and failure reason that came with the call. */
  ivr?: IvrContext;
}

/** One CRM call-reason (disposition) code with its monthly volume. */
export interface Disposition {
  code: string;
  label: { tr: string; en: string };
  monthlyVolume: number;
  avgHandleSec: number;
  ivrPath: string;
}

/** Where every source type sits relative to the bank's perimeter. */
export interface SourceInventoryItem {
  kind: MaterialFile['kind'];
  label: string;
  files: number;
  items: number;
  /** Raw data stays inside the bank: only the compiled pack and aggregates leave. */
  leaves: false;
  note?: string;
}

export interface MaterialFile {
  path: string;
  kind:
    | 'transcript'
    | 'procedure'
    | 'api_spec'
    | 'sandbox'
    | 'readme'
    | 'dispositions'
    | 'ivr'
    | 'kb'
    | 'scenarios';
  bytes: number;
  preview: string;
}

export interface Materials {
  id: string;
  bankName: string;
  files: MaterialFile[];
  transcripts: Transcript[];
  procedures: { name: string; text: string }[];
  apiSpec: string;
  sandbox: Record<string, unknown>;
  sandboxPath: string;
  /** Uploaded from the UI rather than the shipped demo bundle. */
  uploaded?: boolean;
  /** CRM call-reason codes with volumes (optional source). */
  dispositions: Disposition[];
  /** Knowledge base / FAQ documents (optional source). */
  kb: { name: string; text: string }[];
  /** IVR menu tree, raw text (optional source). */
  ivr?: string;
  /** What the materials say is not published / not provided: the "ask the bank" list. */
  askBank: string[];
  /** Logo served from /public, when the bundle ships one. */
  logo?: string;
}

/** Where a compiled value came from, so an FDE can audit every number. */
export interface Citation {
  field: string;
  value: string;
  source: string;
  quote: string;
}

export interface IntentSpec {
  key: IntentKey;
  label: { tr: string; en: string };
  /** Customer phrasings mined from the transcripts. */
  examples: string[];
  /** Lower-case keywords used by the shadow-mode intent router. */
  keywords: string[];
  sourceCalls: string[];
  procedure?: string;
}

export interface IntentGap {
  key: string;
  label: { tr: string; en: string };
  calls: string[];
  handling: string;
}

/** Size of the bank's intent catalog after compiling (seed taxonomy + compiled layer). */
export interface CatalogStats {
  total: number;
  compiled: number;
  seed: number;
  domains: {
    id: string;
    label: { tr?: string; en?: string };
    total: number;
    compiled: number;
    byCapability: Record<string, number>;
  }[];
  byCapability: Record<string, number>;
  faqAnswers: number;
  evalCases: number;
}

export interface StudioExtras {
  /** Bank-specific catalog layer (overrides seed intents by id). */
  catalog?: IntentCatalog;
  catalogStats?: CatalogStats;
  intents: IntentSpec[];
  gaps: IntentGap[];
  citations: Citation[];
  adapterMapping: AdapterMapping;
  /** Share of call volume the compiled capabilities can serve (from CRM dispositions). */
  coverage?: Coverage;
  /**
   * Platform servicing capabilities beyond the mined intents (password reset, card debt, …)
   * the bank's call reasons evidence. Enabled in the pack; start in shadow until the bank's
   * test team has scenarios for them.
   */
  platform?: { capability: string; monthlyVolume: number }[];
  /** Open questions for the bank (unpublished limits, missing evidence). */
  askBank?: string[];
  sources?: SourceInventoryItem[];
}

export interface Coverage {
  totalMonthly: number;
  automatableMonthly: number;
  pct: number;
  reasons: {
    code: string;
    label: { tr: string; en: string };
    monthlyVolume: number;
    intentId: string | null;
    capability: string | null;
    automatable: boolean;
  }[];
}

export interface BankPack {
  config: BankConfig;
  studio: StudioExtras;
  yaml: string;
}

export type CompileStepStatus = 'running' | 'done' | 'fallback' | 'error';

export interface CompileStep {
  id: 'parse' | 'intents' | 'policy' | 'adapter' | 'validate' | 'catalog';
  title: string;
  status: CompileStepStatus;
  detail?: string;
  /** 'llm' when a model produced it, 'cached' when the reviewed cached compile was used. */
  engine?: 'llm' | 'cached' | 'code';
  ms?: number;
}

/** NDJSON lines streamed by POST /api/studio/compile. */
export type CompileEvent =
  | { type: 'step'; step: CompileStep }
  | { type: 'done'; pack: BankPack; engine: string; ms: number }
  | { type: 'error'; message: string };

export interface ShadowCase {
  callId: string;
  language: 'tr' | 'en';
  customerUtterance: string;
  humanIntent: string;
  agentIntent: string;
  humanDecision: Decision;
  agentDecision: Decision;
  agree: boolean;
  /** When they disagree and the agent followed the written procedure. */
  humanDeviation: boolean;
  explanation: string;
  source?: 'call' | 'bank_scenario';
  ivr?: IvrContext;
}

export interface IntentReport {
  key: IntentKey;
  label: { tr: string; en: string };
  suite: {
    passed: number;
    total: number;
    failures: { id: string; error?: string }[];
  };
  shadow: {
    calls: number;
    intentAccuracy: number;
    agreement: number;
    /** Agreement once documented human deviations from procedure are excluded. */
    policyAgreement: number;
  };
  /** Voice layers of the gate (round-trip + voice-to-voice); missing evidence never blocks. */
  voice?: {
    roundtrip?: { passed: number; total: number; failures: string[] };
    robustness?: { passed: number; total: number; failures: string[] };
    v2v?: { passed: number; total: number; runIds: string[] };
    ok: boolean;
    note: string;
  };
  recommendation: 'live' | 'shadow';
  reason: string;
}

export interface EvalReport {
  ranAt: string;
  ms: number;
  suite: { passed: number; total: number };
  intents: IntentReport[];
  shadowCases: ShadowCase[];
  gaps: IntentGap[];
  /** Routing over the full catalog (seed + compiled), measured on held-out examples. */
  catalog?: {
    intents: number;
    top1: number;
    top3: number;
    avgQueryMs: number;
    compiledEvals: {
      passed: number;
      total: number;
      failures: { say: string; expect: string; got: string }[];
    };
  };
}

export type RolloutMode = 'off' | 'shadow' | 'live';

/** One step of a Studio deployment, logged server-side for the deployment receipt. */
export interface StudioEvent {
  type: 'compile_started' | 'compiled' | 'evaluate_started' | 'evaluated' | 'deployed' | 'rollout';
  at: number;
  data?: Record<string, string>;
}

/** Measured facts about the deployment that is live now. Every number is computed. */
export interface DeploymentReceipt {
  /** Wall clock from the first compile on these sources to the deploy that is live. */
  sourcesToLiveMs: number | null;
  /** Time spent by the machine (compile + evals); the rest is people reading and clicking. */
  machineMs: number;
  /** First customer-facing intent switched to live after deploy, if any. */
  firstIntentLiveMs: number | null;
  decisions: { label: string; atMs: number; afterLive: boolean }[];
  inheritance: {
    total: number;
    core: number;
    taxonomy: number;
    bank: number;
    citedPolicyValues: number;
  };
  evals: {
    suite: { passed: number; total: number };
    shadow: { agree: number; total: number; humanDeviations: number };
    catalog: { passed: number; total: number; top1: number } | null;
    recommendedLive: number;
    capabilities: number;
  } | null;
  capabilities: Record<RolloutMode, number>;
  catalogIntents: Record<RolloutMode, number>;
}

export interface StudioState {
  materials: Omit<Materials, 'transcripts' | 'procedures' | 'apiSpec' | 'sandbox'> & {
    transcripts: number;
    procedures: number;
  };
  llmAvailable: boolean;
  pack: BankPack | null;
  compileEngine: string | null;
  report: EvalReport | null;
  deployed: boolean;
  rollout: Record<string, RolloutMode>;
  callLink: string | null;
  receipt: DeploymentReceipt | null;
  signoffs: Record<string, Signoff>;
  scenarios: Scenario[];
  samples: { id: string; name: string; logo?: string; note: string }[];
}

/** The bank test team's review of one intent; going live needs an approval. */
export interface Signoff {
  intent: string;
  reviewer: string;
  status: 'approved' | 'changes_requested';
  comment: string;
  at: string;
}

/** What the IVR knew when it handed the call to the agent tier. */
export interface IvrContext {
  /** Keys pressed, e.g. "1>2>1". */
  path: string;
  /** Menu prompts along the path. */
  labels: string[];
  reasonCode: string;
  /** Why self-service could not finish the call. */
  failure: string;
}

export type ScenarioReview = 'pending' | 'approved' | 'edited' | 'rejected';

/**
 * One test scenario in the bank co-evaluation loop: generated from the sources
 * or provided by the bank's test team, reviewed by the bank, then run.
 */
export interface Scenario {
  id: string;
  origin: 'bank' | 'generated';
  intent: IntentKey | 'out_of_scope';
  customerId: string;
  customerName?: string;
  language: 'tr' | 'en';
  says: string;
  amount?: number;
  ageDays?: number;
  feeCode?: string;
  priorWaivers?: number;
  expected: Decision;
  /** The compiled rule the expectation tests, when there is one. */
  rule?: string;
  /** Generator rationale or the bank's note. */
  why: string;
  /** Where it came from: CRM codes, policy fields, documents. */
  sources: string[];
  ivr?: IvrContext;
  review: { status: ScenarioReview; reviewer?: string; comment?: string; at?: string };
  /** Stable key of the generator template (same across banks), for the shared market pack. */
  template?: string;
  /** Set when a test team at an earlier bank in the same market already approved this template. */
  inherited?: ScenarioPrecedent;
}

/** Where an inherited scenario approval came from: bank, deployment, reviewer and time. */
export interface ScenarioPrecedent {
  bankId: string;
  bankName: string;
  deploymentId: string;
  reviewer?: string;
  at?: string;
}
