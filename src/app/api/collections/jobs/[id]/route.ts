import { declineJob, getJob } from '@/platform/collections/outbound';
export const dynamic = 'force-dynamic';

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const job = getJob((await params).id);
  return job ? Response.json({ job }) : Response.json({ error: 'not found' }, { status: 404 });
}

/** The phone declined (or let ring out): logs NO_ANSWER to the core. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { action } = (await req.json().catch(() => ({}))) as { action?: string };
  const job = await declineJob(
    (await params).id,
    action === 'no_answer' ? 'no_answer' : 'declined'
  );
  return job ? Response.json({ job }) : Response.json({ error: 'not found' }, { status: 404 });
}
