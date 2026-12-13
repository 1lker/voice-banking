import type { RouteDecision, StageName } from '../cascade';
import { matchesExpect, OOD_SET, type OodCase, type OodCategory } from './ood-set';

/**
 * Scores a router on the out-of-distribution set. The headline number is
 * "right decision": the expected intent for an in-scope utterance, an abstain
 * for one the catalog cannot serve. A wrong route (confidently acting on the
 * wrong intent) is the costly error and is reported on its own.
 */

export type Outcome = 'correct' | 'correct_abstain' | 'wrong_route' | 'missed';

export interface EvalRow {
  say: string;
  cat: OodCategory;
  split: 'dev' | 'test';
  expect: string[];
  outcome: Outcome;
  got: string | null;
  decidedBy: StageName;
  confidence: number;
  ms: number;
  stageMs: Partial<Record<StageName, number>>;
  reason: string;
}

export interface Bucket {
  n: number;
  /** Right decision: expected intent, or abstain when nothing fits. */
  correct: number;
  wrongRoute: number;
  /** In scope, but the router abstained (the agent handles it without a routed intent). */
  missed: number;
}

export interface EvalReport {
  generatedAt: string;
  mode: string;
  models: { embed: string | null; judge: string | null };
  split: 'test' | 'dev' | 'all';
  n: number;
  overall: Bucket;
  inScope: Bucket;
  outOfScope: Bucket;
  byCategory: Record<string, Bucket>;
  /** Share of utterances each stage decided, how often it was right, and its own latency. */
  byStage: Record<string, { decided: number; correct: number; p50Ms: number; p95Ms: number }>;
  latency: { p50Ms: number; p95Ms: number; meanMs: number };
  rows: EvalRow[];
  /** The router this cascade replaced, scored on the same utterances (it had no abstain). */
  baseline?: { label: string; overall: Bucket; inScope: Bucket; outOfScope: Bucket; p50Ms: number };
}

export function outcomeOf(c: OodCase, d: Pick<RouteDecision, 'decision' | 'intentId'>): Outcome {
  const routed = d.decision === 'route' ? d.intentId : undefined;
  if (!c.expect.length) return routed ? 'wrong_route' : 'correct_abstain';
  if (!routed) return 'missed';
  return matchesExpect(routed, c.expect) ? 'correct' : 'wrong_route';
}

const pct = (xs: number[], p: number) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return +s[Math.min(s.length - 1, Math.floor(s.length * p))].toFixed(3);
};
const bucket = (rows: EvalRow[]): Bucket => ({
  n: rows.length,
  correct: rows.filter((r) => r.outcome === 'correct' || r.outcome === 'correct_abstain').length,
  wrongRoute: rows.filter((r) => r.outcome === 'wrong_route').length,
  missed: rows.filter((r) => r.outcome === 'missed').length
});

export function summarize(
  rows: EvalRow[],
  meta: Pick<EvalReport, 'mode' | 'models' | 'split'>
): EvalReport {
  const byCategory: Record<string, Bucket> = {};
  for (const cat of new Set(rows.map((r) => r.cat)))
    byCategory[cat] = bucket(rows.filter((r) => r.cat === cat));
  const byStage: EvalReport['byStage'] = {};
  for (const st of ['gate', 'lexical', 'semantic', 'llm'] as StageName[]) {
    const mine = rows.filter((r) => r.decidedBy === st);
    const ran = rows.map((r) => r.stageMs[st]).filter((x): x is number => x !== undefined);
    byStage[st] = {
      decided: mine.length,
      correct: bucket(mine).correct,
      p50Ms: pct(ran, 0.5),
      p95Ms: pct(ran, 0.95)
    };
  }
  const ms = rows.map((r) => r.ms);
  return {
    generatedAt: new Date().toISOString(),
    ...meta,
    n: rows.length,
    overall: bucket(rows),
    inScope: bucket(rows.filter((r) => r.expect.length)),
    outOfScope: bucket(rows.filter((r) => !r.expect.length)),
    byCategory,
    byStage,
    latency: {
      p50Ms: pct(ms, 0.5),
      p95Ms: pct(ms, 0.95),
      meanMs: +(ms.reduce((a, b) => a + b, 0) / (ms.length || 1)).toFixed(3)
    },
    rows
  };
}

export async function runOodEval(
  route: (text: string) => Promise<RouteDecision> | RouteDecision,
  opts: { split?: 'test' | 'dev' | 'all'; concurrency?: number } = {}
): Promise<EvalRow[]> {
  const split = opts.split ?? 'test';
  const cases = OOD_SET.filter((c) => split === 'all' || c.split === split);
  const rows: EvalRow[] = new Array(cases.length);
  let next = 0;
  const worker = async () => {
    while (next < cases.length) {
      const i = next++;
      const c = cases[i];
      const d = await route(c.say);
      const stageMs: EvalRow['stageMs'] = {};
      for (const s of d.stages)
        if (s.verdict !== 'skipped' && (s.stage !== 'gate' || d.decidedBy === 'gate'))
          stageMs[s.stage] = s.ms;
      rows[i] = {
        say: c.say,
        cat: c.cat,
        split: c.split,
        expect: c.expect,
        outcome: outcomeOf(c, d),
        got: d.decision === 'route' ? (d.intentId ?? null) : null,
        decidedBy: d.decidedBy,
        confidence: d.confidence,
        ms: d.ms,
        stageMs,
        reason: d.reason
      };
    }
  };
  await Promise.all(Array.from({ length: opts.concurrency ?? 1 }, worker));
  return rows;
}
