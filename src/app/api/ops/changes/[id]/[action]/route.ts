import {
  OpsError,
  approveChange,
  evaluateChange,
  rejectChange,
  rollbackChange,
  shipChange
} from '@/platform/ops/policy-change';
export const dynamic = 'force-dynamic';

/** evaluate | approve {by, note} | ship | rollback | reject {reason} */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string; action: string }> }
) {
  const { id, action } = await params;
  const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    switch (action) {
      case 'evaluate':
        return Response.json(await evaluateChange(id));
      case 'approve':
        return Response.json(
          approveChange(id, String(body.by ?? ''), body.note ? String(body.note) : undefined)
        );
      case 'ship':
        return Response.json(shipChange(id));
      case 'rollback':
        return Response.json(rollbackChange(id));
      case 'reject':
        return Response.json(rejectChange(id, body.reason ? String(body.reason) : undefined));
      default:
        return Response.json({ error: `Unknown action ${action}` }, { status: 404 });
    }
  } catch (e) {
    const status = e instanceof OpsError ? e.status : 500;
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status });
  }
}
