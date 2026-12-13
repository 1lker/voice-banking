import PageContainer from '@/components/layout/page-container';
import { MethodologyView } from '@/features/research/methodology-view';

export const metadata = { title: 'Methodology' };

export default function Page() {
  return (
    <PageContainer>
      <MethodologyView />
    </PageContainer>
  );
}
