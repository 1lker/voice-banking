import { startCall } from '@/platform/runtime/calls';
import { emit } from '@/platform/runtime/state';
import { sidebandEnabled, startSideband } from '@/platform/voice/sideband';
import { buildRealtimeSession } from '@/platform/voice/tuning';
import { resolveRequestBankId } from '@/platform/runtime/tenant';
export const dynamic = 'force-dynamic';

/**
 * WebRTC signalling for OpenAI Realtime (unified interface).
 * Browser sends its SDP offer; we attach instructions + tools generated from
 * the bank config and forward to OpenAI with the server-side key. The key never
 * reaches the browser; audio then flows browser <-> OpenAI directly.
 */
export async function POST(req: Request) {
  const body = await req.json();
  const key = process.env.OPENAI_API_KEY;
  if (!key)
    return Response.json({ error: 'OPENAI_API_KEY is not set on the server' }, { status: 503 });

  // Request-scoped bank: body.bankId, then the tenant subdomain, then the global active bank.
  const target = resolveRequestBankId(req, body.bankId);
  if ('error' in target) return Response.json({ error: target.error }, { status: 400 });
  const { call, bank, instructions, tools } = await startCall({
    outboundId: typeof body.outboundId === 'string' ? body.outboundId : undefined,
    bankId: target.bankId,
    customerId: body.customerId,
    lang: body.lang,
    channel: body.channel ?? 'web',
    mode: body.mode ?? 'ptt'
  });

  const session = buildRealtimeSession({
    bank,
    lang: call.lang,
    channel: call.channel,
    mode: call.mode,
    instructions,
    tools,
    env: {
      model: process.env.OPENAI_REALTIME_MODEL,
      transcribeModel: process.env.OPENAI_TRANSCRIBE_MODEL
    }
  });
  call.model = session.model;

  const fd = new FormData();
  fd.set('sdp', body.sdp);
  fd.set('session', JSON.stringify(session));
  const r = await fetch('https://api.openai.com/v1/realtime/calls', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}` },
    body: fd
  });
  if (!r.ok) {
    const err = await r.text();
    return Response.json({ error: `OpenAI ${r.status}: ${err}` }, { status: 502 });
  }
  // Server-side audit trail: attach a sideband WebSocket to the same call (log only, never blocks).
  const sidebandCallId = r.headers.get('location')?.split('/').pop();
  if (sidebandCallId && sidebandEnabled())
    void startSideband({
      callId: call.id,
      bankId: bank.id,
      providerCallId: sidebandCallId,
      apiKey: key
    }).catch((e) => console.warn('[sideband] start failed', e));
  emit({
    bankId: bank.id,
    callId: call.id,
    type: 'layer',
    layer: 'voice',
    data: {
      provider: 'openai-realtime',
      model: session.model,
      transport: 'webrtc',
      voice: session.audio.output.voice,
      turnDetection: session.audio.input.turn_detection?.type ?? 'push-to-talk'
    }
  });
  return Response.json({
    sdp: await r.text(),
    callId: call.id,
    lang: call.lang,
    providerCallId: r.headers.get('location')?.split('/').pop()
  });
}
