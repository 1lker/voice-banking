import { listRuns } from '@/platform/audit/runs';
import { accumulateOnce, accumulatorStatus } from '@/platform/ops/accumulator';
export const dynamic = 'force-dynamic';

/** Background simulated callers: schedule and the batches they produced. */
export async function GET() {
  return Response.json({ ...accumulatorStatus(), runs: await listRuns('persona', 30) });
}

/** Place one batch of simulated-caller calls now (same path as the schedule). */
export function POST() {
  try {
    return Response.json(accumulateOnce());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
