import { handleToolCall } from '@/platform/runtime/orchestrator';
export const dynamic = 'force-dynamic';

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { name, args, toolCallId } = await req.json();
  try {
    return Response.json(await handleToolCall(id, name, args, toolCallId));
  } catch (e) {
    return Response.json({ error: String(e instanceof Error ? e.message : e) });
  }
}
