import { getCatalogEntry, routeDecision, routerStatus } from '@/platform/catalog/loader';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * POST {bankId?, text, maxStage?} -> the router's decision: route or abstain,
 * which stage decided and why, per-stage latency, and the ranked candidates.
 */
export async function POST(req: Request) {
  const { bankId, text, maxStage } = await req.json();
  const id = bankId || rt().activeBankId;
  const e = getCatalogEntry(id);
  const say = String(text ?? '');
  const d = await routeDecision(id, say, { maxStage, wait: 1200 });
  const hits = d.candidates
    .map((c) => {
      const it = e.byId.get(c.intentId);
      return (
        it && {
          id: it.id,
          score: c.intentId === d.intentId ? d.confidence : (c.semantic ?? c.lexical ?? 0),
          lexical: c.lexical ?? null,
          semantic: c.semantic ?? null,
          label: it.label,
          status: it.status,
          capability: it.capability
        }
      );
    })
    .filter((h) => !!h)
    .sort((a, b) => Number(b.id === d.intentId) - Number(a.id === d.intentId));
  return Response.json({
    text: say,
    ms: d.ms,
    decision: d.decision,
    intentId: d.intentId ?? null,
    confidence: d.confidence,
    decidedBy: d.decidedBy,
    reason: d.reason,
    ambiguousWith: d.ambiguousWith ?? null,
    signal: d.signal ?? null,
    stages: d.stages,
    hits,
    router: routerStatus(id)
  });
}
