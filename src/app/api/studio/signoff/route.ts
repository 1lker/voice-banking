import { signoff, studioState } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

/** Bank test team sign-off for one intent: { intent, reviewer, status, comment }. */
export async function POST(req: Request) {
  try {
    const b = (await req.json()) as {
      intent?: string;
      reviewer?: string;
      status?: string;
      comment?: string;
    };
    if (!b.intent) throw new Error('intent is required');
    if (b.status !== 'approved' && b.status !== 'changes_requested')
      throw new Error('status must be approved or changes_requested');
    signoff({
      intent: b.intent,
      reviewer: (b.reviewer ?? '').trim() || 'Bank test team',
      status: b.status,
      comment: (b.comment ?? '').trim()
    });
    return Response.json(studioState());
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
