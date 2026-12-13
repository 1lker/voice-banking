import { ACTIONS } from '@/platform/actions/registry';
import { customState, customSummary, hydrateCustomIntents } from '@/platform/catalog/custom';
import { getCatalog } from '@/platform/catalog/loader';
import { cachedRoutingAccuracy } from '@/platform/catalog/router';
import { CAPABILITIES, allIntents } from '@/platform/catalog/schema';
import { getBank, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

/** GET /api/catalog?bankId&q&domain&status&page&size: the bank's intent catalog, searchable and paged. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  const bank = getBank(bankId);
  // Edits made on another instance (dev and demo share the database) show up here.
  await hydrateCustomIntents();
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
  const acc = { v: cachedRoutingAccuracy(bankId, catalog) };
  const count = (f: (i: (typeof all)[number]) => boolean) => all.filter(f).length;
  return Response.json({
    bankId,
    version: catalog.version,
    stats: {
      total: all.length,
      live: count((i) => i.status === 'live'),
      shadow: count((i) => i.status === 'shadow'),
      off: count((i) => i.status === 'off'),
      shipped: count((i) => i.source === 'shipped'),
      seed: count((i) => i.source === 'seed'),
      compiled: count((i) => i.source === 'compiled'),
      custom: count((i) => i.source === 'custom'),
      domains: catalog.domains.length,
      routing: {
        top1: acc.v.top1,
        top3: acc.v.top3,
        avgQueryMs: acc.v.avgQueryMs,
        n: acc.v.n
      }
    },
    domains: catalog.domains.map((d) => ({
      id: d.id,
      label: d.label,
      n: d.intents.length,
      live: d.intents.filter((i) => i.status === 'live').length
    })),
    custom: customSummary(bankId),
    // What an intent can map to: a platform tool (on or off in this bank's pack), an approved answer, or a person.
    capabilities: CAPABILITIES.map((c) => ({
      key: c,
      tool: ACTIONS[c]?.name ?? null,
      enabled: ACTIONS[c] ? !!bank.actions[c]?.enabled : true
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
      routed: acc.v.perIntent[i.id]?.top1 ?? null,
      custom: ((c) => (c ? { added: c.added, edited: c.edited, approved: !!c.approval } : null))(
        customState(bankId, i.id)
      )
    }))
  });
}
