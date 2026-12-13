import PageContainer from '@/components/layout/page-container';
import { CollectionsBoard } from '@/features/collections/collections-board';

export const metadata = { title: 'Collections calls' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Collections outbound calls'
      pageDescription='Same platform, a second call mode: the bank calls the customer about a late payment. Pre-dial checks run in code, the agent verifies before it discloses, and every outcome is written back to the core. Debtor cases come from the sandbox core (a simulated bank backend).'
    >
      <CollectionsBoard />
    </PageContainer>
  );
}
