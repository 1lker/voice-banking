import { describe, expect, it } from 'vitest';
import { navGroups } from '@/config/nav-config';
import { GROUPS } from '@/features/guide/guide-view';
import { PAGE_EXTRAS } from '@/features/guide/extras';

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
});
