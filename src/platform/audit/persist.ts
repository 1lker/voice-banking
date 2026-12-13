import 'server-only';
import type { Dispute } from '../domain/types';
import type { AuditEvent, CallRecord } from '../runtime/types';

/**
 * Optional Postgres persistence for call records and the audit log.
 * Only active when DATABASE_URL is set; otherwise everything stays in memory.
 * Every write is fire-and-forget: a database problem never blocks or breaks a call.
 */

type Sql = any;
const g = globalThis as unknown as { __vbSql?: Promise<Sql | null>; __vbSqlWarned?: boolean };

function warn(msg: string, e: unknown) {
  console.warn(`[persist] ${msg}:`, e instanceof Error ? e.message : e);
}

export function dbEnabled() {
  return !!process.env.DATABASE_URL;
}

export function db(): Promise<Sql | null> {
  if (!dbEnabled()) return Promise.resolve(null);
  g.__vbSql ??= (async () => {
    const { default: postgres } = await import('postgres');
    const sql = postgres(process.env.DATABASE_URL!, {
      max: 5,
      idle_timeout: 30,
      connect_timeout: 5,
      onnotice: () => {}
    });
    await sql`create table if not exists calls (
      id text primary key,
      bank_id text not null,
      started_at timestamptz not null,
      ended_at timestamptz,
      outcome text,
      record jsonb not null,
      updated_at timestamptz not null default now()
    )`;
    await sql`create table if not exists call_events (
      id bigserial primary key,
      call_id text not null,
      bank_id text not null,
      at timestamptz not null,
      source text not null,
      type text not null,
      payload jsonb not null
    )`;
    await sql`create index if not exists call_events_call_id_idx on call_events (call_id, id)`;
    await sql`create index if not exists calls_bank_started_idx on calls (bank_id, started_at desc)`;
    // One-off hygiene, idempotent: older builds persisted eval/benchmark calls and never closed
    // calls cut off by a restart. Nothing is deleted; rows are flagged and closed.
    await sql`update calls set record = record || '{"synthetic": true}'::jsonb
      where record->>'synthetic' is null and not exists (
        select 1 from jsonb_array_elements(coalesce(record->'transcript', '[]'::jsonb)) t
        where t->>'role' = 'agent')`;
    await sql`update calls set ended_at = updated_at,
        outcome = case when outcome = 'in_progress' then 'abandoned' else outcome end,
        record = record || jsonb_build_object('endedAt', to_char(updated_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
          'outcome', case when outcome = 'in_progress' then 'abandoned' else outcome end)
      where ended_at is null and updated_at < now() - interval '15 minutes'`;
    return sql;
  })().catch((e) => {
    warn('Postgres unavailable, staying in memory', e);
    // Retry on a later write instead of giving up for the life of the process.
    setTimeout(() => (g.__vbSql = undefined), 30_000).unref?.();
    return null;
  });
  return g.__vbSql;
}

/** One write at a time, in order: a later call snapshot never gets overwritten by an earlier one. */
let queue: Promise<void> = Promise.resolve();
function enqueue(label: string, write: (sql: Sql) => Promise<unknown>) {
  queue = queue
    .then(async () => {
      const sql = await db();
      if (sql) await write(sql);
    })
    .catch((e) => warn(label, e));
}

/** Strip values JSON can't hold (undefined, functions) so jsonb inserts never throw. */
const plain = (x: unknown) => JSON.parse(JSON.stringify(x ?? null));

export function persistCall(call: CallRecord) {
  if (!dbEnabled() || call.synthetic) return;
  const snapshot = plain(call);
  enqueue(
    `call ${call.id} not persisted`,
    (sql) =>
      sql`insert into calls (id, bank_id, started_at, ended_at, outcome, record, updated_at)
        values (${snapshot.id}, ${snapshot.bankId}, ${snapshot.startedAt}, ${snapshot.endedAt ?? null}, ${snapshot.outcome}, ${sql.json(snapshot)}, now())
        on conflict (id) do update set ended_at = excluded.ended_at, outcome = excluded.outcome,
          record = excluded.record, updated_at = now()`
  );
}

export function persistEvent(ev: AuditEvent) {
  if (!dbEnabled()) return;
  const payload = plain(ev.data);
  enqueue(
    `event ${ev.type} for ${ev.callId} not persisted`,
    (sql) =>
      sql`insert into call_events (call_id, bank_id, at, source, type, payload)
        values (${ev.callId}, ${ev.bankId}, ${ev.at}, ${ev.source}, ${ev.type}, ${sql.json(payload)})`
  );
}

/** Read paths (call detail after a restart, recent calls). Null when no DB or on error. */
export async function loadCall(
  id: string
): Promise<{ call: CallRecord; events: AuditEvent[] } | null> {
  try {
    const sql = await db();
    if (!sql) return null;
    const rows = await sql`select record from calls where id = ${id}`;
    if (!rows.length) return null;
    const ev = await sql`select id, call_id, bank_id, at, source, type, payload
      from call_events where call_id = ${id} order by id limit 5000`;
    return {
      call: rows[0].record as CallRecord,
      events: ev.map((r: any) => ({
        id: Number(r.id),
        at: new Date(r.at).toISOString(),
        callId: r.call_id,
        bankId: r.bank_id,
        source: r.source,
        type: r.type,
        data: r.payload ?? {}
      }))
    };
  } catch (e) {
    warn(`load call ${id}`, e);
    return null;
  }
}

export async function loadRecentCalls(
  bankId: string,
  limit = 200,
  opts: { peopleOnly?: boolean } = {}
): Promise<CallRecord[]> {
  try {
    const sql = await db();
    if (!sql) return [];
    // Background simulated callers add ~100 calls/hour: "people only" keeps a person's calls
    // reachable however many simulated calls came after them.
    const rows = opts.peopleOnly
      ? await sql`select record from calls where bank_id = ${bankId}
          and coalesce((record->>'synthetic')::boolean, false) = false
          and coalesce((record->>'simulated')::boolean, false) = false
          order by started_at desc limit ${limit}`
      : await sql`select record from calls where bank_id = ${bankId}
          and coalesce((record->>'synthetic')::boolean, false) = false
          order by started_at desc limit ${limit}`;
    return rows.map((r: any) => r.record as CallRecord);
  } catch (e) {
    warn('load recent calls', e);
    return [];
  }
}

/**
 * Disputes live in the sandbox core (memory). Each create/update on the live runtime is also
 * written here, so the Dispute agent page keeps its history across restarts. Core ids restart
 * with the process, so the key also carries bank and creation time.
 */
export const disputeKey = (bankId: string, d: { id: string; createdAt: string }) =>
  `${bankId}:${d.id}:${d.createdAt}`;

let disputesTable: Promise<unknown> | undefined;
async function disputesDb() {
  const sql = await db();
  if (!sql) return null;
  disputesTable ??= sql`create table if not exists disputes (
      pk text primary key,
      bank_id text not null,
      created_at timestamptz not null,
      record jsonb not null,
      updated_at timestamptz not null default now()
    )`.catch((e: unknown) => {
    disputesTable = undefined;
    throw e;
  });
  await disputesTable;
  return sql;
}

export function persistDispute(bankId: string, dispute: Dispute) {
  if (!dbEnabled()) return;
  const snapshot = plain(dispute);
  const pk = disputeKey(bankId, dispute);
  queue = queue
    .then(async () => {
      const sql = await disputesDb();
      if (sql)
        await sql`insert into disputes (pk, bank_id, created_at, record, updated_at)
          values (${pk}, ${bankId}, ${snapshot.createdAt}, ${sql.json(snapshot)}, now())
          on conflict (pk) do update set record = excluded.record, updated_at = now()`;
    })
    .catch((e) => warn(`dispute ${dispute.id} not persisted`, e));
}

export async function loadStoredDisputes(bankId: string, limit = 50): Promise<Dispute[]> {
  try {
    const sql = await disputesDb();
    if (!sql) return [];
    const rows = await sql`select record from disputes where bank_id = ${bankId}
      order by created_at desc limit ${limit}`;
    return rows.map((r: any) => r.record as Dispute);
  } catch (e) {
    warn('load disputes', e);
    return [];
  }
}
