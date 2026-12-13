import 'server-only';
import { rt } from '../../runtime/state';
import { studio } from '../../studio/store';
import type { AgentProvider } from '../voice/agent';
import { voiceEvalsAvailable } from '../voice/openai';
import { PERSONAS, type Persona, type PersonaCategory } from './personas';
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
      const saved = JSON.parse(data.toString()) as { runs?: PersonaRun[] };
      const s = personaStore();
      const have = new Set(s.runs.map((r) => r.id));
      s.runs.push(...(saved.runs ?? []).filter((r) => !have.has(r.id)));
      personaPersistence.hydrated = `${saved.runs?.length ?? 0} runs from ${newest}`;
    } catch (e) {
      personaPersistence.lastError = `hydrate: ${e instanceof Error ? e.message : String(e)}`;
    }
  })();
  return g.__vbPersonaHydrated;
}

let saving: Promise<void> = Promise.resolve();
function persist() {
  const b = bucket();
  if (!b) return Promise.resolve();
  saving = saving.then(async () => {
    try {
      const body = JSON.stringify({ runs: personaStore().runs });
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
  return PERSONAS.filter(
    (p) =>
      (!o.personaIds?.length || o.personaIds.includes(p.id)) &&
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

export function startPersonaJob(o: {
  personaIds?: string[];
  categories?: PersonaCategory[];
  langs?: ('tr' | 'en')[];
  repeats?: number;
  /** Agent voice stacks to test; default = each bank's configured provider. */
  providers?: AgentProvider[];
  concurrency?: number;
  record?: boolean;
  /** Checked before each conversation starts; while true the job waits (e.g. a person is on a live call). */
  shouldPause?: () => boolean;
}): PersonaJob {
  const s = personaStore();
  if (s.job?.status === 'running') return s.job;
  if (!voiceEvalsAvailable()) throw new Error('OPENAI_API_KEY is not set on the server');
  const personas = selectPersonas(o);
  if (!personas.length) throw new Error('no persona matches');
  const repeats = Math.max(1, Math.min(5, o.repeats ?? 1));
  const providers: (AgentProvider | undefined)[] = o.providers?.length ? o.providers : [undefined];
  const tasks: { p: Persona; repeat: number; provider?: AgentProvider }[] = [];
  for (let k = 0; k < repeats; k++)
    for (const provider of providers)
      for (const p of personas) tasks.push({ p, repeat: k, provider });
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
  s.job = job;
  const n = Math.max(
    1,
    Math.min(12, o.concurrency ?? Number(process.env.PERSONA_CONCURRENCY ?? 6))
  );
  pool(tasks, n, async (t) => {
    const label = `${t.p.id}${t.provider ? `@${t.provider}` : ''}#${t.repeat + 1}`;
    while (o.shouldPause?.()) await new Promise((r) => setTimeout(r, 5_000));
    job.current = [...(job.current ?? []), label];
    try {
      const run = await runPersona(t.p, {
        provider: t.provider,
        repeat: t.repeat,
        record: o.record
      });
      run.jobId = job.id;
      s.runs.push(run);
      if (s.runs.length > KEEP) s.runs.splice(0, s.runs.length - KEEP);
    } finally {
      job.current = (job.current ?? []).filter((x) => x !== label);
      job.done++;
      if (job.done % 10 === 0) void persist();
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
      void persist();
    });
  return job;
}

/** Latest job's report by default; ?job=all for every stored run. */
export function personaState(jobId?: string) {
  const s = personaStore();
  const jid = jobId === 'all' ? undefined : (jobId ?? s.job?.id ?? s.runs.at(-1)?.jobId);
  const runs = jid ? s.runs.filter((r) => r.jobId === jid) : s.runs;
  const jobs = [...new Set(s.runs.map((r) => r.jobId).filter(Boolean))] as string[];
  return {
    available: voiceEvalsAvailable(),
    job: s.job,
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
  return jid ? s.runs.filter((r) => r.jobId === jid) : s.runs;
};
