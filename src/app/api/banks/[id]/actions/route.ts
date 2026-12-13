import { ACTIONS } from '@/platform/actions/registry';
import { emit, getBank } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Per-intent rollout: flip an action on/off on the live bank config. Next session picks it up. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { key, enabled } = await req.json();
  if (!ACTIONS[key]) return Response.json({ error: `unknown action ${key}` }, { status: 400 });
  const bank = getBank(id);
  bank.actions[key] = { enabled: !!enabled };
  emit({ bankId: id, type: 'bank.updated', layer: 'agent', data: { key, enabled: !!enabled } });
  return Response.json({ ok: true, actions: bank.actions });
}

export function GET(_: Request, ctx: { params: Promise<{ id: string }> }) {
  return ctx.params.then(({ id }) => {
    const bank = getBank(id);
    return Response.json({
      actions: Object.entries(ACTIONS).map(([key, a]) => ({
        key,
        tool: a.name,
        description: a.description.en,
        enabled: !!bank.actions[key]?.enabled
      }))
    });
  });
}
