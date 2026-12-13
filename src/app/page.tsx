import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { bankIdFromHeaders } from '@/platform/runtime/tenant';

export const dynamic = 'force-dynamic';

export default async function Page() {
  // On a bank subdomain (harbor.example.com) the root is the customer-facing phone experience.
  const tenant = bankIdFromHeaders(await headers());
  redirect(tenant ? `/call?bank=${encodeURIComponent(tenant)}` : '/dashboard/overview');
}
