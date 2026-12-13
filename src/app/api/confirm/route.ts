import { resolveConfirmation } from '@/platform/runtime/orchestrator';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  const { confirmationId, approved } = await req.json();
  return Response.json(await resolveConfirmation(confirmationId, !!approved, 'screen'));
}
