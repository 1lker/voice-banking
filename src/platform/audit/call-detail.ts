import 'server-only';
import { lastActivity } from '../runtime/calls';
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
  return stored ? { ...stored, call: closedIfOrphaned(stored.call), source: 'db' } : null;
}

/** A stored call not open on this instance can't be live: it was cut off by a restart or a closed tab. */
function closedIfOrphaned(c: CallRecord): CallRecord {
  if (c.endedAt) return c;
  return {
    ...c,
    endedAt: new Date(lastActivity(c)).toISOString(),
    outcome: c.outcome === 'in_progress' ? 'abandoned' : c.outcome
  };
}

/** Recent calls for a bank: live memory merged with Postgres (when configured). */
export async function listCalls(bankId: string, includeSeeded = false): Promise<CallRecord[]> {
  const mem = [...rt().calls.values()].filter(
    (c) => c.bankId === bankId && !c.synthetic && (includeSeeded || !c.seeded)
  );
  const seen = new Set(mem.map((c) => c.id));
  const stored = (await loadRecentCalls(bankId))
    .filter((c) => !seen.has(c.id) && !c.synthetic)
    .map(closedIfOrphaned);
  return [...mem, ...stored].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
