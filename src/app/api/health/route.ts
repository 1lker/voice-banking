import { CALL_STALE_MS, isRealCall, lastActivity } from '@/platform/runtime/calls';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

export function GET() {
  const now = Date.now();
  const activeCalls = [...rt().calls.values()].filter(
    (c) => !c.endedAt && isRealCall(c) && now - lastActivity(c) < CALL_STALE_MS
  ).length;
  return Response.json({
    ok: true,
    voice: !!process.env.OPENAI_API_KEY,
    gemini: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
    activeCalls
  });
}
