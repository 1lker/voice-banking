import 'server-only';
import type { Lang } from '../domain/types';
import { buildInstructions, buildTools } from '../agent/build';
import { persistCall } from '../audit/persist';
import { closeSideband } from '../voice/sideband';
import { emit, getActiveBank, getAdapter, getBank, newId, rt } from './state';
import type { RouteDecision } from '../catalog/cascade';
import { getCatalogEntry, routeDecision, routeFast, warmRouter } from '../catalog/loader';
import { runGuards } from '../guards/run';
import type { CallRecord, RoutedIntent } from './types';

export async function startCall(opts: {
  customerId?: string;
  lang?: Lang;
  channel: 'phone' | 'web';
  mode: 'ptt' | 'hands-free';
  provider?: string;
  /** Bank to serve this call (request-scoped: body / tenant host). Default: the global active bank. */
  bankId?: string;
}) {
  const bank = opts.bankId ? getBank(opts.bankId) : getActiveBank();
  const adapter = getAdapter(bank.id);
  const customerId = opts.customerId ?? bank.demoCustomers[0].id;
  const customer = await adapter.getCustomer(customerId);
  if (!customer) throw new Error(`Unknown customer ${customerId}`);
  const lang = opts.lang && bank.languages.includes(opts.lang) ? opts.lang : bank.defaultLanguage;
  const call: CallRecord = {
    id: newId('call'),
    bankId: bank.id,
    customerId,
    customerName: customer.fullName,
    channel: opts.channel,
    mode: opts.mode,
    lang,
    provider: opts.provider ?? bank.voice.provider,
    model: bank.voice.model,
    startedAt: new Date().toISOString(),
    transcript: [],
    toolCalls: [],
    outcome: 'in_progress',
    resolvedIntents: [],
    costUsd: 0
  };
  rt().calls.set(call.id, call);
  persistCall(call);
  warmRouter(bank.id);
  emit({
    bankId: bank.id,
    callId: call.id,
    type: 'call.started',
    layer: 'channel',
    data: { call: summarize(call) }
  });
  return {
    call,
    bank,
    customer,
    instructions: buildInstructions(bank, customer, lang, opts.channel),
    tools: buildTools(bank, lang)
  };
}

const pendingRoutes = new WeakMap<CallRecord, Promise<unknown>>();

/** Resolves once the router has finished with the caller's latest utterance (capped, never rejects). */
export function routingSettled(call: CallRecord, capMs = 1500) {
  const p = pendingRoutes.get(call);
  if (!p) return Promise.resolve();
  return Promise.race([p.then(noop, noop), new Promise<void>((r) => setTimeout(r, capMs))]);
}
const noop = () => undefined;

function applyDecision(call: CallRecord, text: string, d: RouteDecision) {
  const e = getCatalogEntry(call.bankId);
  const stages = d.stages.map((s) => ({ stage: s.stage, verdict: s.verdict, ms: s.ms }));
  const top = d.intentId ? e.byId.get(d.intentId) : undefined;
  if (d.decision !== 'route' || !top) {
    // Abstain: keep whatever intent the call was already on; a guess must not replace it.
    emit({
      bankId: call.bankId,
      callId: call.id,
      type: 'intent.abstained',
      layer: 'agent',
      data: { text, stage: d.decidedBy, reason: d.reason, ms: d.ms, stages }
    });
    return undefined;
  }
  const routed: RoutedIntent = {
    id: top.id,
    label: top.label[call.lang] ?? top.label.en ?? top.id,
    capability: top.capability,
    status: top.status,
    score: d.confidence,
    ms: d.ms,
    text,
    stage: d.decidedBy,
    reason: d.reason
  };
  call.routedIntent = routed;
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'intent.routed',
    layer: 'agent',
    data: {
      ...routed,
      stages,
      alternatives: d.candidates
        .filter((c) => c.intentId !== top.id)
        .slice(0, 2)
        .map((c) => ({ id: c.intentId, score: c.semantic ?? c.lexical ?? 0 }))
    }
  });
  return { routed, intent: top, decision: d };
}

/**
 * Route what the caller said against the bank's intent catalog (sideband, no
 * added voice latency). The gate and the lexical stage answer in-process; only
 * an utterance they are unsure about goes on to the semantic stage and the
 * small LLM, in the background.
 */
export function routeCallUtterance(call: CallRecord, text: string) {
  const p = (async () => {
    try {
      const fast = routeFast(call.bankId, text);
      if (fast.decision === 'route' || fast.decidedBy === 'gate')
        return applyDecision(call, text, fast);
      return applyDecision(call, text, await routeDecision(call.bankId, text));
    } catch {
      return undefined;
    }
  })();
  pendingRoutes.set(call, p);
  return p;
}

export function addTranscript(callId: string, role: 'user' | 'agent' | 'system', text: string) {
  const call = rt().calls.get(callId);
  if (!call || !text.trim()) return;
  if (role === 'user' || role === 'agent') {
    const bank = getBank(call.bankId);
    if (role === 'user') {
      text = runGuards(bank, 'stt.after', { kind: 'text', text, lang: call.lang }, callId).input
        .text;
      const inj = runGuards(bank, 'agent.before', { kind: 'text', text, lang: call.lang }, callId);
      for (const h of inj.hits)
        if (h.flag && !(call.flags ??= []).includes(h.flag)) call.flags.push(h.flag);
    } else {
      text = runGuards(bank, 'agent.output', { kind: 'text', text, lang: call.lang }, callId).input
        .text;
    }
  }
  const item = { id: newId('tr'), role, text, at: new Date().toISOString() };
  call.transcript.push(item);
  if (role === 'user' && !text.startsWith('[')) void routeCallUtterance(call, text);
  emit({
    bankId: call.bankId,
    callId,
    type: 'transcript',
    layer: role === 'user' ? 'channel' : 'voice',
    data: { item }
  });
}

export function endCall(callId: string) {
  const call = rt().calls.get(callId);
  if (!call || call.endedAt) return call;
  call.endedAt = new Date().toISOString();
  const minutes = (Date.parse(call.endedAt) - Date.parse(call.startedAt)) / 60000;
  const bank = rt().banks.find((b) => b.id === call.bankId)!;
  call.costUsd = +(minutes * bank.voice.costPerMinuteUsd).toFixed(3);
  if (call.outcome === 'in_progress')
    call.outcome = call.resolvedIntents.length ? 'resolved' : 'abandoned';
  closeSideband(callId);
  persistCall(call);
  emit({
    bankId: call.bankId,
    callId,
    type: 'call.ended',
    layer: 'channel',
    data: { call: summarize(call) }
  });
  return call;
}

export function summarize(c: CallRecord) {
  const { transcript: _t, toolCalls: _tc, ...rest } = c;
  return { ...rest, turns: c.transcript.length, tools: c.toolCalls.length };
}

export function metrics(bankId: string) {
  const calls = [...rt().calls.values()].filter((c) => c.bankId === bankId && c.endedAt);
  const bank = rt().banks.find((b) => b.id === bankId)!;
  const resolved = calls.filter((c) => c.outcome === 'resolved').length;
  const handoff = calls.filter((c) => c.outcome === 'handoff').length;
  const avgCost = calls.length ? calls.reduce((s, c) => s + c.costUsd, 0) / calls.length : 0;
  const avgMin = calls.length
    ? calls.reduce((s, c) => s + (Date.parse(c.endedAt!) - Date.parse(c.startedAt)) / 60000, 0) /
      calls.length
    : 0;
  return {
    calls: calls.length,
    live: [...rt().calls.values()].filter((c) => c.bankId === bankId && !c.endedAt).length,
    resolutionRate: calls.length ? resolved / calls.length : 0,
    handoffRate: calls.length ? handoff / calls.length : 0,
    avgCostUsd: avgCost,
    avgHandleMinutes: avgMin,
    humanCostPerCallUsd: bank.benchmarks.humanCostPerCallUsd,
    savingPerCallUsd: bank.benchmarks.humanCostPerCallUsd - avgCost,
    openExceptions: rt().exceptions.filter((e) => e.bankId === bankId && e.status === 'open').length
  };
}
