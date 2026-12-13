import PageContainer from '@/components/layout/page-container';
import { BanksView } from '@/features/banks/banks-view';

export const metadata = { title: 'Banks & deployment' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='3 · Bank pack'
      pageDescription='The compiled output: one config file plus a core adapter per bank. Switch banks with one click; the code never changes. Adapters talk to sandbox cores (simulated ledgers) until a bank connects its real core API.'
    >
      <BanksView />
    </PageContainer>
  );
}
