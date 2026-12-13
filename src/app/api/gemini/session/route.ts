import { startCall } from '@/platform/runtime/calls';
import { emit, getActiveBank } from '@/platform/runtime/state';
import { resolveRequestBankId } from '@/platform/runtime/tenant';
import {
  GEMINI_DEFAULT_MODEL,
  GEMINI_DEFAULT_VOICE,
  buildGeminiSetup,
  type GeminiSetup
} from '@/platform/voice/gemini-setup';
import { resolveTuning } from '@/platform/voice/tuning';
export const dynamic = 'force-dynamic';

const API = 'https://generativelanguage.googleapis.com/v1beta';

/**
 * Session bootstrap for Gemini Live (second voice provider).
 * Same body as /api/realtime/session minus the SDP. We start the call (which
 * generates instructions + tools from the bank config), mint a short-lived,
 * single-use ephemeral token with the server key, and hand the browser the
 * token plus the exact setup message to send. The API key never reaches the
 * browser; audio then flows browser <-> Gemini over a WebSocket.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const key = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key)
    return Response.json(
      { error: 'GOOGLE_AI_API_KEY (or GEMINI_API_KEY) is not set on the server' },
      { status: 503 }
    );

  const model =
    process.env.GEMINI_LIVE_MODEL ||
    resolveTuning(getActiveBank().voice.tuning).gemini.model ||
    GEMINI_DEFAULT_MODEL;
  // Request-scoped bank: body.bankId, then the tenant subdomain, then the global active bank.
  const target = resolveRequestBankId(req, body.bankId);
  if ('error' in target) return Response.json({ error: target.error }, { status: 400 });
  const { call, bank, instructions, tools } = await startCall({
    outboundId: typeof body.outboundId === 'string' ? body.outboundId : undefined,
    bankId: target.bankId,
    customerId: body.customerId,
    lang: body.lang,
    channel: body.channel ?? 'web',
    mode: body.mode ?? 'ptt',
    provider: 'gemini-live'
  });
  call.model = model;

  const tuning = resolveTuning(bank.voice.tuning);
  const setup = buildGeminiSetup({
    model,
    // Google's guidance for reliable non-English replies from Live audio models.
    instructions:
      call.lang === 'tr'
        ? `${instructions}\n\nRESPOND IN TURKISH. YOU MUST RESPOND UNMISTAKABLY IN TURKISH unless the customer clearly switches to English.`
        : `${instructions}\n\nRESPOND IN ENGLISH unless the customer clearly switches to Turkish.`,
    tools,
    voice: process.env.GEMINI_LIVE_VOICE || tuning.gemini.voice || GEMINI_DEFAULT_VOICE,
    mode: call.mode,
    silenceMs: tuning.gemini.silenceMs
  });

  const minted = await mintToken(key, setup);
  if ('error' in minted) return Response.json({ error: minted.error }, { status: 502 });

  emit({
    bankId: bank.id,
    callId: call.id,
    type: 'layer',
    layer: 'voice',
    data: { provider: 'gemini-live', model, transport: 'websocket', locked: minted.locked }
  });
  return Response.json({ callId: call.id, lang: call.lang, token: minted.token, model, setup });
}

/**
 * POST /v1beta/auth_tokens. The REST AuthToken resource carries the locked
 * session config as `bidiGenerateContentSetup` (same shape as the WebSocket
 * setup message). The docs' `liveConnectConstraints` is the SDK name; the REST
 * endpoint rejects it ("Unknown name"). First lock the whole setup into the
 * token (a leaked token can't be repurposed); if the API rejects that, fall
 * back to locking only the model.
 */
async function mintToken(
  key: string,
  setup: GeminiSetup
): Promise<{ token: string; locked: 'full' | 'model' } | { error: string }> {
  const now = Date.now();
  const base = {
    uses: 1,
    expireTime: new Date(now + 30 * 60_000).toISOString(),
    newSessionExpireTime: new Date(now + 2 * 60_000).toISOString()
  };
  const attempts: { locked: 'full' | 'model'; body: unknown }[] = [
    { locked: 'full', body: { ...base, bidiGenerateContentSetup: setup } },
    { locked: 'model', body: { ...base, bidiGenerateContentSetup: { model: setup.model } } }
  ];
  let lastError = '';
  for (const a of attempts) {
    try {
      const r = await fetch(`${API}/auth_tokens`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(a.body)
      });
      const text = await r.text();
      if (r.ok) {
        const name = (JSON.parse(text) as { name?: string }).name;
        if (name) return { token: name, locked: a.locked };
        lastError = `Gemini token response had no name: ${text.slice(0, 300)}`;
        continue;
      }
      let msg = text.slice(0, 500);
      try {
        msg = (JSON.parse(text) as { error?: { message?: string } }).error?.message ?? msg;
      } catch {}
      lastError = `Gemini ${r.status}: ${msg}`;
      // Auth / quota errors won't be fixed by a smaller body.
      if (r.status === 401 || r.status === 403 || r.status === 429 || /API key/i.test(msg)) break;
      console.warn('[gemini] token mint failed, trying fallback', lastError);
    } catch (e) {
      lastError = `Gemini token request failed: ${e instanceof Error ? e.message : String(e)}`;
      break;
    }
  }
  return { error: lastError };
}
