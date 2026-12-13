import { detectLang } from '@/platform/ops/reading';
import {
  OpsError,
  approveChange,
  evaluateChange,
  getChange,
  hydrateChanges,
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
  await hydrateChanges();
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
    let lang: 'tr' | 'en' = 'en';
    try {
      lang = detectLang(getChange(id).provenance.utterance);
    } catch {}
    const error = e instanceof OpsError ? e.text(lang) : e instanceof Error ? e.message : String(e);
    return Response.json({ error }, { status });
  }
}
