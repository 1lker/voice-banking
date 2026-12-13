import type { Viewport } from 'next';
import { BranchKiosk } from '@/features/kiosk/branch-kiosk';

export const metadata = { title: 'Branch kiosk' };

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#000000'
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * /kiosk?bank=<bankId|tr|us>&lang=<tr|en>
 * The same voice agent, bank pack and tools on a new channel: a self-service
 * screen inside a branch (voice in, screen out, touch to confirm).
 */
export default async function KioskPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  return <BranchKiosk bankParam={one(sp.bank)} langParam={one(sp.lang)} />;
}
