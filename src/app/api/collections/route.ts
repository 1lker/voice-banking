import { atLocalTime } from '@/platform/collections/compliance';
import { collectionsBoard } from '@/platform/collections/outbound';
import { getAdapter, rt } from '@/platform/runtime/state';
import { bankIdFromRequest } from '@/platform/runtime/tenant';
export const dynamic = 'force-dynamic';

/**
 * Collections console data: overdue cases from the bank's core with live
 * pre-dial checks, recent outbound calls and dispositions logged to the core.
 * ?at=HH:MM evaluates the checks as if the customer's clock showed that time.
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const bankId = url.searchParams.get('bankId') ?? bankIdFromRequest(req) ?? rt().activeBankId;
  const lang =
    url.searchParams.get('lang') === 'en'
      ? 'en'
      : url.searchParams.get('lang') === 'tr'
        ? 'tr'
        : undefined;
  const atParam = url.searchParams.get('at');
  const adapter = getAdapter(bankId);
  const first = (await adapter.collections?.listCases())?.[0];
  const at =
    atParam && /^\d{2}:\d{2}$/.test(atParam) && first
      ? atLocalTime(atParam, first.timezone)
      : undefined;
  const board = await collectionsBoard(bankId, { at, lang });
  if (!board)
    return Response.json(
      { error: 'Collections mode is not enabled for this bank' },
      { status: 404 }
    );
  const raw = Object.fromEntries(
    await Promise.all(
      board.cases.map(
        async (c) =>
          [c.case.customerId, await adapter.collections!.rawCase(c.case.customerId)] as const
      )
    )
  );
  return Response.json({ ...board, adapter: adapter.id, raw, at: at?.toISOString() });
}
