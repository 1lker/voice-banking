'use client';

import type { CodebaseFacts, LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';

/**
 * Deployment inside the bank. One container image; the bank pack is a mounted
 * folder; secrets come from the runtime environment. The only egress is the
 * voice model, and it is swappable (two providers today).
 */
export function Topology({ code, live }: { code: CodebaseFacts; live?: LiveFacts }) {
  const providers = [...new Set(live?.banks.map((b) => b.voice.provider) ?? [])];
  const packs = code.bankFiles.map((f) => f.file);
  return (
    <div className='space-y-4'>
      <svg viewBox='0 0 1000 400' className='w-full' role='img' aria-label='On-prem topology'>
        <defs>
          <marker
            id='tarr'
            viewBox='0 0 10 10'
            refX='9'
            refY='5'
            markerWidth='6'
            markerHeight='6'
            orient='auto-start-reverse'
          >
            <path d='M0,0 L10,5 L0,10 z' className='fill-muted-foreground' />
          </marker>
          <pattern
            id='thatch'
            width='6'
            height='6'
            patternUnits='userSpaceOnUse'
            patternTransform='rotate(45)'
          >
            <line x1='0' y1='0' x2='0' y2='6' stroke={VIZ.muted} strokeWidth='1' opacity='0.35' />
          </pattern>
        </defs>

        {/* bank boundary */}
        <rect
          x={10}
          y={10}
          width={720}
          height={380}
          rx={16}
          fill='url(#thatch)'
          className='stroke-border'
          strokeWidth={1.5}
        />
        <text x={28} y={36} className='fill-foreground text-[13px] font-semibold'>
          Bank data centre / private cloud
        </text>
        <text x={28} y={54} className='fill-muted-foreground text-[11px]'>
          regulated perimeter: customer data and decisions never leave
        </text>

        {/* telephony */}
        <g transform='translate(40,90)'>
          <rect width={150} height={70} rx={10} className='fill-card stroke-border' />
          <text x={12} y={26} className='fill-foreground text-[12px] font-semibold'>
            SIP / IVR gateway
          </text>
          <text x={12} y={44} className='fill-muted-foreground text-[10.5px]'>
            bank telephony; IVR has
          </text>
          <text x={12} y={58} className='fill-muted-foreground text-[10.5px]'>
            already verified the caller
          </text>
        </g>

        {/* platform container */}
        <g transform='translate(250,80)'>
          <rect
            width={250}
            height={190}
            rx={12}
            className='fill-card'
            stroke={VIZ.agent}
            strokeWidth={2}
          />
          <text x={14} y={26} className='fill-foreground text-[13px] font-semibold'>
            Platform container
          </text>
          <text x={14} y={44} className='fill-muted-foreground text-[10.5px]'>
            one image: console UI + API + agent runtime
          </text>
          {[
            'Agent + policy engine',
            'Actions + adapter',
            'Eval + shadow runner',
            'Ops console'
          ].map((t, i) => (
            <g key={t} transform={`translate(14,${60 + i * 30})`}>
              <rect width={222} height={24} rx={6} className='fill-muted/60' />
              <text x={10} y={16} className='fill-foreground text-[11px]'>
                {t}
              </text>
            </g>
          ))}
        </g>

        {/* bank pack volume */}
        <g transform='translate(250,295)'>
          <rect
            width={290}
            height={78}
            rx={10}
            className='fill-card'
            stroke={VIZ.config}
            strokeWidth={1.5}
            strokeDasharray='5 4'
          />
          <text x={14} y={22} className='fill-foreground text-[12px] font-semibold'>
            Mounted bank pack
          </text>
          <text x={14} y={40} className='fill-muted-foreground text-[10.5px]'>
            BANKS_DIR → {packs.slice(0, 2).join(', ')}
            {packs.length > 2 ? ` +${packs.length - 2}` : ''}
          </text>
          <text x={14} y={58} className='fill-muted-foreground text-[10.5px]'>
            policy change = edit YAML + re-run evals
          </text>
        </g>

        {/* core + store */}
        <g transform='translate(560,90)'>
          <rect width={150} height={70} rx={10} className='fill-card stroke-border' />
          <text x={12} y={26} className='fill-foreground text-[12px] font-semibold'>
            Core banking
          </text>
          <text x={12} y={44} className='fill-muted-foreground text-[10.5px]'>
            ESB / REST / mainframe
          </text>
          <text x={12} y={58} className='fill-muted-foreground text-[10.5px]'>
            via the adapter only
          </text>
        </g>
        <g transform='translate(560,200)'>
          <rect
            width={150}
            height={70}
            rx={10}
            className='fill-card stroke-border'
            strokeDasharray='4 4'
          />
          <text x={12} y={26} className='fill-foreground text-[12px] font-semibold'>
            Postgres + queue
          </text>
          <text x={12} y={44} className='fill-muted-foreground text-[10.5px]'>
            calls, audit log, exceptions
          </text>
          <text x={12} y={58} className='fill-muted-foreground text-[10.5px]'>
            {code.env.includes('DATABASE_URL')
              ? 'when DATABASE_URL is set'
              : '(in-memory in this demo)'}
          </text>
        </g>
        <g transform='translate(560,300)'>
          <rect width={150} height={60} rx={10} className='fill-card stroke-border' />
          <text x={12} y={26} className='fill-foreground text-[12px] font-semibold'>
            Ops team
          </text>
          <text x={12} y={44} className='fill-muted-foreground text-[10.5px]'>
            exceptions, QA, rollout
          </text>
        </g>

        {/* model provider outside */}
        <g transform='translate(790,140)'>
          <rect
            width={190}
            height={110}
            rx={12}
            className='fill-card'
            stroke={VIZ.human}
            strokeWidth={1.5}
          />
          <text x={14} y={26} className='fill-foreground text-[12.5px] font-semibold'>
            Voice model
          </text>
          <text x={14} y={46} className='fill-muted-foreground text-[10.5px]'>
            {providers.join(' · ') || 'realtime provider'}
          </text>
          <text x={14} y={66} className='fill-muted-foreground text-[10.5px]'>
            EU region endpoint, or a
          </text>
          <text x={14} y={82} className='fill-muted-foreground text-[10.5px]'>
            self-hosted model behind
          </text>
          <text x={14} y={98} className='fill-muted-foreground text-[10.5px]'>
            the same provider interface
          </text>
        </g>

        {/* edges */}
        <line
          x1={190}
          y1={125}
          x2={248}
          y2={125}
          className='stroke-muted-foreground'
          strokeWidth={1.5}
          markerEnd='url(#tarr)'
        />
        <line
          x1={500}
          y1={125}
          x2={558}
          y2={125}
          className='stroke-muted-foreground'
          strokeWidth={1.5}
          markerEnd='url(#tarr)'
        />
        <line
          x1={500}
          y1={235}
          x2={558}
          y2={235}
          className='stroke-muted-foreground'
          strokeWidth={1.5}
          markerEnd='url(#tarr)'
        />
        <line
          x1={500}
          y1={255}
          x2={558}
          y2={325}
          className='stroke-muted-foreground'
          strokeWidth={1.5}
          markerEnd='url(#tarr)'
        />
        <line
          x1={375}
          y1={293}
          x2={375}
          y2={272}
          className='stroke-muted-foreground'
          strokeWidth={1.5}
          markerEnd='url(#tarr)'
        />
        <path
          d='M460,80 L460,72 L860,72 L860,138'
          fill='none'
          stroke={VIZ.human}
          strokeWidth={2}
          className='viz-flow'
        />
        <text x={540} y={66} className='fill-muted-foreground text-[10.5px]'>
          only egress: audio + tool schemas, over the bank’s proxy
        </text>
      </svg>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Legend
          items={[
            { color: VIZ.agent, label: 'Same image for every bank' },
            { color: VIZ.config, label: 'Bank-specific, mounted at runtime' },
            { color: VIZ.human, label: 'Outside the perimeter (swappable)' }
          ]}
        />
      </div>
      <div className='text-muted-foreground flex flex-wrap items-center gap-1 text-xs'>
        <span className='mr-1'>Runtime configuration</span>
        {code.env.map((e) => (
          <code key={e} className='bg-muted rounded px-1 text-[10.5px]'>
            {e}
          </code>
        ))}
      </div>
    </div>
  );
}
