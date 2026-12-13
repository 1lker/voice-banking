import { routeUtterance } from '@/platform/catalog/loader';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** POST {bankId?, text} -> top-3 intents with router latency. */
export async function POST(req: Request) {
  const { bankId, text } = await req.json();
  const r = routeUtterance(bankId || rt().activeBankId, String(text ?? ''), 3);
  return Response.json({
    ms: r.ms,
    hits: r.hits.map((h) => ({
      id: h.intentId,
      score: h.score,
      label: h.intent.label,
      status: h.intent.status,
      capability: h.intent.capability
    }))
  });
}
