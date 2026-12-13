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

describe('production-like background mix', () => {
  it('draws routine callers by real call-reason volume, for both live banks', async () => {
    const { callReasons, routinePersonas, sampleRoutine } =
      await import('@/platform/evals/persona/routine');
    expect(callReasons().length).toBeGreaterThan(80);
    expect(routinePersonas().length).toBe(callReasons().length * 2);
    const draws = sampleRoutine(2000);
    const top = callReasons().reduce((a, b) => (b.monthlyVolume > a.monthlyVolume ? b : a));
    const share = draws.filter((d) => d.endsWith(`-${top.code}`)).length / draws.length;
    const total = callReasons().reduce((s, r) => s + r.monthlyVolume, 0);
    expect(Math.abs(share - top.monthlyVolume / total)).toBeLessThan(0.03);
    expect(draws.some((d) => d.startsWith('routine-harbor-'))).toBe(true);
  });

  it('a batch can repeat a routine persona and the store resolves it', async () => {
    const { selectPersonas } = await import('@/platform/evals/persona/store');
    const id = 'routine-bogazici-BKY-SORGU';
    const ps = selectPersonas({ personaIds: [id, id] });
    expect(ps.map((p) => p.id)).toEqual([id, id]);
    expect(ps[0].category).toBe('routine');
  });

  it('metrics split people, routine mix and stress', async () => {
    const s = await startCall({
      bankId: 'harbor',
      channel: 'phone',
      mode: 'hands-free',
      simulated: true
    });
    s.call.simSlice = 'mix';
    s.call.outcome = 'resolved';
    endCall(s.call.id);
    const m = metrics('harbor');
    expect(m.slices.mix.calls).toBe(1);
    expect(m.slices.mix.resolutionRate).toBe(1);
    expect(m.slices.stress.calls).toBe(0);
  });
});
