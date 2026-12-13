import snapshot from '@/platform/catalog/eval/snapshot.json';
import { runOodEval, summarize, type EvalReport } from '@/platform/catalog/eval/run';
import { getCatalogEntry, routeDecision, routerStatus } from '@/platform/catalog/loader';
import type { StageName } from '@/platform/catalog/cascade';
import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const g = globalThis as unknown as { __vbRouterEval?: Map<string, EvalReport> };
const last = (g.__vbRouterEval ??= new Map());

/** GET: the last live run for this bank (if any) plus the snapshot committed with the code. */
export function GET(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  const strip = (r: EvalReport | undefined, rows: boolean) =>
    r ? (rows ? r : { ...r, rows: undefined }) : null;
  const rows = u.searchParams.get('rows') === '1';
  return Response.json({
    bankId,
    live: strip(last.get(bankId), rows),
    snapshot: strip(snapshot as unknown as EvalReport, rows),
    router: routerStatus(bankId)
  });
}

/**
 * POST {bankId?, split?: 'test'|'dev'|'all', maxStage?, raw?}: run the
 * out-of-distribution set through the cascade on this server and report the
 * real numbers (accuracy, wrong routes, abstains, latency per stage).
 */
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const bankId: string = body.bankId || rt().activeBankId;
  const split: 'test' | 'dev' | 'all' = body.split ?? 'test';
  const maxStage: StageName | undefined = body.maxStage;
  getCatalogEntry(bankId);
  const raw: unknown[] = [];
  const rows = await runOodEval(
    async (text) => {
      const d = await routeDecision(bankId, text, { maxStage, wait: true });
      if (body.raw) raw.push({ say: text, stages: d.stages, candidates: d.candidates });
      return d;
    },
    { split, concurrency: 4 }
  );
  const st = routerStatus(bankId);
  const report = summarize(rows, {
    mode: maxStage ? `cascade up to ${maxStage}` : 'full cascade',
    models: { embed: st.embedModel, judge: st.judgeModel },
    split
  });
  if (!maxStage && split === 'test') last.set(bankId, report);
  return Response.json({
    ...report,
    raw: body.raw ? raw : undefined,
    router: st
  });
}
