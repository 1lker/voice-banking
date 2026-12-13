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
export async function listCalls(bankId: string, includeSeeded = false): Promise<CallRecord[]> {
  const mem = [...rt().calls.values()].filter(
    (c) => c.bankId === bankId && !c.synthetic && (includeSeeded || !c.seeded)
  );
  const seen = new Set(mem.map((c) => c.id));
  const stored = (await loadRecentCalls(bankId))
    .filter((c) => !seen.has(c.id) && !c.synthetic)
    .map(settleOrphan);
  return [...mem, ...stored].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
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
