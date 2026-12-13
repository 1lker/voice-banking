import { startCall } from '@/platform/runtime/calls';
import { emit } from '@/platform/runtime/state';
import { resolveRequestBankId } from '@/platform/runtime/tenant';
import {
  conversationToken,
  elevenCallPrompt,
  ensureAgent,
  ensureVoice
} from '@/platform/voice/elevenlabs';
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
  // Request-scoped bank, same rule as the OpenAI route: body.bankId, tenant host, active bank.
  const target = resolveRequestBankId(req, body.bankId);
  if ('error' in target) return Response.json({ error: target.error }, { status: 400 });
  try {
    const { call, bank, instructions, tools } = await startCall({
      bankId: target.bankId,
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
            prompt: elevenCallPrompt(instructions)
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
