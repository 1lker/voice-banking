import { CatalogEditError, hydrateCustomIntents, setStatus } from '@/platform/catalog/custom';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * POST {bankId?, intentId, status}: per-intent go-live dial (live | shadow | off), persisted.
 * An intent the bank wrote itself cannot be dialled live: it goes through /api/catalog/intents/go-live.
 */
export async function POST(req: Request) {
  const { bankId: b, intentId, status } = await req.json();
  const bankId = b || rt().activeBankId;
  if (!['live', 'shadow', 'off'].includes(status))
    return Response.json({ error: 'bad status' }, { status: 400 });
  try {
    await hydrateCustomIntents();
    return Response.json({
      ok: true,
      ...(await setStatus(bankId, intentId, status))
    });
  } catch (e) {
    const code = e instanceof CatalogEditError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: code });
  }
}
