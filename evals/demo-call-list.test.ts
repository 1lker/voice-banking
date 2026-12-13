/** A presenter's call is never buried under background simulated callers. */
import { describe, expect, it } from 'vitest';
import { orderCalls, callerName } from '@/features/calls/call-filter';
import { inQuietWindow } from '@/platform/ops/accumulator';
import type { CallRecord } from '@/platform/runtime/types';

const call = (id: string, startedAt: string, extra: Partial<CallRecord> = {}) =>
  ({ id, startedAt, endedAt: startedAt, customerName: 'Ayşe Yılmaz', ...extra }) as CallRecord;

describe('call list for the demo', () => {
  it('pins a person on the line above newer simulated calls', () => {
    const o = orderCalls([
      call('sim2', '2026-12-13T17:05:00Z', { simulated: true, simPersona: 'Card fee refund' }),
      call('me', '2026-12-13T17:00:00Z', { endedAt: undefined }),
      call('sim1', '2026-12-13T17:04:00Z', { simulated: true })
    ]);
    expect(o.calls.map((c) => c.id)).toEqual(['me', 'sim2', 'sim1']);
    expect([...o.pinned]).toEqual(['me']);
  });

  it('pins the latest call from a person when nobody is live', () => {
    const o = orderCalls([
      call('sim', '2026-12-13T17:05:00Z', { simulated: true }),
      call('old', '2026-12-13T16:00:00Z'),
      call('me', '2026-12-13T17:00:00Z')
    ]);
    expect(o.calls.map((c) => c.id)).toEqual(['me', 'sim', 'old']);
  });

  it('names simulated callers by what they call about, people by account holder', () => {
    expect(callerName(call('a', 'x', { simulated: true, simPersona: 'Card fee refund' }))).toBe(
      'Card fee refund'
    );
    expect(callerName(call('b', 'x'))).toBe('Ayşe Yılmaz');
  });

  it('keeps background callers quiet during the demo window (Istanbul time)', () => {
    expect(inQuietWindow(new Date('2026-12-13T16:45:00Z'), '19:30-21:30')).toBe(true); // 19:45 IST
    expect(inQuietWindow(new Date('2026-12-13T15:00:00Z'), '19:30-21:30')).toBe(false); // 18:00
    expect(inQuietWindow(new Date('2026-12-13T18:31:00Z'), '19:30-21:30')).toBe(false); // 21:31
    expect(inQuietWindow(new Date('2026-12-13T16:45:00Z'), '')).toBe(false);
  });
});
