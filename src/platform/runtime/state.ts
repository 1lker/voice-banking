import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import { ADAPTERS } from '../adapters/registry';
import type { CoreBankingAdapter } from '../adapters/types';
import { loadBankConfigs } from '../config/loader';
import type { BankConfig } from '../config/schema';
import { persistDispute, persistEvent } from '../audit/persist';
import type {
  AuditEvent,
  CallRecord,
  ExceptionItem,
  OutboundJob,
  PendingAction,
  PlatformEvent
} from './types';

/**
 * In-memory runtime. One process = one demo. Replace with Postgres + a queue
 * for a real deployment; nothing above this file needs to know.
 */
interface Runtime {
  banks: BankConfig[];
  adapters: Map<string, CoreBankingAdapter>;
  activeBankId: string;
  calls: Map<string, CallRecord>;
  pending: Map<string, PendingAction>;
  exceptions: ExceptionItem[];
  /** Outbound calls placed from the console (collections mode). */
  outbound: OutboundJob[];
  events: PlatformEvent[];
  /** Per-call server-side audit log (platform events + sideband model events + storage). */
  audit: Map<string, AuditEvent[]>;
  auditSeq: number;
  bus: EventEmitter;
  seq: number;
  /** Delay between back-office agent steps (0 in evals). */
  stepDelayMs: number;
  /** Throw-away runtime (evals, benchmarks): nothing it does is persisted or listed as a real call. */
  synthetic?: boolean;
}

/** A bank deployed at runtime (Deployment Studio), replayed into every fresh runtime. */
export interface RegisteredBank {
  /** The compiled pack as evaluated (all compiled actions on). */
  config: BankConfig;
  makeAdapter: () => CoreBankingAdapter;
  yaml: string;
}

const g = globalThis as unknown as {
  __vbRuntime?: Runtime;
  __vbRegistered?: Map<string, RegisteredBank>;
};
export function registeredBanks(): Map<string, RegisteredBank> {
  return (g.__vbRegistered ??= new Map());
}

function init(): Runtime {
  const banks = loadBankConfigs();
  const adapters = new Map<string, CoreBankingAdapter>();
  for (const b of banks) {
    const make = ADAPTERS[b.core.adapter];
    if (!make) throw new Error(`Bank ${b.id} references unknown adapter ${b.core.adapter}`);
    adapters.set(b.id, persistingDisputes(b.id, make()));
  }
  for (const r of registeredBanks().values()) {
    banks.push(structuredClone(r.config));
    adapters.set(r.config.id, persistingDisputes(r.config.id, r.makeAdapter()));
  }
  const bus = new EventEmitter();
  bus.setMaxListeners(200);
  const rt: Runtime = {
    banks,
    adapters,
    activeBankId: process.env.DEFAULT_BANK ?? banks[0].id,
    calls: new Map(),
    pending: new Map(),
    exceptions: [],
    outbound: [],
    events: [],
    audit: new Map(),
    auditSeq: 0,
    bus,
    seq: 0,
    stepDelayMs: Number(process.env.DISPUTE_STEP_MS ?? 900)
  };
  return rt;
}

/**
 * Disputes written on the live runtime also go to Postgres (history across restarts).
 * Isolated runtimes (evals, persona runs, benchmarks) never write.
 */
function persistingDisputes(bankId: string, a: CoreBankingAdapter): CoreBankingAdapter {
  const create = a.createDispute.bind(a);
  const update = a.updateDispute.bind(a);
  a.createDispute = async (input) => {
    const d = await create(input);
    if (!rt().synthetic) persistDispute(bankId, d);
    return d;
  };
  a.updateDispute = async (id, patch) => {
    const d = await update(id, patch);
    if (!rt().synthetic) persistDispute(bankId, d);
    return d;
  };
  return a;
}

const isolated = new AsyncLocalStorage<Runtime>();

export function rt(): Runtime {
  const scoped = isolated.getStore();
  if (scoped) return scoped;
  if (!g.__vbRuntime) g.__vbRuntime = init();
  return g.__vbRuntime;
}

/** Run fn against a fresh, throw-away runtime (fresh simulated cores). Used by evals so the live demo state is untouched. */
export function withIsolatedRuntime<T>(fn: () => Promise<T>): Promise<T> {
  return isolated.run({ ...init(), stepDelayMs: 0, synthetic: true }, fn);
}

export function getBank(id: string): BankConfig {
  const b = rt().banks.find((x) => x.id === id);
  if (!b) throw new Error(`Unknown bank ${id}`);
  return b;
}
export function getActiveBank(): BankConfig {
  return getBank(rt().activeBankId);
}
export function getAdapter(bankId: string): CoreBankingAdapter {
  const a = rt().adapters.get(bankId);
  if (!a) throw new Error(`No adapter for ${bankId}`);
  return a;
}
export function setActiveBank(id: string) {
  getBank(id);
  rt().activeBankId = id;
  emit({ bankId: id, type: 'bank.switched', data: { id } });
}

export function emit(e: Omit<PlatformEvent, 'id' | 'at'>): PlatformEvent {
  const r = rt();
  const ev: PlatformEvent = { ...e, id: ++r.seq, at: new Date().toISOString() };
  r.events.push(ev);
  if (r.events.length > 2000) r.events.splice(0, r.events.length - 2000);
  r.bus.emit('event', ev);
  if (ev.callId)
    appendAudit({
      callId: ev.callId,
      bankId: ev.bankId,
      source: 'platform',
      type: ev.type,
      data: ev.layer ? { layer: ev.layer, ...ev.data } : ev.data
    });
  return ev;
}

const AUDIT_MAX_CALLS = 500;
const AUDIT_MAX_EVENTS_PER_CALL = 5000;

/** Append to a call's audit log (memory, plus Postgres when DATABASE_URL is set). Never throws. */
export function appendAudit(e: Omit<AuditEvent, 'id' | 'at'> & { at?: string }): AuditEvent | null {
  try {
    const r = rt();
    const ev: AuditEvent = { ...e, id: ++r.auditSeq, at: e.at ?? new Date().toISOString() };
    let list = r.audit.get(e.callId);
    if (!list) {
      list = [];
      r.audit.set(e.callId, list);
      if (r.audit.size > AUDIT_MAX_CALLS) r.audit.delete(r.audit.keys().next().value!);
    }
    list.push(ev);
    if (list.length > AUDIT_MAX_EVENTS_PER_CALL)
      list.splice(0, list.length - AUDIT_MAX_EVENTS_PER_CALL);
    if (!r.synthetic && !r.calls.get(e.callId)?.synthetic) persistEvent(ev);
    return ev;
  } catch (err) {
    console.warn('[audit] append failed', err);
    return null;
  }
}

export function auditFor(callId: string): AuditEvent[] {
  return rt().audit.get(callId) ?? [];
}

export function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/**
 * Deploy a bank pack into the running platform: no restart, no code change.
 * `live` is the config object the agent reads on every session (rollout flips its actions).
 */
export function registerBank(
  entry: RegisteredBank,
  live: BankConfig = structuredClone(entry.config)
) {
  registeredBanks().set(entry.config.id, entry);
  const r = rt();
  r.banks = r.banks.filter((b) => b.id !== live.id).concat(live);
  r.adapters.set(live.id, entry.makeAdapter());
  emit({ bankId: live.id, type: 'bank.registered', data: { id: live.id, name: live.name } });
  return live;
}

/**
 * Put the sandbox cores back to their seeded state: cards, accounts, transactions, transfers and
 * collections cases, as after a restart. Only this instance's in-memory ledgers are replaced; call
 * history, recordings and dispute history in Postgres are not touched, so it is safe next to
 * background callers and the other service sharing the database. Open read-backs on those banks are
 * dropped (they point at the old ledger).
 */
export function resetSandbox(bankIds?: string[]) {
  const r = rt();
  const reset: string[] = [];
  for (const b of r.banks) {
    if (bankIds?.length && !bankIds.includes(b.id)) continue;
    const make = registeredBanks().get(b.id)?.makeAdapter ?? ADAPTERS[b.core.adapter];
    if (!make) continue;
    r.adapters.set(b.id, persistingDisputes(b.id, make()));
    reset.push(b.id);
    emit({ bankId: b.id, type: 'layer', layer: 'adapter', data: { op: 'sandbox_reset' } });
  }
  for (const p of [...r.pending.values()]) {
    const call = r.calls.get(p.callId);
    if (!call || !reset.includes(call.bankId)) continue;
    r.pending.delete(p.confirmationId);
    call.pendingConfirmations = [];
    if (call.phase === 'awaiting_confirmation') call.phase = 'open';
  }
  return {
    reset,
    liveCalls: [...r.calls.values()].filter(
      (c) => !c.endedAt && !c.synthetic && reset.includes(c.bankId)
    ).length
  };
}

export function unregisterBank(id: string) {
  registeredBanks().delete(id);
  const r = rt();
  r.banks = r.banks.filter((b) => b.id !== id);
  r.adapters.delete(id);
  if (r.activeBankId === id) setActiveBank(r.banks[0].id);
  emit({ bankId: id, type: 'bank.registered', data: { id, removed: true } });
}
