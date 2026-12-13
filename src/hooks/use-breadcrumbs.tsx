'use client';

import { usePathname } from 'next/navigation';
import { useMemo } from 'react';
import { navGroups } from '@/config/nav-config';

type BreadcrumbItem = {
  title: string;
  /** Section labels (the sidebar group) are context, not pages, so they have no link */
  link?: string;
};

// Pages reached through several nav entries (the Studio's #anchors) get one name here
const titleOverrides: Record<string, string> = {
  '/dashboard/studio': 'Deployment Studio'
};

const stripHash = (url: string) => url.split('#')[0];

/**
 * Breadcrumbs follow the sidebar, so the header names a page the way the nav does
 * ("Live bank / Voice agent") instead of echoing the URL ("Dashboard / Agent").
 */
export function useBreadcrumbs() {
  const pathname = usePathname();

  return useMemo<BreadcrumbItem[]>(() => {
    // Longest nav URL that is this path or a parent of it
    let best: { group: string; title: string; url: string } | undefined;
    for (const group of navGroups) {
      for (const item of group.items) {
        const url = stripHash(item.url);
        if (pathname !== url && !pathname.startsWith(`${url}/`)) continue;
        if (!best || url.length > best.url.length) {
          best = { group: group.label, title: titleOverrides[url] ?? item.title, url };
        }
      }
    }

    if (!best) {
      const segments = pathname.split('/').filter(Boolean).slice(1);
      return segments.map((s, i) => ({
        title: s.charAt(0).toUpperCase() + s.slice(1),
        link: `/dashboard/${segments.slice(0, i + 1).join('/')}`
      }));
    }

    const crumbs: BreadcrumbItem[] = [];
    if (best.group) crumbs.push({ title: best.group });
    crumbs.push({ title: best.title.replace(/^\d+[a-z]? · /, ''), link: best.url });
    // Anything deeper than the nav page (e.g. a call id) is shown as-is
    for (const s of pathname.slice(best.url.length).split('/').filter(Boolean)) {
      crumbs.push({ title: decodeURIComponent(s) });
    }
    return crumbs;
  }, [pathname]);
}
