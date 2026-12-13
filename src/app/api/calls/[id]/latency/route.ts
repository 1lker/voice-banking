import { appendAudit, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/**
 * Per-turn latency measured in the browser, for providers without a server sideband
 * (Gemini Live, ElevenLabs): caller's last words (or typed send) -> first agent audio.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { turn, latencyMs, from } = (await req.json().catch(() => ({}))) as {
    turn?: number;
    latencyMs?: number;
    from?: string;
  };
  const call = rt().calls.get(id);
  const ms = Number(latencyMs);
  if (!call || !Number.isFinite(ms) || ms < 0 || ms > 60_000)
    return Response.json({ ok: false }, { status: 400 });
  appendAudit({
    callId: id,
    bankId: call.bankId,
    source: 'client',
    type: 'turn.latency',
    data: { turn: Number(turn) || 0, latencyMs: Math.round(ms), from: String(from ?? 'client') }
  });
  return Response.json({ ok: true });
}
