import { hydratePersonaResults, personaStore } from '@/platform/evals/persona/store';
import { wilson } from '@/platform/evals/voice/persona-voice';
export const dynamic = 'force-dynamic';

const median = (xs: number[]) => {
  if (!xs.length) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

/**
 * Spoken persona runs (persona library, voice channel): pass rate per provider with
 * sample size and a 95% Wilson interval, plus slices by category, voice profile and language.
 * Start runs with POST /api/evals/persona { channel: 'voice', providers, repeats, ... }.
 */
export async function GET(req: Request) {
  await hydratePersonaResults();
  const since = new URL(req.url).searchParams.get('since') ?? '';
  const runs = personaStore().runs.filter((r) => r.channel === 'voice' && r.startedAt >= since);
  const slice = (key: (r: (typeof runs)[number]) => string) => {
    const m = new Map<string, typeof runs>();
    for (const r of runs) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
    return Object.fromEntries(
      [...m].map(([k, rs]) => {
        const ok = rs.filter((r) => r.passed && !r.error).length;
        const scored = rs.filter((r) => !r.error).length;
        const ci = wilson(ok, scored);
        return [
          k,
          {
            n: scored,
            errors: rs.length - scored,
            passed: ok,
            rate: scored ? ok / scored : undefined,
            ci95: ci,
            firstAudioP50: median(
              rs.map((r) => r.voice?.latency?.p50).filter((x): x is number => x !== undefined)
            )
          }
        ];
      })
    );
  };
  return Response.json({
    total: runs.length,
    byProvider: slice((r) => r.provider ?? '?'),
    byProviderLang: slice((r) => `${r.provider ?? '?'}·${r.lang}`),
    byCategory: slice((r) => `${r.provider ?? '?'}·${r.category}`),
    byProfile: slice((r) => `${r.provider ?? '?'}·${r.voice?.profile ?? '?'}`),
    runs: runs
      .slice(-300)
      .reverse()
      .map((r) => ({
        id: r.id,
        personaId: r.personaId,
        title: r.title,
        category: r.category,
        lang: r.lang,
        bankId: r.bankId,
        provider: r.provider,
        profile: r.voice?.profile,
        noise: r.voice?.noise,
        latency: r.voice?.latency,
        hasRecording: r.voice?.hasRecording,
        passed: r.passed,
        error: r.error,
        startedAt: r.startedAt,
        issues: (r.judge?.issues ?? []).slice(0, 3).map((i) => `${i.severity}: ${i.why}`),
        checks: r.findings
          .filter((f) => f.source === 'check')
          .map((f) => f.label)
          .slice(0, 3)
      }))
  });
}
