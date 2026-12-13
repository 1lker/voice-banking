import 'server-only';
import { voiceEvalsAvailable } from '../evals/voice/openai';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { recordRun } from '../audit/runs';
import { PERSONAS } from '../evals/persona/personas';
import { sampleRoutine } from '../evals/persona/routine';
import {
  jobRuns,
  personaStore,
  priorityQueued,
  setPersonaPause,
  startPersonaJob
} from '../evals/persona/store';
import { isRealCall } from '../runtime/calls';
import { rt } from '../runtime/state';

/**
 * Real data instead of seeded data: in the background, a couple of simulated callers
 * (persona agents) phone the real agent stack every few minutes. Each finished conversation
 * is published as a `simulated: true` call (Postgres, KPIs, Recordings, labelled "simulated
 * caller") and the batch lands in the run history. Cores are isolated copies, so the demo
 * customers' cards and disputes are never touched.
 *
 * Mix: SIM_STRESS_SHARE (default 0.2) of callers are adversarial stress personas; the rest are
 * routine callers weighted by a bank's real call-reason volumes. Calls carry simSlice mix|stress.
 * Volume: every SIM_CALLS_EVERY_MIN (default 2 on the dev service, 0 = off) a new batch of
 * SIM_CALLS_PER_TICK personas (default 6) starts if the last one is done, at
 * SIM_CALLS_CONCURRENCY (default 3) conversations at a time: about 100 calls an hour.
 * Throttled: before each new conversation a batch waits while a person is on a live call or the
 * event loop lags (p99 > 200 ms), so page loads and live calls always come first.
 * The demo service shares the same Postgres, so it shows these calls without placing its own:
 * it defaults to off, and never fires a simulated call mid-demo.
 * Skips a tick while a person is on a live call or another persona job is running.
 */

const g = globalThis as unknown as { __vbAccumulator?: NodeJS.Timeout; __vbAccCursor?: number };

const everyMin = () =>
  Number(
    process.env.SIM_CALLS_EVERY_MIN ?? (process.env.K_SERVICE === 'voice-banking-demo' ? 0 : 2)
  );
const perTick = () => Math.max(1, Math.min(20, Number(process.env.SIM_CALLS_PER_TICK ?? 6)));
const concurrency = () => Math.max(1, Math.min(6, Number(process.env.SIM_CALLS_CONCURRENCY ?? 3)));

/** Event-loop delay (p99 over the last 10 s), so background work backs off when the server is busy. */
const lag = (() => {
  let h: ReturnType<typeof monitorEventLoopDelay> | null = null;
  let last = 0;
  setInterval(() => {
    if (!h) {
      h = monitorEventLoopDelay({ resolution: 20 });
      h.enable();
      return;
    }
    last = h.percentile(99) / 1e6;
    h.reset();
  }, 10_000).unref?.();
  return () => last;
})();
const MAX_LAG_MS = 200;

const humanOnCall = () => [...rt().calls.values()].some((c) => !c.endedAt && isRealCall(c));

/**
 * Quiet window in Istanbul time (SIM_QUIET, default "19:30-21:30", "" = none). The presenter's
 * call runs on the demo service, which this instance cannot see, and both share one Postgres, so
 * background callers stop for the whole live demo instead of relying on the live-call check.
 */
export function inQuietWindow(now = new Date(), spec = process.env.SIM_QUIET ?? '19:30-21:30') {
  const m = /^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})$/.exec(spec.trim());
  if (!m) return false;
  const [h, mi] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Istanbul',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  })
    .format(now)
    .split(':')
    .map(Number);
  const t = h * 60 + mi;
  const from = Number(m[1]) * 60 + Number(m[2]);
  const to = Number(m[3]) * 60 + Number(m[4]);
  return from <= to ? t >= from && t < to : t >= from || t < to;
}

/** Hold background callers while a person is on a call, the server is busy, or in the quiet window. */
export const shouldHold = () => humanOnCall() || lag() > MAX_LAG_MS || inQuietWindow();

/** Share of each batch that is adversarial stress-test personas; the rest is the routine call-reason mix. */
const stressShare = () => Math.max(0, Math.min(1, Number(process.env.SIM_STRESS_SHARE ?? 0.2)));

/**
 * A batch looks like a bank's day: most callers are routine, drawn by real call-reason volume
 * (routine.ts), plus a small, separately labelled slice of stress personas rotating through the library.
 */
function batchPersonas(n: number) {
  let stress = 0;
  for (let i = 0; i < n; i++) if (Math.random() < stressShare()) stress++;
  const routine = sampleRoutine(n - stress);
  // No reason list available (file missing): fall back to the library rotation.
  return [...routine, ...nextPersonas(routine.length ? stress : n)];
}

/** Rotate through the persona library so coverage spreads evenly over the day. */
function nextPersonas(n: number) {
  const start = g.__vbAccCursor ?? Math.floor(Math.random() * PERSONAS.length);
  const ids = Array.from({ length: n }, (_, i) => PERSONAS[(start + i) % PERSONAS.length].id);
  g.__vbAccCursor = (start + n) % PERSONAS.length;
  return ids;
}

export function accumulatorStatus() {
  return {
    everyMin: everyMin(),
    perTick: perTick(),
    concurrency: concurrency(),
    running: !!g.__vbAccumulator,
    holding: shouldHold(),
    quietWindow: { spec: process.env.SIM_QUIET ?? '19:30-21:30', now: inQuietWindow() },
    eventLoopLagMs: Math.round(lag()),
    job: personaStore().job
  };
}

/** One tick: returns the started job id, or why it skipped. */
export function accumulateOnce(): { jobId?: string; skipped?: string } {
  // Background callers spend the test key (OPENAI_API_KEY_TEST, falling back to the main key).
  if (!voiceEvalsAvailable()) return { skipped: 'no OpenAI key' };
  if (humanOnCall()) return { skipped: 'a person is on a live call' };
  if (inQuietWindow()) return { skipped: 'quiet window (live demo)' };
  if (personaStore().job?.status === 'running') return { skipped: 'a persona job is running' };
  if (priorityQueued()) return { skipped: "a person's run is queued; it resumes first" };
  const t0 = Date.now();
  const job = startPersonaJob({
    personaIds: batchPersonas(perTick()),
    record: true,
    concurrency: 1
  });
  const poll = setInterval(() => {
    if (job.status === 'running') {
      if (Date.now() - t0 > 60 * 60_000) clearInterval(poll);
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
  // Every persona job (scheduled, manual or resumed after a deploy) yields to people and to a busy server.
  setPersonaPause(shouldHold);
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
  // First batch shortly after start (the heavy facts run on a worker thread).
  setTimeout(tick, 90_000).unref?.();
}
