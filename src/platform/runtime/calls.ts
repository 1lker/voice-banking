import 'server-only';
import type { Lang } from '../domain/types';
import { buildInstructions, buildTools } from '../agent/build';
import { buildCollectionsInstructions } from '../collections/instructions';
import { attachCall, claimJob, finishCollectionsCall } from '../collections/outbound';
import { collectionsPort } from '../collections/state';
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
  /** Outbound job placed from the console (collections mode); fixes customer, bank and language. */
  outboundId?: string;
}) {
  let bank = opts.bankId ? getBank(opts.bankId) : getActiveBank();
  const job = opts.outboundId ? claimJob(opts.outboundId) : undefined;
  if (job) bank = getBank(job.bankId);
  const adapter = getAdapter(bank.id);
  const customerId = job?.customerId ?? opts.customerId ?? bank.demoCustomers[0].id;
  const customer = await adapter.getCustomer(customerId);
  if (!customer) throw new Error(`Unknown customer ${customerId}`);
  const lang =
    job?.lang ??
    (opts.lang && bank.languages.includes(opts.lang) ? opts.lang : bank.defaultLanguage);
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
  const delinquency = job ? await collectionsPort(adapter).getCase(customerId) : null;
  if (job) attachCall(job, call);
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
    instructions: delinquency
      ? buildCollectionsInstructions(bank, customer, delinquency, lang)
      : buildInstructions(bank, customer, lang, opts.channel),
    tools: buildTools(bank, lang, job ? 'collections' : 'service')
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
  if (call.collections) {
    if (call.collections.arrangementId && !call.resolvedIntents.includes('collections'))
      call.resolvedIntents.push('collections');
    void finishCollectionsCall(call);
  }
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
