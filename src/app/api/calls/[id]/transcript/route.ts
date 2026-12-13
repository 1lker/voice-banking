import { addTranscript } from '@/platform/runtime/calls';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { role, text } = await req.json();
  addTranscript(id, role, text);
  return Response.json({ ok: true });
}
