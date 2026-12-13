import PageContainer from '@/components/layout/page-container';
import { BanksView } from '@/features/banks/banks-view';

export const metadata = { title: 'Banks & deployment' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Banks & deployment'
      pageDescription='One platform, many banks. A bank is a config file plus a core adapter.'
    >
      <BanksView />
    </PageContainer>
  );
}
