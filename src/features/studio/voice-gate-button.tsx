'use client';

import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { useRunVoiceLayer, useVoiceEvals } from '@/features/evals/voice-evals';
import { useEffect, useRef, useState } from 'react';
import { useEvaluate, useStudioState } from './use-studio';

type Phase = 'idle' | 'roundtrip' | 'v2v' | 'gate';

/**
 * Runs the voice layers of the gate for the candidate pack: round-trip on every
 * critical utterance, then a sampled voice-to-voice pass, then re-evaluates so
 * the per-intent recommendation includes the voice evidence.
 */
export function VoiceGateButton() {
  const { data: studio } = useStudioState();
  const { data: voice } = useVoiceEvals();
  const run = useRunVoiceLayer();
  const evaluate = useEvaluate();
  const [phase, setPhase] = useState<Phase>('idle');
  const seenJob = useRef<string | null>(null);
  const bankId = studio?.pack?.config.id;
  const job = voice?.job;

  useEffect(() => {
    if (phase === 'idle' || phase === 'gate' || !job || job.id === seenJob.current) return;
    if (job.status === 'running') return;
    seenJob.current = job.id;
    if (phase === 'roundtrip') {
      setPhase('v2v');
      run.mutate({ layer: 'v2v', bankIds: bankId ? [bankId] : undefined, sample: 2 });
    } else if (phase === 'v2v') {
      setPhase('gate');
      evaluate.mutate(undefined, { onSettled: () => setPhase('idle') });
    }
  }, [job, phase, bankId, run, evaluate]);

  if (!bankId) return null;
  const busy = phase !== 'idle' || job?.status === 'running';
  return (
    <Button
      variant='outline'
      disabled={busy || !voice?.available}
      title={voice?.available ? undefined : 'OPENAI_API_KEY is not set on the server'}
      onClick={() => {
        seenJob.current = job?.id ?? null;
        setPhase('roundtrip');
        run.mutate({ layer: 'roundtrip', bankIds: [bankId] });
      }}
    >
      {busy ? (
        <Icons.spinner className='size-4 animate-spin' />
      ) : (
        <Icons.phoneCall className='size-4' />
      )}
      {phase === 'roundtrip'
        ? `Round-trip ${job?.done ?? 0}/${job?.total || '…'}`
        : phase === 'v2v'
          ? `Voice-to-voice ${job?.done ?? 0}/${job?.total || '…'}`
          : phase === 'gate'
            ? 'Updating gate…'
            : 'Run voice gate'}
    </Button>
  );
}
