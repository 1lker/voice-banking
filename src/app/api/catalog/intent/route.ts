import { ACTIONS } from '@/platform/actions/registry';
import { customState, hydrateCustomIntents } from '@/platform/catalog/custom';
import { getCatalog, getCatalogEntry, routeUtterance } from '@/platform/catalog/loader';
import { buildIndex, query } from '@/platform/catalog/router';
import { listGuards } from '@/platform/guards/run';
import { INTENT_GATE_MIN_SCORE } from '@/platform/policy/engine';
import { getBank, rt } from '@/platform/runtime/state';
export const dynamic = 'force-dynamic';

const POLICY_KEY: Record<
  string,
  'card' | 'dispute' | 'fees' | 'credentials' | 'cardLimit' | undefined
> = {
  card_freeze: 'card',
  dispute_charge: 'dispute',
  fee_explain: 'fees',
  password_reset: 'credentials',
  card_limit: 'cardLimit'
};

/** GET /api/catalog/intent?bankId&id: everything about one intent, for the detail panel. */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const bankId = u.searchParams.get('bankId') || rt().activeBankId;
  const id = u.searchParams.get('id') ?? '';
  const bank = getBank(bankId);
  await hydrateCustomIntents();
  const entry = getCatalogEntry(bankId);
  const it = entry.byId.get(id);
  if (!it) return Response.json({ error: `unknown intent ${id}` }, { status: 404 });

  const action = ACTIONS[it.capability];
  const pk = POLICY_KEY[it.capability];

  // Eval 1: each example routed against the full catalog.
  const examples = it.examples.map((say) => {
    const r = routeUtterance(bankId, say, 3);
    return {
      say,
      top: r.hits[0]?.intentId ?? '',
      score: r.hits[0]?.score ?? 0,
      ok: r.hits[0]?.intentId === id,
      ms: r.ms
    };
  });
  // Eval 2: held-out check (last example removed from the index, as in the eval suite).
  const lastIdx = it.examples.length - 1;
  let heldOut: { say: string; top: string; ok1: boolean; ok3: boolean } | null = null;
  if (it.examples.length >= 2) {
    const idx = buildIndex(entry.catalog, {
      holdOut: (iid, _e, i) => iid === id && i === lastIdx
    });
    const r = query(idx, it.examples[lastIdx], 3);
    heldOut = {
      say: it.examples[lastIdx],
      top: r[0]?.intentId ?? '',
      ok1: r[0]?.intentId === id,
      ok3: r.some((x) => x.intentId === id)
    };
  }
  // Eval 3: the intent's own eval cases.
  const cases = (it.evals ?? []).map((e) => {
    const got = routeUtterance(bankId, e.say, 3).hits.map((h) => h.intentId);
    return {
      say: e.say,
      want: e.expect.intent ?? id,
      got: got[0] ?? '',
      ok: got.includes(e.expect.intent ?? id)
    };
  });

  const perBank = rt().banks.map((b) => {
    const x = getCatalog(b.id) && getCatalogEntry(b.id).byId.get(id);
    return {
      bankId: b.id,
      name: b.name,
      status: x?.status ?? null,
      actionEnabled: !!b.actions[it.capability]?.enabled
    };
  });

  return Response.json({
    bankId,
    intent: {
      id: it.id,
      domain: it.domain,
      domainLabel: entry.catalog.domains.find((d) => d.id === it.domain)?.label,
      label: it.label,
      description: it.description,
      capability: it.capability,
      status: it.status,
      risk: it.risk,
      examples: it.examples,
      answer: it.answer,
      policyRefs: it.policyRefs,
      source: it.source,
      sourceCalls: it.sourceCalls
    },
    action: action
      ? {
          key: it.capability,
          tool: action.name,
          description: action.description,
          enabled: !!bank.actions[it.capability]?.enabled
        }
      : {
          key: it.capability,
          tool: it.capability === 'faq' ? 'lookup_intent (approved answer)' : 'human_handoff',
          description: null,
          enabled: true
        },
    policy: {
      gate: `global.intent_live: runs live only when status is live (router score ≥ ${INTENT_GATE_MIN_SCORE})`,
      global: [
        'global.customer_flags',
        'global.trigger_phrases',
        'global.action_enabled',
        'global.intent_live'
      ],
      bankRules: pk ? { section: `policy.${pk}`, values: bank.policy[pk] } : null,
      escalation: bank.policy.escalation
    },
    guards: listGuards(bankId).filter((g) => g.stage !== 'action.before' || action),
    evals: { examples, heldOut, cases },
    perBank,
    custom: customState(bankId, id)
  });
}
