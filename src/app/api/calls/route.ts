import { listCalls } from '@/platform/audit/call-detail';
import { sweepStaleCalls } from '@/platform/runtime/calls';
import { rt } from '@/platform/runtime/state';
import { bankIdFromRequest } from '@/platform/runtime/tenant';
export const dynamic = 'force-dynamic';

/**
 * Full call records (with transcript + tool calls) for a bank.
 * ?history=1 also includes calls persisted in Postgres (DATABASE_URL) from earlier runs.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const bankId = url.searchParams.get('bankId') ?? bankIdFromRequest(req) ?? rt().activeBankId;
  sweepStaleCalls();
  if (url.searchParams.get('history') === '1')
    return Response.json({
      calls: await listCalls(bankId, { peopleOnly: url.searchParams.get('who') === 'people' })
    });
  const calls = [...rt().calls.values()]
    .filter((c) => c.bankId === bankId && !c.synthetic)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return Response.json({ calls });
}
