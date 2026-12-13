import PageContainer from '@/components/layout/page-container';
import { CapacityView } from '@/features/research/capacity-view';

export const metadata = { title: 'Peak capacity plan' };

export default function Page() {
  return (
    <PageContainer>
      <CapacityView />
    </PageContainer>
  );
}
