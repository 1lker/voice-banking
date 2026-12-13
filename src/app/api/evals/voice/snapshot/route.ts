import { hydrateVoiceResults } from '@/platform/evals/voice/results';
import { voiceState } from '@/platform/evals/voice/store';
export const dynamic = 'force-dynamic';

/**
 * Results snapshot in the shared evals/results/<tier>.json shape (read by the
 * Architecture/Methodology pages). ?tier=tts_stt | voice. ?full=1 also returns raw runs.
 */
export async function GET(req: Request) {
  await hydrateVoiceResults();
  const url = new URL(req.url);
  const tier = url.searchParams.get('tier') === 'voice' ? 'voice' : 'tts_stt';
  const s = voiceState();
  const model = process.env.OPENAI_REALTIME_MODEL ?? 'bank pack voice.model';
  if (tier === 'tts_stt') {
    const cases = s.roundtrip.filter((c) => !c.inconclusive);
    return Response.json({
      tier,
      ranAt:
        cases
          .map((c) => c.ranAt ?? '')
          .sort()
          .pop() || null,
      model,
      passed: cases.filter((c) => c.passed).length,
      total: cases.length,
      scenarios: cases.map((c) => ({
        id: c.id,
        bank: c.bankId,
        intent: c.intent,
        passed: c.passed,
        reason: c.passed
          ? undefined
          : c.checks
              .filter((x) => !x.ok)
              .map((x) => `${x.label}: expected ${x.expected}, heard ${x.heard}`)
              .join('; ') || c.error,
        latencyMs: { total: c.ms }
      })),
      ...(url.searchParams.get('full') ? { raw: s.roundtrip } : {})
    });
  }
  const runs = s.v2v;
  return Response.json({
    tier,
    ranAt: runs[0]?.startedAt ?? null,
    model,
    passed: runs.filter((r) => r.passed).length,
    total: runs.length,
    scenarios: runs.map((r) => ({
      id: r.scenarioId,
      bank: r.bankId,
      intent: r.intent,
      passed: r.passed,
      reason: r.passed
        ? undefined
        : [
            ...r.hard
              .filter((h) => !h.passed)
              .map((h) => h.label + (h.detail ? ` (${h.detail})` : '')),
            ...(r.judge && !r.judge.taskSuccess ? ['judge: task not achieved'] : []),
            r.error
          ]
            .filter(Boolean)
            .join('; '),
      latencyMs: {
        endOfSpeechToFirstAudio: r.latency.p50,
        toolRoundTrip: r.toolMsP50,
        total: r.ms
      }
    })),
    ...(url.searchParams.get('full') ? { raw: runs } : {})
  });
}
