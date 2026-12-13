import { describe, expect, it } from 'vitest';

describe('studio compile: model failure reason', async () => {
  const { failureReason } = await import('@/platform/studio/compile');
  it('turns a zod JSON message into one readable line', () => {
    const msg = JSON.stringify([
      { code: 'invalid_union', path: ['entities', 0, 'fields'], message: 'Invalid input' }
    ]);
    const r = failureReason(new Error(msg));
    expect(r).toBe('Model output failed the schema at entities.0.fields (Invalid input)');
    expect(r).not.toContain('[');
  });
  it('keeps plain errors', () => {
    expect(failureReason(new Error('boom'))).toBe('Model output rejected: boom');
  });
});
