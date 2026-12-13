import { PhoneCallApp } from '@/features/call/components/phone-call-app';

export const metadata = { title: 'Call' };

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Tester link: /call?bank=<bankId|tr|us>&lang=<tr|en>
 * A full-screen, phone-native call experience with the voice agent.
 */
export default async function CallPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  return <PhoneCallApp bankParam={one(sp.bank)} langParam={one(sp.lang)} />;
}
