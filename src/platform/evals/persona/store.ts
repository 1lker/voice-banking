import 'server-only';
import { rt } from '../../runtime/state';
import { studio } from '../../studio/store';
import type { AgentProvider } from '../voice/agent';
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

export function hydratePersonaResults(): Promise<void> {
  g.__vbPersonaHydrated ??= (async () => {
    const b = bucket();
    if (!b) return;
    try {
      const bk = await b;
      const [files] = await bk.getFiles({ prefix: PREFIX });
      const newest = (files as { name: string }[])
        .map((x) => x.name)
        .sort()
        .pop();
      if (!newest) return;
      const [data] = await bk.file(newest).download();
      const saved = JSON.parse(data.toString()) as {
        runs?: PersonaRun[];
        job?: PersonaJob | null;
        pending?: TaskRef[];
        queued?: { job: PersonaJob; pending: TaskRef[] }[];
      };
      const s = personaStore();
      const have = new Set(s.runs.map((r) => r.id));
      s.runs.push(...(saved.runs ?? []).filter((r) => !have.has(r.id)));
      personaPersistence.hydrated = `${saved.runs?.length ?? 0} runs from ${newest}`;
      // A redeploy killed running (or queued) jobs: pick them up where they stopped
      // (in-flight runs are redone). If another job already started here, they queue behind it.
      const interrupted = [
        ...(saved.job?.status === 'running' && saved.pending?.length
          ? [{ job: saved.job, pending: saved.pending }]
          : []),
        ...(saved.queued ?? [])
      ].filter((q) => q.pending.length && q.job.id !== s.job?.id);
      if (interrupted.length) {
        personaPersistence.resumed = interrupted
          .map((q) => `${q.job.id}: ${q.pending.length} left`)
          .join(', ');
        queue.push(
          ...interrupted.map((q) => ({ job: { ...q.job, current: [] }, pending: q.pending }))
        );
        if (s.job?.status !== 'running') startQueued();
      }
    } catch (e) {
      personaPersistence.lastError = `hydrate: ${e instanceof Error ? e.message : String(e)}`;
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
  concurrency?: number;
}
const labelOf = (t: TaskRef) =>
  `${t.personaId}${t.provider ? `@${t.provider}` : ''}#${t.repeat + 1}`;
/** Tasks of the running job that have not finished yet (saved with every persist). */
const pending = new Map<string, TaskRef>();
/** Interrupted jobs waiting to resume (behind whatever job is running now). */
const queue: { job: PersonaJob; pending: TaskRef[] }[] = [];
function startQueued() {
  const next = queue.shift();
  if (next) runJob({ ...next.job, status: 'running' }, next.pending);
  return next?.job;
}

let saving: Promise<void> = Promise.resolve();
function persist() {
  const b = bucket();
  if (!b) return Promise.resolve();
  saving = saving.then(async () => {
    try {
      // Never save before the earlier state is loaded, or this save would hide it.
      await hydratePersonaResults();
      const st = personaStore();
      const body = JSON.stringify({
        runs: st.runs,
        job: st.job,
        pending: [...pending.values()],
        queued: queue
      });
      const name = `${PREFIX}${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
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
      const run = await runPersona(p, { provider: t.provider, repeat: t.repeat, record: t.record });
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

export function startPersonaJob(o: {
  personaIds?: string[];
  categories?: PersonaCategory[];
  langs?: ('tr' | 'en')[];
  repeats?: number;
  /** Agent voice stacks to test; default = each bank's configured provider. */
  providers?: AgentProvider[];
  concurrency?: number;
  record?: boolean;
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
    Math.min(12, o.concurrency ?? Number(process.env.PERSONA_CONCURRENCY ?? 6))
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
        tasks.push({ personaId: p.id, repeat, provider, record: !!o.record, concurrency: n });
      }
  const job: PersonaJob = {
    id: `pj_${Date.now().toString(36)}`,
    status: 'running',
    provider: providers.map((x) => x ?? 'bank').join('+'),
    personaIds: personas.map((p) => p.id),
    repeats,
    record: !!o.record,
    done: 0,
    total: tasks.length,
    startedAt: new Date().toISOString(),
    current: []
  };
  if (busy) {
    job.status = 'queued';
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
    const k = `${r.jobId}|${r.personaId}|${r.provider}|${r.repeat}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Latest job's report by default; ?job=all for every stored run. */
export function personaState(jobId?: string) {
  const s = personaStore();
  const jid = jobId === 'all' ? undefined : (jobId ?? s.job?.id ?? s.runs.at(-1)?.jobId);
  const runs = unique(jid ? s.runs.filter((r) => r.jobId === jid) : s.runs);
  const jobs = [...new Set(s.runs.map((r) => r.jobId).filter(Boolean))] as string[];
  return {
    available: voiceEvalsAvailable(),
    job: s.job,
    queued: queue.map((q) => ({ id: q.job.id, total: q.job.total, left: q.pending.length })),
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
        findings: r.findings.map((f) => ({ id: f.id, severity: f.severity, source: f.source })),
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
