import 'server-only';
import { db, dbEnabled } from './persist';

/**
 * History of real runs of the system: eval suites, shadow replays, voice eval jobs,
 * simulated-caller batches. Each run is what actually happened, with a timestamp and
 * what triggered it, so pages can show a track record instead of a single snapshot.
 * Kept in memory (last 200) and, when DATABASE_URL is set, in Postgres (survives deploys).
 */

export type RunKind =
  | 'suite'
  | 'shadow'
  | 'voice-roundtrip'
  | 'voice-v2v'
  | 'persona'
  | 'studio-eval';
export type RunTrigger = 'manual' | 'deploy' | 'scheduled' | 'pack-change' | 'gate';

export interface RunRecord<T = unknown> {
  id: string;
  kind: RunKind;
  trigger: RunTrigger;
  bankIds: string[];
  at: string;
  ms: number;
  passed: number;
  total: number;
  /** Version that produced it (git sha of the deploy), so a trend can be read per release. */
  version?: string;
  /** Full result for the latest run of a kind (e.g. every scenario × bank); summary only in lists. */
  detail?: T;
}

const g = globalThis as unknown as { __vbRuns?: RunRecord[]; __vbRunsTable?: Promise<boolean> };
const mem = () => (g.__vbRuns ??= []);
const MAX_MEM = 200;

async function table() {
  const sql = await db();
  if (!sql) return null;
  g.__vbRunsTable ??= sql`create table if not exists runs (
      id text primary key,
      kind text not null,
      trigger text not null,
      at timestamptz not null,
      record jsonb not null
    )`
    .then(() => sql`create index if not exists runs_kind_at_idx on runs (kind, at desc)`)
    .then(() => true)
    .catch((e: unknown) => {
      g.__vbRunsTable = undefined;
      throw e;
    });
  await g.__vbRunsTable;
  return sql;
}

export function recordRun<T>(r: Omit<RunRecord<T>, 'id' | 'at' | 'version'> & { at?: string }) {
  const rec: RunRecord<T> = {
    id: `run_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    at: r.at ?? new Date().toISOString(),
    version: process.env.K_REVISION ?? process.env.GIT_SHA ?? undefined,
    ...r
  };
  const list = mem();
  list.unshift(rec as RunRecord);
  if (list.length > MAX_MEM) list.length = MAX_MEM;
  if (dbEnabled() && !process.env.VITEST)
    void table()
      .then((sql) =>
        sql
          ? sql`insert into runs (id, kind, trigger, at, record)
              values (${rec.id}, ${rec.kind}, ${rec.trigger}, ${rec.at}, ${sql.json(JSON.parse(JSON.stringify(rec)))})
              on conflict (id) do nothing`
          : null
      )
      .catch((e) => console.warn('[runs] not persisted:', e instanceof Error ? e.message : e));
  return rec;
}

const strip = ({ detail: _d, ...r }: RunRecord): RunRecord => r;

/** Recent runs of a kind, newest first: memory merged with Postgres. Detail only on the newest. */
export async function listRuns(kind: RunKind, limit = 30): Promise<RunRecord[]> {
  const local = mem().filter((r) => r.kind === kind);
  let stored: RunRecord[] = [];
  try {
    const sql = dbEnabled() && !process.env.VITEST ? await table() : null;
    if (sql) {
      const rows =
        await sql`select record from runs where kind = ${kind} order by at desc limit ${limit}`;
      stored = rows.map((x: { record: RunRecord }) => x.record);
    }
  } catch (e) {
    console.warn('[runs] load failed:', e instanceof Error ? e.message : e);
  }
  const seen = new Set(local.map((r) => r.id));
  const all = [...local, ...stored.filter((r) => !seen.has(r.id))]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, limit);
  return all.map((r, i) => (i === 0 ? r : strip(r)));
}
