'use client';

import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  FLY_CATEGORIES,
  FLY_ORIGINS,
  humanTotal,
  type DeploymentSummary,
  type FlyCategory,
  type FlyOrigin,
  type FlywheelView,
  type TraceItem
} from '@/platform/studio/flywheel-types';
import { SectionTitle, Stat, ToneBadge, type Tone } from './studio-ui';
import { useFlywheel } from './use-studio';

const CATEGORY: Record<FlyCategory, { label: string; unit: string }> = {
  intents: { label: 'Intents', unit: 'catalog intents' },
  policies: { label: 'Policy values', unit: 'policy and fee values' },
  scenarios: { label: 'Test scenarios', unit: 'scenarios' },
  evals: { label: 'Evals', unit: 'eval cases' },
  adapter: { label: 'Adapter mappings', unit: 'field rules' }
};

const ORIGIN: Record<FlyOrigin, { label: string; hint: string; tone?: Tone }> = {
  core: {
    label: 'Platform core',
    hint: 'Shipped with the platform, same for every bank',
    tone: 'brand'
  },
  market: {
    label: 'Market pack',
    hint: 'Came from an earlier bank in the same country',
    tone: 'success'
  },
  bank: {
    label: 'Earlier bank',
    hint: 'Identical to something already live at an earlier bank'
  },
  new: {
    label: 'New for this bank',
    hint: 'Produced or reviewed for this bank',
    tone: 'warning'
  }
};

function duration(ms: number | null): string {
  if (ms === null) return '–';
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  return `${Math.floor(s / 60)} min ${s % 60} s`;
}

/** A run driven by a script or an assistant, not a bank's test team: its clock time is not a real go-live. */
const REHEARSAL = /claude|prova|rehears|script|\btest\b|\bapi\b/i;
type Timed = { human: { reviewers: string[] }; time: { sourcesToLiveMs: number | null } };
const isRehearsal = (d: Timed) => d.human.reviewers.some((r) => REHEARSAL.test(r));
const liveMs = (d: Timed) => (isRehearsal(d) ? null : d.time.sourcesToLiveMs);

function when(iso?: string | null) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit'
  });
}

/** "−73% vs Yapı Kredi" style comparison; null when there is nothing to compare with. */
function delta(now: number | null, base: number | null) {
  if (now === null || base === null || base === 0) return null;
  const d = Math.round(((now - base) / base) * 100);
  return `${d > 0 ? '+' : d < 0 ? '−' : ''}${Math.abs(d)}%`;
}

function Curve({ rows }: { rows: DeploymentSummary[] }) {
  const data = rows.map((d) => ({
    name: `#${d.n} ${d.bankName}`,
    review: d.human.scenariosToReview,
    human: humanTotal(d.human)
  }));
  const axis = { fontSize: 11, fill: 'var(--muted-foreground)' };
  return (
    <div className='flex flex-col gap-2 [--fly-1:#257de0] [--fly-2:#f47230] [--fly-grid:#e5e5e5] dark:[--fly-1:#338ced] dark:[--fly-2:#e76624] dark:[--fly-grid:#2e2e2e]'>
      <div className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs'>
        <span className='inline-flex items-center gap-1.5'>
          <span className='inline-block h-0.5 w-4' style={{ background: 'var(--fly-2)' }} />
          Human decisions to go live (scenario reviews + sign-offs + operator steps)
        </span>
        <span className='inline-flex items-center gap-1.5'>
          <span className='inline-block h-0.5 w-4' style={{ background: 'var(--fly-1)' }} />
          Scenarios the bank’s test team had to review
        </span>
      </div>
      <div className='h-[220px]'>
        <ResponsiveContainer width='100%' height='100%'>
          <LineChart data={data} margin={{ top: 18, right: 48, bottom: 4, left: 0 }}>
            <CartesianGrid stroke='var(--fly-grid)' vertical={false} />
            <XAxis
              dataKey='name'
              tick={axis}
              tickLine={false}
              axisLine={{ stroke: 'var(--fly-grid)' }}
              padding={{ left: 70, right: 70 }}
            />
            <YAxis
              tick={axis}
              tickLine={false}
              axisLine={false}
              width={36}
              allowDecimals={false}
              domain={[0, 'auto']}
            />
            <Tooltip
              contentStyle={{
                background: 'var(--popover)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: 12
              }}
              formatter={(v, name) => [
                String(v),
                name === 'human' ? 'human decisions' : 'scenarios to review'
              ]}
            />
            <Line
              dataKey='human'
              stroke='var(--fly-2)'
              strokeWidth={2}
              dot={{
                r: 4,
                strokeWidth: 2,
                stroke: 'var(--card)',
                fill: 'var(--fly-2)'
              }}
              label={{
                position: 'top',
                fontSize: 11,
                fill: 'var(--foreground)'
              }}
              isAnimationActive={false}
            />
            <Line
              dataKey='review'
              stroke='var(--fly-1)'
              strokeWidth={2}
              dot={{
                r: 4,
                strokeWidth: 2,
                stroke: 'var(--card)',
                fill: 'var(--fly-1)'
              }}
              label={{
                position: 'bottom',
                fontSize: 11,
                fill: 'var(--foreground)',
                // A 0 under the baseline reads as a stray axis tick; the tooltip still shows it.
                formatter: (v: unknown) => (v === 0 ? '' : String(v))
              }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function Ledger({ rows, currentId }: { rows: DeploymentSummary[]; currentId?: string }) {
  const th = 'px-3 py-2 text-right font-medium whitespace-nowrap';
  const td = 'px-3 py-2 text-right tabular-nums whitespace-nowrap';
  return (
    <div className='overflow-x-auto rounded-lg border'>
      <table className='w-full text-sm'>
        <thead className='text-muted-foreground bg-muted/40 text-xs'>
          <tr>
            <th className='px-3 py-2 text-left font-medium'>Deployment</th>
            <th className={th}>Scenarios to review</th>
            <th className={th}>Arrived approved</th>
            <th className={th}>Human decisions</th>
            <th className={th}>Sources to live</th>
            <th className={th}>Machine time</th>
            <th className={th}>Added to market pack</th>
            <th className={th}>Pack after</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((d) => (
            <tr key={d.id} className={cn('border-t', d.id === currentId && 'bg-brand/5')}>
              <td className='px-3 py-2'>
                <div className='flex flex-wrap items-center gap-2 font-medium'>
                  #{d.n} {d.bankName}
                  <span className='text-muted-foreground text-xs font-normal'>{d.market}</span>
                  {d.status === 'draft' && <ToneBadge t='warning'>not live yet</ToneBadge>}
                  {isRehearsal(d) && (
                    <ToneBadge
                      t='brand'
                      title='Driven by a script, not a bank test team: its clock time is not quoted'
                    >
                      rehearsal run
                    </ToneBadge>
                  )}
                </div>
                <div className='text-muted-foreground text-xs'>
                  {d.deployedAt ? `live ${when(d.deployedAt)}` : 'in the Studio now'}
                  {!isRehearsal(d) &&
                    d.human.reviewers.length > 0 &&
                    ` · reviewed by ${d.human.reviewers.join(', ')}`}
                  {d.earlierRuns > 0 &&
                    ` · ${d.earlierRuns} earlier ${d.earlierRuns === 1 ? 'run' : 'runs'} in the ledger`}
                </div>
              </td>
              <td className={td}>{d.human.scenariosToReview}</td>
              <td className={td}>{d.human.scenariosInherited}</td>
              <td className={td}>{humanTotal(d.human)}</td>
              <td className={td}>{duration(liveMs(d))}</td>
              <td className={td}>{duration(d.time.machineMs)}</td>
              <td className={td}>{d.contributed}</td>
              <td className={td}>{d.packSizeAfter}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Matrix({ view }: { view: FlywheelView }) {
  const c = view.current!;
  return (
    <div className='overflow-x-auto rounded-lg border'>
      <table className='w-full text-sm'>
        <thead className='text-muted-foreground bg-muted/40 text-xs'>
          <tr>
            <th className='px-3 py-2 text-left font-medium'>What {c.bankName} runs on</th>
            {FLY_ORIGINS.map((o) => (
              <th key={o} className='px-3 py-2 text-right font-medium' title={ORIGIN[o].hint}>
                {o === 'market' ? `${c.market} market pack` : ORIGIN[o].label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {FLY_CATEGORIES.map((cat) => (
            <tr key={cat} className='border-t'>
              <td className='px-3 py-2 font-medium'>{CATEGORY[cat].label}</td>
              {FLY_ORIGINS.map((o) => (
                <td
                  key={o}
                  className={cn(
                    'px-3 py-2 text-right tabular-nums',
                    !c.counts[cat][o] && 'text-muted-foreground'
                  )}
                >
                  {c.counts[cat][o] ? c.counts[cat][o].toLocaleString('en-US') : '–'}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Trace({ items }: { items: TraceItem[] }) {
  const [cat, setCat] = useState<FlyCategory>('scenarios');
  const [inheritedOnly, setInheritedOnly] = useState(true);
  const inCat = items.filter((i) => i.category === cat);
  const shown = inCat.filter((i) => !inheritedOnly || i.origin !== 'new');
  return (
    <div className='flex flex-col gap-3 rounded-lg border p-4'>
      <div className='flex flex-wrap items-center justify-between gap-2'>
        <div className='text-sm font-semibold'>Trace every item to its source</div>
        <label className='text-muted-foreground flex items-center gap-2 text-xs'>
          <input
            type='checkbox'
            checked={inheritedOnly}
            onChange={(e) => setInheritedOnly(e.target.checked)}
          />
          Inherited only
        </label>
      </div>
      <div className='flex flex-wrap gap-1.5'>
        {FLY_CATEGORIES.map((k) => {
          const n = items.filter((i) => i.category === k).length;
          return (
            <button
              key={k}
              type='button'
              onClick={() => setCat(k)}
              className={cn(
                'rounded-md border px-2.5 py-1 text-xs transition-colors',
                k === cat ? 'border-brand bg-brand/10 text-brand' : 'hover:bg-muted/60'
              )}
            >
              {CATEGORY[k].label} <span className='tabular-nums opacity-70'>{n}</span>
            </button>
          );
        })}
      </div>
      {cat === 'intents' && (
        <div className='text-muted-foreground text-xs'>
          The platform’s own catalog intents are counted above and listed on the Intent catalog
          page; the rows here are the ones compiled from this bank’s sources.
        </div>
      )}
      <div className='max-h-80 overflow-y-auto'>
        {shown.length === 0 ? (
          <div className='text-muted-foreground py-6 text-center text-sm'>
            {inCat.length
              ? `Nothing inherited in ${CATEGORY[cat].label.toLowerCase()}: all ${inCat.length} are new for this bank.`
              : 'Nothing here yet.'}
          </div>
        ) : (
          <ul className='divide-y text-sm'>
            {shown.map((i, n) => (
              <li
                key={`${i.key}-${n}`}
                className='grid gap-1 py-2 md:grid-cols-[minmax(0,5fr)_auto_minmax(0,4fr)] md:items-center md:gap-3'
              >
                <span className='min-w-0'>
                  <span className='block truncate' title={i.label}>
                    {i.label}
                  </span>
                  {i.value && (
                    <span
                      className='text-muted-foreground block truncate font-mono text-[11px]'
                      title={i.value}
                    >
                      {i.value}
                    </span>
                  )}
                </span>
                {ORIGIN[i.origin].tone ? (
                  <ToneBadge t={ORIGIN[i.origin].tone!} title={ORIGIN[i.origin].hint}>
                    {ORIGIN[i.origin].label}
                  </ToneBadge>
                ) : (
                  <span className='rounded-md border px-2 py-0.5 text-xs' title={ORIGIN.bank.hint}>
                    {ORIGIN[i.origin].label}
                  </span>
                )}
                <span className='text-muted-foreground min-w-0 text-xs'>
                  <span className='text-foreground'>{i.from?.source}</span>
                  {i.from?.reviewer && ` · ${i.from.reviewer}`}
                  {i.from?.at && ` · ${when(i.from.at)}`}
                  {i.from?.ref && (
                    <span className='block truncate font-mono text-[11px]' title={i.from.ref}>
                      {i.from.ref}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function MarketPack({ view }: { view: FlywheelView }) {
  const t = view.marketPack.templates;
  const byBank = new Map<string, number>();
  for (const x of t) byBank.set(x.bankName, (byBank.get(x.bankName) ?? 0) + 1);
  const mine = view.current ? t.filter((x) => x.deploymentId === view.current!.id) : [];
  return (
    <div className='flex flex-col gap-3 rounded-lg border p-4'>
      <div className='text-sm font-semibold'>
        {view.marketPack.market ? `${view.marketPack.market} market pack` : 'Market packs'}:{' '}
        <span className='tabular-nums'>{t.length}</span> scenario templates approved by bank test
        teams
      </div>
      {t.length === 0 ? (
        <div className='text-muted-foreground text-sm'>
          Empty until the first bank in this market goes live with reviewed scenarios.
        </div>
      ) : (
        <>
          <div className='flex flex-wrap gap-2 text-xs'>
            {[...byBank].map(([bank, n]) => (
              <span key={bank} className='rounded-md border px-2 py-1'>
                {bank}: <span className='font-medium tabular-nums'>{n}</span>
              </span>
            ))}
          </div>
          {view.current && (
            <div className='text-sm'>
              {mine.length > 0 ? (
                <>
                  <span className='font-medium'>
                    {view.current.bankName} added {mine.length} new template
                    {mine.length === 1 ? '' : 's'}
                  </span>{' '}
                  <span className='text-muted-foreground'>
                    that its test team approved first. The next bank in {view.current.market} starts
                    with them already approved:
                  </span>
                  <ul className='text-muted-foreground mt-1.5 flex flex-col gap-1 text-xs'>
                    {mine.slice(0, 6).map((x) => (
                      <li key={x.key} className='truncate' title={x.says}>
                        <span className='text-foreground font-mono'>
                          {x.intent} → {x.expected}
                        </span>{' '}
                        “{x.says}” · {x.reviewer}
                      </li>
                    ))}
                    {mine.length > 6 && <li>and {mine.length - 6} more</li>}
                  </ul>
                </>
              ) : (
                <span className='text-muted-foreground'>
                  {view.current.status === 'live'
                    ? `${view.current.bankName} has not added a new approved template yet.`
                    : `Templates ${view.current.bankName}’s test team approves are added when it goes live.`}
                </span>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function FlywheelPanel() {
  const { data: view } = useFlywheel();
  if (!view || (!view.current && view.deployments.length === 0)) return null;
  const c = view.current;
  const rows = view.deployments;
  const first = rows[0] ?? null;
  const isFirst = !c || !first || first.id === c.id;
  const base = isFirst ? null : first;

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={6}
          title='Deployment flywheel'
          description={
            c ? (
              <>
                {c.bankName} is deployment #{view.currentN}
                {base
                  ? `, measured against #1 ${base.bankName}`
                  : ', the baseline for the next bank'}
                . Every number is computed from this run and the ledger of earlier Studio
                deployments
                {view.persisted ? ' (kept in Postgres)' : ' (in memory on this server)'}.
              </>
            ) : (
              'Ledger of Studio deployments. Compile a bank to see what it inherits.'
            )
          }
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-4'>
        {c && (
          <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
            <Stat
              t={base ? 'success' : 'brand'}
              label='Scenarios to review'
              value={
                <>
                  {c.human.scenariosToReview}
                  {base && (
                    <span className='text-muted-foreground text-base font-normal'>
                      {' '}
                      vs {base.human.scenariosToReview}
                    </span>
                  )}
                </>
              }
              sub={
                base
                  ? `${delta(c.human.scenariosToReview, base.human.scenariosToReview) ?? '–'} vs ${base.bankName}; ${c.human.scenariosInherited} arrived approved from the ${c.market} pack`
                  : c.human.scenariosToReview + c.human.scenariosInherited === 0
                    ? 'Generate scenarios to measure'
                    : `First bank in the ledger: its test team reviews all of them`
              }
            />
            <Stat
              label='Human decisions to go live'
              value={
                <>
                  {humanTotal(c.human)}
                  {base && (
                    <span className='text-muted-foreground text-base font-normal'>
                      {' '}
                      vs {humanTotal(base.human)}
                    </span>
                  )}
                </>
              }
              sub={`${c.human.scenariosToReview} scenario reviews, ${c.human.signoffs} intent sign-offs, ${c.human.operatorDecisions} operator steps${base ? `; ${delta(humanTotal(c.human), humanTotal(base.human)) ?? '–'} vs ${base.bankName}` : ''}`}
            />
            <Stat
              label='Sources to live'
              value={
                <>
                  {duration(liveMs(c))}
                  {base && liveMs(c) !== null && (
                    <span className='text-muted-foreground text-base font-normal'>
                      {' '}
                      vs {duration(liveMs(base))}
                    </span>
                  )}
                </>
              }
              sub={
                liveMs(c) === null
                  ? 'Measured when this bank is deployed'
                  : `Machine ${duration(c.time.machineMs)}${base ? `; ${delta(liveMs(c), liveMs(base)) ?? '–'} vs ${base.bankName}` : ''}`
              }
            />
            <Stat
              label='Policy values with precedent'
              value={
                <>
                  {c.human.policyValuesWithPrecedent}
                  <span className='text-muted-foreground text-base font-normal'>
                    /{c.human.policyValuesWithPrecedent + c.human.policyValuesToVerify}
                  </span>
                </>
              }
              sub={
                base
                  ? `Same value already live at an earlier ${c.market} bank; ${c.human.policyValuesToVerify} are specific to this bank`
                  : 'No earlier bank in this market to compare with'
              }
            />
          </div>
        )}

        {rows.length > 0 && (
          <div className='flex flex-col gap-3 rounded-lg border p-4'>
            <div className='flex items-center gap-2 text-sm font-semibold'>
              <Icons.trendingDown className='size-4' /> Cost of deployment N
            </div>
            {rows.length > 1 ? (
              <Curve rows={rows} />
            ) : (
              <div className='text-muted-foreground text-sm'>
                One deployment so far. The curve appears when the second bank is compiled.
              </div>
            )}
            <Ledger rows={rows} currentId={c?.id} />
          </div>
        )}

        {c && (
          <>
            <Matrix view={view} />
            <div className='grid gap-4 lg:grid-cols-5'>
              <div className='lg:col-span-3'>
                <Trace items={c.items} />
              </div>
              <div className='lg:col-span-2'>
                <MarketPack view={view} />
              </div>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
