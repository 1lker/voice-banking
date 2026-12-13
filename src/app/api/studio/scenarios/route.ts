import { generate, reviewScenario, studioState } from '@/platform/studio/store';
import type { Decision, ScenarioReview } from '@/platform/studio/types';
export const dynamic = 'force-dynamic';

const STATUSES = ['pending', 'approved', 'edited', 'rejected'];
const DECISIONS = ['allow', 'confirm', 'deny', 'escalate', 'info'];

/**
 * Scenario co-evaluation loop.
 * { action: 'generate' } builds scenarios from the sources;
 * { action: 'review', id? | intent?, status, expected?, says?, reviewer?, comment? } records the bank's review.
 */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as Record<string, string | undefined>;
    if (b.action === 'generate') await generate();
    else if (b.action === 'review') {
      if (!STATUSES.includes(b.status ?? '')) throw new Error('invalid status');
      if (b.expected && !DECISIONS.includes(b.expected)) throw new Error('invalid expected');
      reviewScenario({
        id: b.id,
        intent: b.intent,
        status: b.status as ScenarioReview,
        expected: b.expected as Decision | undefined,
        says: b.says,
        reviewer: b.reviewer,
        comment: b.comment
      });
    } else throw new Error('action must be generate or review');
    return Response.json(studioState());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
