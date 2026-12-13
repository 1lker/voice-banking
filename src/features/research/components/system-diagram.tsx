'use client';

import { cn } from '@/lib/utils';
import { useEvents } from '@/features/platform/use-platform';
import type { Layer, PlatformEvent } from '@/platform/runtime/types';
import { useEffect, useState } from 'react';
import type { CodebaseFacts, LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';

interface Node {
  id: Layer | 'caller' | 'core';
  name: string;
  sub: string;
  perBank: 'code' | 'config' | 'none';
  area?: string[];
}

const NODES: Node[] = [
  { id: 'caller', name: 'Caller', sub: 'phone · web · app', perBank: 'none' },
  { id: 'channel', name: 'Channel', sub: 'WebRTC · SIP', perBank: 'config' },
  { id: 'voice', name: 'Voice model', sub: 'speech-to-speech', perBank: 'config', area: ['voice'] },
  { id: 'agent', name: 'Agent', sub: 'persona + tools', perBank: 'config', area: ['agent'] },
  { id: 'policy', name: 'Policy engine', sub: 'code decides', perBank: 'config', area: ['policy'] },
  { id: 'actions', name: 'Actions', sub: 'canonical ops', perBank: 'config', area: ['actions'] },
  {
    id: 'adapter',
    name: 'Core adapter',
    sub: 'bank ↔ canonical',
    perBank: 'code',
    area: ['adapter-shared', 'per-bank']
  },
  { id: 'core', name: 'Bank core', sub: 'the bank’s systems', perBank: 'none' }
];

const W = 1000;
const NW = 104;
const GAP = (W - NW * NODES.length) / (NODES.length - 1);
const x = (i: number) => i * (NW + GAP);

/**
 * The request path, left to right. Speech goes caller → voice model directly
 * (WebRTC, audio never touches our server); every tool call crosses the
 * policy engine. Nodes light up from the live event stream.
 */
export function SystemDiagram({
  live,
  code,
  selected,
  onSelect
}: {
  live?: LiveFacts;
  code?: CodebaseFacts;
  selected: string;
  onSelect: (id: string) => void;
}) {
  const [hot, setHot] = useState<Record<string, number>>({});
  const [, tick] = useState(0);
  useEvents((e: PlatformEvent) => {
    if (e.layer) setHot((h) => ({ ...h, [e.layer!]: Date.now() }));
  });
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 400);
    return () => clearInterval(t);
  }, []);
  const isHot = (id: string) => hot[id] && Date.now() - hot[id] < 2500;
  const lines = (n: Node) =>
    n.area && code
      ? code.areas.filter((a) => n.area!.includes(a.id)).reduce((s, a) => s + a.lines, 0)
      : null;

  return (
    <div className='space-y-4'>
      <svg viewBox={`0 0 ${W} 230`} className='w-full' role='img' aria-label='System request path'>
        <defs>
          <marker
            id='arr'
            viewBox='0 0 10 10'
            refX='9'
            refY='5'
            markerWidth='6'
            markerHeight='6'
            orient='auto-start-reverse'
          >
            <path d='M0,0 L10,5 L0,10 z' fill='currentColor' className='text-muted-foreground' />
          </marker>
        </defs>
        {/* trust boundary: everything our code decides */}
        <rect
          x={x(3) - GAP / 2}
          y={8}
          width={x(6) + NW - x(3) + GAP}
          height={176}
          rx={14}
          fill='none'
          stroke={VIZ.config}
          strokeDasharray='3 5'
          opacity={0.7}
        />
        <text x={x(3) - GAP / 2 + 12} y={26} className='fill-muted-foreground text-[11px]'>
          our server: deterministic, logged, the model cannot bypass it
        </text>
        {NODES.slice(0, -1).map((n, i) => {
          const x1 = x(i) + NW;
          const x2 = x(i + 1);
          const flowing = isHot(NODES[i + 1].id) || isHot(n.id);
          return (
            <g key={n.id}>
              <line
                x1={x1 + 2}
                x2={x2 - 4}
                y1={98}
                y2={98}
                stroke='currentColor'
                className='text-border'
                strokeWidth={2}
                markerEnd='url(#arr)'
              />
              <line
                x1={x1 + 2}
                x2={x2 - 4}
                y1={98}
                y2={98}
                stroke={VIZ.live}
                strokeWidth={2}
                className='viz-flow'
                opacity={flowing ? 1 : 0.35}
              />
              <line
                x1={x2 - 4}
                x2={x1 + 4}
                y1={116}
                y2={116}
                stroke='currentColor'
                className='text-border'
                strokeWidth={1.5}
                markerEnd='url(#arr)'
              />
            </g>
          );
        })}
        {NODES.map((n, i) => {
          const sel = selected === n.id;
          const h = isHot(n.id);
          const l = lines(n);
          return (
            <g
              key={n.id}
              transform={`translate(${x(i)},62)`}
              className='cursor-pointer'
              onClick={() => onSelect(n.id)}
              role='button'
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && onSelect(n.id)}
            >
              <rect
                width={NW}
                height={90}
                rx={10}
                className={cn(
                  'fill-card transition-all',
                  sel ? 'stroke-foreground' : 'stroke-border'
                )}
                strokeWidth={sel ? 2 : 1.25}
                style={
                  h ? { stroke: VIZ.live, filter: `drop-shadow(0 0 6px ${VIZ.live})` } : undefined
                }
                strokeDasharray={n.perBank === 'none' ? '4 4' : undefined}
              />
              {n.perBank !== 'none' && (
                <circle
                  cx={NW - 12}
                  cy={12}
                  r={4}
                  fill={n.perBank === 'code' ? VIZ.human : VIZ.config}
                />
              )}
              <text x={10} y={26} className='fill-foreground text-[12.5px] font-semibold'>
                {n.name}
              </text>
              <text x={10} y={43} className='fill-muted-foreground text-[10.5px]'>
                {n.sub}
              </text>
              {l !== null && (
                <text x={10} y={78} className='fill-muted-foreground text-[10px] tabular-nums'>
                  {l.toLocaleString('en-US')} lines
                </text>
              )}
            </g>
          );
        })}
        <text x={x(1)} y={210} className='fill-muted-foreground text-[11px]'>
          → request (audio, then tool calls)
        </text>
        <text x={x(4)} y={210} className='fill-muted-foreground text-[11px]'>
          ← result, decision and the rules that fired
        </text>
      </svg>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Legend
          items={[
            { color: VIZ.config, label: 'Changes per bank through the bank pack (YAML)' },
            { color: VIZ.human, label: 'Changes per bank as code (or a generated mapping)' },
            { color: VIZ.live, label: 'Live traffic passing now' }
          ]}
        />
        <span className='text-muted-foreground text-xs'>
          {live ? `${live.banks.length} banks share this exact path` : ''}
        </span>
      </div>
    </div>
  );
}
