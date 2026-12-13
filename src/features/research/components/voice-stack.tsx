'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  VOICE_DECISION,
  VOICE_OPTIONS,
  VOICE_SOURCES,
  type VoiceOption
} from '@/platform/voice/benchmarks';
import type { LiveFacts } from '../api/types';
import { Details, Legend, Pill, VIZ, pct } from './editorial';

const STATUS: Record<VoiceOption['status'], { color: string; label: string }> = {
  'live-default': { color: VIZ.agent, label: 'Live default' },
  selectable: { color: VIZ.config, label: 'Selectable per bank' },
  considered: { color: VIZ.muted, label: 'Considered' }
};

/** Public arena Elo for every option we evaluated, coloured by its status in our stack. */
export function VoiceStack({ live }: { live?: LiveFacts }) {
  const opts = [...VOICE_OPTIONS]
    .filter((o) => o.arenaElo)
    .sort((a, b) => b.arenaElo! - a.arenaElo!);
  const lo = Math.min(...opts.map((o) => o.arenaElo!)) - 40;
  const hi = Math.max(...opts.map((o) => o.arenaElo!)) + 10;
  const [sel, setSel] = useState(opts.find((o) => o.status === 'live-default')?.id ?? opts[0].id);
  const cur = VOICE_OPTIONS.find((o) => o.id === sel)!;
  const inUse = new Set(live?.banks.map((b) => b.voice.model) ?? []);
  const lab = live?.voiceLab;

  return (
    <div className='space-y-6'>
      <div className='grid gap-6 lg:grid-cols-[1.3fr_1fr]'>
        <div className='space-y-1.5'>
          <div className='text-muted-foreground mb-2 text-xs'>
            Speech Agent Arena, overall preference Elo
          </div>
          {opts.map((o) => (
            <button
              key={o.id}
              onClick={() => setSel(o.id)}
              className='grid w-full grid-cols-[180px_1fr_44px] items-center gap-3 text-left text-xs'
            >
              <span className={o.id === sel ? 'font-semibold' : 'text-muted-foreground'}>
                {o.name}
                <span className='block text-[10px] opacity-70'>{o.arch}</span>
              </span>
              <span className='relative h-5'>
                <span
                  className='absolute inset-y-0 left-0 rounded-[4px] transition-all'
                  style={{
                    width: `${((o.arenaElo! - lo) / (hi - lo)) * 100}%`,
                    background: STATUS[o.status].color,
                    opacity: o.id === sel ? 1 : 0.7,
                    outline: o.id === sel ? '2px solid var(--foreground)' : undefined,
                    outlineOffset: 1
                  }}
                />
              </span>
              <span className='text-right tabular-nums'>{o.arenaElo}</span>
            </button>
          ))}
          <div className='pt-2'>
            <Legend
              items={Object.values(STATUS).map((s) => ({ color: s.color, label: s.label }))}
            />
          </div>
          <div className='text-muted-foreground text-[10.5px]'>
            Axis starts at {lo} to show differences; click a row.
          </div>
        </div>
        <div className='space-y-3 rounded-lg border p-4 text-xs'>
          <div className='flex items-start justify-between gap-2'>
            <div>
              <div className='text-sm font-semibold'>{cur.name}</div>
              <div className='text-muted-foreground'>
                {cur.vendor} · {cur.arch}
              </div>
            </div>
            <Pill tone={cur.status === 'considered' ? 'muted' : 'live'}>
              {inUse.has(cur.id) ? 'running now' : STATUS[cur.status].label}
            </Pill>
          </div>
          <dl className='grid grid-cols-2 gap-x-4 gap-y-2'>
            {[
              [
                'Arena task success',
                cur.arenaTaskSuccess !== undefined ? pct(cur.arenaTaskSuccess, 1) : '–'
              ],
              [
                'τ-Voice tool use',
                cur.tauVoiceSuccess !== undefined ? pct(cur.tauVoiceSuccess, 1) : '–'
              ],
              [
                'First audio',
                cur.firstAudioS !== undefined ? `${cur.firstAudioS.toFixed(2)} s` : '–'
              ],
              ['Turkish', cur.turkish],
              ['Tool calling', cur.toolCalling],
              ['Price', cur.priceNote]
            ].map(([k, v]) => (
              <div key={k}>
                <dt className='text-muted-foreground text-[10.5px]'>{k}</dt>
                <dd className='font-medium'>{v}</dd>
              </div>
            ))}
          </dl>
          <p className='text-muted-foreground leading-relaxed'>{cur.why}</p>
        </div>
      </div>

      <div className='grid gap-6 border-t pt-5 md:grid-cols-2'>
        <div className='space-y-2 text-sm'>
          <div className='font-semibold'>Decision</div>
          <p className='text-muted-foreground'>{VOICE_DECISION.chosen}</p>
          <ul className='text-muted-foreground list-disc space-y-1 pl-4 text-xs'>
            {VOICE_DECISION.why.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
        <div className='space-y-2 text-sm'>
          <div className='font-semibold'>What would change it</div>
          <ul className='text-muted-foreground list-disc space-y-1 pl-4 text-xs'>
            {VOICE_DECISION.wouldChange.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
          {lab && (
            <div className='pt-2 text-xs'>
              <div className='font-semibold'>Our blind A/B (Voice lab, this server)</div>
              {lab.total === 0 ? (
                <p className='text-muted-foreground'>
                  No votes yet.{' '}
                  <Link href='/dashboard/voice-lab' className='underline underline-offset-4'>
                    Vote in the Voice lab →
                  </Link>
                </p>
              ) : (
                <ul className='mt-1 space-y-1'>
                  {lab.candidates
                    .filter((c) => c.wins + c.losses)
                    .sort((a, b) => b.wins / (b.wins + b.losses) - a.wins / (a.wins + a.losses))
                    .map((c) => (
                      <li key={c.id} className='grid grid-cols-[150px_1fr_70px] items-center gap-2'>
                        <span className='text-muted-foreground truncate'>{c.label}</span>
                        <span className='bg-muted relative h-2 rounded-full'>
                          <span
                            className='absolute inset-y-0 left-0 rounded-full'
                            style={{
                              width: pct(c.wins / (c.wins + c.losses)),
                              background: VIZ.agent
                            }}
                          />
                        </span>
                        <span className='text-right tabular-nums'>
                          {c.wins}–{c.losses}
                        </span>
                      </li>
                    ))}
                </ul>
              )}
            </div>
          )}
        </div>
      </div>
      <Details label='Show sources'>
        <div className='text-muted-foreground text-[10.5px]'>
          Sources:{' '}
          {VOICE_SOURCES.map((s, i) => (
            <span key={s.url}>
              <a
                href={s.url}
                target='_blank'
                rel='noreferrer'
                className='underline underline-offset-2'
              >
                {s.label}
              </a>
              {i < VOICE_SOURCES.length - 1 ? ' · ' : ''}
            </span>
          ))}
        </div>
      </Details>
    </div>
  );
}
