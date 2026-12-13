'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks, useSnapshot } from '@/features/platform/use-platform';
import Link from 'next/link';

type Status = 'live' | 'mock' | 'vision';
const PIPELINE = [
  {
    name: 'Sources',
    what: 'Recordings, SOPs, fee schedule, core API spec',
    href: '/dashboard/studio#sources'
  },
  {
    name: 'Compile',
    what: 'Intents, policies, persona, adapter mapping',
    href: '/dashboard/studio#compile'
  },
  { name: 'Bank pack', what: 'One YAML + one adapter, reviewed', href: '/dashboard/banks' },
  { name: 'Evals', what: 'Same scenarios, every bank, must pass', href: '/dashboard/evals' },
  { name: 'Shadow', what: 'Agent vs human agents on real calls', href: '/dashboard/studio#shadow' },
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
        what: 'Resolves calls end to end in TR/EN: cards, disputes, balances, transfers, fees, handoff.',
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
        name: 'Proactive outbound',
        what: 'Fraud alerts, failed payments, card expiry: the bank calls first.',
        status: 'mock'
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
        name: 'Collections',
        what: 'Empathetic, compliant payment plans negotiated within bank limits.',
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
        status: 'mock',
        href: '/dashboard/studio'
      },
      {
        name: 'Shadow mode',
        what: 'Agent runs next to human agents and is scored before going live.',
        status: 'vision'
      }
    ]
  }
];

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400',
  mock: 'bg-amber-500/15 text-amber-700 dark:text-amber-400',
  vision: 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
};

export function PlatformHome() {
  const { active } = useBanks();
  const { snap } = useSnapshot(active?.id);
  const m = snap?.metrics;
  return (
    <div className='flex flex-col gap-6'>
      {/* The hero is always dark, so it pins the bright (dark-mode) accent in both themes */}
      <Card className='overflow-hidden border-0 bg-gradient-to-br from-[#2A017B] to-[#140040] text-white [--brand-foreground:oklch(0.18_0.03_190)] [--brand:oklch(0.78_0.13_182)]'>
        <CardContent className='grid gap-6 p-8 lg:grid-cols-[1.4fr_1fr]'>
          <div>
            <Badge className='bg-brand text-brand-foreground'>AI-native banking platform</Badge>
            <h2 className='mt-4 text-3xl font-semibold leading-tight'>
              Agents do the work. People handle the exceptions.
            </h2>
            <p className='mt-3 max-w-xl text-white/75'>
              A bank’s raw materials go in: call recordings, procedures, fee schedules, API specs. A
              tested bank pack comes out: persona, policies, intents and a core adapter. It goes
              live one intent at a time, only after evals and shadow mode pass. Deployments take
              days, not months, and every bank we add makes the next one faster. Agents do the work;
              people handle the exceptions.
            </p>
            <div className='mt-6 flex flex-wrap gap-3'>
              <Button
                className='bg-brand text-brand-foreground hover:bg-brand/90'
                nativeButton={false}
                render={<Link href='/dashboard/agent' />}
              >
                <Icons.mic className='size-4' /> Talk to the agent
              </Button>
              <Button
                variant='outline'
                className='border-white/30 bg-transparent text-white hover:bg-white/10'
                nativeButton={false}
                render={<Link href={`/call?bank=${active?.id ?? ''}`} />}
              >
                <Icons.phoneCall className='size-4' /> Simulate a phone call
              </Button>
            </div>
          </div>
          <div className='grid grid-cols-2 gap-3'>
            {[
              ['Resolved without a human', m ? `${Math.round(m.resolutionRate * 100)}%` : '–'],
              ['Cost per call', m ? `$${m.avgCostUsd.toFixed(2)}` : '–'],
              ['Human baseline', m ? `$${m.humanCostPerCallUsd.toFixed(2)}` : '–'],
              ['Open exceptions', m ? String(m.openExceptions) : '–']
            ].map(([k, v]) => (
              <div key={k} className='rounded-xl bg-white/10 p-4'>
                <div className='text-xs text-white/60'>{k}</div>
                <div className='mt-1 text-2xl font-semibold tabular-nums'>{v}</div>
              </div>
            ))}
            <div className='col-span-2 text-xs text-white/50'>
              {active ? `Serving ${active.name} · ${active.adapter}` : ''}
            </div>
          </div>
        </CardContent>
      </Card>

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
        {(['live', 'mock', 'vision'] as Status[]).map((s) => (
          <span
            key={s}
            className={cn('rounded px-2 py-0.5 font-semibold uppercase', STATUS_STYLE[s])}
          >
            {s === 'live' ? 'Working today' : s === 'mock' ? 'Mocked' : 'Vision'}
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
