import { getCatalog } from '@/platform/catalog/loader';
import { cachedRoutingAccuracy } from '@/platform/catalog/router';
import { allIntents } from '@/platform/catalog/schema';
import { getBank, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** GET /api/catalog/intent?bankId&id: one intent in full, for the catalog detail panel. */
export function GET(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  const id = u.searchParams.get('id') ?? '';
  getBank(bankId);
  const catalog = getCatalog(bankId);
  const intent = allIntents(catalog).find((i) => i.id === id);
  if (!intent) return Response.json({ error: 'intent not found' }, { status: 404 });
  const domain = catalog.domains.find((d) => d.id === intent.domain);
  const routed = cachedRoutingAccuracy(bankId, catalog).perIntent[id] ?? null;
  return Response.json({ ...intent, domainLabel: domain?.label ?? {}, routed });
}
