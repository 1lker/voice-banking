import PageContainer from '@/components/layout/page-container';
import { CollectionsBoard } from '@/features/collections/collections-board';

export const metadata = { title: 'Collections calls' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Collections outbound calls'
      pageDescription='Same platform, a second call mode: the bank calls the customer about a late payment. Pre-dial checks run in code, the agent verifies before it discloses, and every outcome is written back to the core.'
    >
      <CollectionsBoard />
    </PageContainer>
  );
}
