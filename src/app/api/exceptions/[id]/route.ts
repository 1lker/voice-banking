import { resolveException } from '@/platform/ops/dispute-agent';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { approve } = await req.json();
  return Response.json(await resolveException(id, !!approve));
}
