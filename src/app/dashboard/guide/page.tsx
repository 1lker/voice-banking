import PageContainer from '@/components/layout/page-container';
import { GuideView } from '@/features/guide/guide-view';

export const metadata = { title: 'Page guide' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Page guide'
      pageDescription='What every page is for, how to use it, and what to watch out for. Read this before a demo.'
    >
      <GuideView />
    </PageContainer>
  );
}
