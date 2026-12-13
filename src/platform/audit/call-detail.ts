import 'server-only';
import { auditFor, rt } from '../runtime/state';
import type { AuditEvent, CallRecord } from '../runtime/types';
import { loadCall, loadRecentCalls } from './persist';

/** A call plus its audit log: from memory, or from Postgres after a restart. */
export async function getCallDetail(
  id: string
): Promise<{ call: CallRecord; events: AuditEvent[]; source: 'memory' | 'db' } | null> {
  const call = rt().calls.get(id);
  if (call) return { call, events: auditFor(id), source: 'memory' };
  const stored = await loadCall(id);
  return stored ? { ...stored, call: settleOrphan(stored.call), source: 'db' } : null;
}

/** Recent calls for a bank: live memory merged with Postgres (when configured). */
export async function listCalls(
  bankId: string,
  opts: { peopleOnly?: boolean } = {}
): Promise<CallRecord[]> {
  const mem = [...rt().calls.values()].filter(
    (c) => c.bankId === bankId && !c.synthetic && !(opts.peopleOnly && c.simulated)
  );
  const seen = new Set(mem.map((c) => c.id));
  const stored = (await loadRecentCalls(bankId, 200, opts))
    .filter((c) => !seen.has(c.id) && !c.synthetic)
    .map(settleOrphan);
  return [...mem, ...stored].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

/** Stored calls (earlier instances) for KPIs, cached briefly: dashboards poll /api/state. */
const STORED_TTL_MS = 15_000;
const storedCache = new Map<string, { at: number; calls: Promise<CallRecord[]> }>();
export function storedCalls(bankId: string): Promise<CallRecord[]> {
  const hit = storedCache.get(bankId);
  if (hit && Date.now() - hit.at < STORED_TTL_MS) return hit.calls;
  // Latest 1000 of everything, plus a person's calls even when simulated traffic has pushed
  // them out of that window.
  const calls = Promise.all([
    loadRecentCalls(bankId, 1000),
    loadRecentCalls(bankId, 500, { peopleOnly: true })
  ]).then(([all, people]) => {
    const ids = new Set(all.map((c) => c.id));
    return [...all, ...people.filter((c) => !ids.has(c.id))].map(settleOrphan);
  });
  storedCache.set(bankId, { at: Date.now(), calls });
  return calls;
}

/** A stored call still "in progress" that no running server holds and is long past any real call length
 * was cut off (tab closed, instance restarted). Show it as abandoned, not as a live call. */
const ORPHAN_AFTER_MS = 20 * 60_000;
function settleOrphan(c: CallRecord): CallRecord {
  if (c.endedAt || Date.now() - Date.parse(c.startedAt) < ORPHAN_AFTER_MS) return c;
  const last = [...(c.transcript ?? [])].reverse().find((t) => (t as { at?: string }).at) as
    | { at?: string }
    | undefined;
  return {
    ...c,
    endedAt: last?.at ?? c.startedAt,
    outcome: c.outcome === 'in_progress' ? 'abandoned' : c.outcome
  };
}
