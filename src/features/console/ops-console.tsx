'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { EmptyPanel } from '@/components/empty-panel';
import { spoken } from '@/lib/spoken';
import { cn } from '@/lib/utils';
import { LayerView } from '@/features/platform/layer-view';
import { TrafficSlices } from '@/features/platform/traffic-slices';
import { callCaptions, useBanks, useEvents, useSnapshot } from '@/features/platform/use-platform';
import type { CallRecord, PlatformEvent } from '@/platform/runtime/types';
import Link from 'next/link';
import { callerName, orderCalls, SimBadge, useWho, WhoToggle } from '@/features/calls/call-filter';
import { useCallback, useEffect, useState } from 'react';

const pct = (x: number) => `${Math.round(x * 100)}%`;
const usd = (x: number) => `$${x.toFixed(2)}`;

function Kpi({
  label,
  value,
  sub,
  accent
}: {
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card className={cn(accent && 'border-brand')}>
      <CardHeader className='pb-1'>
        <CardDescription>{label}</CardDescription>
        <CardTitle className='text-3xl tabular-nums'>{value}</CardTitle>
      </CardHeader>
      {sub && <CardContent className='text-muted-foreground text-xs'>{sub}</CardContent>}
    </Card>
  );
}

const DEC: Record<string, string> = {
  allow: 'text-emerald-600',
  confirm: 'text-amber-600',
  deny: 'text-red-600',
  escalate: 'text-violet-600'
};

export function OpsConsole() {
  const { active } = useBanks();
  const { snap, reload } = useSnapshot(active?.id);
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [selected, setSelected] = useState<string>();
  const [feed, setFeed] = useState<PlatformEvent[]>([]);
  const [who, setWho] = useWho();

  const loadCalls = useCallback(async () => {
    if (!active) return;
    const r = await (await fetch(`/api/calls?bankId=${active.id}&history=1&who=${who}`)).json();
    const list: CallRecord[] = r.calls ?? [];
    setCalls(list);
    // Follow a person who just came on the line; never jump to a background simulated caller.
    const liveHuman = list.find((c) => !c.simulated && !c.endedAt);
    setSelected((s) => liveHuman?.id ?? s ?? orderCalls(list).calls[0]?.id);
  }, [active, who]);
  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);
  useEvents((e) => {
    if (e.callId) void loadCalls();
    if (e.type !== 'transcript') setFeed((f) => [e, ...f].slice(0, 40));
  });

  const call = calls.find((c) => c.id === selected);
  const m = snap?.metrics;

  return (
    <div className='flex flex-col gap-4'>
      <div className='grid gap-4 sm:grid-cols-2 xl:grid-cols-5'>
        <Kpi
          label='Human handoff rate'
          value={m && m.calls ? pct(m.handoffRate) : '–'}
          sub={
            m
              ? m.calls
                ? `${pct(m.resolutionRate)} resolved alone · production mix ${m.slices?.mix.calls ? pct(m.slices.mix.handoffRate) : '–'} · stress ${m.slices?.stress.calls ? pct(m.slices.stress.handoffRate) : '–'} · ${callCaptions(m).who}`
                : 'No completed calls yet: place one from Phone call'
              : ''
          }
          accent
        />
        <Kpi
          label='Cost per call (AI)'
          value={m && m.calls ? usd(m.avgCostUsd) : '–'}
          sub={
            m && m.calls
              ? `estimate: minutes × model $/min · ${m.avgHandleMinutes.toFixed(1)} min avg`
              : 'minutes × model $/min, from the first completed call'
          }
        />
        <Kpi
          label='Human agent baseline'
          value={m ? usd(m.humanCostPerCallUsd) : '–'}
          sub='assumption in the bank pack, not measured'
        />
        <Kpi
          label='Saving per call'
          value={m && m.calls ? usd(m.savingPerCallUsd) : '–'}
          sub={
            m && m.calls
              ? `${pct(m.savingPerCallUsd / m.humanCostPerCallUsd)} cheaper`
              : 'human baseline minus AI cost per call'
          }
          accent
        />
        <Kpi
          label='Live calls / open exceptions'
          value={m ? `${m.live} / ${m.openExceptions}` : '–'}
          sub='humans only see exceptions'
        />
      </div>

      <TrafficSlices metrics={m} />

      <div className='grid gap-4 xl:grid-cols-[260px_1fr_360px]'>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Calls</CardTitle>
            <CardDescription>Live and recent. A person on the line stays on top.</CardDescription>
            <WhoToggle who={who} onChange={setWho} />
          </CardHeader>
          <CardContent className='flex flex-col gap-1.5'>
            {calls.length === 0 && (
              <EmptyPanel
                icon='phoneCall'
                title='No calls yet'
                description='Calls show up here the moment they start.'
              >
                <Button
                  size='sm'
                  variant='outline'
                  nativeButton={false}
                  render={<Link href='/dashboard/agent' />}
                >
                  <Icons.mic className='size-3.5' /> Voice agent
                </Button>
                <Button
                  size='sm'
                  variant='outline'
                  nativeButton={false}
                  render={<Link href='/call' />}
                >
                  <Icons.phoneCall className='size-3.5' /> Phone call
                </Button>
              </EmptyPanel>
            )}
            {orderCalls(calls)
              .calls.slice(0, 40)
              .map((c) => (
                <button
                  key={c.id}
                  onClick={() => setSelected(c.id)}
                  className={cn(
                    'rounded-md border p-2 text-left text-xs',
                    c.id === selected ? 'border-primary bg-primary/5' : 'hover:bg-muted'
                  )}
                >
                  <div className='flex items-center justify-between'>
                    <span className='truncate font-medium'>{callerName(c)}</span>
                    {!c.endedAt ? (
                      <Badge className='bg-emerald-600 text-[10px]'>LIVE</Badge>
                    ) : (
                      <Badge variant='secondary' className='text-[10px]'>
                        {c.outcome}
                      </Badge>
                    )}
                  </div>
                  {c.simulated && (
                    <div className='mt-1'>
                      <SimBadge c={c} />
                    </div>
                  )}
                  <div className='text-muted-foreground mt-0.5 flex items-center justify-between'>
                    <span>
                      {c.channel} · {c.lang} · {new Date(c.startedAt).toLocaleTimeString()}
                    </span>
                    <Link
                      href={`/dashboard/calls/${c.id}`}
                      onClick={(e) => e.stopPropagation()}
                      className='text-primary font-medium hover:underline'
                    >
                      Open
                    </Link>
                  </div>
                </button>
              ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className='text-base'>
              {call
                ? call.simulated
                  ? `Simulated caller · ${callerName(call)}`
                  : `Call with ${call.customerName}`
                : 'Transcript'}
            </CardTitle>
            <CardDescription>
              {call
                ? `${call.provider} · ${call.model} · ${call.toolCalls.length} tool calls`
                : 'Select a call'}
            </CardDescription>
          </CardHeader>
          <CardContent className='max-h-[60vh] space-y-2 overflow-y-auto'>
            {!call && (
              <EmptyPanel
                icon='chat'
                title='No call selected'
                description='Pick a call to replay its transcript with every tool call and policy check inline.'
                className='min-h-64'
              />
            )}
            {call &&
              mergeTimeline(call).map((item) =>
                item.kind === 'say' ? (
                  <div key={item.id} className='text-sm'>
                    <span
                      className={cn(
                        'mr-2 text-xs font-semibold uppercase',
                        item.role === 'user' ? 'text-primary' : 'text-brand'
                      )}
                    >
                      {item.role === 'user' ? 'Customer' : 'Agent'}
                    </span>
                    {item.role === 'user' ? item.text : spoken(item.text)}
                  </div>
                ) : (
                  <div
                    key={item.id}
                    className='bg-muted/50 rounded-md border p-2 font-mono text-xs'
                  >
                    <div className='flex items-center justify-between'>
                      <span>⚙ {item.name}</span>
                      <span
                        className={cn('font-semibold uppercase', DEC[item.decision ?? 'allow'])}
                      >
                        {item.decision ?? 'allow'} · {item.latencyMs ?? '…'}ms
                      </span>
                    </div>
                    {item.rules?.map((r) => (
                      <div
                        key={r.id}
                        className={cn('pl-3', r.passed ? 'text-muted-foreground' : 'text-red-600')}
                      >
                        {r.passed ? '✓' : '✗'} {r.id}{' '}
                        <span className='opacity-70'>({r.detail})</span>
                      </div>
                    ))}
                  </div>
                )
              )}
          </CardContent>
        </Card>

        <div className='flex flex-col gap-4'>
          <Card>
            <CardHeader>
              <CardTitle className='text-base'>Exception queue</CardTitle>
              <CardDescription>The only work left for humans</CardDescription>
            </CardHeader>
            <CardContent className='space-y-2'>
              {snap?.exceptions.length === 0 && (
                <EmptyPanel
                  icon='circleCheck'
                  tone='success'
                  title='Queue is clear'
                  description="Agents resolved everything. What they can't or shouldn't decide lands here."
                />
              )}
              {snap?.exceptions.map((e) => (
                <div key={e.id} className='rounded-md border p-2 text-xs'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-medium'>{e.title}</span>
                    <Badge
                      variant={e.status === 'open' ? 'destructive' : 'secondary'}
                      className='text-[10px]'
                    >
                      {e.status}
                    </Badge>
                  </div>
                  <div className='text-muted-foreground mt-1'>
                    {e.customerName} · {e.kind}
                  </div>
                  <div className='mt-1'>{e.summary}</div>
                  {e.recommendation && (
                    <div className='mt-1 text-brand'>Agent recommends: {e.recommendation}</div>
                  )}
                  {e.status === 'open' && (
                    <div className='mt-2 flex gap-2'>
                      <Button
                        size='xs'
                        onClick={async () => {
                          await fetch(`/api/exceptions/${e.id}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ approve: true })
                          });
                          void reload();
                        }}
                      >
                        {e.kind === 'handoff' ? 'Take call' : 'Approve'}
                      </Button>
                      <Button
                        size='xs'
                        variant='outline'
                        onClick={async () => {
                          await fetch(`/api/exceptions/${e.id}`, {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ approve: false })
                          });
                          void reload();
                        }}
                      >
                        {e.kind === 'handoff' ? 'Close' : 'Reject'}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className='text-base'>Live stack</CardTitle>
            </CardHeader>
            <CardContent>
              <LayerView compact />
            </CardContent>
          </Card>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className='flex items-center gap-2 text-base'>
            <Icons.activity className='size-4' /> Event stream
          </CardTitle>
        </CardHeader>
        <CardContent className='max-h-60 overflow-y-auto font-mono text-[11px]'>
          {feed.map((e) => (
            <div key={e.id} className='text-muted-foreground'>
              <span className='text-foreground'>{new Date(e.at).toLocaleTimeString()}</span> [
              {e.layer ?? '-'}] {e.type} {summarizeEvent(e)}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}

function summarizeEvent(e: PlatformEvent) {
  const d = e.data as any;
  if (e.type === 'policy.decision') return `${d.name} → ${d.decision}`;
  if (e.type === 'tool.proposed') return `${d.name} ${JSON.stringify(d.args)}`;
  if (e.type === 'tool.result') return `${d.name} (${d.latencyMs ?? '-'}ms)`;
  if (e.type === 'dispute.step') return `${d.disputeId} ${d.name}: ${d.detail}`;
  if (e.type === 'layer') return JSON.stringify(d);
  return '';
}

type TL =
  | { kind: 'say'; id: string; at: string; role: string; text: string }
  | ({ kind: 'tool'; at: string } & CallRecord['toolCalls'][number]);

function mergeTimeline(c: CallRecord): TL[] {
  return [
    ...c.transcript.map((t) => ({ kind: 'say' as const, ...t })),
    ...c.toolCalls.map((t) => ({ kind: 'tool' as const, ...t }))
  ].sort((a, b) => a.at.localeCompare(b.at));
}
