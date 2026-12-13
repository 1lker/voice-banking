import PageContainer from '@/components/layout/page-container';
import { LiveRollout } from '@/features/live/live-rollout';

export const metadata = { title: 'Live rollout' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='6 · Live rollout'
      pageDescription='Per-intent go-live behind eval and shadow gates. Instant rollback.'
    >
      <LiveRollout />
    </PageContainer>
  );
}
