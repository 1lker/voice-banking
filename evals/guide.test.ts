import { describe, expect, it } from 'vitest';
import { navGroups } from '@/config/nav-config';
import { GROUPS } from '@/features/guide/guide-view';
import { PAGE_EXTRAS } from '@/features/guide/extras';
import { GROUPS_TR, GUIDE_TR } from '@/features/guide/guide-tr';

// The Page guide must cover every page in the sidebar, so it stays current
// when a page is added.
const navUrls = navGroups
  .flatMap((g) => g.items.map((i) => i.url))
  // Pages only: '?film=1' and similar entries are actions, not pages.
  .filter((u) => u.startsWith('/') && u !== '/dashboard/guide');
const guideUrls = new Set(GROUPS.flatMap((g) => g.pages.map((p) => p.url)));

describe('page guide', () => {
  it.each(navUrls)('%s has a guide entry', (url) => {
    expect(guideUrls.has(url)).toBe(true);
  });
  it.each(navUrls)('%s says where its data comes from and what to say in the demo', (url) => {
    const x = PAGE_EXTRAS[url];
    expect(x?.plain.length).toBeGreaterThan(10);
    expect(x?.data.length).toBeGreaterThan(0);
    expect(x?.demo.length).toBeGreaterThan(20);
  });
  // The EN/TR toggle: every guide entry has a Turkish version of the same shape.
  const pages = GROUPS.flatMap((g) => g.pages);
  it.each(pages.map((p) => p.url))('%s has a Turkish version', (url) => {
    const p = pages.find((x) => x.url === url)!;
    const tr = GUIDE_TR[url];
    expect(tr).toBeDefined();
    expect(tr.use.length).toBe(p.use.length);
    expect(Boolean(tr.watch)).toBe(Boolean(p.watch));
    expect(tr.data.length).toBe(PAGE_EXTRAS[url]?.data.length);
  });
  it('every guide section has a Turkish title', () => {
    for (const g of GROUPS) expect(GROUPS_TR[g.label]).toBeDefined();
  });
});
