import { storedCalls } from '@/platform/audit/call-detail';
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
  return Response.json({
    bankId,
    activeId: r.activeBankId,
    metrics: metrics(bankId, await storedCalls(bankId)),
    calls: calls.slice(0, 50).map(summarize),
    exceptions: r.exceptions.filter((e) => e.bankId === bankId),
    disputes: await getAdapter(bankId).listDisputes(),
    pending: [...r.pending.values()]
      .filter((p) => r.calls.get(p.callId)?.bankId === bankId)
      .map((p) => ({ callId: p.callId, card: p.card })),
    lastEventId: r.seq
  });
}
