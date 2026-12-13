import { opsInstructions, opsTools, startOpsSession } from '@/platform/ops/ops-agent';
import { getActiveBank } from '@/platform/runtime/state';
import { GEMINI_DEFAULT_MODEL, buildGeminiSetup } from '@/platform/voice/gemini-setup';
import { mintGeminiToken } from '@/platform/voice/gemini-token';
import { resolveTuning } from '@/platform/voice/tuning';
export const dynamic = 'force-dynamic';

/**
 * Gemini Live session for the OPS agent (bank staff, not customers). Same
 * transport as customer calls; different instructions and tools: it edits the
 * bank pack through the eval gate instead of touching accounts.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as Record<string, string | undefined>;
  const key = process.env.GOOGLE_AI_API_KEY || process.env.GEMINI_API_KEY;
  if (!key)
    return Response.json(
      {
        error: 'GOOGLE_AI_API_KEY (or GEMINI_API_KEY) is not set on the server'
      },
      { status: 503 }
    );
  try {
    const s = startOpsSession({
      bankId: body.bankId ?? getActiveBank().id,
      lang: body.lang === 'en' ? 'en' : body.lang === 'tr' ? 'tr' : undefined,
      speaker: body.speaker,
      role: body.role
    });
    const tuning = resolveTuning(getActiveBank().voice.tuning);
    const model = process.env.GEMINI_LIVE_MODEL || tuning.gemini.model || GEMINI_DEFAULT_MODEL;
    const instructions = opsInstructions(s);
    const setup = buildGeminiSetup({
      model,
      instructions:
        s.lang === 'tr'
          ? `${instructions}\n\nRESPOND IN TURKISH. YOU MUST RESPOND UNMISTAKABLY IN TURKISH.`
          : `${instructions}\n\nRESPOND IN ENGLISH.`,
      tools: opsTools(),
      voice: 'Achird',
      mode: body.mode === 'ptt' ? 'ptt' : 'hands-free',
      silenceMs: 800
    });
    const minted = await mintGeminiToken(key, setup);
    if ('error' in minted) return Response.json({ error: minted.error }, { status: 502 });
    return Response.json({
      callId: s.id,
      lang: s.lang,
      token: minted.token,
      model,
      setup
    });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
