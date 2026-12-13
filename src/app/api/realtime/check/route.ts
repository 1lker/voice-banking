export const dynamic = 'force-dynamic';

/**
 * Dry-run a Realtime session config against OpenAI without opening a call.
 * POST { session } -> OpenAI /v1/realtime/client_secrets validates it.
 * Only ok/error is returned; the minted secret is discarded (it expires in 10s
 * and costs nothing). Used to check model / voice / tuning changes on the live
 * deployment before a demo.
 */
export async function POST(req: Request) {
  const key = process.env.OPENAI_API_KEY;
  if (!key)
    return Response.json({ ok: false, error: 'OPENAI_API_KEY is not set' }, { status: 503 });
  const body = (await req.json().catch(() => ({}))) as { session?: Record<string, unknown> };
  const session = { type: 'realtime', model: 'gpt-realtime-2.1', ...(body.session ?? {}) };
  const r = await fetch('https://api.openai.com/v1/realtime/client_secrets', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expires_after: { anchor: 'created_at', seconds: 10 }, session })
  });
  const text = await r.text();
  if (!r.ok) return Response.json({ ok: false, status: r.status, error: text.slice(0, 800) });
  let echoed: unknown = null;
  try {
    const j = JSON.parse(text) as { session?: Record<string, unknown> };
    echoed = j.session ? { ...j.session, client_secret: undefined } : null;
  } catch {}
  return Response.json({ ok: true, session: echoed });
}
