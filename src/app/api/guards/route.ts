import { GUARD_BY_ID } from '@/platform/guards';
import { listGuards, setGuard } from '@/platform/guards/run';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** GET /api/guards?bankId -> [{id, stage, layer, label, description, enabled, params, timing{n,p50Ms,p95Ms}}] */
export function GET(req: Request) {
  const bankId = new URL(req.url).searchParams.get('bankId') || rt().activeBankId;
  try {
    return Response.json({ bankId, guards: listGuards(bankId) });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 404 });
  }
}

/** POST {bankId?, id, enabled?, ...params}: switch a guard on/off for the live bank. */
export async function POST(req: Request) {
  const { bankId: b, id, ...patch } = await req.json();
  const bankId = b || rt().activeBankId;
  if (!GUARD_BY_ID.has(id)) return Response.json({ error: `unknown guard ${id}` }, { status: 400 });
  try {
    setGuard(bankId, id, patch);
    return Response.json({ ok: true, guards: listGuards(bankId) });
  } catch (e) {
    return Response.json({ error: String(e) }, { status: 404 });
  }
}
