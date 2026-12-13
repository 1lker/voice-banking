import { rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Full call records (with transcript + tool calls) for a bank. */
export function GET(req: Request) {
  const bankId = new URL(req.url).searchParams.get('bankId') ?? rt().activeBankId;
  const calls = [...rt().calls.values()]
    .filter((c) => c.bankId === bankId && !c.seeded)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  return Response.json({ calls });
}
