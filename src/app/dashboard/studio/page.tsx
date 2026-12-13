import PageContainer from '@/components/layout/page-container';
import { ResetDemoButton, StudioView } from '@/features/studio/studio-view';

export const metadata = { title: 'Deployment Studio' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Deployment Studio'
      pageDescription='From a bank’s raw materials to a live voice agent in days, not months. Compile, evaluate, deploy, roll out.'
      pageHeaderAction={<ResetDemoButton />}
    >
      <StudioView />
    </PageContainer>
  );
}
