import { startCall } from '@/platform/runtime/calls';
import { emit } from '@/platform/runtime/state';
import { conversationToken, ensureAgent, ensureVoice } from '@/platform/voice/elevenlabs';
export const dynamic = 'force-dynamic';

/**
 * Session bootstrap for ElevenLabs Agents. Starts the call (instructions + tools
 * from the bank pack), makes sure the bank's ElevenLabs agent exists with our
 * tools as client tools, and returns a short-lived WebRTC conversation token
 * plus per-call overrides. The API key never reaches the browser.
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!process.env.ELEVENLABS_API_KEY)
    return Response.json({ error: 'ELEVENLABS_API_KEY is not set on the server' }, { status: 503 });
  try {
    const { call, bank, instructions, tools } = await startCall({
      outboundId: typeof body.outboundId === 'string' ? body.outboundId : undefined,
      customerId: body.customerId,
      lang: body.lang,
      channel: body.channel ?? 'web',
      mode: body.mode ?? 'hands-free',
      provider: 'elevenlabs'
    });
    const [agentId, voiceId] = await Promise.all([
      ensureAgent(bank, tools),
      ensureVoice(bank, call.lang)
    ]);
    const token = await conversationToken(agentId);
    call.model = 'elevenlabs-agents';
    emit({
      bankId: bank.id,
      callId: call.id,
      type: 'layer',
      layer: 'voice',
      data: { provider: 'elevenlabs', agentId, voiceId, transport: 'webrtc' }
    });
    return Response.json({
      callId: call.id,
      lang: call.lang,
      token,
      tools: tools.map((t) => t.name),
      overrides: {
        agent: {
          prompt: {
            prompt: `${instructions}\n\n# Start\nWhen you receive "[call connected]", greet the caller as described in Opening. Never read bracketed system notes aloud.\n\n# Expressive delivery (ElevenLabs voice)\nYou may add a few audio tags in square brackets to shape delivery, at most one per sentence, placed before the words they colour: [warmly], [reassuring], [softly], [short pause], [thoughtful], [sighs softly], [light laugh]. Use [short pause] before a key amount. Never put a tag inside an amount, digit sequence or name, and never in the disclosure.`
          },
          firstMessage: '',
          language: call.lang
        },
        tts: { voiceId }
      }
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
