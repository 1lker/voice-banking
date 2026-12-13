import 'server-only';
import type { Lang } from '../domain/types';
import { buildInstructions, buildTools } from '../agent/build';
import { persistCall } from '../audit/persist';
import { closeSideband } from '../voice/sideband';
import { emit, getActiveBank, getAdapter, getBank, newId, rt } from './state';
import { routeUtterance } from '../catalog/loader';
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
  /** Eval or benchmark traffic (also implied inside withIsolatedRuntime). */
  synthetic?: boolean;
}) {
  const bank = opts.bankId ? getBank(opts.bankId) : getActiveBank();
  const adapter = getAdapter(bank.id);
  const customerId = opts.customerId ?? bank.demoCustomers[0].id;
  const customer = await adapter.getCustomer(customerId);
  if (!customer) throw new Error(`Unknown customer ${customerId}`);
  const lang = opts.lang && bank.languages.includes(opts.lang) ? opts.lang : bank.defaultLanguage;
  const call: CallRecord = {
    id: newId('call'),
    ...(opts.synthetic || rt().synthetic ? { synthetic: true } : {}),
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

/** Route what the caller said against the bank's intent catalog (sideband, no added voice latency). */
export function routeCallUtterance(call: CallRecord, text: string) {
  try {
    const r = routeUtterance(call.bankId, text, 3);
    const top = r.hits[0];
    if (!top) return undefined;
    const routed: RoutedIntent = {
      id: top.intentId,
      label: top.intent.label[call.lang] ?? top.intent.label.en ?? top.intentId,
      capability: top.intent.capability,
      status: top.intent.status,
      score: top.score,
      ms: r.ms,
      text
    };
    call.routedIntent = routed;
    emit({
      bankId: call.bankId,
      callId: call.id,
      type: 'intent.routed',
      layer: 'agent',
      data: {
        ...routed,
        alternatives: r.hits.slice(1).map((h) => ({ id: h.intentId, score: h.score }))
      }
    });
    return { routed, hits: r.hits };
  } catch {
    return undefined;
  }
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
  if (role === 'user' && !text.startsWith('[')) routeCallUtterance(call, text);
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

/** A call with no transcript or tool activity for this long is treated as abandoned (tab closed without hanging up). */
export const CALL_STALE_MS = 10 * 60_000;

export function lastActivity(c: CallRecord) {
  return Math.max(
    Date.parse(c.startedAt),
    ...c.transcript.map((x) => Date.parse(x.at)),
    ...c.toolCalls.map((x) => Date.parse(x.at))
  );
}

/** Real customer traffic only: no seeded history, no eval / benchmark calls. */
export const isRealCall = (c: CallRecord) => !c.seeded && !c.synthetic;

/** Close calls nobody hung up on, so nothing shows as LIVE forever. Returns how many were closed. */
export function sweepStaleCalls(now = Date.now()) {
  let n = 0;
  for (const c of rt().calls.values())
    if (!c.endedAt && !c.seeded && now - lastActivity(c) > CALL_STALE_MS) {
      endCall(c.id);
      n++;
    }
  return n;
}

export function summarize(c: CallRecord) {
  const { transcript: _t, toolCalls: _tc, ...rest } = c;
  return { ...rest, turns: c.transcript.length, tools: c.toolCalls.length };
}

export function metrics(bankId: string) {
  sweepStaleCalls();
  const all = [...rt().calls.values()].filter((c) => c.bankId === bankId && !c.synthetic);
  const calls = all.filter((c) => c.endedAt);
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
    live: all.filter((c) => !c.endedAt).length,
    /** How many of `calls` are seeded demo history rather than real calls on this instance. */
    seededCalls: calls.filter((c) => c.seeded).length,
    realCalls: calls.filter((c) => !c.seeded).length,
    resolutionRate: calls.length ? resolved / calls.length : 0,
    handoffRate: calls.length ? handoff / calls.length : 0,
    avgCostUsd: avgCost,
    avgHandleMinutes: avgMin,
    humanCostPerCallUsd: bank.benchmarks.humanCostPerCallUsd,
    savingPerCallUsd: bank.benchmarks.humanCostPerCallUsd - avgCost,
    openExceptions: rt().exceptions.filter((e) => e.bankId === bankId && e.status === 'open').length
  };
}
