import 'server-only';
import { db, dbEnabled } from '../audit/persist';
import type { DeploymentRecord } from './flywheel-types';

/**
 * Ledger of Studio deployments: one record per run that went live, with what it was made of
 * and what it cost. The flywheel (what the next bank inherits, the deployment-N curve) is
 * computed from these records only. Memory plus Postgres when DATABASE_URL is set, so the
 * first bank's numbers survive redeploys.
 */
const g = globalThis as unknown as {
  __vbLedger?: Map<string, DeploymentRecord>;
  __vbLedgerTable?: Promise<boolean>;
  __vbLedgerLoadedAt?: number;
};
const mem = () => (g.__vbLedger ??= new Map());
const persistOn = () => dbEnabled() && !process.env.VITEST;

async function table() {
  const sql = await db();
  if (!sql) return null;
  g.__vbLedgerTable ??= sql`create table if not exists deployments (
      id text primary key,
      bank_id text not null,
      market text not null,
      deployed_at timestamptz,
      record jsonb not null,
      updated_at timestamptz not null default now()
    )`
    .then(() => true)
    .catch((e: unknown) => {
      g.__vbLedgerTable = undefined;
      throw e;
    });
  await g.__vbLedgerTable;
  return sql;
}

export const ledgerPersisted = () => persistOn();

/** Every live deployment record, oldest first. Refreshes from Postgres at most every 10 s. */
export async function loadLedger(): Promise<DeploymentRecord[]> {
  if (persistOn() && Date.now() - (g.__vbLedgerLoadedAt ?? 0) > 10_000) {
    try {
      const sql = await table();
      if (sql) {
        const rows = await sql`select record from deployments`;
        for (const { record } of rows as { record: DeploymentRecord }[]) {
          const have = mem().get(record.id);
          if (!have || have.updatedAt < record.updatedAt) mem().set(record.id, record);
        }
        g.__vbLedgerLoadedAt = Date.now();
      }
    } catch (e) {
      console.warn('[ledger] load failed:', e instanceof Error ? e.message : e);
    }
  }
  return ledgerNow();
}

/** What is in memory right now (use loadLedger when a database read is acceptable). */
export function ledgerNow(): DeploymentRecord[] {
  return [...mem().values()].sort((a, b) =>
    (a.deployedAt ?? a.updatedAt).localeCompare(b.deployedAt ?? b.updatedAt)
  );
}

export function saveDeployment(rec: DeploymentRecord) {
  mem().set(rec.id, rec);
  if (persistOn())
    void table()
      .then((sql) =>
        sql
          ? sql`insert into deployments (id, bank_id, market, deployed_at, record, updated_at)
              values (${rec.id}, ${rec.bankId}, ${rec.market}, ${rec.deployedAt}, ${sql.json(JSON.parse(JSON.stringify(rec)))}, now())
              on conflict (id) do update set record = excluded.record,
                deployed_at = excluded.deployed_at, updated_at = now()`
          : null
      )
      .catch((e) => console.warn('[ledger] not persisted:', e instanceof Error ? e.message : e));
}

/** Removes one run (a rehearsal that should not count). */
export async function deleteDeployment(id: string) {
  const had = mem().delete(id);
  if (persistOn()) {
    const sql = await table();
    if (sql) await sql`delete from deployments where id = ${id}`;
  }
  return had;
}

/** Test helper. */
export function clearLedgerMemory() {
  mem().clear();
}
