import PageContainer from '@/components/layout/page-container';
import { TalkView } from '@/features/ops-talk/talk-view';

export const metadata = { title: 'Change by talking' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Change by talking'
      pageDescription='The bank’s staff knowledge is the scarce input. Their operations lead says a rule; it becomes a pack change with test scenarios, passes the eval gate, gets the test team’s approval and goes live on the customer agent.'
    >
      <TalkView />
    </PageContainer>
  );
}
