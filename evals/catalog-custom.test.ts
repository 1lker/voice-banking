import { beforeAll, describe, expect, test } from 'vitest';
import {
  approveGoLive,
  createIntent,
  customState,
  evaluateGoLive,
  removeIntent,
  restoreIntent,
  setStatus,
  updateIntent
} from '@/platform/catalog/custom';
import { getCatalogEntry, routeFast, routeUtterance } from '@/platform/catalog/loader';
import { OOD_SET } from '@/platform/catalog/eval/ood-set';
import { rt } from '@/platform/runtime/state';

const BANK = 'bogazici';
const input = {
  name: 'Düğün kredisi kampanyası',
  nameEn: 'Wedding loan campaign',
  domain: 'loans',
  capability: 'faq',
  answer: 'Düğün kredisi kampanyamız ay sonuna kadar geçerlidir.',
  examples: [
    'düğün kredisi kampanyanız var mı',
    'evlilik kredisi kampanyası hakkında bilgi',
    'düğün için kampanyalı kredi çekmek istiyorum'
  ],
  by: 'Elif (Operations)'
};
let id = '';

beforeAll(() => {
  rt();
});

describe('bank-written intents', () => {
  test('a new intent starts in shadow and routes immediately', async () => {
    const domain = getCatalogEntry(BANK).catalog.domains.find((d) => d.id === input.domain);
    expect(domain, 'test needs an existing domain').toBeTruthy();
    const before = getCatalogEntry(BANK).byId.size;
    const r = await createIntent(BANK, { ...input, status: 'live' });
    id = r.id;
    const e = getCatalogEntry(BANK);
    expect(e.byId.size).toBe(before + 1);
    expect(e.byId.get(id)?.status).toBe('shadow');
    expect(e.byId.get(id)?.source).toBe('custom');
    expect(routeUtterance(BANK, input.examples[0], 1).hits[0].intentId).toBe(id);
    expect(routeFast(BANK, input.examples[0]).intentId).toBe(id);
  });

  test('validation: needs 3 different phrases, and an answer for answer-only intents', async () => {
    await expect(createIntent(BANK, { ...input, examples: ['a b', 'A B', 'x y'] })).rejects.toThrow(
      /at least 3/
    );
    await expect(createIntent(BANK, { ...input, answer: '' })).rejects.toThrow(/approved answer/);
  });

  test('the dial cannot put it live; gate then four-eyes sign-off can', async () => {
    await expect(setStatus(BANK, id, 'live')).rejects.toThrow(/eval gate/);
    await expect(approveGoLive(BANK, id, 'Deniz (Test)')).rejects.toThrow(/gate/);
    const { gate } = await evaluateGoLive(BANK, id);
    expect(gate.problems).toEqual([]);
    expect(gate.passed).toBe(true);
    await expect(setStatus(BANK, id, 'live')).rejects.toThrow(/test team/);
    await expect(approveGoLive(BANK, id, 'Elif')).rejects.toThrow(/Four eyes/);
    await approveGoLive(BANK, id, 'Deniz (Test)');
    expect(getCatalogEntry(BANK).byId.get(id)?.status).toBe('live');
    // Signed off: the dial may now switch it off and back on.
    await setStatus(BANK, id, 'off');
    await setStatus(BANK, id, 'live');
    expect(getCatalogEntry(BANK).byId.get(id)?.status).toBe('live');
  });

  test('editing a live bank-written intent sends it back to shadow', async () => {
    const r = await updateIntent(BANK, id, {
      ...input,
      examples: [...input.examples, 'nikah masrafları için kredi kampanyası']
    });
    expect(r.demoted).toBe(true);
    expect(getCatalogEntry(BANK).byId.get(id)?.status).toBe('shadow');
    expect(customState(BANK, id)?.approval).toBeNull();
    await expect(setStatus(BANK, id, 'live')).rejects.toThrow();
  });

  test('a gate fails when a phrase belongs to a live intent', async () => {
    const live = [...getCatalogEntry(BANK).byId.values()].find(
      (i) => i.status === 'live' && i.examples.length >= 2 && i.id !== id
    )!;
    const r = await createIntent(BANK, {
      ...input,
      name: 'Kopya niyet',
      nameEn: 'Copycat intent',
      examples: [...live.examples.slice(0, 2), 'tamamen yeni bir kopya ifade cümlesi']
    });
    const { gate } = await evaluateGoLive(BANK, r.id);
    expect(gate.passed).toBe(false);
    await expect(approveGoLive(BANK, r.id, 'Deniz (Test)')).rejects.toThrow(/failed/);
    await removeIntent(BANK, r.id);
    expect(getCatalogEntry(BANK).byId.has(r.id)).toBe(false);
  });

  test('removing a platform intent is restorable; deleting a bank-written one is final', async () => {
    const e = getCatalogEntry(BANK);
    const platform = [...e.byId.values()].find((i) => i.source !== 'custom')!;
    const say = platform.examples[0];
    await removeIntent(BANK, platform.id, 'Elif');
    expect(getCatalogEntry(BANK).byId.has(platform.id)).toBe(false);
    expect(routeUtterance(BANK, say, 1).hits[0]?.intentId).not.toBe(platform.id);
    await restoreIntent(BANK, platform.id);
    expect(getCatalogEntry(BANK).byId.get(platform.id)?.status).toBe(platform.status);

    await setStatus(BANK, platform.id, 'off');
    expect(getCatalogEntry(BANK).byId.get(platform.id)?.status).toBe('off');
    await restoreIntent(BANK, platform.id);

    await removeIntent(BANK, id);
    expect(getCatalogEntry(BANK).byId.has(id)).toBe(false);
    await expect(restoreIntent(BANK, id)).rejects.toThrow();
  });

  test('with no bank edits the catalog is the platform catalog (OOD eval set untouched)', () => {
    expect(OOD_SET.length).toBeGreaterThan(200);
    const e = getCatalogEntry(BANK);
    expect([...e.byId.values()].some((i) => i.source === 'custom')).toBe(false);
  });
});
