import PageContainer from '@/components/layout/page-container';
import { ArchitectureView } from '@/features/research/architecture-view';

export const metadata = { title: 'Architecture' };

export default function Page() {
  return (
    <PageContainer>
      <ArchitectureView />
    </PageContainer>
  );
}
