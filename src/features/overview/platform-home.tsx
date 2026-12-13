'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { callCaptions, useBanks, useSnapshot } from '@/features/platform/use-platform';
import { TrafficSlices } from '@/features/platform/traffic-slices';
import Link from 'next/link';

type Status = 'live' | 'sandbox' | 'vision';
const PIPELINE = [
  {
    name: 'Sources',
    what: 'IVR logs, disposition codes, SOPs, test scenarios, core API spec',
    href: '/dashboard/studio#sources'
  },
  {
    name: 'Compile',
    what: 'Intents, policies, persona, adapter mapping',
    href: '/dashboard/studio#compile'
  },
  { name: 'Bank pack', what: 'One YAML + one adapter, reviewed', href: '/dashboard/banks' },
  { name: 'Evals', what: 'Same scenarios, every bank, must pass', href: '/dashboard/evals' },
  {
    name: 'Shadow',
    what: 'Bank-approved scenarios and live traffic, inside the bank',
    href: '/dashboard/studio#shadow'
  },
  { name: 'Live', what: 'Per-intent go-live, instant rollback', href: '/dashboard/studio#live' },
  { name: 'Operate', what: 'Calls, exceptions, disputes, cost', href: '/dashboard/console' }
];
const MODULES: {
  area: string;
  items: { name: string; what: string; status: Status; href?: string }[];
}[] = [
  {
    area: 'Customer service (phase 1)',
    items: [
      {
        name: 'Voice agent',
        what: 'Resolves servicing calls end to end in TR/EN: cards, disputes, balances, transfers, fees and handoff to a person.',
        status: 'live',
        href: '/dashboard/agent'
      },
      {
        name: 'Phone channel',
        what: 'Simulated inbound and outbound calls; SIP trunk is the production path.',
        status: 'live',
        href: '/call'
      },
      {
        name: 'Outbound collections',
        what: 'The bank calls first: pre-dial compliance, identity check before any detail, payment plans within limits, dispositions.',
        status: 'live',
        href: '/dashboard/collections'
      },
      { name: 'Chat & app', what: 'Same agent, same policies, text channels.', status: 'vision' }
    ]
  },
  {
    area: 'Operations behind the call',
    items: [
      {
        name: 'Dispute agent',
        what: 'Evidence, rules, credit and chargeback; humans only see exceptions.',
        status: 'live',
        href: '/dashboard/disputes'
      },
      {
        name: 'Exception queue',
        what: 'One queue for everything the agents could not or should not decide.',
        status: 'live',
        href: '/dashboard/console'
      },
      {
        name: 'KYC refresh & onboarding',
        what: 'Document collection and checks run by agents, approvals by humans.',
        status: 'vision'
      },
      {
        name: 'Proactive alerts',
        what: 'Fraud alerts, failed payments, card expiry on the same outbound path.',
        status: 'vision'
      },
      {
        name: 'Compliance QA',
        what: 'Every call scored against regulation and script, not 2% sampling.',
        status: 'vision'
      }
    ]
  },
  {
    area: 'Platform: deploying to many banks',
    items: [
      {
        name: 'Bank packs',
        what: 'A bank = YAML config + core adapter. One click to switch.',
        status: 'live',
        href: '/dashboard/banks'
      },
      {
        name: 'Policy engine',
        what: 'The model proposes, code decides. Every decision logged with its rules.',
        status: 'live',
        href: '/dashboard/architecture'
      },
      {
        name: 'Eval suite',
        what: 'Same scenarios against every bank before it takes a call.',
        status: 'live',
        href: '/dashboard/evals'
      },
      {
        name: 'Deployment studio',
        what: 'Compile a new bank pack from SOPs, fee schedules and API specs.',
        status: 'live',
        href: '/dashboard/studio'
      },
      {
        name: 'Shadow mode',
        what: 'Agent decides bank-approved scenarios and live traffic inside the bank without acting, scored against the bank’s expected outcome before going live.',
        status: 'live',
        href: '/dashboard/studio#shadow'
      },
      {
        name: 'Sandbox core banking',
        what: 'Simulated ledger and core adapters stand in for the bank’s core. Production plugs in the bank’s real core API.',
        status: 'sandbox',
        href: '/dashboard/banks'
      }
    ]
  }
];

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  sandbox: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  vision: 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
};

export function PlatformHome() {
  const { active } = useBanks();
  const { snap } = useSnapshot(active?.id);
  const m = snap?.metrics;
  // Only calls that happened count. With none yet, show dashes rather than numbers derived from nothing.
  const has = !!m && m.calls > 0;
  const cap = has ? callCaptions(m) : null;
  const mix = m?.slices?.mix;
  const stress = m?.slices?.stress;
  const p100 = (x: number) => `${Math.round(x * 100)}%`;
  return (
    <div className='flex flex-col gap-6'>
      {/* Hero: always dark, monochrome like the Freya mark. Colour is reserved for live state. */}
      <section className='relative overflow-hidden rounded-xl bg-zinc-950 text-white ring-1 ring-white/10 dark:ring-white/15'>
        <div
          aria-hidden
          className='pointer-events-none absolute inset-0 bg-[linear-gradient(#ffffff0a_1px,transparent_1px),linear-gradient(90deg,#ffffff0a_1px,transparent_1px)] [mask-image:linear-gradient(180deg,#000,transparent_75%)] bg-[size:40px_40px]'
        />
        <div className='relative grid gap-10 p-8 lg:grid-cols-[1.35fr_1fr] lg:p-10'>
          <div className='flex flex-col'>
            <div className='flex items-center gap-2 font-mono text-[11px] tracking-wider text-zinc-400 uppercase'>
              <span className='size-1.5 rounded-full bg-emerald-400 shadow-[0_0_0_3px] shadow-emerald-400/20' />
              {active ? `Live · ${active.name}` : 'AI-native banking platform'}
            </div>
            <h2 className='mt-5 text-3xl leading-[1.08] font-semibold tracking-tight text-balance md:text-4xl'>
              Agents do the work.{' '}
              <span className='text-zinc-500'>People handle the exceptions.</span>
            </h2>
            <p className='mt-4 max-w-xl text-[15px] leading-relaxed text-zinc-400'>
              A bank’s own materials go in, read in place: IVR logs, disposition codes, SOPs,
              scripts, test scenarios and API specs. A tested bank pack comes out: persona,
              policies, intents and a core adapter. It goes live one intent at a time, only after
              evals and shadow mode pass. The goal is deployments in days, not months, with every
              bank making the next one faster.
            </p>
            <div className='mt-8 flex flex-wrap gap-3'>
              <Button
                size='lg'
                className='bg-white text-zinc-950 hover:bg-zinc-200'
                nativeButton={false}
                render={<Link href='/dashboard/agent' />}
              >
                <Icons.mic className='size-4' /> Talk to the agent
              </Button>
              <Button
                size='lg'
                variant='outline'
                className='border-white/15 bg-white/5 text-white hover:bg-white/10 hover:text-white'
                nativeButton={false}
                render={<Link href={`/call?bank=${active?.id ?? ''}`} />}
              >
                <Icons.phoneCall className='size-4' /> Simulate a phone call
              </Button>
            </div>
          </div>
          <div className='flex flex-col justify-center gap-3'>
            <dl className='grid grid-cols-2 overflow-hidden rounded-lg bg-white/10 ring-1 ring-white/10 [&>div]:bg-zinc-950'>
              {[
                [
                  'Human handoff · requests it covers',
                  mix?.covered.calls ? p100(mix.covered.handoffRate) : '–',
                  mix?.covered.calls
                    ? `${p100(mix.covered.resolutionRate)} resolved by the agent · ${mix.covered.calls} calls`
                    : m
                      ? 'No production-mix calls yet'
                      : ''
                ],
                [
                  'Human handoff · not covered yet',
                  mix?.outOfScope.calls ? p100(mix.outOfScope.handoffRate) : '–',
                  mix?.outOfScope.calls
                    ? `${mix.outOfScope.calls} calls, ${p100(mix.outOfScope.calls / mix.calls)} of the mix: no tool yet`
                    : ''
                ],
                [
                  'Human handoff · stress test',
                  stress?.calls ? p100(stress.handoffRate) : '–',
                  stress?.calls
                    ? `${p100(stress.resolutionRate)} resolved · ${p100(stress.abandonedRate ?? 0)} caller hung up · ${stress.calls} calls`
                    : ''
                ],
                [
                  'Cost per call',
                  has ? `$${m.avgCostUsd.toFixed(2)}` : '–',
                  has && m.humanCostPerCallUsd > 0
                    ? `vs $${m.humanCostPerCallUsd.toFixed(2)} human (assumed), ${p100(1 - m.avgCostUsd / m.humanCostPerCallUsd)} cheaper`
                    : m
                      ? `vs $${m.humanCostPerCallUsd.toFixed(2)} human (assumed)`
                      : ''
                ]
              ].map(([k, v, sub], i) => (
                <div key={k} className={cn('p-5', i % 2 === 0 && 'mr-px', i < 2 && 'mb-px')}>
                  <dt className='font-mono text-[11px] tracking-wider text-zinc-500 uppercase'>
                    {k}
                  </dt>
                  <dd className='mt-2 text-3xl font-semibold tracking-tight tabular-nums'>{v}</dd>
                  <dd className='mt-1 min-h-4 text-xs leading-snug text-zinc-500'>{sub}</dd>
                </div>
              ))}
            </dl>
            <div className='font-mono text-[11px] text-zinc-500'>
              {active ? `${active.adapter} · ${active.currency}` : ''}
              {m
                ? has
                  ? ` · KPIs from ${m.calls} completed calls on this bank, ${cap!.who}. Handoff = share of calls that ended with a person; banks watch it most. Production mix = simulated callers drawn by a bank's real call-reason volumes; a request is covered when the router matched a live intent the agent has a tool for. ${m.openExceptions} open exceptions. Nothing is seeded. AI cost is minutes × model rate; the human baseline is a bank-pack assumption.`
                  : ' · No completed calls on this bank yet. Make a call and these KPIs fill in from it.'
                : ''}
            </div>
          </div>
        </div>
      </section>

      <TrafficSlices metrics={m} />

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>The deployment pipeline</CardTitle>
          <CardDescription>
            Click any step. The two shipped banks have been through all of it; the Deployment Studio
            runs it for a new one.
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-2 md:grid-cols-7'>
          {PIPELINE.map((p, i) => (
            <Link
              key={p.name}
              href={p.href}
              className='group relative rounded-lg border p-3 transition hover:border-brand hover:bg-brand/5'
            >
              <div className='text-muted-foreground text-[10px] font-semibold uppercase'>
                Step {i + 1}
              </div>
              <div className='mt-0.5 text-sm font-semibold'>{p.name}</div>
              <div className='text-muted-foreground mt-1 text-xs'>{p.what}</div>
              {i < PIPELINE.length - 1 && (
                <Icons.chevronRight className='text-muted-foreground absolute top-1/2 -right-2.5 z-10 hidden size-4 -translate-y-1/2 md:block' />
              )}
            </Link>
          ))}
        </CardContent>
      </Card>

      <div className='flex items-center gap-3 text-xs'>
        {(['live', 'sandbox', 'vision'] as Status[]).map((s) => (
          <span
            key={s}
            className={cn('rounded px-2 py-0.5 font-semibold uppercase', STATUS_STYLE[s])}
          >
            {s === 'live'
              ? 'Working today'
              : s === 'sandbox'
                ? 'Sandbox (simulated bank side)'
                : 'Vision'}
          </span>
        ))}
      </div>

      {MODULES.map((g) => (
        <div key={g.area}>
          <h3 className='mb-3 text-sm font-semibold'>{g.area}</h3>
          <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-5'>
            {g.items.map((it) => {
              const body = (
                <Card
                  className={cn(
                    'h-full transition',
                    it.href && 'hover:border-primary hover:shadow-sm'
                  )}
                >
                  <CardHeader>
                    <div className='flex items-center justify-between gap-2'>
                      <CardTitle className='text-sm'>{it.name}</CardTitle>
                      <span
                        className={cn(
                          'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                          STATUS_STYLE[it.status]
                        )}
                      >
                        {it.status}
                      </span>
                    </div>
                    <CardDescription className='text-xs'>{it.what}</CardDescription>
                  </CardHeader>
                </Card>
              );
              return it.href ? (
                <Link key={it.name} href={it.href}>
                  {body}
                </Link>
              ) : (
                <div key={it.name}>{body}</div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
