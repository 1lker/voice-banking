import { getOpsSession, handleOpsTool } from '@/platform/ops/ops-agent';
export const dynamic = 'force-dynamic';

/** Browser -> ops session: tool | transcript | end (same shape as /api/calls/:id/*). */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; action: string }> }
) {
  const { id, action } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, any>;
  try {
    const s = getOpsSession(id);
    if (action === 'tool') return Response.json(await handleOpsTool(id, body.name, body.args));
    if (action === 'transcript') {
      const role = ['user', 'agent', 'system'].includes(body.role) ? body.role : 'system';
      if (typeof body.text === 'string' && body.text.trim())
        s.transcript.push({
          role,
          text: body.text.slice(0, 2000),
          at: new Date().toISOString()
        });
      return Response.json({ ok: true });
    }
    if (action === 'end') {
      s.ended = true;
      return Response.json({ ok: true });
    }
    return Response.json({ error: `Unknown action ${action}` }, { status: 404 });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
