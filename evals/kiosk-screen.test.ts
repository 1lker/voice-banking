import { describe, expect, it } from 'vitest';
import { pickUtterance, screenItems } from '@/features/kiosk/screen-items';

describe('kiosk screen items', () => {
  it('lists several records as cards without internal fields', () => {
    const items = screenItems(
      {
        match: 'multiple',
        shipments: [
          {
            position: 1,
            id: 'x1',
            product: 'Gold',
            last4: '9031',
            eta: '2026-12-15'
          },
          {
            position: 2,
            id: 'x2',
            product: 'Debit',
            last4: '1177',
            eta: '2026-12-18'
          }
        ],
        instruction: 'Say summary and wait.'
      },
      'en'
    );
    expect(items).toHaveLength(2);
    expect(items[0].fields.map((f) => f.label)).toEqual(['Product', 'Last 4', 'Eta']);
    expect(items[0].fields[2].value).toBe('December 15, 2026');
  });

  it('shows nothing for results without records', () => {
    expect(screenItems({ status: 'ok', shipments: [] }, 'tr')).toEqual([]);
    expect(screenItems(undefined, 'tr')).toEqual([]);
  });

  it('speaks the pick in the session language', () => {
    expect(pickUtterance(1, 'tr')).toBe('Birinci olanı istiyorum.');
    expect(pickUtterance(2, 'en')).toBe('The second one, please.');
  });
});
