'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useCallback, useEffect, useMemo, useState } from 'react';

interface Candidate {
  id: string;
  provider: 'openai' | 'gemini' | 'eleven';
  model: string;
  voice: string;
  label: string;
}
interface Line {
  id: string;
  lang: 'tr' | 'en';
  text: string;
}
interface Stats {
  ok: boolean;
  error?: string;
  firstAudioMs?: number;
  durationMs?: number;
  heard?: string;
  intelligibility?: number;
}
interface LabData {
  candidates: Candidate[];
  lines: Line[];
  votes: { total: number; tally: Record<string, { wins: number; losses: number }> };
  stats?: (Stats & { candidateId: string; lineId: string })[];
  measuring?: boolean;
  ready: { openai: boolean; gemini: boolean; eleven?: boolean };
}

const sampleUrl = (c: string, l: string) =>
  `/api/voice-lab/sample?c=${encodeURIComponent(c)}&l=${encodeURIComponent(l)}`;

function shuffledPair(ids: string[]): [string, string] {
  const a = ids[Math.floor(Math.random() * ids.length)];
  const rest = ids.filter((x) => x !== a);
  return [a, rest[Math.floor(Math.random() * rest.length)]];
}

export function VoiceLab() {
  const [data, setData] = useState<LabData>();
  const [lineId, setLineId] = useState<string>();
  const [pair, setPair] = useState<[string, string]>();
  const [revealed, setRevealed] = useState(false);
  const [stats, setStats] = useState<Record<string, Stats | 'loading'>>({});

  const load = useCallback(async () => {
    const d = (await (await fetch('/api/voice-lab')).json()) as LabData;
    setData(d);
    return d;
  }, []);
  useEffect(() => {
    void load().then((d) => {
      setLineId((x) => x ?? d.lines[0]?.id);
      // Saved measurements from earlier runs (Postgres): the scoreboard is filled on arrival.
      setStats((s) => {
        const next = { ...s };
        for (const x of d.stats ?? []) next[`${x.candidateId}:${x.lineId}`] ??= x;
        return next;
      });
    });
  }, [load]);

  const available = useMemo(
    () => (data?.candidates ?? []).filter((c) => data?.ready[c.provider]),
    [data]
  );

  const fetchStats = useCallback(async (c: string, l: string) => {
    const k = `${c}:${l}`;
    setStats((s) => ({ ...s, [k]: 'loading' }));
    let j: Stats;
    try {
      const r = await fetch(`${sampleUrl(c, l)}&format=json`, {
        signal: AbortSignal.timeout(45_000)
      });
      j = r.ok
        ? ((await r.json()) as Stats)
        : { ok: false, error: `Sample failed (HTTP ${r.status})` };
    } catch (e) {
      j = {
        ok: false,
        error: e instanceof Error && e.name === 'TimeoutError' ? 'Timed out' : 'Sample failed'
      };
    }
    setStats((s) => ({ ...s, [k]: j }));
  }, []);

  const nextPair = useCallback(() => {
    if (!lineId || available.length < 2) return;
    const p = shuffledPair(available.map((c) => c.id));
    setPair(p);
    setRevealed(false);
    // Warm both samples so play starts instantly.
    p.forEach((c) => void fetchStats(c, lineId));
  }, [lineId, available, fetchStats]);

  useEffect(() => {
    nextPair();
  }, [lineId, available.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fill the scoreboard for the selected line without a click (samples are cached server-side).
  useEffect(() => {
    if (!lineId || !available.length) return;
    const todo = available.map((c) => c.id).filter((c) => !stats[`${c}:${lineId}`]);
    let i = 0;
    const worker = async () => {
      while (i < todo.length) await fetchStats(todo[i++], lineId);
    };
    void Promise.all([worker(), worker(), worker()]);
  }, [lineId, available.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const vote = async (winnerIdx: 0 | 1) => {
    if (!pair || !lineId) return;
    await fetch('/api/voice-lab/vote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lineId, winner: pair[winnerIdx], loser: pair[1 - winnerIdx] })
    });
    setRevealed(true);
    void load();
  };

  const runAll = async () => {
    if (!data) return;
    const jobs = available.flatMap((c) => data.lines.map((l) => [c.id, l.id] as const));
    let i = 0;
    const worker = async () => {
      while (i < jobs.length) {
        const [c, l] = jobs[i++];
        await fetchStats(c, l);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  };

  if (!data) return null;
  const line = data.lines.find((l) => l.id === lineId);
  const cand = (id: string) => data.candidates.find((c) => c.id === id)!;

  return (
    <div className='grid gap-4 lg:grid-cols-[1fr_1.2fr]'>
      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Blind A/B</CardTitle>
          <CardDescription>
            Pick a line, play A and B, choose the one that sounds more like a real person. Names
            appear after you vote.
          </CardDescription>
        </CardHeader>
        <CardContent className='flex flex-col gap-4'>
          <div className='flex flex-wrap items-center gap-2'>
            <span className='text-muted-foreground text-xs'>Line to compare:</span>
            {data.lines.map((l) => (
              <Button
                key={l.id}
                size='sm'
                variant={l.id === lineId ? 'default' : 'outline'}
                onClick={() => setLineId(l.id)}
                title={l.text}
              >
                {l.lang === 'tr' ? '🇹🇷' : '🇺🇸'} {l.id.split('-')[1]}
              </Button>
            ))}
          </div>
          {line && <p className='bg-muted rounded-md p-3 text-sm'>“{line.text}”</p>}
          {pair && lineId && (
            <div className='grid gap-3 sm:grid-cols-2'>
              {pair.map((c, i) => {
                const st = stats[`${c}:${lineId}`];
                return (
                  <div key={`${c}-${i}`} className='flex flex-col gap-2 rounded-lg border p-3'>
                    <div className='flex items-center justify-between'>
                      <span className='text-lg font-semibold'>{i === 0 ? 'A' : 'B'}</span>
                      {revealed && <Badge variant='secondary'>{cand(c).label}</Badge>}
                    </div>
                    {st === 'loading' || !st ? (
                      <p className='text-muted-foreground text-xs'>Generating…</p>
                    ) : st.ok ? (
                      <audio
                        controls
                        preload='auto'
                        src={sampleUrl(c, lineId)}
                        className='w-full'
                      />
                    ) : (
                      <div className='flex items-center justify-between gap-2'>
                        <p className='text-destructive text-xs'>{st.error}</p>
                        <Button
                          size='sm'
                          variant='ghost'
                          onClick={() => void fetchStats(c, lineId)}
                        >
                          Retry
                        </Button>
                      </div>
                    )}
                    <Button size='sm' disabled={revealed} onClick={() => void vote(i as 0 | 1)}>
                      {i === 0 ? 'A' : 'B'} sounds more human
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          <Button variant='outline' size='sm' onClick={nextPair}>
            Next pair
          </Button>
          <p className='text-muted-foreground text-xs'>
            {data.votes.total
              ? `${data.votes.total} votes so far.`
              : 'No votes yet: play both and pick the more human one.'}
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className='flex flex-row items-start justify-between gap-2'>
          <div>
            <CardTitle className='text-base'>Scoreboard</CardTitle>
            <CardDescription>
              First audio = time from request to first sound. Intelligible = an independent
              transcriber heard the key words (amounts, digits, names) back.
            </CardDescription>
          </div>
          <Button size='sm' variant='outline' onClick={() => void runAll()}>
            Measure all
          </Button>
        </CardHeader>
        <CardContent className='overflow-x-auto'>
          <table className='w-full text-sm'>
            <thead className='text-muted-foreground text-left text-xs'>
              <tr>
                <th className='py-2 pr-2'>Voice</th>
                {data.votes.total > 0 && <th className='py-2 pr-2'>Votes</th>}
                <th className='py-2 pr-2'>First audio</th>
                <th className='py-2 pr-2'>Intelligible</th>
              </tr>
            </thead>
            <tbody>
              {data.candidates.map((c) => {
                const t = data.votes.tally[c.id];
                const s = data.lines
                  .map((l) => stats[`${c.id}:${l.id}`])
                  .filter((x): x is Stats => !!x && x !== 'loading' && x.ok);
                const avg = (f: (x: Stats) => number | undefined) => {
                  const v = s.map(f).filter((x): x is number => typeof x === 'number');
                  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : undefined;
                };
                const measuring = data.lines.some((l) => stats[`${c.id}:${l.id}`] === 'loading');
                const lat = avg((x) => x.firstAudioMs);
                const intel = avg((x) => x.intelligibility);
                return (
                  <tr
                    key={c.id}
                    className={cn('border-t', !data.ready[c.provider] && 'opacity-50')}
                  >
                    <td className='py-2 pr-2'>{c.label}</td>
                    {data.votes.total > 0 && (
                      <td className='py-2 pr-2'>{t ? `${t.wins}–${t.losses}` : '—'}</td>
                    )}
                    <td className='py-2 pr-2'>
                      {lat ? `${Math.round(lat)} ms` : measuring ? 'measuring…' : '—'}
                    </td>
                    <td className='py-2 pr-2'>
                      {intel !== undefined ? `${Math.round(intel * 100)}%` : '—'}
                      {s.length ? (
                        <span className='text-muted-foreground text-xs'> ({s.length} lines)</span>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}
