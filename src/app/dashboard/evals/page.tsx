import PageContainer from '@/components/layout/page-container';
import { EvalsView } from '@/features/evals/evals-view';

export const metadata = { title: 'Quality & evals' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Quality & evals'
      pageDescription='How we know it works, for every bank, before it takes a single call.'
    >
      <EvalsView />
    </PageContainer>
  );
}
