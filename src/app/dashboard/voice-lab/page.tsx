import PageContainer from '@/components/layout/page-container';
import { VoiceLab } from '@/features/voice-lab/voice-lab';

export const metadata = { title: 'Voice lab' };

export default function Page() {
  return (
    <PageContainer
      pageTitle='Voice lab'
      pageDescription='The same Turkish and English banking lines, spoken by each candidate voice through the real speech-to-speech models. Listen blind, vote, then compare latency and intelligibility.'
    >
      <VoiceLab />
    </PageContainer>
  );
}
