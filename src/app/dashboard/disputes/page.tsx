import PageContainer from '@/components/layout/page-container';
import { DisputeBoard } from '@/features/disputes/dispute-board';

export const metadata = { title: 'Dispute agent' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Back-office dispute agent'
      pageDescription='The call ends; the work behind it gets done too.'
    >
      <DisputeBoard />
    </PageContainer>
  );
}
