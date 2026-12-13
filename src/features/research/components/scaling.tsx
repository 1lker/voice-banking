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
  const [k, setK] = useState(8);
  const tools = live.banks.reduce((s, b) => s + b.context.tools, 0);
  const perTool =
    live.banks.reduce((s, b) => s + b.context.toolSchemaChars, 0) / tools / CHARS_PER_TOKEN;
  const instr =
    live.banks.reduce((s, b) => s + b.context.instructionChars, 0) /
    live.banks.length /
    CHARS_PER_TOKEN;
  const now = live.actions.length;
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
            { color: VIZ.agent, label: `Router picks top ${k}, voice model sees only those` }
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
              y={Math.round(instr + now * perTool)}
              r={6}
              fill={VIZ.live}
              stroke='var(--card)'
              strokeWidth={2}
              label={{
                value: `today: ${now}`,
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

/** How the routed design is laid out. */
export function RouterDiagram() {
  const box = 'rounded-lg border bg-card px-3 py-2 text-xs';
  return (
    <div className='grid items-center gap-3 md:grid-cols-[1fr_auto_1.2fr_auto_1fr]'>
      <div className={box}>
        <div className='font-semibold'>Caller utterance</div>
        <div className='text-muted-foreground'>streamed transcript, first ~1 s</div>
      </div>
      <span className='text-muted-foreground hidden md:block'>→</span>
      <div className={box} style={{ borderColor: VIZ.agent }}>
        <div className='font-semibold'>Fast intent router</div>
        <div className='text-muted-foreground'>
          small classifier or embedding lookup over the bank’s full catalog; returns top-K intents +
          confidence, runs in parallel with the greeting
        </div>
      </div>
      <span className='text-muted-foreground hidden md:block'>→</span>
      <div className={box}>
        <div className='font-semibold'>Voice model session update</div>
        <div className='text-muted-foreground'>
          only K tools + a <code>find_other_intent</code> escape hatch; policy engine unchanged
        </div>
      </div>
    </div>
  );
}
