import { setRollout } from '@/platform/studio/store';
import { INTENT_KEYS, type IntentKey, type RolloutMode } from '@/platform/studio/types';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { intent, mode } = (await req.json()) as { intent: IntentKey; mode: RolloutMode };
  if (!INTENT_KEYS.includes(intent) || !['off', 'shadow', 'live'].includes(mode))
    return Response.json({ error: 'bad intent or mode' }, { status: 400 });
  try {
    return Response.json({ ok: true, rollout: setRollout(intent, mode) });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
