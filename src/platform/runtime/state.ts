import 'server-only';
import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';
import { ADAPTERS } from '../adapters/registry';
import type { CoreBankingAdapter } from '../adapters/types';
import { loadBankConfigs } from '../config/loader';
import type { BankConfig } from '../config/schema';
import { seedHistory } from '../ops/seed-history';
import type { CallRecord, ExceptionItem, PendingAction, PlatformEvent } from './types';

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
  events: PlatformEvent[];
  bus: EventEmitter;
  seq: number;
  /** Delay between back-office agent steps (0 in evals). */
  stepDelayMs: number;
}

const g = globalThis as unknown as { __vbRuntime?: Runtime };

function init(): Runtime {
  const banks = loadBankConfigs();
  const adapters = new Map<string, CoreBankingAdapter>();
  for (const b of banks) {
    const make = ADAPTERS[b.core.adapter];
    if (!make) throw new Error(`Bank ${b.id} references unknown adapter ${b.core.adapter}`);
    adapters.set(b.id, make());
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
    events: [],
    bus,
    seq: 0,
    stepDelayMs: Number(process.env.DISPUTE_STEP_MS ?? 900)
  };
  for (const c of seedHistory(banks)) rt.calls.set(c.id, c);
  return rt;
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
  return isolated.run({ ...init(), stepDelayMs: 0 }, fn);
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
  return ev;
}

export function newId(prefix: string) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
