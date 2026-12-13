import PageContainer from '@/components/layout/page-container';
import { AgentStudio } from '@/features/agent/agent-studio';

export const metadata = { title: 'Voice agent' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Voice agent'
      pageDescription='Push-to-talk, real-time speech-to-speech. Every action passes the bank’s policy engine.'
    >
      <AgentStudio />
    </PageContainer>
  );
}
