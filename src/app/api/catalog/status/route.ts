import { setIntentStatus } from '@/platform/catalog/loader';
import { emit, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** POST {bankId?, intentId, status}: per-intent go-live dial (live | shadow | off). */
export async function POST(req: Request) {
  const { bankId: b, intentId, status } = await req.json();
  const bankId = b || rt().activeBankId;
  if (!['live', 'shadow', 'off'].includes(status))
    return Response.json({ error: 'bad status' }, { status: 400 });
  try {
    setIntentStatus(bankId, intentId, status);
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 404 });
  }
  emit({ bankId, type: 'bank.updated', layer: 'agent', data: { intentId, status } });
  return Response.json({ ok: true });
}
