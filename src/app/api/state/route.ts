import { storedCalls } from '@/platform/audit/call-detail';
import { disputeKey, loadStoredDisputes } from '@/platform/audit/persist';
import { metrics, summarize } from '@/platform/runtime/calls';
import { getAdapter, rt } from '@/platform/runtime/state';
import { bankIdFromRequest } from '@/platform/runtime/tenant';
export const dynamic = 'force-dynamic';

/** Snapshot for dashboards: metrics, recent calls, exceptions, disputes, pending confirmations. */
export async function GET(req: Request) {
  const bankId =
    new URL(req.url).searchParams.get('bankId') ?? bankIdFromRequest(req) ?? rt().activeBankId;
  const r = rt();
  const calls = [...r.calls.values()]
    .filter((c) => c.bankId === bankId && !c.synthetic)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const disputes = await getAdapter(bankId).listDisputes();
  const live = new Set(disputes.map((d) => disputeKey(bankId, d)));
  const stored = await storedCalls(bankId);
  const callById = new Map([...stored, ...calls].map((c) => [c.id, c]));
  // Where each stored dispute came from, so the board can say so (and link the call).
  const origin = (callId?: string) => {
    const c = callId ? callById.get(callId) : undefined;
    if (!callId) return 'back-office';
    if (!c) return 'call';
    if (!c.simulated) return 'person';
    return c.simSlice === 'mix' ? 'simulated-mix' : 'simulated-stress';
  };
  return Response.json({
    bankId,
    activeId: r.activeBankId,
    metrics: metrics(bankId, stored),
    calls: calls.slice(0, 50).map(summarize),
    exceptions: r.exceptions.filter((e) => e.bankId === bankId),
    disputes,
    // Disputes from earlier server runs (Postgres), read-only history under the live board.
    earlierDisputes: (await loadStoredDisputes(bankId))
      .filter((d) => !live.has(disputeKey(bankId, d)))
      .map((d) => ({ ...d, origin: origin(d.callId) })),
    pending: [...r.pending.values()]
      .filter((p) => r.calls.get(p.callId)?.bankId === bankId)
      .map((p) => ({ callId: p.callId, card: p.card })),
    lastEventId: r.seq
  });
}
