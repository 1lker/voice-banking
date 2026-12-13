import { getCatalog } from '@/platform/catalog/loader';
import { routingAccuracy } from '@/platform/catalog/router';
import { allIntents } from '@/platform/catalog/schema';
import { getBank, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

const accCache = new Map<string, { at: number; v: ReturnType<typeof routingAccuracy> }>();

/** GET /api/catalog?bankId&q&domain&status&page&size: the bank's intent catalog, searchable and paged. */
export function GET(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  getBank(bankId);
  const catalog = getCatalog(bankId);
  const q = (u.searchParams.get('q') ?? '').toLocaleLowerCase('tr-TR').trim();
  const domain = u.searchParams.get('domain') ?? '';
  const status = u.searchParams.get('status') ?? '';
  const page = Math.max(0, Number(u.searchParams.get('page') ?? 0));
  const size = Math.min(200, Math.max(10, Number(u.searchParams.get('size') ?? 50)));

  const all = allIntents(catalog);
  const rows = all.filter(
    (i) =>
      (!domain || i.domain === domain) &&
      (!status || i.status === status) &&
      (!q ||
        `${i.id} ${i.label.tr ?? ''} ${i.label.en ?? ''} ${i.examples.join(' ')}`
          .toLocaleLowerCase('tr-TR')
          .includes(q))
  );
  let acc = accCache.get(bankId);
  if (!acc || Date.now() - acc.at > 60_000)
    accCache.set(bankId, (acc = { at: Date.now(), v: routingAccuracy(catalog) }));
  const count = (f: (i: (typeof all)[number]) => boolean) => all.filter(f).length;
  return Response.json({
    bankId,
    version: catalog.version,
    stats: {
      total: all.length,
      live: count((i) => i.status === 'live'),
      shadow: count((i) => i.status === 'shadow'),
      off: count((i) => i.status === 'off'),
      domains: catalog.domains.length,
      routing: { top1: acc.v.top1, top3: acc.v.top3, avgQueryMs: acc.v.avgQueryMs, n: acc.v.n }
    },
    domains: catalog.domains.map((d) => ({
      id: d.id,
      label: d.label,
      n: d.intents.length,
      live: d.intents.filter((i) => i.status === 'live').length
    })),
    total: rows.length,
    page,
    size,
    rows: rows.slice(page * size, page * size + size).map((i) => ({
      id: i.id,
      domain: i.domain,
      label: i.label,
      capability: i.capability,
      status: i.status,
      risk: i.risk,
      source: i.source,
      examples: i.examples.slice(0, 3),
      routed: acc!.v.perIntent[i.id]?.top1 ?? null
    }))
  });
}
