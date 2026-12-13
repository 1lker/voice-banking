'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { Gap, GapReason } from '@/platform/ops/gaps';
import { ToneBadge, tone, type Tone } from '@/features/studio/studio-ui';
import { useGaps, useTeach } from './use-ops-changes';

const REASON: Record<GapReason, { label: string; t: Tone }> = {
  no_intent: { label: 'Agent didn’t recognise the request', t: 'danger' },
  not_live: { label: 'Request known, not live yet', t: 'warning' },
  action_off: { label: 'Action switched off for this bank', t: 'warning' },
  no_tool: { label: 'Only a person handles this today', t: 'warning' },
  policy: { label: 'Bank rule sent it to a person', t: 'brand' },
  asked_human: { label: 'Caller asked for a person', t: 'brand' },
  agent_missed: { label: 'Agent could have done it', t: 'danger' }
};

const ago = (iso: string) => {
  const m = Math.round((Date.now() - Date.parse(iso)) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

function GapRow({
  gap,
  speaker,
  role,
  onTaught
}: {
  gap: Gap;
  speaker: string;
  role: string;
  onTaught: (id: string) => void;
}) {
  const teach = useTeach();
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const r = REASON[gap.reason];
  return (
    <div className='space-y-1.5 rounded-md border p-2 text-xs'>
      <div className='flex flex-wrap items-center gap-2'>
        <span className='text-sm font-semibold tabular-nums'>{gap.count}×</span>
        <span className='min-w-0 flex-1 truncate font-medium'>
          “{gap.calls[0]?.utterance ?? gap.intentLabel}”
        </span>
        <ToneBadge t={r.t}>{r.label}</ToneBadge>
      </div>
      <div className='text-muted-foreground'>
        {gap.people} real caller{gap.people === 1 ? '' : 's'}
        {gap.count - gap.people > 0 && ` · ${gap.count - gap.people} simulated`} · last{' '}
        {ago(gap.lastAt)}
        {gap.intentLabel && ` · closest request: ${gap.intentLabel}`}
      </div>
      {gap.calls.length > 1 && (
        <div className='text-muted-foreground space-y-0.5'>
          {gap.calls.slice(1, 3).map((c) => (
            <div key={c.callId} className='truncate'>
              “{c.utterance}”
            </div>
          ))}
        </div>
      )}
      <div className={cn(gap.teach.teachable ? tone.success.text : 'text-muted-foreground')}>
        {gap.teach.why}
      </div>
      {gap.reason === 'no_intent' && (
        <a
          className='text-primary inline-flex items-center gap-1 underline-offset-2 hover:underline'
          href={`/dashboard/catalog?new=${encodeURIComponent(
            [...new Set(gap.calls.map((c) => c.utterance))].slice(0, 8).join('\n')
          )}`}
        >
          <Icons.plusCircle className='size-3.5' /> Add as a new intent in the catalog
        </a>
      )}
      {gap.teach.teachable &&
        (open ? (
          <form
            className='flex gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              teach.mutate(
                {
                  gapKey: gap.key,
                  instruction: instruction.trim() || undefined,
                  speaker,
                  role
                },
                { onSuccess: (c) => onTaught(c.id) }
              );
            }}
          >
            <Input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              className='h-8 text-xs'
              placeholder='Bank instruction (optional), e.g. Kartı kapatıp yenisini gönder, ücret alma'
            />
            <Button size='sm' type='submit' disabled={teach.isPending}>
              {teach.isPending ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.sparkles className='size-4' />
              )}
              Teach
            </Button>
          </form>
        ) : (
          <Button size='sm' variant='outline' onClick={() => setOpen(true)}>
            <Icons.sparkles className='size-4' /> Teach the agent ({gap.teach.tool})
          </Button>
        ))}
    </div>
  );
}

/** Learn from handoffs: what callers wanted when the AI handed them to a person. */
export function GapsPanel({
  speaker,
  role,
  onTaught
}: {
  speaker: string;
  role: string;
  onTaught: (id: string) => void;
}) {
  const { data, error } = useGaps();
  if (error) return <div className={cn('text-sm', tone.danger.text)}>{error.message}</div>;
  if (!data) return <Icons.spinner className='text-muted-foreground size-5 animate-spin' />;
  const teachable = data.gaps.filter((g) => g.teach.teachable);
  const other = data.gaps.filter(
    (g) => !g.teach.teachable && g.reason !== 'policy' && g.reason !== 'asked_human'
  );
  const expected = data.gaps.filter((g) => g.reason === 'policy' || g.reason === 'asked_human');
  return (
    <div className='space-y-4'>
      <p className='text-muted-foreground text-xs'>
        Every call the AI handed to a person, grouped by what the caller wanted. Teach one once: the
        same scenarios, eval gate and test-team approval run, and the next caller is served without
        a person.
      </p>
      <section className='space-y-2'>
        <div className='text-sm font-semibold'>Teachable now ({teachable.length})</div>
        {teachable.map((g) => (
          <GapRow key={g.key} gap={g} speaker={speaker} role={role} onTaught={onTaught} />
        ))}
        {!teachable.length && (
          <div className='text-muted-foreground rounded-md border border-dashed p-3 text-center text-xs'>
            No teachable handoffs right now.
          </div>
        )}
      </section>
      <section className='space-y-2'>
        <div className='text-sm font-semibold'>
          Platform backlog: needs engineering ({other.length + data.requests.length})
        </div>
        <p className='text-muted-foreground text-xs'>
          Honest boundary: no knob or platform action can do these yet. Once built, every bank can
          switch them on.
        </p>
        {data.requests.map((r) => (
          <div key={r.id} className='space-y-1 rounded-md border p-2 text-xs'>
            <div className='flex flex-wrap items-center gap-2'>
              <span className='min-w-0 flex-1 truncate font-medium'>“{r.utterance}”</span>
              <ToneBadge t='brand'>Ops request · not a knob</ToneBadge>
            </div>
            <div className='text-muted-foreground'>
              {r.speaker} · {r.channel === 'voice' ? 'spoken' : 'typed'} · {ago(r.at)}
            </div>
          </div>
        ))}
        {other.map((g) => (
          <GapRow key={g.key} gap={g} speaker={speaker} role={role} onTaught={onTaught} />
        ))}
      </section>
      {expected.length > 0 && (
        <section className='space-y-2'>
          <div className='text-sm font-semibold'>Expected handoffs ({expected.length})</div>
          {expected.map((g) => (
            <GapRow key={g.key} gap={g} speaker={speaker} role={role} onTaught={onTaught} />
          ))}
        </section>
      )}
    </div>
  );
}
