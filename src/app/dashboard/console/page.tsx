import PageContainer from '@/components/layout/page-container';
import { OpsConsole } from '@/features/console/ops-console';

export const metadata = { title: 'Operations console' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Operations console'
      pageDescription='What the bank sees: every call, every tool call and policy check, and the exceptions that still need a person.'
    >
      <OpsConsole />
    </PageContainer>
  );
}
