import type { CallRecord } from '@/platform/runtime/types';

export const usd = (x: number) => `$${x < 1 ? x.toFixed(3) : x.toFixed(2)}`;

export function durationMs(c: Pick<CallRecord, 'startedAt' | 'endedAt'>) {
  return (c.endedAt ? Date.parse(c.endedAt) : Date.now()) - Date.parse(c.startedAt);
}

export function fmtDuration(ms: number) {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Real cost from token usage when the sideband captured it, otherwise the per-minute estimate. */
export function callCost(c: CallRecord): { usd: number; real: boolean } {
  if (c.realCostUsd !== undefined && c.usage?.responses) return { usd: c.realCostUsd, real: true };
  return { usd: c.costUsd, real: false };
}
