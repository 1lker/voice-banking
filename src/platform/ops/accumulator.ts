import 'server-only';
import { recordRun } from '../audit/runs';
import { PERSONAS } from '../evals/persona/personas';
import { jobRuns, personaStore, startPersonaJob } from '../evals/persona/store';
import { isRealCall } from '../runtime/calls';
import { rt } from '../runtime/state';

/**
 * Real data instead of seeded data: in the background, a couple of simulated callers
 * (persona agents) phone the real agent stack every few minutes. Each finished conversation
 * is published as a `simulated: true` call (Postgres, KPIs, Recordings, labelled "simulated
 * caller") and the batch lands in the run history. Cores are isolated copies, so the demo
 * customers' cards and disputes are never touched.
 *
 * SIM_CALLS_EVERY_MIN (default 20 on the dev service, 0 = off), SIM_CALLS_PER_TICK (default 2).
 * The demo service shares the same Postgres, so it shows these calls without placing its own:
 * it defaults to off, and never fires a simulated call mid-demo.
 * Skips a tick while a person is on a live call or another persona job is running.
 */

const g = globalThis as unknown as { __vbAccumulator?: NodeJS.Timeout; __vbAccCursor?: number };

const everyMin = () =>
  Number(
    process.env.SIM_CALLS_EVERY_MIN ?? (process.env.K_SERVICE === 'voice-banking-demo' ? 0 : 20)
  );
const perTick = () => Math.max(1, Math.min(5, Number(process.env.SIM_CALLS_PER_TICK ?? 2)));

/** Rotate through the persona library so coverage spreads evenly over the day. */
function nextPersonas(n: number) {
  const start = g.__vbAccCursor ?? Math.floor(Math.random() * PERSONAS.length);
  const ids = Array.from({ length: n }, (_, i) => PERSONAS[(start + i) % PERSONAS.length].id);
  g.__vbAccCursor = (start + n) % PERSONAS.length;
  return ids;
}

export function accumulatorStatus() {
  return { everyMin: everyMin(), perTick: perTick(), running: !!g.__vbAccumulator };
}

/** One tick: returns the started job id, or why it skipped. */
export function accumulateOnce(): { jobId?: string; skipped?: string } {
  if (!process.env.OPENAI_API_KEY) return { skipped: 'no OPENAI_API_KEY' };
  if ([...rt().calls.values()].some((c) => !c.endedAt && isRealCall(c)))
    return { skipped: 'a person is on a live call' };
  if (personaStore().job?.status === 'running') return { skipped: 'a persona job is running' };
  const t0 = Date.now();
  const job = startPersonaJob({
    personaIds: nextPersonas(perTick()),
    record: true,
    concurrency: 1
  });
  const poll = setInterval(() => {
    if (job.status === 'running') {
      if (Date.now() - t0 > 30 * 60_000) clearInterval(poll);
      return;
    }
    clearInterval(poll);
    const runs = jobRuns(job.id);
    recordRun({
      kind: 'persona',
      trigger: 'scheduled',
      bankIds: [...new Set(runs.map((r) => r.bankId))],
      ms: Date.now() - t0,
      passed: runs.filter((r) => r.passed).length,
      total: runs.length,
      detail: runs.map((r) => ({
        id: r.id,
        personaId: r.personaId,
        title: r.title,
        bankId: r.bankId,
        lang: r.lang,
        passed: r.passed,
        callId: r.callId
      }))
    });
  }, 10_000);
  poll.unref?.();
  return { jobId: job.id };
}

export function startAccumulator() {
  const min = everyMin();
  if (!min || g.__vbAccumulator || process.env.VITEST) return;
  const tick = () => {
    try {
      const r = accumulateOnce();
      console.log('[accumulator]', r.jobId ? `started ${r.jobId}` : `skipped: ${r.skipped}`);
    } catch (e) {
      console.warn('[accumulator]', e instanceof Error ? e.message : e);
    }
  };
  g.__vbAccumulator = setInterval(tick, min * 60_000);
  g.__vbAccumulator.unref?.();
  // First batch a few minutes after start, once the heavy facts worker is done.
  setTimeout(tick, 4 * 60_000).unref?.();
}
