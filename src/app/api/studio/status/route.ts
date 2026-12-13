import { rt } from '@/platform/runtime/state';
import { pipelineStatus } from '@/platform/studio/store';
export const dynamic = 'force-dynamic';

/** Pipeline status for a bank (defaults to the active bank). */
export function GET(req: Request) {
  const bankId = new URL(req.url).searchParams.get('bankId') ?? rt().activeBankId;
  try {
    return Response.json(pipelineStatus(bankId));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : String(e) }, { status: 404 });
  }
}
