'use client';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import type { DeploymentReceipt, RolloutMode } from '@/platform/studio/types';
import { pct, SectionTitle, Stat, ToneBadge } from './studio-ui';

function duration(ms: number | null): string {
  if (ms === null) return '–';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${s % 60} s`;
}

function Bar({ parts }: { parts: { value: number; className: string; label: string }[] }) {
  const total = parts.reduce((n, p) => n + p.value, 0) || 1;
  return (
    <div className='flex flex-col gap-2'>
      <div className='bg-muted flex h-3 overflow-hidden rounded-full'>
        {parts.map((p) => (
          <div
            key={p.label}
            className={p.className}
            style={{ width: `${(p.value / total) * 100}%` }}
          />
        ))}
      </div>
      <div className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs'>
        {parts.map((p) => (
          <span key={p.label} className='flex items-center gap-1.5'>
            <span className={`size-2 rounded-full ${p.className}`} />
            {p.label}: <span className='text-foreground tabular-nums'>{p.value}</span> (
            {pct(p.value / total)})
          </span>
        ))}
      </div>
    </div>
  );
}

function Modes({ title, m }: { title: string; m: Record<RolloutMode, number> }) {
  return (
    <div className='flex flex-col gap-2 rounded-lg border p-4'>
      <div className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
        {title}
      </div>
      <div className='flex flex-wrap gap-2'>
        <ToneBadge t='success'>{m.live.toLocaleString('en-US')} live</ToneBadge>
        <ToneBadge t='warning'>{m.shadow.toLocaleString('en-US')} shadow</ToneBadge>
        <ToneBadge t='brand'>{m.off.toLocaleString('en-US')} off</ToneBadge>
      </div>
    </div>
  );
}

export function ReceiptPanel({
  receipt: r,
  bankName
}: {
  receipt: DeploymentReceipt;
  bankName: string;
}) {
  const toLive = r.decisions.filter((d) => !d.afterLive);
  const rollout = r.decisions.filter((d) => d.afterLive);
  const inherited = r.inheritance.core + r.inheritance.taxonomy;
  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={5}
          title='Deployment receipt'
          description={`Measured on this run of ${bankName}, from the moment compile started on the sources. Nothing on this card is typed in by hand.`}
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Stat
            t='success'
            label='Sources to live'
            value={duration(r.sourcesToLiveMs)}
            sub={`Machine ${duration(r.machineMs)}, people reading and approving the rest`}
          />
          <Stat
            t='brand'
            label='Human decisions to go live'
            value={toLive.length}
            sub={
              rollout.length
                ? `plus ${rollout.length} rollout change${rollout.length === 1 ? '' : 's'}${r.firstIntentLiveMs !== null ? `, first intent live at ${duration(r.firstIntentLiveMs)}` : ''}`
                : 'Rollout changes are counted here as you make them'
            }
          />
          <Stat
            label='Inherited from the platform'
            value={pct(inherited / (r.inheritance.total || 1))}
            sub={`${inherited.toLocaleString('en-US')} of ${r.inheritance.total.toLocaleString('en-US')} intents; ${r.inheritance.bank} bank-specific`}
          />
          <Stat
            t={r.evals && r.evals.suite.passed === r.evals.suite.total ? 'success' : 'warning'}
            label='Eval gate'
            value={r.evals ? `${r.evals.suite.passed}/${r.evals.suite.total}` : '–'}
            sub={
              r.evals
                ? `${r.evals.recommendedLive} of ${r.evals.capabilities} capabilities cleared for live`
                : 'Evals were not run before deploy'
            }
          />
        </div>

        <div className='grid gap-4 lg:grid-cols-5'>
          <div className='flex flex-col gap-4 lg:col-span-3'>
            <div className='flex flex-col gap-3 rounded-lg border p-4'>
              <div className='text-sm font-semibold'>Where the pack came from</div>
              <Bar
                parts={[
                  {
                    value: r.inheritance.core,
                    className: 'bg-brand',
                    label: 'Platform core'
                  },
                  {
                    value: r.inheritance.taxonomy,
                    className: 'bg-brand/40',
                    label: 'Retail-bank taxonomy'
                  },
                  {
                    value: r.inheritance.bank,
                    className: 'bg-call-accept',
                    label: 'Compiled from this bank'
                  }
                ]}
              />
              <div className='text-muted-foreground text-xs'>
                Plus {r.inheritance.citedPolicyValues} policy values, each quoted from the
                bank&apos;s own procedures.
              </div>
            </div>

            {r.evals && (
              <div className='flex flex-col gap-2 rounded-lg border p-4 text-sm'>
                <div className='font-semibold'>Eval gate results</div>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-muted-foreground'>Scenario suite</span>
                  <span className='tabular-nums'>
                    {r.evals.suite.passed}/{r.evals.suite.total} passed
                  </span>
                </div>
                <div className='flex items-center justify-between gap-2'>
                  <span className='text-muted-foreground'>Shadow replay of past calls</span>
                  <span className='tabular-nums'>
                    {r.evals.shadow.agree}/{r.evals.shadow.total} agree with the human
                    {r.evals.shadow.humanDeviations > 0 &&
                      `, ${r.evals.shadow.humanDeviations} human deviation${r.evals.shadow.humanDeviations === 1 ? '' : 's'} from procedure`}
                  </span>
                </div>
                {r.evals.catalog && (
                  <div className='flex items-center justify-between gap-2'>
                    <span className='text-muted-foreground'>Compiled intent evals</span>
                    <span className='tabular-nums'>
                      {r.evals.catalog.passed}/{r.evals.catalog.total} passed, routing top-1{' '}
                      {pct(r.evals.catalog.top1)}
                    </span>
                  </div>
                )}
              </div>
            )}

            <div className='grid gap-3 sm:grid-cols-2'>
              <Modes title='Capabilities' m={r.capabilities} />
              <Modes title='Catalog intents' m={r.catalogIntents} />
            </div>
          </div>

          <div className='flex flex-col gap-2 rounded-lg border p-4 lg:col-span-2'>
            <div className='text-sm font-semibold'>Every human decision</div>
            <ol className='flex flex-col gap-1.5 text-sm'>
              {r.decisions.map((d, i) => (
                <li key={i} className='flex items-center justify-between gap-3'>
                  <span className='flex min-w-0 items-center gap-2'>
                    <Icons.check
                      className={
                        d.afterLive ? 'text-muted-foreground size-4' : 'text-call-accept size-4'
                      }
                    />
                    <span className='truncate'>{d.label}</span>
                  </span>
                  <span className='text-muted-foreground shrink-0 text-xs tabular-nums'>
                    +{duration(d.atMs)}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
