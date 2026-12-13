import { runSuite, SCENARIOS } from '@/platform/evals/suite';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

export function GET() {
  return Response.json({
    scenarios: SCENARIOS.map(({ id, area, title }) => ({ id, area, title }))
  });
}

/**
 * Runs the full suite against every bank pack in isolated runtimes (live demo state untouched).
 * Optional body { bankIds: string[] } limits the run to those packs (Deploy here).
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => null)) as { bankIds?: unknown } | null;
  const bankIds = Array.isArray(body?.bankIds)
    ? body.bankIds.filter((x): x is string => typeof x === 'string')
    : undefined;
  if (bankIds) {
    const known = new Set(rt().banks.map((b) => b.id));
    const unknown = bankIds.filter((id) => !known.has(id));
    if (unknown.length)
      return Response.json({ error: `Unknown bank ${unknown.join(', ')}` }, { status: 400 });
  }
  const t0 = performance.now();
  const results = await runSuite(bankIds?.length ? bankIds : undefined);
  return Response.json({ results, ms: Math.round(performance.now() - t0) });
}
