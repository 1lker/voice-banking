import 'server-only';
import type { Lang } from '../domain/types';
import type { BankConfig } from '../config/schema';
import { buildInstructions, buildTools } from '../agent/build';
import { buildCollectionsInstructions } from '../collections/instructions';
import { attachCall, claimJob, finishCollectionsCall } from '../collections/outbound';
import { collectionsPort } from '../collections/state';
import { loadCall, persistCall } from '../audit/persist';
import { closeSideband } from '../voice/sideband';
import { emit, getActiveBank, getAdapter, getBank, newId, rt } from './state';
import type { RouteDecision } from '../catalog/cascade';
import { getCatalogEntry, routeDecision, routeFast, warmRouter } from '../catalog/loader';
import { runGuards } from '../guards/run';
import { checkAgentSpeech } from './speech-check';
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
  /** Eval or benchmark traffic (also implied inside withIsolatedRuntime). */
  synthetic?: boolean;
  /** Simulated caller on the live runtime: persisted and counted, labelled "simulated caller". */
  simulated?: boolean;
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
    ...(opts.synthetic || rt().synthetic ? { synthetic: true } : {}),
    ...(opts.simulated ? { simulated: true } : {}),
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
  if (!call.synthetic) warmRouter(bank.id);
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
      data: { text, stage: d.decidedBy, reason: d.reason, signal: d.signal, ms: d.ms, stages }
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

/**
 * The live call record, restored from the audit DB when this instance doesn't have it.
 * State is in memory and dev redeploys on every merge, so a call that spans a rollout
 * would otherwise lose every tool call ("unknown call") halfway through.
 */
export async function ensureCall(callId: string): Promise<CallRecord | undefined> {
  const live = rt().calls.get(callId);
  if (live) return live;
  const saved = await loadCall(callId);
  if (!saved || saved.call.endedAt) return undefined;
  if (!rt().banks.some((b) => b.id === saved.call.bankId)) return undefined;
  const again = rt().calls.get(callId);
  if (again) return again;
  const call: CallRecord = {
    ...saved.call,
    transcript: saved.call.transcript ?? [],
    toolCalls: saved.call.toolCalls ?? [],
    resolvedIntents: saved.call.resolvedIntents ?? []
  };
  rt().calls.set(call.id, call);
  for (const p of call.pendingConfirmations ?? []) rt().pending.set(p.confirmationId, p);
  emit({
    bankId: call.bankId,
    callId,
    type: 'call.resumed',
    layer: 'channel',
    data: { call: summarize(call) }
  });
  return call;
}

/** Bracketed delivery hints the TTS acts on but nobody says: never stored or judged. */
export function stripAudioTags(s: string) {
  return s
    .replace(/\[[^\]\d]{1,40}\]/g, '')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\s+([.,!?;:])/g, '$1')
    .trim();
}

export function addTranscript(
  callId: string,
  role: 'user' | 'agent' | 'system',
  text: string
): { correction?: string } {
  const call = rt().calls.get(callId);
  // ElevenLabs audio tags ([warmly], [short pause]) are delivery hints, not words.
  if (role === 'agent') text = stripAudioTags(text);
  if (!call || !text.trim()) return {};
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
  const correction = role === 'agent' ? checkAgentSpeech(call, text) : undefined;
  if (correction)
    emit({
      bankId: call.bankId,
      callId,
      type: 'layer',
      layer: 'policy',
      data: { op: 'speech_check', flagged: text.slice(0, 200) }
    });
  return { correction };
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

/** A call with no transcript or tool activity for this long is treated as abandoned (tab closed without hanging up). */
export const CALL_STALE_MS = 10 * 60_000;

export function lastActivity(c: CallRecord) {
  return Math.max(
    Date.parse(c.startedAt),
    ...c.transcript.map((x) => Date.parse(x.at)),
    ...c.toolCalls.map((x) => Date.parse(x.at))
  );
}

/** Human callers only: no simulated callers, no eval / benchmark calls. */
export const isRealCall = (c: CallRecord) => !c.simulated && !c.synthetic;

/** Close calls nobody hung up on, so nothing shows as LIVE forever. Returns how many were closed. */
export function sweepStaleCalls(now = Date.now()) {
  let n = 0;
  for (const c of rt().calls.values())
    if (!c.endedAt && now - lastActivity(c) > CALL_STALE_MS) {
      endCall(c.id);
      n++;
    }
  return n;
}

export function summarize(c: CallRecord) {
  const { transcript: _t, toolCalls: _tc, ...rest } = c;
  return { ...rest, turns: c.transcript.length, tools: c.toolCalls.length };
}

/**
 * Was the caller's request something the agent can do itself? Read from the router's own
 * classification of the call (last routed intent): covered = its capability is an action this
 * bank has enabled (or an FAQ answer) and the intent is live; out_of_scope = needs a person or is
 * not live yet; unclassified = the router never matched (silence, abuse, hang-up before a request).
 */
export function callScope(
  c: CallRecord,
  bank: BankConfig
): 'covered' | 'out_of_scope' | 'unclassified' {
  const r = c.routedIntent;
  if (!r?.capability) return 'unclassified';
  if (r.status !== 'live') return 'out_of_scope';
  if (r.capability === 'faq') return 'covered';
  if (r.capability === 'human_handoff' || r.capability === 'handoff') return 'out_of_scope';
  return bank.actions[r.capability]?.enabled ? 'covered' : 'out_of_scope';
}

function rates(cs: CallRecord[]) {
  const n = cs.length;
  const share = (o: CallRecord['outcome']) =>
    n ? cs.filter((c) => c.outcome === o).length / n : 0;
  return {
    calls: n,
    resolutionRate: share('resolved'),
    handoffRate: share('handoff'),
    /** Caller hung up before a resolution or a handoff. */
    abandonedRate: share('abandoned')
  };
}

function slice(cs: CallRecord[], bank: BankConfig) {
  return {
    ...rates(cs),
    covered: rates(cs.filter((c) => callScope(c, bank) === 'covered')),
    outOfScope: rates(cs.filter((c) => callScope(c, bank) === 'out_of_scope')),
    unclassified: rates(cs.filter((c) => callScope(c, bank) === 'unclassified'))
  };
}

/**
 * KPIs from calls that actually happened: this instance's memory plus, when given,
 * the calls stored in Postgres (so they survive restarts). Nothing is seeded.
 */
export function metrics(bankId: string, stored: CallRecord[] = []) {
  sweepStaleCalls();
  const mem = [...rt().calls.values()].filter((c) => c.bankId === bankId && !c.synthetic);
  const seen = new Set(mem.map((c) => c.id));
  const all = [
    ...mem,
    ...stored.filter((c) => c.bankId === bankId && !c.synthetic && !seen.has(c.id))
  ];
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
    live: mem.filter((c) => !c.endedAt).length,
    /** Of `calls`: placed by a person vs by a simulated caller (persona agent) on the live stack. */
    realCalls: calls.filter((c) => !c.simulated).length,
    simulatedCalls: calls.filter((c) => c.simulated).length,
    /** The same KPIs per traffic slice, so a stress test never hides real or routine traffic. */
    slices: {
      people: slice(
        calls.filter((c) => !c.simulated),
        bank
      ),
      mix: slice(
        calls.filter((c) => c.simulated && c.simSlice === 'mix'),
        bank
      ),
      stress: slice(
        calls.filter((c) => c.simulated && c.simSlice !== 'mix'),
        bank
      )
    },
    /** Of `calls`: read back from Postgres (earlier instances), not this process. */
    storedCalls: calls.filter((c) => !seen.has(c.id)).length,
    resolutionRate: calls.length ? resolved / calls.length : 0,
    handoffRate: calls.length ? handoff / calls.length : 0,
    avgCostUsd: avgCost,
    avgHandleMinutes: avgMin,
    humanCostPerCallUsd: bank.benchmarks.humanCostPerCallUsd,
    savingPerCallUsd: bank.benchmarks.humanCostPerCallUsd - avgCost,
    openExceptions: rt().exceptions.filter((e) => e.bankId === bankId && e.status === 'open').length
  };
}
