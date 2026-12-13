import { startCall } from '@/platform/runtime/calls';
import { emit } from '@/platform/runtime/state';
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

  const { call, bank, instructions, tools } = await startCall({
    customerId: body.customerId,
    lang: body.lang,
    channel: body.channel ?? 'web',
    mode: body.mode ?? 'ptt'
  });

  const session = {
    type: 'realtime',
    model: process.env.OPENAI_REALTIME_MODEL ?? bank.voice.model,
    instructions,
    tools,
    tool_choice: 'auto',
    audio: {
      input: {
        transcription: {
          model: process.env.OPENAI_TRANSCRIBE_MODEL ?? 'gpt-4o-mini-transcribe',
          language: call.lang
        },
        noise_reduction: { type: call.channel === 'phone' ? 'far_field' : 'near_field' },
        turn_detection:
          call.mode === 'hands-free'
            ? {
                type: 'semantic_vad',
                eagerness: 'high',
                create_response: true,
                interrupt_response: true
              }
            : null
      },
      output: { voice: bank.voice.voice }
    }
  };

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
  emit({
    bankId: bank.id,
    callId: call.id,
    type: 'layer',
    layer: 'voice',
    data: { provider: 'openai-realtime', model: session.model, transport: 'webrtc' }
  });
  return Response.json({
    sdp: await r.text(),
    callId: call.id,
    lang: call.lang,
    providerCallId: r.headers.get('location')?.split('/').pop()
  });
}
