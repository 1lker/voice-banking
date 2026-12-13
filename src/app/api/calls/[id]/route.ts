import { getCallDetail } from '@/platform/audit/call-detail';
export const dynamic = 'force-dynamic';

/** One call with its full server-side audit log. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getCallDetail(id);
  if (!detail) return Response.json({ error: 'unknown call' }, { status: 404 });
  return Response.json(detail);
}
