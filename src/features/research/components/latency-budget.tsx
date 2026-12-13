'use client';

import { cn } from '@/lib/utils';
import { useState } from 'react';
import type { BankFact, Dist, EvalSnapshot, LiveFacts } from '../api/types';
import { Legend, VIZ, ms } from './editorial';

/**
 * Design budgets: the parts of a turn we cannot measure from this server yet.
 * Drawn hatched and labelled "budget"; replaced by a measurement as soon as
 * one exists (voice-eval snapshots, live tool timings).
 */
export const BUDGET = {
  networkLegMs: 60,
  firstAudioMs: 500,
  coreApiMs: 150,
  feelsLikeWaitingMs: 1000
};

type Kind = 'measured' | 'config' | 'budget';
interface Seg {
  label: string;
  ms: number;
  kind: Kind;
  note: string;
}

const COLOR: Record<Kind, string> = { measured: VIZ.agent, config: VIZ.config, budget: VIZ.human };

function median(xs: number[]) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

export function voiceFirstAudio(snaps: EvalSnapshot[]) {
  const v = snaps.find((s) => s.tier === 'voice');
  const xs = (v?.scenarios ?? [])
    .map((s) => s.latencyMs?.endOfSpeechToFirstAudio)
    .filter((x): x is number => typeof x === 'number');
  const m = median(xs);
  return m === null ? null : { ms: m, n: xs.length, ranAt: v!.ranAt, model: v!.model };
}

export function buildTurns(bank: BankFact, live: LiveFacts, snaps: EvalSnapshot[]) {
  const toolPath: Dist = live.toolPath.read;
  const traffic = live.traffic;
  const t = bank.turn;
  const lv = live.voice.firstAudio;
  const fa = lv
    ? {
        ms: lv.p50,
        n: lv.n,
        ranAt: live.voice.v2v.lastRunAt,
        model: undefined as string | undefined
      }
    : voiceFirstAudio(snaps);
  const endpoint: Seg =
    t.type === 'server_vad'
      ? {
          label: 'End-of-turn silence',
          ms: t.silenceMs,
          kind: 'config',
          note: `server VAD, silenceMs ${t.silenceMs} in the bank pack`
        }
      : {
          label: 'End-of-turn detection',
          ms: t.silenceMs,
          kind: 'budget',
          note: `semantic VAD (${t.eagerness}): finished sentences end sooner, unfinished ones wait longer; server-VAD fallback is ${t.silenceMs} ms`
        };
  const up: Seg = {
    label: 'Caller → model',
    ms: BUDGET.networkLegMs,
    kind: 'budget',
    note: 'WebRTC media leg, no server hop'
  };
  const first: Seg = fa
    ? {
        label: 'Model first audio',
        ms: fa.ms,
        kind: 'measured',
        note: `median of ${fa.n} voice-to-voice eval turns (${fa.model ?? 'realtime'}); audio committed → first byte, server-side, excludes VAD and caller network`
      }
    : {
        label: 'Model first audio',
        ms: BUDGET.firstAudioMs,
        kind: 'budget',
        note: `reasoning effort ${t.reasoningEffort}; no voice-to-voice measurement committed yet`
      };
  const down: Seg = {
    label: 'Model → caller',
    ms: BUDGET.networkLegMs,
    kind: 'budget',
    note: 'WebRTC media leg'
  };
  const real = traffic.toolLatency;
  const server: Seg = real
    ? {
        label: 'Policy + actions',
        ms: real.p95,
        kind: 'measured',
        note: `p95 of ${real.n} real tool calls on this server`
      }
    : {
        label: 'Policy + actions',
        ms: toolPath.p95,
        kind: 'measured',
        note: `p95 of ${toolPath.n} in-process runs (validate → facts → policy → execute) on the simulated core`
      };
  const core: Seg = {
    label: 'Bank core API',
    ms: BUDGET.coreApiMs,
    kind: 'budget',
    note: 'the bank’s own systems; measured per bank during onboarding'
  };
  const second: Seg = { ...first, label: 'Model speaks the result' };
  return {
    plain: [endpoint, up, first, down],
    tool: [
      endpoint,
      up,
      { ...first, label: 'Model decides on a tool' },
      server,
      core,
      second,
      down
    ],
    preambles: t.preambles,
    firstAudio: fa
  };
}

function Row({
  title,
  segs,
  scale,
  perceivedAt
}: {
  title: string;
  segs: Seg[];
  scale: number;
  perceivedAt?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const total = segs.reduce((s, x) => s + x.ms, 0);
  let acc = 0;
  return (
    <div className='space-y-1.5'>
      <div className='flex items-baseline justify-between text-xs'>
        <span className='font-medium'>{title}</span>
        <span className='text-muted-foreground tabular-nums'>
          {ms(total)} end to end
          {perceivedAt !== undefined && <> · caller hears something at {ms(perceivedAt)}</>}
        </span>
      </div>
      <div className='relative h-9'>
        {segs.map((s, i) => {
          const left = (acc / scale) * 100;
          acc += s.ms;
          const w = Math.max((s.ms / scale) * 100, 0.4);
          const c = COLOR[s.kind];
          return (
            <div
              key={i}
              onMouseEnter={() => setHover(i)}
              onMouseLeave={() => setHover(null)}
              className='absolute top-0 h-full rounded-[4px] border-r-2 border-[var(--card)] transition-opacity'
              style={{
                left: `${left}%`,
                width: `${w}%`,
                background:
                  s.kind === 'budget'
                    ? `repeating-linear-gradient(135deg, color-mix(in oklab, ${c} 55%, transparent) 0 1px, color-mix(in oklab, ${c} 12%, transparent) 1px 6px)`
                    : c,
                boxShadow: s.kind === 'budget' ? `inset 0 0 0 1px ${c}` : undefined,
                opacity: hover === null || hover === i ? 1 : 0.45
              }}
            >
              {w > 9 && (
                <span
                  className={`absolute inset-x-1.5 top-1/2 -translate-y-1/2 truncate text-[10.5px] font-medium ${s.kind === 'budget' ? 'text-foreground' : 'text-white'}`}
                >
                  {s.label}
                </span>
              )}
            </div>
          );
        })}
        {perceivedAt !== undefined && (
          <div
            className='absolute -top-1 -bottom-1 w-[2px]'
            style={{ left: `${(perceivedAt / scale) * 100}%`, background: VIZ.live }}
          />
        )}
      </div>
      <div className='text-muted-foreground h-8 text-[11px] leading-snug'>
        {hover !== null && (
          <>
            <span className='text-foreground font-medium'>
              {segs[hover].label} · {ms(segs[hover].ms)} · {segs[hover].kind}
            </span>{' '}
            {segs[hover].note}
          </>
        )}
      </div>
    </div>
  );
}

export function LatencyBudget({ live, snapshots }: { live: LiveFacts; snapshots: EvalSnapshot[] }) {
  const [bankId, setBankId] = useState(live.activeBankId);
  const bank = live.banks.find((b) => b.id === bankId) ?? live.banks[0];
  const turns = buildTurns(bank, live, snapshots);
  const sum = (s: Seg[]) => s.reduce((a, x) => a + x.ms, 0);
  const scale = Math.max(sum(turns.tool), BUDGET.feelsLikeWaitingMs) * 1.05;
  const perceived = sum(turns.tool.slice(0, 3)) + turns.tool[6].ms;
  // About eight readable ticks whatever the scale: 250 ms steps for short turns, 1 s for long ones
  const step = [250, 500, 1000, 2000, 5000].find((s) => scale / s <= 8) ?? 10000;
  const ticks = Array.from({ length: Math.floor(scale / step) + 1 }, (_, i) => i * step);

  return (
    <div className='space-y-5'>
      <div className='flex flex-wrap items-center justify-between gap-3'>
        <Legend
          items={[
            { color: VIZ.agent, label: 'Measured' },
            { color: VIZ.config, label: 'From the bank pack' },
            { color: VIZ.human, label: 'Design budget (not yet measured)', hatch: true },
            { color: VIZ.live, label: 'Caller hears audio' }
          ]}
        />
        <select
          value={bank.id}
          onChange={(e) => setBankId(e.target.value)}
          className='bg-background rounded-md border px-2 py-1 text-xs'
        >
          {live.banks.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </div>
      <div className='relative space-y-4'>
        <Row title='Turn answered from context' segs={turns.plain} scale={scale} />
        <Row
          title={`Turn with a tool call${turns.preambles ? ' (preamble on: “let me check”)' : ''}`}
          segs={turns.tool}
          scale={scale}
          perceivedAt={turns.preambles ? perceived : undefined}
        />
        <div className='relative h-9 border-t'>
          {ticks.map((t) => (
            <span
              key={t}
              className={cn(
                'text-muted-foreground absolute top-1 text-[10px] tabular-nums',
                t > 0 && '-translate-x-1/2'
              )}
              style={{ left: `${(t / scale) * 100}%` }}
            >
              {t >= 1000 ? `${t / 1000} s` : `${t} ms`}
            </span>
          ))}
        </div>
        <div
          className='pointer-events-none absolute top-6 bottom-0 border-l border-dashed'
          style={{ left: `${(BUDGET.feelsLikeWaitingMs / scale) * 100}%`, borderColor: VIZ.muted }}
        >
          <span className='text-muted-foreground bg-card absolute bottom-0 left-1 px-1 text-[10px] whitespace-nowrap'>
            ~{BUDGET.feelsLikeWaitingMs} ms: a pause starts to feel like waiting
          </span>
        </div>
      </div>
    </div>
  );
}
