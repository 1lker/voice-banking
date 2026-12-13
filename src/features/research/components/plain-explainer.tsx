'use client';

import { useQuery } from '@tanstack/react-query';
import type { FlywheelView } from '@/platform/studio/flywheel-types';
import { humanTotal } from '@/platform/studio/flywheel-types';

/**
 * The whole product in one minute, in plain words, for the top of every
 * Under-the-hood page. Two pictures: how one bank goes live, and why the next
 * bank is faster. The numbers come from the Studio's deployment ledger.
 */

async function fetchFlywheel(): Promise<FlywheelView> {
  const r = await fetch('/api/studio/flywheel');
  if (!r.ok) throw new Error(`flywheel ${r.status}`);
  return r.json();
}

const PIPE = [
  { t: 'Bank documents', d: 'test scenarios, procedures, fee tables, API spec' },
  { t: 'Compiler', d: 'reads them and writes the settings' },
  { t: 'Bank pack', d: 'one settings file for this bank' },
  { t: 'Tests + replay', d: 'every scenario, decided without acting' },
  { t: 'Live', d: 'one call reason at a time' }
];

const LAYERS = [
  {
    t: 'Core',
    who: 'same at every bank',
    eg: 'block a card, open a dispute, never act without the customer’s yes'
  },
  {
    t: 'Market pack',
    who: 'shared by banks in one country (TR or US)',
    eg: 'EFT / FAST, KVKK, fee types, how things are said'
  },
  { t: 'Bank pack', who: 'only this bank', eg: 'its limits, its fees, its persona' }
];

function Arrow() {
  return (
    <svg
      viewBox='0 0 16 16'
      className='text-muted-foreground/60 hidden size-4 shrink-0 self-center md:block'
      aria-hidden
    >
      <path d='M2 8h11M9 4l4 4-4 4' fill='none' stroke='currentColor' strokeWidth='1.5' />
    </svg>
  );
}

export function PlainExplainer() {
  const { data: fw } = useQuery({
    queryKey: ['studio', 'flywheel', 'explainer'],
    queryFn: fetchFlywheel,
    staleTime: 30_000
  });
  const live = fw?.deployments.filter((d) => d.status === 'live') ?? [];
  const last = live.at(-1);
  const pack = fw?.marketPack;

  return (
    <section className='space-y-6' aria-label='In one minute'>
      <div className='text-muted-foreground text-xs font-medium tracking-[0.2em] uppercase'>
        In one minute
      </div>

      {/* 1. How one bank goes live */}
      <div className='bg-card space-y-3 rounded-xl border p-5'>
        <p className='text-[15px] font-semibold'>How a bank goes live</p>
        <ol className='flex flex-col gap-2 md:flex-row md:items-stretch'>
          {PIPE.map((s, i) => (
            <li key={s.t} className='flex flex-1 gap-2 md:contents'>
              <div className='bg-background flex-1 rounded-lg border p-3'>
                <div className='text-muted-foreground text-[10px] tabular-nums'>{i + 1}</div>
                <div className='text-sm font-medium'>{s.t}</div>
                <div className='text-muted-foreground mt-0.5 text-xs leading-snug'>{s.d}</div>
              </div>
              {i < PIPE.length - 1 && <Arrow />}
            </li>
          ))}
        </ol>
        <p className='text-sm leading-relaxed'>
          The voice agent runs on the bank pack. <strong>The AI suggests; code decides.</strong>{' '}
          Nothing touches money or a card unless the bank’s rules allow it and the customer says
          yes.
        </p>
      </div>

      {/* 2. Why the next bank is faster */}
      <div className='bg-card space-y-4 rounded-xl border p-5'>
        <p className='text-[15px] font-semibold'>Why every bank makes the next one faster</p>
        <div className='grid gap-4 lg:grid-cols-3'>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              1 · We collect
            </div>
            <p className='text-sm font-medium'>Approved decisions</p>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              The bank’s test team approves scenarios and rules. Each approval is saved with who
              approved it, at which bank, and when.
            </p>
          </div>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              2 · We sort them into three layers
            </div>
            <div className='space-y-1'>
              {LAYERS.map((l, i) => (
                <div
                  key={l.t}
                  className='rounded-md border px-2.5 py-1.5'
                  style={{ marginLeft: i * 10 }}
                >
                  <div className='text-xs'>
                    <span className='font-medium'>{l.t}</span>
                    <span className='text-muted-foreground'> · {l.who}</span>
                  </div>
                  <div className='text-muted-foreground text-[11px] leading-snug'>{l.eg}</div>
                </div>
              ))}
            </div>
          </div>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              3 · The next bank reuses them
            </div>
            <p className='text-sm font-medium'>Matches arrive pre-approved</p>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              The next bank’s documents are compiled and compared with what is already approved.
              Matches come pre-approved, so its test team only reviews the differences. Each bank
              adds to the market pack, so the one after needs even fewer.
            </p>
          </div>
        </div>
        <p className='text-muted-foreground border-t pt-3 text-xs leading-relaxed'>
          {!fw
            ? 'Loading the deployment ledger…'
            : last
              ? `Measured on this server: ${live.length} ${live.length === 1 ? 'bank has' : 'banks have'} gone live through the Studio. The latest, ${last.bankName}, got ${last.human.scenariosInherited} scenarios pre-approved and needed ${humanTotal(last.human)} human decisions. The ${pack?.market ?? 'market'} pack holds ${pack?.templates.length ?? 0} approved scenarios.`
              : 'No bank has gone live through the Studio on this server yet, so there is nothing to reuse yet. Deploy one in the Studio and the numbers appear here.'}
        </p>
      </div>
    </section>
  );
}
