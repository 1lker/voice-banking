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
  return stored ? { ...stored, source: 'db' } : null;
}

/** Recent calls for a bank: live memory merged with Postgres (when configured). */
export async function listCalls(bankId: string, includeSeeded = false): Promise<CallRecord[]> {
  const mem = [...rt().calls.values()].filter(
    (c) => c.bankId === bankId && (includeSeeded || !c.seeded)
  );
  const seen = new Set(mem.map((c) => c.id));
  const stored = (await loadRecentCalls(bankId)).filter((c) => !seen.has(c.id));
  return [...mem, ...stored].sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}
