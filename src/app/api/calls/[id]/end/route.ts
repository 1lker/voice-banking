import { endCall, ensureCall, summarize } from '@/platform/runtime/calls';
export const dynamic = 'force-dynamic';

export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await ensureCall(id);
  const c = endCall(id);
  return Response.json({ ok: true, call: c ? summarize(c) : null });
}
