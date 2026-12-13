import PageContainer from '@/components/layout/page-container';
import { PlatformHome } from '@/features/overview/platform-home';

export const metadata = { title: 'Platform' };

export default function Page() {
  return (
    <PageContainer>
      <PlatformHome />
    </PageContainer>
  );
}
