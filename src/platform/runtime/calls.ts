import 'server-only';
import type { Lang } from '../domain/types';
import { buildInstructions, buildTools } from '../agent/build';
import { persistCall } from '../audit/persist';
import { closeSideband } from '../voice/sideband';
import { emit, getActiveBank, getAdapter, getBank, newId, rt } from './state';
import type { CallRecord } from './types';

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

export function addTranscript(callId: string, role: 'user' | 'agent' | 'system', text: string) {
  const call = rt().calls.get(callId);
  if (!call || !text.trim()) return;
  const item = { id: newId('tr'), role, text, at: new Date().toISOString() };
  call.transcript.push(item);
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
