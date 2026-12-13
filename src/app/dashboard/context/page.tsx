import PageContainer from '@/components/layout/page-container';
import { ContextView } from '@/features/research/context-view';

export const metadata = { title: 'Voice vs text: context' };

export default function Page() {
  return (
    <PageContainer>
      <ContextView />
    </PageContainer>
  );
}
