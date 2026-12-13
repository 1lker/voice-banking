import { hydrateVoiceResults, persistence } from '@/platform/evals/voice/results';
import { scenarioCatalog, startVoiceJob, voiceState } from '@/platform/evals/voice/store';
export const dynamic = 'force-dynamic';

/** Voice eval layers (round-trip + voice-to-voice): latest results, per-intent summary, running job. */
export async function GET() {
  await hydrateVoiceResults();
  return Response.json({ ...voiceState(), scenarios: scenarioCatalog(), persistence });
}

/** Start a background job: { layer: 'roundtrip' | 'v2v', bankIds?, sample?, scenarioIds?, provider? } (default provider = the bank's). Poll GET for progress. */
export async function POST(req: Request) {
  // Load earlier results first, so the job's save never overwrites them.
  await hydrateVoiceResults();
  try {
    const body = (await req.json().catch(() => ({}))) as {
      layer?: string;
      bankIds?: string[];
      sample?: number;
      scenarioIds?: string[];
      provider?: string;
    };
    const layer = body.layer === 'v2v' ? 'v2v' : 'roundtrip';
    const job = startVoiceJob({
      layer,
      bankIds: body.bankIds,
      sample: body.sample ? Math.max(1, Math.min(12, Number(body.sample))) : undefined,
      scenarioIds: body.scenarioIds,
      provider:
        body.provider === 'gemini-live' || body.provider === 'openai-realtime'
          ? body.provider
          : undefined
    });
    return Response.json({ job });
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
