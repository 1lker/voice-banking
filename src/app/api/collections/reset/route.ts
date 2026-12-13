import { resetCollections } from '@/platform/collections/outbound';
export const dynamic = 'force-dynamic';

/** Demo reset for one bank's collections module (rehearsals use up the 7-day attempt cap). */
export async function POST(req: Request) {
  const { bankId } = (await req.json().catch(() => ({}))) as { bankId?: string };
  if (!bankId) return Response.json({ error: 'bankId is required' }, { status: 400 });
  await resetCollections(bankId);
  return Response.json({ ok: true });
}
