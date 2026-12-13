import type { Decision } from './types';

/** What a deployment is made of, as the flywheel counts it. */
export type FlyCategory = 'intents' | 'policies' | 'scenarios' | 'evals' | 'adapter';
/**
 * core   = shipped with the platform, identical for every bank;
 * market = came through the shared market pack (an earlier bank in the same country);
 * bank   = identical to something already proven at an earlier bank, any market;
 * new    = produced or reviewed for this bank.
 */
export type FlyOrigin = 'core' | 'market' | 'bank' | 'new';

export const FLY_CATEGORIES: FlyCategory[] = [
  'intents',
  'policies',
  'scenarios',
  'evals',
  'adapter'
];
export const FLY_ORIGINS: FlyOrigin[] = ['core', 'market', 'bank', 'new'];

/** One item of a deployment with where it came from. */
export interface TraceItem {
  category: FlyCategory;
  key: string;
  label: string;
  origin: FlyOrigin;
  value?: string;
  from?: {
    /** Human-readable source: a platform layer, a bank, or a document of this bank. */
    source: string;
    bankId?: string;
    deploymentId?: string;
    reviewer?: string;
    at?: string;
    /** File or field the value was read from. */
    ref?: string;
  };
}

/** A scenario template a bank's test team approved: the unit the market pack is made of. */
export interface ApprovedTemplate {
  key: string;
  intent: string;
  rule?: string;
  expected: Decision;
  says: string;
  reviewer?: string;
  at?: string;
}

export interface PackTemplate extends ApprovedTemplate {
  bankId: string;
  bankName: string;
  deploymentId: string;
}

/** One Studio deployment as measured. Written at deploy and kept in the ledger. */
export interface DeploymentRecord {
  id: string;
  bankId: string;
  bankName: string;
  market: string;
  status: 'draft' | 'live';
  startedAt: string | null;
  deployedAt: string | null;
  updatedAt: string;
  engine: string | null;
  version?: string;
  time: { sourcesToLiveMs: number | null; machineMs: number };
  human: {
    /** Operator steps logged before go-live (compile, evaluate, deploy). */
    operatorDecisions: number;
    /** Generated scenarios this bank's test team had to review themselves. */
    scenariosToReview: number;
    scenariosReviewed: number;
    /** Generated scenarios that arrived approved by an earlier test team in the market. */
    scenariosInherited: number;
    /** The bank's own test cases, handed over with the sources. */
    scenariosFromBank: number;
    signoffs: number;
    /** Policy values with no precedent in the market: each needs its citation checked. */
    policyValuesToVerify: number;
    policyValuesWithPrecedent: number;
    reviewers: string[];
  };
  counts: Record<FlyCategory, Record<FlyOrigin, number>>;
  /** Every item except the platform's own catalog intents (those are only counted). */
  items: TraceItem[];
  /** Approved here for the first time: this deployment's contribution to the market pack. */
  templates: ApprovedTemplate[];
  policyValues: Record<string, string>;
  adapterRules: Record<string, string>;
  evals: { passed: number; total: number } | null;
}

export type DeploymentSummary = Omit<
  DeploymentRecord,
  'items' | 'policyValues' | 'adapterRules' | 'templates'
> & {
  /** Order in which banks first went live through the Studio (1 = first bank). */
  n: number;
  contributed: number;
  /** Templates in this bank's market pack once this deployment was in. */
  packSizeAfter: number;
  /** Earlier runs of the same bank kept in the ledger. */
  earlierRuns: number;
};

export interface FlywheelView {
  /** The bank in the Studio now, computed from its live state (draft until deployed). */
  current: DeploymentRecord | null;
  currentN: number | null;
  /** One row per bank, in go-live order; the current bank's row is its live state. */
  deployments: DeploymentSummary[];
  /** Shared pack of the current bank's market (or every market when nothing is compiled). */
  marketPack: { market: string | null; templates: PackTemplate[] };
  persisted: boolean;
}

/** Scenarios + sign-offs + operator steps: every point where a person had to decide. */
export function humanTotal(h: DeploymentRecord['human']) {
  return h.operatorDecisions + h.scenariosToReview + h.signoffs;
}
