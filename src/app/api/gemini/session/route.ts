import { startCall } from '@/platform/runtime/calls';
import { emit, getActiveBank } from '@/platform/runtime/state';
import { resolveRequestBankId } from '@/platform/runtime/tenant';
import {
  GEMINI_DEFAULT_MODEL,
  GEMINI_DEFAULT_VOICE,
  buildGeminiSetup
} from '@/platform/voice/gemini-setup';
import { mintGeminiToken as mintToken } from '@/platform/voice/gemini-token';
import { resolveTuning } from '@/platform/voice/tuning';
export const dynamic = 'force-dynamic';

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
      {
        error: 'GOOGLE_AI_API_KEY (or GEMINI_API_KEY) is not set on the server'
      },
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
    data: {
      provider: 'gemini-live',
      model,
      transport: 'websocket',
      locked: minted.locked
    }
  });
  return Response.json({
    callId: call.id,
    lang: call.lang,
    token: minted.token,
    model,
    setup
  });
}
