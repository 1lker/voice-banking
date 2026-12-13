import { LAB_CANDIDATES, addVote, loadVotes, voteSummary } from '@/platform/voice/lab';
import { z } from 'zod';
export const dynamic = 'force-dynamic';

const ids = LAB_CANDIDATES.map((c) => c.id) as [string, ...string[]];
const Vote = z.object({ lineId: z.string(), winner: z.enum(ids), loser: z.enum(ids) });

export async function POST(req: Request) {
  const p = Vote.safeParse(await req.json().catch(() => ({})));
  if (!p.success) return Response.json({ error: p.error.message }, { status: 400 });
  await loadVotes();
  addVote(p.data);
  return Response.json(voteSummary());
}
