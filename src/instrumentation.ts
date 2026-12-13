/** Next.js server start hook. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // Precompute the Architecture/Methodology live facts (eval suite, shadow replay, benchmarks).
  const { warmLiveFacts } = await import('@/features/research/api/data');
  setTimeout(warmLiveFacts, 15_000);
}
