import type { BankConfig } from '../config/schema';
import { emit, rt } from '../runtime/state';
import {
  GUARDS,
  guardConfig,
  STAGE_LAYER,
  type ActionIn,
  type GuardOut,
  type GuardStage,
  type TextIn
} from './index';

/** Rolling timing per bank+guard (microsecond precision). */
const g = globalThis as unknown as { __vbGuardTimes?: Map<string, number[]> };
const times = (g.__vbGuardTimes ??= new Map());
function record(key: string, ms: number) {
  const a = times.get(key) ?? [];
  a.push(ms);
  if (a.length > 500) a.shift();
  times.set(key, a);
}
const q = (a: number[], p: number) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor(p * s.length))];
};
export function guardTiming(bankId: string, id: string) {
  const a = times.get(`${bankId}:${id}`) ?? [];
  return { n: a.length, p50Ms: +q(a, 0.5).toFixed(4), p95Ms: +q(a, 0.95).toFixed(4) };
}

/**
 * Run every enabled guard of a stage, in bank-pack order. With no guard enabled
 * this is one array scan: effectively zero cost.
 */
export function runGuards<I extends TextIn | ActionIn>(
  bank: BankConfig,
  stage: GuardStage,
  input: I,
  callId?: string
) {
  const hits: (GuardOut & { id: string; ms: number })[] = [];
  let cur = input;
  for (const def of GUARDS) {
    if (def.stage !== stage) continue;
    const c = guardConfig(bank, def.id);
    if (!c.enabled) continue;
    const t0 = performance.now();
    let out: GuardOut;
    try {
      out = def.run(cur, c.params);
    } catch (e) {
      out = { hit: false, detail: `guard error: ${e instanceof Error ? e.message : e}` };
    }
    const ms = performance.now() - t0;
    record(`${bank.id}:${def.id}`, ms);
    if (out.hit) {
      hits.push({ ...out, id: def.id, ms });
      if (out.text !== undefined && cur.kind === 'text') cur = { ...cur, text: out.text } as I;
      emit({
        bankId: bank.id,
        callId,
        type: 'guard.hit',
        layer: STAGE_LAYER[stage],
        data: {
          guard: def.id,
          stage,
          detail: out.detail,
          decision: out.decision,
          ms: +ms.toFixed(4)
        }
      });
    }
  }
  return { input: cur, hits };
}

export function listGuards(bankId: string) {
  const bank = rt().banks.find((b) => b.id === bankId);
  if (!bank) throw new Error(`unknown bank ${bankId}`);
  return GUARDS.map((d) => {
    const c = guardConfig(bank, d.id);
    return {
      id: d.id,
      stage: d.stage,
      layer: STAGE_LAYER[d.stage],
      label: d.label,
      description: d.description,
      enabled: c.enabled,
      params: c.params,
      timing: guardTiming(bankId, d.id)
    };
  });
}

export function setGuard(
  bankId: string,
  id: string,
  patch: { enabled?: boolean } & Record<string, unknown>
) {
  const bank = rt().banks.find((b) => b.id === bankId);
  if (!bank) throw new Error(`unknown bank ${bankId}`);
  bank.guards = { ...(bank.guards ?? {}), [id]: { ...((bank.guards ?? {})[id] ?? {}), ...patch } };
  emit({
    bankId,
    type: 'bank.updated',
    layer: STAGE_LAYER[GUARDS.find((g) => g.id === id)!.stage],
    data: { guard: id, ...patch }
  });
}
