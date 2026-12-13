'use client';

import { useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import type { LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';

const CHARS_PER_TOKEN = 4;
const STEPS = [6, 50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];
const TICKS = [0, 200, 400, 600, 800, 1000];

/**
 * Projection from measured numbers: the size of the tool schemas and prompt the
 * voice model receives today, extrapolated to N intents with all tools in
 * context vs. a fast router that hands the voice model only the top-K.
 */
export function ScalingChart({ live }: { live: LiveFacts }) {
  const tools = live.banks.reduce((s, b) => s + b.context.tools, 0);
  const cat = live.catalogs.find((c) => c.bankId === live.activeBankId) ?? live.catalogs[0];
  const [k, setK] = useState(Math.round(tools / live.banks.length) || 8);
  const perTool =
    live.banks.reduce((s, b) => s + b.context.toolSchemaChars, 0) / tools / CHARS_PER_TOKEN;
  const instr =
    live.banks.reduce((s, b) => s + b.context.instructionChars, 0) /
    live.banks.length /
    CHARS_PER_TOKEN;
  const now = cat?.intents ?? live.actions.length;
  const data = STEPS.map((n) => ({
    n,
    flat: Math.round(instr + n * perTool),
    routed: Math.round(instr + Math.min(n, k) * perTool)
  }));
  const fmt = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v));

  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Legend
          items={[
            { color: VIZ.human, label: 'All tools in the voice model’s context' },
            { color: VIZ.agent, label: `Intents routed onto ${k} capability tools (shipped)` }
          ]}
        />
        <label className='text-muted-foreground flex items-center gap-2 text-xs'>
          K
          <input
            type='range'
            min={3}
            max={20}
            value={k}
            onChange={(e) => setK(Number(e.target.value))}
            className='w-28 accent-current'
          />
          <span className='text-foreground w-5 tabular-nums'>{k}</span>
        </label>
      </div>
      <div className='h-[280px]'>
        <ResponsiveContainer width='100%' height='100%'>
          <LineChart data={data} margin={{ top: 10, right: 24, bottom: 18, left: 0 }}>
            <CartesianGrid stroke={VIZ.grid} vertical={false} />
            <XAxis
              dataKey='n'
              type='number'
              domain={[0, 1000]}
              ticks={TICKS}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              tickLine={false}
              axisLine={{ stroke: VIZ.grid }}
              label={{
                value: 'intents in the catalog',
                position: 'insideBottom',
                offset: -10,
                fontSize: 11,
                fill: 'var(--muted-foreground)'
              }}
            />
            <YAxis
              tickFormatter={fmt}
              tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }}
              tickLine={false}
              axisLine={false}
              width={44}
            />
            <Tooltip
              contentStyle={{
                background: 'var(--popover)',
                border: '1px solid var(--border)',
                borderRadius: 8,
                fontSize: 12
              }}
              labelFormatter={(n) => `${n} intents`}
              formatter={(v, name) => [
                `${Number(v).toLocaleString('en-US')} tokens`,
                name === 'flat' ? 'all tools' : `top ${k}`
              ]}
            />
            <Line
              type='monotone'
              dataKey='flat'
              stroke={VIZ.human}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <Line
              type='monotone'
              dataKey='routed'
              stroke={VIZ.agent}
              strokeWidth={2}
              dot={false}
              isAnimationActive={false}
            />
            <ReferenceDot
              x={now}
              y={Math.round(instr + Math.min(now, k) * perTool)}
              r={6}
              fill={VIZ.live}
              stroke='var(--card)'
              strokeWidth={2}
              label={{
                value: `today: ${now} intents, ${k} tools`,
                position: 'top',
                fontSize: 11,
                fill: 'var(--foreground)'
              }}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className='text-muted-foreground grid gap-4 text-xs sm:grid-cols-3'>
        <div>
          <span className='text-foreground text-lg font-semibold tabular-nums'>
            {Math.round(perTool)}
          </span>{' '}
          tokens per tool schema, measured from the {tools} tools the {live.banks.length} banks send
          today
        </div>
        <div>
          <span className='text-foreground text-lg font-semibold tabular-nums'>
            {Math.round(instr).toLocaleString('en-US')}
          </span>{' '}
          tokens of instructions per session (persona, rules, speaking guide)
        </div>
        <div>
          <span className='text-foreground text-lg font-semibold tabular-nums'>
            {fmt(data.at(-1)!.flat)}
          </span>{' '}
          vs{' '}
          <span className='text-foreground text-lg font-semibold tabular-nums'>
            {fmt(data.at(-1)!.routed)}
          </span>{' '}
          tokens per turn at 1000 intents
        </div>
      </div>
    </div>
  );
}

/** How the shipped router is laid out, with live catalog numbers. */
export function RouterDiagram({ live }: { live: LiveFacts }) {
  const cat = live.catalogs.find((c) => c.bankId === live.activeBankId) ?? live.catalogs[0];
  const caps = cat ? Object.entries(cat.byCapability).sort((a, b) => b[1] - a[1]) : [];
  const box = 'rounded-lg border bg-card px-3 py-2 text-xs';
  return (
    <div className='grid items-center gap-3 md:grid-cols-[1fr_auto_1.2fr_auto_1fr]'>
      <div className={box}>
        <div className='font-semibold'>Caller utterance</div>
        <div className='text-muted-foreground'>
          caller transcript, routed on the side: adds no voice latency
        </div>
      </div>
      <span className='text-muted-foreground hidden md:block'>→</span>
      <div className={box} style={{ borderColor: VIZ.agent }}>
        <div className='font-semibold'>Fast intent router</div>
        <div className='text-muted-foreground'>
          {cat
            ? `TF-IDF over ${cat.intents.toLocaleString('en-US')} intents in ${cat.domains} domains; top-1 ${(cat.routing.top1 * 100).toFixed(0)}%, top-3 ${(cat.routing.top3 * 100).toFixed(0)}% on held-out synthetic phrasings (generated test sentences, not real calls), ${cat.routing.avgQueryMs < 1 ? `${Math.round(cat.routing.avgQueryMs * 1000)} µs` : `${cat.routing.avgQueryMs.toFixed(1)} ms`} per query`
            : 'in-process index over the bank’s catalog'}
          . A fine-tuned classifier can take this slot behind the same interface.
        </div>
      </div>
      <span className='text-muted-foreground hidden md:block'>→</span>
      <div className={box}>
        <div className='font-semibold'>{caps.length} capabilities = the tools</div>
        <div className='text-muted-foreground'>
          every intent maps to an existing action, an FAQ answer or a handoff; each intent has its
          own live/shadow switch
        </div>
      </div>
      {cat && (
        <div className='space-y-1.5 md:col-span-5'>
          <div className='flex h-6 w-full gap-[2px]'>
            {caps.map(([c, n], i) => (
              <div
                key={c}
                title={`${c}: ${n} intents`}
                className='h-full rounded-[4px]'
                style={{
                  width: `${(n / cat.intents) * 100}%`,
                  minWidth: 3,
                  background: [
                    VIZ.agent,
                    VIZ.human,
                    VIZ.config,
                    'var(--viz-warn)',
                    '#ee7fac',
                    '#6a4ce2',
                    VIZ.pass,
                    VIZ.muted
                  ][i % 8]
                }}
              />
            ))}
          </div>
          <div className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-[11px]'>
            {caps.map(([c, n]) => (
              <span key={c}>
                <code>{c}</code> {n}
              </span>
            ))}
            <span>
              · status:{' '}
              {Object.entries(cat.byStatus)
                .map(([k, v]) => `${v} ${k}`)
                .join(', ')}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
