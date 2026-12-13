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
