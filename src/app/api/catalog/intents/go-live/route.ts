import {
  CatalogEditError,
  approveGoLive,
  evaluateGoLive,
  hydrateCustomIntents
} from '@/platform/catalog/custom';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * POST {bankId?, intentId, action: 'evaluate' | 'approve', by?, note?}
 * The only way a bank-written intent goes live: eval gate, then test-team sign-off.
 */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const bankId = String(b.bankId || rt().activeBankId);
  const intentId = String(b.intentId ?? '');
  try {
    await hydrateCustomIntents();
    if (b.action === 'evaluate') return Response.json(await evaluateGoLive(bankId, intentId));
    if (b.action === 'approve')
      return Response.json(
        await approveGoLive(
          bankId,
          intentId,
          String(b.by ?? ''),
          b.note ? String(b.note) : undefined
        )
      );
    return Response.json({ error: 'Unknown action' }, { status: 400 });
  } catch (e) {
    const status = e instanceof CatalogEditError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
  }
}
