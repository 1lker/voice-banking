import PageContainer from '@/components/layout/page-container';
import { CallsList } from '@/features/calls/calls-list';

export const metadata = { title: 'Call recordings' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Call recordings'
      pageDescription='Every call: recording, transcript, tool calls, policy decisions and the server-side audit trail.'
    >
      <CallsList />
    </PageContainer>
  );
}
