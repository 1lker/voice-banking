import { runSuite, SCENARIOS } from '@/platform/evals/suite';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    scenarios: SCENARIOS.map(({ id, area, title }) => ({ id, area, title }))
  });
}

/** Runs the full suite against every bank pack in isolated runtimes (live demo state untouched). */
export async function POST() {
  const t0 = performance.now();
  const results = await runSuite();
  return Response.json({ results, ms: Math.round(performance.now() - t0) });
}
