import 'server-only';
import YAML from 'yaml';
import { ACTIONS } from '../actions/registry';
import { getCatalog, mergeCatalogs, overlayCatalog, routeFast } from '../catalog/loader';
import { allIntents, type Intent, type IntentCatalog } from '../catalog/schema';
import type { BankConfig } from '../config/schema';
import { SCENARIOS, runScenario, type EvalResult } from '../evals/suite';
import { emit, getBank, newId, registeredBanks, rt } from '../runtime/state';
import { collectGaps } from './gaps';
import {
  OpsError,
  bumpPackVersion,
  channelsOf,
  gateBase,
  lineDiff,
  persistChange,
  store,
  useConfig,
  type ChannelCheck,
  type EvalGate,
  type PolicyChange,
  type Propagation,
  type Provenance
} from './policy-change';
import type { GeneratedScenario } from './scenario-gen';

/**
 * Teaching from a handoff gap: map what callers asked for to a platform
 * capability the bank already has (or switch it on), make it live, store the
 * bank's own instruction as the guidance the agent gets, and prove it by
 * replaying the original handoff calls. Same gate, same test-team approval,
 * same one-step ship to every channel as a rule change.
 */

export interface TeachSpec {
  gapKey: string;
  intentId: string;
  isNew: boolean;
  domain: string;
  domainLabel: { tr?: string; en?: string };
  label: { tr?: string; en?: string };
  actionKey: string;
  tool: string;
  /** The bank pack had this action switched off; teaching switches it on. */
  enableAction: boolean;
  /** The bank's own instruction, handed to the agent with the tool (lookup_intent answer). */
  guidance: { tr?: string; en?: string };
  examples: string[];
  before: {
    status?: Intent['status'];
    capability?: string;
    answer?: Intent['answer'];
    actionEnabled: boolean;
  };
  replay: { callId: string; utterance: string; customerName: string; simulated: boolean }[];
}

function intentOf(bankId: string, id: string) {
  return allIntents(getCatalog(bankId)).find((i) => i.id === id);
}

function overlayFor(bankId: string, t: TeachSpec, side: 'before' | 'after'): IntentCatalog {
  const cur = intentOf(bankId, t.intentId);
  const base: Intent = cur
    ? { ...cur }
    : ({
        id: t.intentId,
        label: t.label,
        capability: t.actionKey as Intent['capability'],
        status: 'off',
        risk: 'low',
        examples: [],
        policyRefs: [],
        source: 'shipped'
      } as Intent);
  const intent: Intent =
    side === 'after'
      ? {
          ...base,
          label: t.isNew ? t.label : base.label,
          capability: t.actionKey as Intent['capability'],
          status: 'live',
          answer: t.guidance,
          examples: [...new Set([...(cur?.examples ?? []), ...t.examples])],
          source: 'shipped'
        }
      : {
          ...base,
          status: t.isNew ? 'off' : (t.before.status ?? 'off'),
          capability: (t.before.capability ?? base.capability) as Intent['capability'],
          answer: t.before.answer
        };
  delete (intent as { domain?: string }).domain;
  return {
    bankId,
    version: 1,
    domains: [{ id: t.domain, label: t.domainLabel, intents: [intent] }]
  };
}

function candidateCatalog(bankId: string, t: TeachSpec) {
  return mergeCatalogs(getCatalog(bankId), overlayFor(bankId, t, 'after'));
}

function teachYaml(bankId: string, t: TeachSpec, side: 'before' | 'after', actionOn: boolean) {
  const o = overlayFor(bankId, t, side).domains[0].intents[0];
  return YAML.stringify(
    {
      actions: { [t.actionKey]: { enabled: actionOn } },
      catalog: {
        [t.intentId]: {
          status: o.status,
          capability: o.capability,
          ...(o.answer?.tr || o.answer?.en ? { answer: o.answer } : {}),
          examples: o.examples.slice(-8)
        }
      }
    },
    { lineWidth: 0 }
  );
}

const slug = (s: string) =>
  s
    .toLocaleLowerCase('tr-TR')
    .replace(/[çğıöşü]/g, (c) => ({ ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u' })[c] ?? c)
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '')
    .slice(0, 32);

export async function proposeTeach(input: {
  bankId: string;
  gapKey: string;
  instruction?: string;
  actionKey?: string;
  provenance: Omit<Provenance, 'utterance'> & { utterance?: string };
}): Promise<PolicyChange> {
  const bank = getBank(input.bankId);
  const gap = (await collectGaps(bank.id)).find((g) => g.key === input.gapKey);
  if (!gap)
    throw new OpsError(
      'That handoff gap is gone (already taught?)',
      404,
      'Bu boşluk artık yok (zaten öğretilmiş olabilir).'
    );
  const actionKey = input.actionKey ?? gap.teach.actionKey;
  if (!actionKey || !ACTIONS[actionKey])
    throw new OpsError(
      'No platform capability can do this yet: it needs engineering (platform backlog).',
      422,
      'Bunu yapabilecek bir platform yeteneği henüz yok: mühendislik gerekiyor (platform listesine eklendi).'
    );
  const lang = bank.defaultLanguage === 'en' ? 'en' : 'tr';
  const existing = gap.intentId ? intentOf(bank.id, gap.intentId) : undefined;
  // Reuse the routed intent when it is about this capability (or has none); otherwise a new one.
  const reuse =
    existing &&
    (existing.capability === actionKey || ['faq', 'handoff'].includes(existing.capability));
  const domain = reuse
    ? (existing as Intent & { domain: string }).domain
    : actionKey.startsWith('card')
      ? 'cards'
      : 'ops';
  const domainDef = getCatalog(bank.id).domains.find((d) => d.id === domain);
  const instruction = (input.instruction ?? '').trim();
  const sample = gap.calls[0]?.utterance ?? '';
  const intentId = reuse ? existing!.id : `${domain}.taught_${slug(sample || actionKey)}`;
  const labelText = instruction
    ? instruction.slice(0, 70)
    : `${ACTIONS[actionKey].name}: ${sample.slice(0, 50)}`;
  const t: TeachSpec = {
    gapKey: gap.key,
    intentId,
    isNew: !reuse,
    domain,
    domainLabel: domainDef?.label ?? { tr: domain, en: domain },
    label: reuse ? existing!.label : { tr: labelText, en: labelText },
    actionKey,
    tool: ACTIONS[actionKey].name,
    enableAction: !bank.actions[actionKey]?.enabled,
    guidance: instruction ? { [lang]: `Bankanın talimatı: ${instruction}` } : {},
    examples: [...new Set(gap.calls.map((c) => c.utterance))].slice(0, 12),
    before: {
      status: existing && reuse ? existing.status : undefined,
      capability: existing && reuse ? existing.capability : undefined,
      answer: existing && reuse ? existing.answer : undefined,
      actionEnabled: !!bank.actions[actionKey]?.enabled
    },
    replay: gap.calls.slice(0, 6).map((c) => ({
      callId: c.callId,
      utterance: c.utterance,
      customerName: c.customerName,
      simulated: c.simulated
    }))
  };
  if (lang === 'tr' && instruction) t.guidance.en = `Bank's instruction: ${instruction}`;
  const provenance: Provenance = {
    ...input.provenance,
    utterance: instruction || `Teach: ${sample}`
  };
  const before = teachYaml(bank.id, t, 'before', t.before.actionEnabled);
  const after = teachYaml(bank.id, t, 'after', true);
  const c: PolicyChange = {
    id: newId('chg'),
    kind: 'intent',
    teach: t,
    bankId: bank.id,
    status: 'proposed',
    createdAt: new Date().toISOString(),
    provenance,
    edits: [],
    summary: {
      tr: `${bank.name} · "${sample.slice(0, 60)}" artık ${t.tool} ile çözülüyor${t.enableAction ? ' (aksiyon açıldı)' : ''}`,
      en: `${bank.name} · "${sample.slice(0, 60)}" is now handled with ${t.tool}${t.enableAction ? ' (action switched on)' : ''}`
    },
    diff: lineDiff(before, after, 40),
    engine: 'teach'
  };
  store().changes.push(c);
  persistChange(c);
  emit({
    bankId: bank.id,
    type: 'bank.updated',
    layer: 'ops',
    data: { change: c.id, status: c.status }
  });
  return c;
}

/** Plain-language outcome of one utterance against a catalog. */
function outcome(
  bank: BankConfig,
  catalog: IntentCatalog | string,
  text: string,
  actionsOn: Record<string, boolean>
) {
  const d = routeFast(catalog, text);
  const byId = new Map(
    allIntents(typeof catalog === 'string' ? getCatalog(catalog) : catalog).map((i) => [i.id, i])
  );
  const it = d.intentId ? byId.get(d.intentId) : undefined;
  if (d.decision !== 'route' || !it)
    return { resolved: false, text: 'handed to a person (no intent matched)' };
  if (it.status !== 'live')
    return { resolved: false, text: `handed to a person (${it.id} is ${it.status})` };
  const action = ACTIONS[it.capability];
  if (!action) return { resolved: false, text: `handed to a person (${it.id} has no tool)` };
  if (!actionsOn[it.capability])
    return { resolved: false, text: `handed to a person (${action.name} is off for ${bank.name})` };
  return {
    resolved: true,
    intentId: it.id,
    text: `routes to ${it.id} (live) → agent uses ${action.name}`
  };
}

export async function evaluateTeach(c: PolicyChange): Promise<EvalGate> {
  const t = c.teach!;
  const t0 = performance.now();
  const bank = getBank(c.bankId);
  const liveOn = Object.fromEntries(Object.entries(bank.actions).map(([k, v]) => [k, !!v.enabled]));
  const candOn = { ...liveOn, [t.actionKey]: true };
  const cand = candidateCatalog(bank.id, t);
  // 1. Replay the handoff calls and the taught examples: before = handoff, after = handled.
  const utterances = [...new Set([...t.replay.map((r) => r.utterance), ...t.examples])].slice(
    0,
    10
  );
  const generated: GeneratedScenario[] = utterances.map((u, i) => {
    const b = outcome(bank, bank.id, u, liveOn);
    const a = outcome(bank, cand, u, candOn);
    return {
      id: `replay.${i + 1}`,
      title: {
        tr: `“${u}” → önce: ${b.text}; sonra: ${a.text}`,
        en: `“${u}” → before: ${b.text}; after: ${a.text}`
      },
      expect: 'allow',
      before: b.resolved ? 'allow' : 'escalate',
      after: a.resolved && a.intentId === t.intentId ? 'allow' : 'escalate',
      passed: a.resolved && a.intentId === t.intentId,
      changed: b.resolved !== a.resolved
    };
  });
  // 2. Routing regression: other live intents' examples must not start landing on the taught intent.
  const stolen: EvalGate['regressions'] = [];
  for (const it of allIntents(getCatalog(bank.id))) {
    if (it.id === t.intentId || it.status !== 'live') continue;
    for (const ex of it.examples.slice(0, 4)) {
      const now = routeFast(bank.id, ex);
      if (now.intentId !== it.id) continue;
      const next = routeFast(cand, ex);
      if (next.intentId === t.intentId)
        stolen.push({
          scenario: `routing.${it.id}`,
          title: `“${ex}” (${it.id}) would now route to ${t.intentId}`
        });
    }
  }
  // 3. The platform suite on the pack before/after (the action switch is a pack change).
  const live = gateBase(bank.id);
  const next = structuredClone(live);
  next.actions = { ...next.actions, [t.actionKey]: { enabled: true } };
  const base: EvalResult[] = [];
  const after: EvalResult[] = [];
  for (const s of SCENARIOS) {
    base.push(await runScenario(s, bank.id, () => useConfig(live)));
    after.push(await runScenario(s, bank.id, () => useConfig(next)));
  }
  const suiteReg = after
    .filter((r, i) => !r.passed && base[i].passed)
    .map((r) => ({ scenario: r.scenario, title: r.title, error: r.error }));
  const regressions = [...suiteReg, ...stolen];
  const first = t.replay.find((r) => !r.simulated) ?? t.replay[0];
  return {
    total: SCENARIOS.length,
    baselinePassed: base.filter((r) => r.passed).length,
    candidatePassed: after.filter((r) => r.passed).length,
    regressions,
    fixed: [],
    generated,
    passed: regressions.length === 0 && generated.length > 0 && generated.every((g) => g.passed),
    allGreen: regressions.length === 0 && after.every((r) => r.passed),
    preexisting: after
      .filter((r, i) => !r.passed && !base[i].passed)
      .map((r) => ({ scenario: r.scenario, title: r.title, error: r.error })),
    ms: Math.round(performance.now() - t0),
    probe: first
      ? {
          customer: first.customerName,
          ask: `said “${first.utterance}” (call ${first.callId})`,
          before: outcome(bank, bank.id, first.utterance, liveOn).text,
          after: outcome(bank, cand, first.utterance, candOn).text
        }
      : undefined
  };
}

function setAction(bank: BankConfig, key: string, enabled: boolean) {
  // One assignment: no call sees half a change.
  bank.actions = { ...bank.actions, [key]: { enabled } };
  const reg = registeredBanks().get(bank.id);
  if (reg) reg.config.actions = { ...reg.config.actions, [key]: { enabled } };
}

export function applyTeach(c: PolicyChange, side: 'before' | 'after') {
  const t = c.teach!;
  const bank = getBank(c.bankId);
  overlayCatalog(bank.id, overlayFor(bank.id, t, side));
  setAction(bank, t.actionKey, side === 'after' ? true : t.before.actionEnabled);
  bumpPackVersion(bank.id);
}

export function verifyTeach(c: PolicyChange, version: number): Propagation {
  const t = c.teach!;
  const bank = getBank(c.bankId);
  const want = c.status === 'live';
  const it = intentOf(bank.id, t.intentId);
  const on = Object.fromEntries(Object.entries(bank.actions).map(([k, v]) => [k, !!v.enabled]));
  const channels: ChannelCheck[] = channelsOf(bank).map((ch) => {
    const replays = t.replay.map((r) => outcome(bank, bank.id, r.utterance, on));
    const handled = replays.filter((r) => r.resolved && r.intentId === t.intentId).length;
    const ok = want
      ? it?.status === 'live' && !!on[t.actionKey] && handled === replays.length
      : (it?.status ?? 'off') !== 'live' || !t.isNew;
    return {
      ...ch,
      ok,
      detail: ok
        ? `pack v${version} · ${t.intentId} ${it?.status ?? 'off'} · ${handled}/${replays.length} handoff calls now handled`
        : 'catalog or action state differs'
    };
  });
  return {
    packVersion: version,
    at: new Date().toISOString(),
    channels,
    ok: channels.every((x) => x.ok)
  };
}

/** After shipping: how the taught intent does on real calls since. */
export function sinceTaught(c: PolicyChange) {
  if (c.kind !== 'intent' || !c.shippedAt) return null;
  let calls = 0;
  let handoffs = 0;
  for (const call of rt().calls.values()) {
    if (call.bankId !== c.bankId || call.synthetic || call.startedAt < c.shippedAt) continue;
    if (call.routedIntent?.id !== c.teach!.intentId) continue;
    calls++;
    if (call.outcome === 'handoff') handoffs++;
  }
  return { calls, handoffs };
}
