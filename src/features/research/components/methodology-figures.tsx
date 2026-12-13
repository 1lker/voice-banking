'use client';
import { shadowWords } from './shadow-words';

import { cn } from '@/lib/utils';
import Link from 'next/link';
import { Fragment, useState } from 'react';
import type { EvalSnapshot, LiveFacts, ShadowFact } from '../api/types';
import { Legend, Pill, VIZ, ms, pct } from './editorial';

// ---------------------------------------------------------------------------
// Deployment compiler pipeline

export function CompilerPipeline({ live }: { live: LiveFacts }) {
  const s = live.shadow;
  const r = live.pipeline.rollout;
  const modes = Object.values(r);
  const count = (m: string) => modes.filter((x) => x === m).length;
  const stages = [
    {
      id: 'sources',
      n: '1',
      title: 'Sources',
      metric: s ? `${s.materials.files} files` : '…',
      detail: s
        ? `${s.materials.transcripts} call transcripts, ${s.materials.procedures} procedures, an OpenAPI spec and a sandbox export`
        : '',
      href: '/dashboard/studio#sources'
    },
    {
      id: 'compile',
      n: '2',
      title: 'Compile',
      metric: live.pipeline.engine ?? 'reviewed',
      detail:
        'Three extractions in parallel (intents, policy, adapter mapping); each is validated by compiler tests and falls back to the reviewed output if it fails',
      href: '/dashboard/studio#compile'
    },
    {
      id: 'pack',
      n: '3',
      title: 'Bank pack',
      metric: s ? `${s.intents.length} intents` : '…',
      detail: s
        ? `${s.gaps} gap(s) routed to humans; every policy value cites its source document`
        : '',
      href: '/dashboard/banks'
    },
    {
      id: 'evals',
      n: '4',
      title: 'Evals',
      metric: s ? `${s.suite.passed}/${s.suite.total}` : '…',
      detail:
        'The platform’s standard suite runs against the candidate pack before it exists in the runtime',
      href: '/dashboard/evals'
    },
    {
      id: 'shadow',
      n: '5',
      title: 'Shadow',
      metric: s ? `${s.agree}/${s.calls}` : '…',
      detail: s
        ? `Replays ${s.calls} ${shadowWords(s).unit} without acting; ${s.agree} reached ${shadowWords(s).ref}`
        : '',
      href: '/dashboard/studio#shadow'
    },
    {
      id: 'live',
      n: '6',
      title: 'Live',
      metric: live.pipeline.deployed
        ? `${count('live')} live · ${count('shadow')} shadow`
        : 'not deployed',
      detail: live.pipeline.deployed
        ? 'Per-intent switch; human handoff is always live'
        : 'Deploy from the Studio; intents start in shadow and go live one at a time',
      href: '/dashboard/studio#live'
    }
  ];
  const [sel, setSel] = useState('shadow');
  const cur = stages.find((x) => x.id === sel)!;
  return (
    <div className='space-y-5'>
      <div className='flex items-stretch'>
        {stages.map((st, i) => (
          <Fragment key={st.id}>
            <button
              onClick={() => setSel(st.id)}
              className={cn(
                'flex-1 rounded-lg border p-3 text-left transition-all',
                sel === st.id ? 'border-foreground' : 'hover:border-foreground/40'
              )}
            >
              <div className='text-muted-foreground text-[10px] tracking-widest'>{st.n}</div>
              <div className='text-[13px] font-semibold'>{st.title}</div>
              <div className='mt-2 truncate text-lg font-semibold tracking-tight tabular-nums'>
                {st.metric}
              </div>
            </button>
            {i < stages.length - 1 && (
              <svg width='28' className='shrink-0 self-center' height='10' aria-hidden>
                <line
                  x1='2'
                  x2='26'
                  y1='5'
                  y2='5'
                  stroke={VIZ.live}
                  strokeWidth='2'
                  className='viz-flow'
                />
              </svg>
            )}
          </Fragment>
        ))}
      </div>
      <div className='flex flex-wrap items-baseline justify-between gap-2 text-sm'>
        <p className='text-muted-foreground max-w-2xl'>
          <span className='text-foreground font-medium'>{cur.title}.</span> {cur.detail}
        </p>
        <Link href={cur.href} className='text-xs underline underline-offset-4'>
          Open in the Studio →
        </Link>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Eval pyramid

interface Tier {
  id: string;
  title: string;
  what: string;
  status: { passed: number; total: number; ranAt?: string } | null;
  runner: string;
}

function snap(snaps: EvalSnapshot[], tier: string) {
  const s = snaps.find((x) => x.tier === tier);
  return s ? { passed: s.passed, total: s.total, ranAt: s.ranAt } : null;
}

const orNull = (x: { passed: number; total: number; lastRunAt: string | null }) =>
  x.total ? { passed: x.passed, total: x.total, ranAt: x.lastRunAt ?? undefined } : null;

export function EvalPyramid({ live, snapshots }: { live: LiveFacts; snapshots: EvalSnapshot[] }) {
  const suitePassed = live.suite.runs.filter((r) => r.passed).length;
  const tiers: Tier[] = [
    {
      id: 'prod',
      title: 'Every call is an eval',
      what: 'Each tool call is logged with its decision and the rules that fired; resolution and handoff come from real traffic',
      status: live.traffic.toolCalls
        ? { passed: live.traffic.toolCalls, total: live.traffic.toolCalls }
        : null,
      runner: `${live.traffic.calls} calls (${live.traffic.calls - (live.traffic.simulatedCalls ?? 0)} by people, ${live.traffic.simulatedCalls ?? 0} simulated caller)`
    },
    {
      id: 'voice',
      title: 'Voice-to-voice',
      what: 'A synthetic caller speaks to the real realtime model over audio; checks tools, confirmations and latency',
      status: orNull(live.voice.v2v) ?? snap(snapshots, 'voice'),
      runner: live.voice.firstAudio
        ? `simulated callers, LLM judge · first audio p50 ${ms(live.voice.firstAudio.p50)}`
        : 'simulated callers, LLM judge · run from Quality & evals'
    },
    {
      id: 'tts',
      title: 'TTS → STT round trip',
      what: 'Agent speech is synthesized and transcribed back: are amounts, card digits and names intelligible?',
      status: orNull(live.voice.roundtrip) ?? snap(snapshots, 'tts_stt'),
      runner: 'amounts, card digits, dates through speech · run from Quality & evals'
    },
    {
      id: 'text',
      title: 'Conversation (text)',
      what: 'Scripted TR/EN customer turns against the real model, same prompt and tools; asserts tool order and no premature “done”',
      status: live.textEval ?? snap(snapshots, 'text'),
      runner: live.textEvalRunning
        ? 'running now against the real model…'
        : live.textEval
          ? `${live.textEval.model}, run on this server after it started`
          : 'bun run eval:conversation'
    },
    {
      id: 'suite',
      title: 'Deterministic bank-pack suite',
      what: 'Policy, actions and adapter, every scenario against every bank, no model in the loop. Blocks a release.',
      status: { passed: suitePassed, total: live.suite.runs.length, ranAt: live.suite.ranAt },
      runner: `${live.suite.scenarios} scenarios × ${live.banks.length} banks in ${ms(live.suite.ms)}`
    }
  ];
  const H = 76;
  const W = 520;
  return (
    <div className='grid items-start gap-8 lg:grid-cols-[440px_1fr]'>
      <svg
        viewBox={`0 0 ${W} ${H * tiers.length + 10}`}
        className='w-full'
        role='img'
        aria-label='Eval pyramid'
      >
        {tiers.map((t, i) => {
          const top = 170 + (i * (W - 170)) / tiers.length;
          const bot = 170 + ((i + 1) * (W - 170)) / tiers.length;
          const y = i * H;
          const xt = (W - top) / 2;
          const xb = (W - bot) / 2;
          const ok = t.status && t.status.passed === t.status.total;
          const fill = !t.status ? 'transparent' : ok ? VIZ.pass : VIZ.warn;
          return (
            <g key={t.id}>
              <path
                d={`M${xt},${y + 3} L${xt + top},${y + 3} L${xb + bot},${y + H} L${xb},${y + H} Z`}
                fill={fill}
                fillOpacity={t.status ? 0.14 : 0}
                stroke={t.status ? fill : VIZ.muted}
                strokeDasharray={t.status ? undefined : '4 4'}
                strokeWidth={1.25}
              />
              <text
                x={W / 2}
                y={y + H / 2 + 1}
                textAnchor='middle'
                className='fill-foreground text-[12px] font-semibold'
              >
                {t.title}
              </text>
              <text
                x={W / 2}
                y={y + H / 2 + 17}
                textAnchor='middle'
                className='fill-muted-foreground text-[11px] tabular-nums'
              >
                {t.status
                  ? t.id === 'prod'
                    ? `${t.status.total} logged decisions`
                    : `${t.status.passed}/${t.status.total} pass`
                  : t.id === 'prod'
                    ? 'no real calls on this server yet'
                    : t.id === 'text' && live.textEvalRunning
                      ? 'running now…'
                      : 'no run on this server yet'}
              </text>
            </g>
          );
        })}
      </svg>
      <div className='space-y-3'>
        {tiers.map((t) => (
          <div key={t.id} className='grid grid-cols-[1fr_auto] gap-3 border-b pb-3 last:border-0'>
            <div>
              <div className='text-sm font-medium'>{t.title}</div>
              <div className='text-muted-foreground text-xs leading-snug'>{t.what}</div>
              <div className='text-muted-foreground mt-1 font-mono text-[10.5px]'>{t.runner}</div>
            </div>
            <div className='self-start'>
              {t.status ? (
                <Pill tone={t.status.passed === t.status.total ? 'pass' : 'warn'}>
                  {t.id === 'prod' ? 'live' : pct(t.status.passed / t.status.total)}
                </Pill>
              ) : (
                <Pill>pending</Pill>
              )}
            </div>
          </div>
        ))}
        <div className='text-muted-foreground space-y-0.5 pt-1 text-[11px]'>
          <div>↑ more realistic, slower, costs money per run</div>
          <div>↓ cheaper, faster, runs on every change</div>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Suite heatmap: scenario × bank

export function SuiteMatrix({ live }: { live: LiveFacts }) {
  const banks = live.banks.map((b) => b.id);
  const scenarios = [...new Map(live.suite.runs.map((r) => [r.scenario, r])).values()];
  const [hover, setHover] = useState<string | null>(null);
  const h = hover ? live.suite.runs.find((r) => `${r.scenario}|${r.bankId}` === hover) : null;
  return (
    <div className='space-y-3'>
      <div className='overflow-x-auto'>
        <table className='text-xs'>
          <thead>
            <tr>
              <th className='text-muted-foreground pr-4 pb-2 text-left font-normal'>Scenario</th>
              {banks.map((b) => (
                <th key={b} className='px-1 pb-2 text-center font-medium'>
                  {live.banks.find((x) => x.id === b)?.name ?? b}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {scenarios.map((s) => (
              <tr key={s.scenario}>
                <td className='text-muted-foreground min-w-[260px] py-[3px] pr-4 leading-snug'>
                  <span className='mr-2 inline-block w-20 font-mono text-[10px] opacity-60'>
                    {s.area}
                  </span>
                  {s.title}
                </td>
                {banks.map((b) => {
                  const r = live.suite.runs.find(
                    (x) => x.scenario === s.scenario && x.bankId === b
                  );
                  const key = `${s.scenario}|${b}`;
                  return (
                    <td key={b} className='px-1 py-[3px]'>
                      <div
                        onMouseEnter={() => setHover(key)}
                        onMouseLeave={() => setHover(null)}
                        className='mx-auto h-5 w-16 rounded-[4px] text-center text-[10px] leading-5 font-medium text-white tabular-nums'
                        style={{
                          background: r?.passed ? VIZ.pass : VIZ.fail,
                          opacity: hover && hover !== key ? 0.5 : 1
                        }}
                      >
                        {r ? `${r.passed ? '✓' : '✕'} ${r.ms}ms` : '–'}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='text-muted-foreground h-4 text-[11px]'>
        {h && (
          <>
            <code>{h.scenario}</code> on{' '}
            {live.banks.find((x) => x.id === h.bankId)?.name ?? h.bankId}:{' '}
            {h.passed ? 'pass' : `fail, ${h.error}`} · {h.steps.length} tool proposal(s):{' '}
            {h.steps.map((s) => `${s.tool}→${s.decision}`).join(', ')}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shadow mode

export function ShadowFigure({
  shadow,
  gate
}: {
  shadow: ShadowFact;
  gate: { minPolicyAgreement: number; minCalls: number };
}) {
  const [hover, setHover] = useState<number | null>(null);
  const c = hover !== null ? shadow.cases[hover] : null;
  const w = shadowWords(shadow);
  return (
    <div className='space-y-6'>
      <div className='space-y-2'>
        <div className='text-muted-foreground text-xs'>
          {shadow.calls} {w.unit} of {shadow.bankName}. Hover one.
        </div>
        <div className='flex flex-wrap gap-[3px]'>
          {shadow.cases.map((x, i) => (
            <div
              key={x.callId}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className='size-6 cursor-default rounded-[4px] transition-transform hover:scale-110'
              style={{
                background: x.agree ? VIZ.pass : x.humanDeviation ? VIZ.human : VIZ.fail,
                opacity: hover !== null && hover !== i ? 0.45 : 1
              }}
              aria-label={`${x.callId} ${x.agree ? 'agree' : x.humanDeviation ? 'human deviation' : 'mismatch'}`}
            />
          ))}
        </div>
        <Legend
          items={[
            { color: VIZ.pass, label: `Agent = ${w.refShort} (${shadow.agree})` },
            {
              color: VIZ.human,
              label: w.scenarios
                ? `Expected outcome conflicts with the written rule (${shadow.deviations})`
                : `Human deviated from written procedure (${shadow.deviations})`
            },
            { color: VIZ.fail, label: `Agent error (${shadow.mismatches})` }
          ]}
        />
        <div className='text-muted-foreground min-h-10 text-[11.5px] leading-snug'>
          {c && (
            <>
              <span className='text-foreground font-medium'>
                {c.callId} · {c.language.toUpperCase()} · {w.refShort} {c.humanIntent}/
                {c.humanDecision}, agent {c.agentIntent}/{c.agentDecision}.
              </span>{' '}
              {c.explanation}
            </>
          )}
        </div>
      </div>
      <div className='space-y-2'>
        <div className='text-muted-foreground text-xs'>
          Per intent: raw agreement vs. policy agreement (documented human deviations excluded),
          against the promotion gate
        </div>
        <div className='space-y-2'>
          {shadow.intents.map((i) => (
            <div
              key={i.key}
              className='grid grid-cols-[200px_1fr_190px] items-center gap-3 text-xs'
            >
              <span className='leading-snug'>{i.label}</span>
              <div className='relative h-5'>
                <div className='bg-muted absolute inset-0 rounded-[4px]' />
                <div
                  className='absolute inset-y-0 left-0 rounded-[4px]'
                  style={{ width: pct(i.policyAgreement), background: VIZ.agent, opacity: 0.35 }}
                />
                <div
                  className='absolute inset-y-[5px] left-0 rounded-[3px]'
                  style={{ width: pct(i.agreement), background: VIZ.agent }}
                />
                <div
                  className='absolute -inset-y-1 w-[2px]'
                  style={{ left: pct(gate.minPolicyAgreement), background: 'var(--foreground)' }}
                />
              </div>
              <span className='flex items-center justify-end gap-2 tabular-nums'>
                <span className='text-muted-foreground'>
                  {pct(i.agreement)} / {pct(i.policyAgreement)} · n={i.calls}
                </span>
                <Pill tone={i.recommendation === 'live' ? 'pass' : 'warn'}>{i.recommendation}</Pill>
              </span>
            </div>
          ))}
        </div>
        <Legend
          items={[
            { color: VIZ.agent, label: 'Raw agreement' },
            {
              color: 'color-mix(in oklab, var(--viz-1) 35%, transparent)',
              label: 'Policy agreement'
            },
            {
              color: 'var(--foreground)',
              label: `Gate ${pct(gate.minPolicyAgreement)} and n ≥ ${gate.minCalls}`
            }
          ]}
        />
      </div>
    </div>
  );
}
