import 'server-only';
import { rt } from '../../runtime/state';
import { studio } from '../../studio/store';
import type { AgentProvider } from '../voice/agent';
import type { LineLevel } from './line';
import { voiceEvalsAvailable } from '../voice/openai';
import { PERSONAS, personaById as libraryPersona, type PersonaCategory } from './personas';
import { routinePersonas } from './routine';

/** Library personas plus routine callers drawn from the bank's call-reason mix. */
const personaById = (id: string) =>
  libraryPersona(id) ??
  (id.startsWith('routine-') ? routinePersonas().find((p) => p.id === id) : undefined);
import { buildReport } from './report';
import { runPersona } from './run';
import type { PersonaJob, PersonaRun } from './types';

/**
 * Persona stress test: background job (one at a time) + in-memory results,
 * saved to GCS (GCS_BUCKET) as a new object per save so they survive redeploys.
 */

interface Store {
  job: PersonaJob | null;
  runs: PersonaRun[];
}
const KEEP = 600;
const PREFIX = 'persona-evals/state/';
const g = globalThis as unknown as {
  __vbPersona?: Store;
  __vbPersonaBucket?: Promise<any>;
  __vbPersonaHydrated?: Promise<void>;
  __vbPersonaSyncTimer?: unknown;
};
export const personaPersistence: {
  bucket: boolean;
  resumed?: string;
  hydrated?: string;
  lastSavedAt?: string;
  lastError?: string;
} = {
  bucket: !!process.env.GCS_BUCKET
};

export const personaStore = (): Store => (g.__vbPersona ??= { job: null, runs: [] });

function bucket(): Promise<any> | null {
  if (!process.env.GCS_BUCKET) return null;
  g.__vbPersonaBucket ??= import('@google-cloud/storage').then(({ Storage }) =>
    new Storage().bucket(process.env.GCS_BUCKET!)
  );
  return g.__vbPersonaBucket;
}

/**
 * Several instances can be alive at once (a rollout overlaps the old and new revision), and each
 * keeps its own memory. So every save is a new object named with its instance id, and every sync
 * merges what other instances saved: runs are unioned by id, and a job another instance was
 * running or had queued is adopted once that instance has gone quiet (no save for STALE_MS).
 */
const INSTANCE = Math.random().toString(36).slice(2, 8);
const STALE_MS = 4 * 60_000;
type Saved = {
  runs?: PersonaRun[];
  job?: PersonaJob | null;
  pending?: TaskRef[];
  queued?: { job: PersonaJob; pending: TaskRef[] }[];
};
/** Files already merged (by name). */
const merged = new Set<string>();
/** Jobs this instance created, ran, finished or adopted: never adopt them again. */
const knownJobs = new Set<string>();
/** Unfinished jobs seen in other instances' saves: jobId -> work + who saved it. */
const orphans = new Map<string, { job: PersonaJob; pending: TaskRef[]; instance: string }>();

const fileTime = (name: string) => {
  const m = name
    .slice(PREFIX.length)
    .match(/^(\d{4}-\d{2}-\d{2})T(\d{2})-(\d{2})-(\d{2})-(\d{3})Z/);
  return m ? Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}.${m[5]}Z`) : 0;
};
const instanceOf = (name: string) => name.match(/Z-([a-z0-9]+)\.json$/)?.[1] ?? 'legacy';

async function sync(adopt: boolean) {
  const b = bucket();
  if (!b) return;
  const bk = await b;
  const [files] = await bk.getFiles({ prefix: PREFIX });
  const newestBy = new Map<string, string>();
  for (const f of files as { name: string }[]) {
    const inst = instanceOf(f.name);
    if (inst === INSTANCE) continue;
    const cur = newestBy.get(inst);
    if (!cur || fileTime(f.name) > fileTime(cur)) newestBy.set(inst, f.name);
  }
  const s = personaStore();
  for (const [inst, name] of newestBy) {
    if (merged.has(name) || Date.now() - fileTime(name) > 6 * 3600_000) continue;
    const [data] = await bk.file(name).download();
    const saved = JSON.parse(data.toString()) as Saved;
    merged.add(name);
    const have = new Set(s.runs.map((r) => r.id));
    s.runs.push(...(saved.runs ?? []).filter((r) => !have.has(r.id)));
    if (s.runs.length > KEEP) {
      s.runs.sort((a, c) => a.startedAt.localeCompare(c.startedAt));
      s.runs.splice(0, s.runs.length - KEEP);
    }
    personaPersistence.hydrated = `${s.runs.length} runs after merging ${name}`;
    // This instance's latest view of the other one's unfinished work replaces the older view.
    for (const [id, o] of orphans) if (o.instance === inst) orphans.delete(id);
    const unfinished = [
      ...(saved.job?.status === 'running' && saved.pending?.length
        ? [{ job: saved.job, pending: saved.pending }]
        : []),
      ...(saved.queued ?? [])
    ];
    for (const q of unfinished)
      if (q.pending.length && !knownJobs.has(q.job.id))
        orphans.set(q.job.id, { ...q, instance: inst });
  }
  if (!adopt) return;
  for (const [id, o] of orphans) {
    const last = newestBy.get(o.instance);
    if (last && Date.now() - fileTime(last) < STALE_MS) continue; // still alive: its job
    orphans.delete(id);
    if (knownJobs.has(id)) continue;
    knownJobs.add(id);
    queue.push({ job: { ...o.job, current: [] }, pending: o.pending });
    personaPersistence.resumed = `${id}: ${o.pending.length} left (from instance ${o.instance})`;
  }
  if (s.job?.status !== 'running') startQueued();
}

let syncing: Promise<void> | null = null;
let lastSync = 0;
/** Merge other instances' saves (throttled). Never throws. */
export function syncPersonaResults(minGapMs = 20_000): Promise<void> {
  if (syncing) return syncing;
  if (Date.now() - lastSync < minGapMs) return Promise.resolve();
  syncing = sync(true)
    .catch((e) => {
      personaPersistence.lastError = `sync: ${e instanceof Error ? e.message : String(e)}`;
    })
    .finally(() => {
      lastSync = Date.now();
      syncing = null;
    });
  return syncing;
}

/** First load (once per instance), then a background sync so orphaned jobs get adopted. */
export function hydratePersonaResults(): Promise<void> {
  g.__vbPersonaHydrated ??= (async () => {
    await syncPersonaResults(0);
    if (bucket() && !g.__vbPersonaSyncTimer) {
      g.__vbPersonaSyncTimer = setInterval(() => void syncPersonaResults(), 60_000);
      (g.__vbPersonaSyncTimer as { unref?: () => void }).unref?.();
    }
  })();
  return g.__vbPersonaHydrated;
}

/** A unit of work that survives a restart (persona by id, not object). */
interface TaskRef {
  personaId: string;
  repeat: number;
  provider?: AgentProvider;
  record?: boolean;
  /** Phone-line override for every caller turn; default per persona. */
  line?: LineLevel;
  concurrency?: number;
  /** 'voice': spoken caller on the agent's real voice stack. */
  channel?: 'text' | 'voice';
}
const labelOf = (t: TaskRef) =>
  `${t.personaId}${t.provider ? `@${t.provider}` : ''}${t.channel === 'voice' ? '~voice' : ''}#${t.repeat + 1}`;
/** Tasks of the running job that have not finished yet (saved with every persist). */
const pending = new Map<string, TaskRef>();
/** Interrupted jobs waiting to resume (behind whatever job is running now). */
const queue: { job: PersonaJob; pending: TaskRef[] }[] = [];
/** A person's run (or any full-size run) goes before small background batches resumed after a deploy. */
const priority = (j: PersonaJob) => (j.manual || j.total >= 20 ? 1 : 0);
function startQueued() {
  let at = 0;
  for (let i = 1; i < queue.length; i++)
    if (priority(queue[i].job) > priority(queue[at].job)) at = i;
  const [next] = queue.splice(at, 1);
  if (next) runJob({ ...next.job, status: 'running' }, next.pending);
  return next?.job;
}

let saving: Promise<void> = Promise.resolve();
function persist() {
  const b = bucket();
  if (!b) return Promise.resolve();
  saving = saving.then(async () => {
    try {
      // Never save before the earlier state is loaded, and fold in other instances' runs,
      // so the newest object always holds everything.
      await hydratePersonaResults();
      await sync(false).catch(() => undefined);
      const st = personaStore();
      const body = JSON.stringify({
        runs: st.runs,
        job: st.job,
        pending: [...pending.values()],
        queued: queue
      });
      const name = `${PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}-${INSTANCE}.json`;
      await (await b).file(name).save(body, { contentType: 'application/json', resumable: false });
      personaPersistence.lastSavedAt = new Date().toISOString();
    } catch (e) {
      personaPersistence.lastError = `persist: ${e instanceof Error ? e.message : String(e)}`;
    }
  });
  return saving;
}

const bankAvailable = (id: string) =>
  rt().banks.some((b) => b.id === id) || studio().pack?.config.id === id;

export function selectPersonas(o: {
  personaIds?: string[];
  categories?: string[];
  langs?: string[];
}) {
  // Explicit ids keep their order and repeats (weighted routine draws repeat common reasons).
  const pool = o.personaIds?.length
    ? o.personaIds.map(personaById).filter((p): p is NonNullable<typeof p> => !!p)
    : PERSONAS;
  return pool.filter(
    (p) =>
      (!o.categories?.length || o.categories.includes(p.category)) &&
      (!o.langs?.length || o.langs.includes(p.lang)) &&
      bankAvailable(p.bankId)
  );
}

async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
      while (i < items.length) await fn(items[i++]);
    })
  );
}

/**
 * Checked before each conversation of any persona job (also resumed ones); while it returns true
 * the job waits. Set by the accumulator: a person on a live call or a lagging server comes first.
 */
let pauseHook: (() => boolean) | null = null;
export function setPersonaPause(fn: (() => boolean) | null) {
  pauseHook = fn;
}

function runJob(job: PersonaJob, tasks: TaskRef[]) {
  const s = personaStore();
  knownJobs.add(job.id);
  s.job = job;
  pending.clear();
  for (const t of tasks) pending.set(labelOf(t), t);
  const n = tasks[0]?.concurrency ?? Number(process.env.PERSONA_CONCURRENCY ?? 6);
  void persist();
  pool(tasks, n, async (t) => {
    const label = labelOf(t);
    const p = personaById(t.personaId);
    while (pauseHook?.()) await new Promise((r) => setTimeout(r, 5_000));
    job.current = [...(job.current ?? []), label];
    try {
      if (!p) return;
      const run = await runPersona(p, {
        provider: t.provider,
        repeat: t.repeat,
        record: t.record,
        line: t.line,
        channel: t.channel
      });
      run.jobId = job.id;
      s.runs.push(run);
      if (s.runs.length > KEEP) s.runs.splice(0, s.runs.length - KEEP);
    } finally {
      job.current = (job.current ?? []).filter((x) => x !== label);
      pending.delete(label);
      job.done++;
      void persist();
    }
  })
    .then(() => {
      job.status = 'done';
    })
    .catch((e) => {
      job.status = 'error';
      job.error = e instanceof Error ? e.message : String(e);
    })
    .finally(() => {
      job.finishedAt = new Date().toISOString();
      job.current = [];
      pending.clear();
      if (!startQueued()) void persist();
    });
}

/** A person's (or a full-size) run is waiting: background ticks should not start ahead of it. */
export function priorityQueued() {
  return queue.some((q) => priority(q.job) > 0);
}

export function startPersonaJob(o: {
  personaIds?: string[];
  categories?: PersonaCategory[];
  langs?: ('tr' | 'en')[];
  repeats?: number;
  /** Agent voice stacks to test; default = each bank's configured provider. */
  providers?: AgentProvider[];
  concurrency?: number;
  record?: boolean;
  line?: LineLevel;
  /** 'voice': spoken callers (TTS persona voice, noise, 8 kHz line) on the agent's real voice stack; default concurrency 4. */
  channel?: 'text' | 'voice';
  /** When a job is running, queue this one to start right after it (ahead of scheduled ticks). */
  queueIfBusy?: boolean;
}): PersonaJob {
  const s = personaStore();
  const busy = s.job?.status === 'running';
  if (busy && !o.queueIfBusy) return s.job!;
  // An interrupted job resumes before anything new starts.
  const resumed = busy ? undefined : startQueued();
  if (resumed) return resumed;
  if (!voiceEvalsAvailable()) throw new Error('OPENAI_API_KEY is not set on the server');
  const personas = selectPersonas(o);
  if (!personas.length) throw new Error('no persona matches');
  const repeats = Math.max(1, Math.min(5, o.repeats ?? 1));
  const providers: (AgentProvider | undefined)[] = o.providers?.length ? o.providers : [undefined];
  const n = Math.max(
    1,
    Math.min(
      12,
      o.concurrency ?? (o.channel === 'voice' ? 4 : Number(process.env.PERSONA_CONCURRENCY ?? 6))
    )
  );
  const tasks: TaskRef[] = [];
  // A persona listed twice (weighted routine draws) gets distinct repeat numbers, so labels stay unique.
  const seen = new Map<string, number>();
  for (let k = 0; k < repeats; k++)
    for (const provider of providers)
      for (const p of personas) {
        const key = `${p.id}@${provider ?? ''}`;
        const repeat = seen.get(key) ?? 0;
        seen.set(key, repeat + 1);
        tasks.push({
          personaId: p.id,
          repeat,
          provider,
          record: !!o.record,
          ...(o.line ? { line: o.line } : {}),
          ...(o.channel === 'voice' ? { channel: 'voice' as const } : {}),
          concurrency: n
        });
      }
  const job: PersonaJob = {
    id: `pj_${Date.now().toString(36)}`,
    status: 'running',
    provider: providers.map((x) => x ?? 'bank').join('+'),
    personaIds: personas.map((p) => p.id),
    repeats,
    record: !!o.record,
    ...(o.channel === 'voice' ? { channel: 'voice' as const } : {}),
    ...(o.queueIfBusy ? { manual: true } : {}),
    done: 0,
    total: tasks.length,
    startedAt: new Date().toISOString(),
    current: []
  };
  if (busy) {
    job.status = 'queued';
    knownJobs.add(job.id);
    queue.push({ job, pending: tasks });
    void persist();
    return job;
  }
  runJob(job, tasks);
  return job;
}

/** One run per job + persona + stack + repeat (a resumed job on an overlapping instance can redo one). */
function unique(runs: PersonaRun[]) {
  const seen = new Set<string>();
  return runs.filter((r) => {
    const k = `${r.jobId}|${r.personaId}|${r.provider}|${r.channel ?? 'text'}|${r.repeat}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** A job with at least this many conversations is a full stress run (background ticks run 1-3). */
const FULL_RUN_MIN = 20;

/**
 * Last full run's report by default (the running one if it is a full run); ?job=<id> for one job,
 * ?job=all for every stored run. Small background batches are summed separately with their size.
 */
export function personaState(jobId?: string) {
  const s = personaStore();
  const all = unique(s.runs);
  const byJob = new Map<string, PersonaRun[]>();
  for (const r of all) if (r.jobId) byJob.set(r.jobId, [...(byJob.get(r.jobId) ?? []), r]);
  const jobs = [...byJob.keys()];
  const fullJobs = jobs.filter((j) => byJob.get(j)!.length >= FULL_RUN_MIN);
  const runningFull =
    s.job?.status === 'running' && s.job.total >= FULL_RUN_MIN ? s.job.id : undefined;
  const jid =
    jobId === 'all'
      ? undefined
      : (jobId ?? runningFull ?? fullJobs.at(-1) ?? s.job?.id ?? all.at(-1)?.jobId);
  const runs = jid ? all.filter((r) => r.jobId === jid) : all;
  const bg = all.filter((r) => r.jobId && !fullJobs.includes(r.jobId) && r.jobId !== jid);
  return {
    scope: {
      jobId: jid ?? 'all',
      full: !!jid && (fullJobs.includes(jid) || jid === runningFull),
      conversations: runs.length,
      startedAt: runs[0]?.startedAt,
      finishedAt: runs.at(-1)?.startedAt
    },
    background: {
      conversations: bg.length,
      passed: bg.filter((r) => r.passed).length,
      since: bg[0]?.startedAt
    },
    available: voiceEvalsAvailable(),
    job: s.job,
    queued: queue.map((q) => ({
      id: q.job.id,
      total: q.job.total,
      left: q.pending.length
    })),
    jobs,
    report: buildReport(runs),
    runs: runs
      .map((r) => ({
        id: r.id,
        personaId: r.personaId,
        title: r.title,
        category: r.category,
        lang: r.lang,
        bankId: r.bankId,
        provider: r.provider,
        repeat: r.repeat,
        passed: r.passed,
        endedBy: r.endedBy,
        error: r.error,
        turns: r.turns.length,
        findings: r.findings.map((f) => ({
          id: f.id,
          severity: f.severity,
          source: f.source
        })),
        judge: r.judge
          ? {
              taskHandled: r.judge.taskHandled,
              wordsMatchTools: r.judge.wordsMatchTools,
              grounding: r.judge.grounding,
              consistency: r.judge.consistency,
              policy: r.judge.policy,
              tone: r.judge.tone,
              summary: r.judge.summary
            }
          : undefined,
        startedAt: r.startedAt
      }))
      .sort(
        (a, b) => Number(a.passed) - Number(b.passed) || a.personaId.localeCompare(b.personaId)
      ),
    personas: PERSONAS.length,
    persistence: personaPersistence
  };
}

export const personaRun = (id: string) => personaStore().runs.find((r) => r.id === id);
export const jobRuns = (jobId?: string) => {
  const s = personaStore();
  const jid = jobId === 'all' ? undefined : (jobId ?? s.job?.id ?? s.runs.at(-1)?.jobId);
  return unique(jid ? s.runs.filter((r) => r.jobId === jid) : s.runs);
};
