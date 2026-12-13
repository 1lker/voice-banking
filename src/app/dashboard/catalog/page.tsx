import PageContainer from '@/components/layout/page-container';
import { CatalogView } from '@/features/catalog/catalog-view';

export const metadata = { title: 'Intent catalog' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='3b · Intent catalog'
      pageDescription='Every reason a customer calls this bank, compiled into routable intents. Each one has its own go-live dial.'
    >
      <CatalogView />
    </PageContainer>
  );
}
