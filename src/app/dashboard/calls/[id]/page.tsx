import { notFound } from 'next/navigation';
import PageContainer from '@/components/layout/page-container';
import { CallDetail } from '@/features/calls/call-detail';
import { getCallDetail } from '@/platform/audit/call-detail';

export const metadata = { title: 'Call detail' };
export const dynamic = 'force-dynamic';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const detail = await getCallDetail(id);
  if (!detail) notFound();
  return (
    <PageContainer
      pageTitle='Call detail'
      pageDescription='Recording, merged timeline and the raw server-side audit log for one call.'
    >
      <CallDetail id={id} initial={JSON.parse(JSON.stringify(detail))} />
    </PageContainer>
  );
}
