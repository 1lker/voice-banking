import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** A call with no transcript or tool activity for this long counts as abandoned (tab closed without hanging up). */
const STALE_MS = 10 * 60_000;

export function GET() {
  const now = Date.now();
  const activeCalls = [...rt().calls.values()].filter((c) => {
    if (c.endedAt || c.seeded) return false;
    const last = Math.max(
      Date.parse(c.startedAt),
      ...c.transcript.map((x) => Date.parse(x.at)),
      ...c.toolCalls.map((x) => Date.parse(x.at))
    );
    return now - last < STALE_MS;
  }).length;
  return Response.json({
    ok: true,
    voice: !!process.env.OPENAI_API_KEY,
    gemini: !!(process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY),
    activeCalls
  });
}
