/** Next.js server start hook. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Precompute the Architecture/Methodology live facts (eval suite, shadow replay, benchmarks).
  const { warmLiveFacts } = await import('@/features/research/api/data');
  setTimeout(warmLiveFacts, 15_000);
  // Background simulated callers: real runs of the agent stack, persisted and labelled.
  const { startAccumulator } = await import('@/platform/ops/accumulator');
  startAccumulator();
  // Intent router: embedding index and model connections ready before the first utterance.
  const { keepRouterWarm } = await import('@/platform/catalog/loader');
  setTimeout(() => void keepRouterWarm(), 2_000);
  // Intent catalog: the bank's own added/edited/removed intents (Postgres), before the router warms.
  const { startCustomIntentSync } = await import('@/platform/catalog/custom');
  setTimeout(startCustomIntentSync, 500);
  // Change by talking: shipped pack changes survive a deploy (re-applied from Postgres).
  const { hydrateChanges } = await import('@/platform/ops/policy-change');
  setTimeout(() => void hydrateChanges(), 1_000);
}
