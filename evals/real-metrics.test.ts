/** KPIs come only from calls that happened: nothing seeded, simulated callers counted and labelled. */
import { describe, expect, it } from 'vitest';
import { endCall, metrics, startCall } from '@/platform/runtime/calls';
import { rt } from '@/platform/runtime/state';
import type { CallRecord } from '@/platform/runtime/types';

describe('real metrics', () => {
  it('starts with no calls and no derived savings', () => {
    expect([...rt().calls.values()].filter((c) => !c.synthetic)).toHaveLength(0);
    const m = metrics('bogazici');
    expect(m.calls).toBe(0);
    expect(m.realCalls).toBe(0);
    expect(m.simulatedCalls).toBe(0);
  });

  it('counts a simulated caller separately and merges stored calls once', async () => {
    const s = await startCall({
      bankId: 'bogazici',
      channel: 'phone',
      mode: 'hands-free',
      simulated: true
    });
    expect(s.call.simulated).toBe(true);
    endCall(s.call.id);
    const stored: CallRecord = {
      ...s.call,
      id: 'call_from_db',
      simulated: undefined,
      startedAt: new Date(Date.now() - 3600_000).toISOString(),
      endedAt: new Date(Date.now() - 3500_000).toISOString(),
      outcome: 'resolved'
    };
    const m = metrics('bogazici', [stored, { ...s.call }]);
    expect(m.calls).toBe(2);
    expect(m.simulatedCalls).toBe(1);
    expect(m.realCalls).toBe(1);
    expect(m.storedCalls).toBe(1);
  });
});

describe('run history', () => {
  it('keeps every run, newest first, with detail only on the newest', async () => {
    const { listRuns, recordRun } = await import('@/platform/audit/runs');
    recordRun({
      kind: 'suite',
      trigger: 'deploy',
      bankIds: ['bogazici'],
      ms: 5,
      passed: 9,
      total: 10,
      detail: [1]
    });
    recordRun({
      kind: 'suite',
      trigger: 'manual',
      bankIds: ['bogazici'],
      ms: 4,
      passed: 10,
      total: 10,
      detail: [2]
    });
    const runs = await listRuns('suite');
    expect(runs.map((r) => r.trigger)).toEqual(['manual', 'deploy']);
    expect(runs[0].detail).toEqual([2]);
    expect(runs[1].detail).toBeUndefined();
  });
});
