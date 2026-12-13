import { ringingJobs } from '@/platform/collections/outbound';
import { getBank } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** What a waiting phone screen polls: outbound calls ringing now (optionally for one bank). */
export async function GET(req: Request) {
  const bankId = new URL(req.url).searchParams.get('bankId') ?? undefined;
  const jobs = ringingJobs(bankId).map((j) => ({
    ...j,
    bankName: getBank(j.bankId).name
  }));
  return Response.json({ jobs });
}
