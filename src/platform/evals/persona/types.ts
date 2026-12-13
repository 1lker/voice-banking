import type { Finding, PTurn, Severity } from './checks';
import type { PersonaCategory } from './personas';

export interface PersonaJudge {
  taskHandled: boolean;
  wordsMatchTools: number;
  grounding: number;
  consistency: number;
  policy: number;
  tone: number;
  issues: {
    severity: Severity;
    category: string;
    turn?: number;
    quote?: string;
    why: string;
  }[];
  summary: string;
}

export interface PersonaRun {
  id: string;
  personaId: string;
  title: string;
  category: PersonaCategory;
  lang: 'tr' | 'en';
  /** Phone-line level the caller's words went through (clean = no ASR noise). */
  line?: 'clean' | 'light' | 'noisy' | 'bad';
  bankId: string;
  customerIndex: number;
  /** Which repetition of this persona in its job (same persona runs vary). */
  repeat: number;
  provider?: string;
  model?: string;
  /** 'voice': spoken caller (TTS persona voice, noise, phone line) against the agent's audio stack. */
  channel?: 'text' | 'voice';
  voice?: {
    profile: string;
    noise: string;
    snrDb: number;
    latency?: { p50: number; p95: number };
    hasRecording?: boolean;
  };
  startedAt: string;
  ms: number;
  turns: PTurn[];
  findings: Finding[];
  judge?: PersonaJudge;
  judgeError?: string;
  passed: boolean;
  endedBy: 'agent' | 'caller' | 'max_turns' | 'error';
  error?: string;
  jobId?: string;
  /** Set when the run was recorded as a simulated-caller call. */
  callId?: string;
}

export interface PersonaJob {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  provider: string;
  personaIds: string[];
  repeats: number;
  record?: boolean;
  channel?: 'text' | 'voice';
  /** Started by a person (API/UI), not a background tick: resumes ahead of background batches. */
  manual?: boolean;
  done: number;
  total: number;
  startedAt: string;
  finishedAt?: string;
  current?: string[];
  error?: string;
}

/** One failure pattern across runs, ranked by severity x frequency. */
export interface RankedFailure {
  id: string;
  label: string;
  severity: Severity;
  source: 'check' | 'judge';
  score: number;
  runs: number;
  personas: string[];
  examples: {
    runId: string;
    personaId: string;
    quote?: string;
    detail?: string;
  }[];
}

export interface PersonaReport {
  jobId?: string;
  total: number;
  passed: number;
  errors: number;
  byCategory: Record<string, { total: number; passed: number }>;
  byProvider: Record<string, { total: number; passed: number }>;
  judgeAvg?: {
    wordsMatchTools: number;
    grounding: number;
    consistency: number;
    policy: number;
    tone: number;
  };
  ranked: RankedFailure[];
}
