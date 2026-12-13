import { resetSandbox } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** Restore the sandbox ledgers (demo customers' cards, accounts, transfers) without a restart. Body: { bankIds? }. */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { bankIds?: string[] };
  return Response.json({ ok: true, ...resetSandbox(body.bankIds) });
}
