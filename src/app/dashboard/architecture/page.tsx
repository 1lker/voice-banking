import PageContainer from '@/components/layout/page-container';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { LayerView } from '@/features/platform/layer-view';
import { LAYERS } from '@/features/platform/layers';

export const metadata = { title: 'Architecture' };

const DECISIONS = [
  {
    q: 'Why speech-to-speech over WebRTC?',
    a: 'One model hears and speaks: no STT→LLM→TTS hops, so ~sub-second turns, natural barge-in and prosody. WebRTC handles jitter and echo in the browser; audio never passes through our server.'
  },
  {
    q: 'Why does every tool call go through our server?',
    a: 'The model proposes, code decides. Policy runs in deterministic code with the bank’s limits; the model cannot skip it, and every decision is logged with the rules that fired.'
  },
  {
    q: 'Why a canonical model + adapter?',
    a: 'Each bank’s core is different (TR legacy: Turkish fields, kuruş; US: nested JSON, cents, MCC). Everything above the adapter is shared; the adapter is the only bank-specific code.'
  },
  {
    q: 'Why config files?',
    a: 'Persona, languages, actions, limits, fees and escalation are business decisions. They live in a reviewed, schema-validated YAML per bank, not in code or prompts.'
  },
  {
    q: 'Why one container?',
    a: 'Banks need on-prem / private cloud. One image + a mounted bank pack + an env key is the whole deployment.'
  },
  {
    q: 'What is mocked?',
    a: 'The bank cores (simulated with realistic shapes), telephony (simulated call; SIP/LiveKit is the production path), persistence (in-memory; Postgres + queue in production), auth (out of scope).'
  }
];

export default function Page() {
  return (
    <PageContainer
      pageTitle='Architecture'
      pageDescription='Seven layers. Two of them change per bank.'
    >
      <div className='grid gap-4 lg:grid-cols-[1fr_1.2fr]'>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Live stack</CardTitle>
            <CardDescription>Make a call in another tab and watch it flow.</CardDescription>
          </CardHeader>
          <CardContent>
            <LayerView />
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>What changes per bank</CardTitle>
          </CardHeader>
          <CardContent className='space-y-2'>
            {LAYERS.map((l) => (
              <div
                key={l.id}
                className='grid grid-cols-[140px_1fr] gap-3 border-b pb-2 text-sm last:border-0'
              >
                <span className='font-medium'>{l.name}</span>
                <span className='text-muted-foreground'>{l.perBank}</span>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
      <div className='mt-4 grid gap-4 md:grid-cols-2 xl:grid-cols-3'>
        {DECISIONS.map((d) => (
          <Card key={d.q}>
            <CardHeader>
              <CardTitle className='text-sm'>{d.q}</CardTitle>
              <CardDescription className='text-sm'>{d.a}</CardDescription>
            </CardHeader>
          </Card>
        ))}
      </div>
    </PageContainer>
  );
}
