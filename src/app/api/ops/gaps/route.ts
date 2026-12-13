import { collectGaps } from '@/platform/ops/gaps';
import { listRequests } from '@/platform/ops/requests';
import { getActiveBank } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Handoff gaps for a bank: what callers wanted, why the agent handed off, and whether it can be taught. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('bankId') ?? getActiveBank().id;
  try {
    return Response.json({
      bankId: id,
      gaps: await collectGaps(id),
      requests: await listRequests(id)
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
