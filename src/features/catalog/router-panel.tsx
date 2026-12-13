'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useCallback, useEffect, useState } from 'react';

type Status = 'live' | 'shadow' | 'off';
type L = { tr?: string; en?: string };
type StageName = 'gate' | 'lexical' | 'semantic' | 'llm';
interface Stage {
  stage: StageName;
  verdict: 'accept' | 'pass' | 'abstain' | 'skipped' | 'error';
  ms: number;
  top?: { intentId: string; score: number };
  confidence?: number;
  note: string;
}
interface Hit {
  id: string;
  score: number;
  lexical: number | null;
  semantic: number | null;
  label: L;
  status: Status;
  capability: string;
}
interface Decision {
  text: string;
  ms: number;
  decision: 'route' | 'abstain';
  intentId: string | null;
  confidence: number;
  decidedBy: StageName;
  reason: string;
  signal?: 'abuse' | 'injection' | 'crisis' | null;
  stages: Stage[];
  hits: Hit[];
}
interface Bucket {
  n: number;
  correct: number;
  wrongRoute: number;
  missed: number;
}
interface Report {
  generatedAt: string;
  mode: string;
  models: { embed: string | null; judge: string | null };
  n: number;
  overall: Bucket;
  inScope: Bucket;
  outOfScope: Bucket;
  byCategory: Record<string, Bucket>;
  byStage: Record<string, { decided: number; correct: number; p50Ms: number; p95Ms: number }>;
  latency: { p50Ms: number; p95Ms: number; meanMs: number };
  baseline?: {
    label: string;
    overall: Bucket;
    inScope: Bucket;
    outOfScope: Bucket;
    p50Ms: number;
  };
}
interface EvalState {
  live: Report | null;
  snapshot: Report | null;
  router: {
    available: boolean;
    embedModel: string | null;
    judgeModel: string | null;
    semanticReady: boolean;
    semanticError: string | null;
  };
}

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  shadow: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  off: 'bg-muted text-muted-foreground'
};
const STAGE_LABEL: Record<StageName, string> = {
  gate: 'Gate',
  lexical: 'Lexical',
  semantic: 'Semantic',
  llm: 'Small LLM'
};
const STAGE_WHAT: Record<StageName, string> = {
  gate: 'is there anything to route?',
  lexical: 'stems, Turkish suffixes, fuzzy match',
  semantic: 'multilingual embeddings',
  llm: 'picks among candidates or says none'
};
const VERDICT_STYLE: Record<Stage['verdict'], string> = {
  accept: 'border-emerald-500/50 bg-emerald-500/10',
  abstain: 'border-amber-500/50 bg-amber-500/10',
  pass: 'border-border',
  skipped: 'border-dashed opacity-60',
  error: 'border-destructive/50 bg-destructive/10'
};
const VERDICT_TEXT: Record<Stage['verdict'], string> = {
  accept: 'decided',
  abstain: 'abstained',
  pass: 'not sure, passed on',
  skipped: 'did not run',
  error: 'failed'
};
const CAT_LABEL: Record<string, string> = {
  paraphrase_tr: 'Paraphrases (TR)',
  paraphrase_en: 'Paraphrases (EN)',
  asr_noise: 'Noisy ASR',
  morphology: 'Turkish morphology',
  life_event: 'Life events',
  off_domain: 'Off-domain',
  smalltalk: 'Small talk'
};
const fmtMs = (ms: number) =>
  ms < 1 ? `${ms.toFixed(2)} ms` : ms < 10 ? `${ms.toFixed(1)} ms` : `${Math.round(ms)} ms`;
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '–');

const EXAMPLES = {
  tr: ['kartımı kaybettim', 'babam vefat etti hesapları ne olacak', 'hamileyim', 'bakyem ne kadar'],
  en: ['I lost my card', 'my husband passed away', 'tell me a joke', 'whats my balence']
};

export function RouterPanel({
  bankId,
  lang,
  onOpenIntent,
  request
}: {
  bankId?: string;
  lang: 'tr' | 'en';
  onOpenIntent: (id: string) => void;
  /** An utterance handed over from elsewhere on the page (intent detail: "try this example"). */
  request?: { text: string; n: number } | null;
}) {
  const [probe, setProbe] = useState('');
  const [res, setRes] = useState<Decision | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ev, setEv] = useState<EvalState | null>(null);
  const [evBusy, setEvBusy] = useState(false);
  const [showCands, setShowCands] = useState(false);
  const lbl = (l: L) => l[lang] ?? l.en ?? l.tr ?? '';

  const loadEval = useCallback(async () => {
    if (!bankId) return;
    const r = await fetch(`/api/catalog/router-eval?bankId=${bankId}`);
    if (r.ok) setEv(await r.json());
  }, [bankId]);
  useEffect(() => {
    void loadEval();
  }, [loadEval]);

  const route = async (text: string) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await fetch('/api/catalog/route-test', {
        method: 'POST',
        body: JSON.stringify({ bankId, text })
      });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      setRes(await r.json());
      setShowCands(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const runEval = async () => {
    setEvBusy(true);
    try {
      await fetch('/api/catalog/router-eval', {
        method: 'POST',
        body: JSON.stringify({ bankId, split: 'test' })
      });
      await loadEval();
    } finally {
      setEvBusy(false);
    }
  };

  useEffect(() => {
    if (!request) return;
    setProbe(request.text);
    void route(request.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const report = ev?.live ?? ev?.snapshot ?? null;
  const before = ev?.snapshot?.baseline;
  const routed = res?.decision === 'route';

  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Try the router</CardTitle>
        <CardDescription>
          Every caller utterance goes through a cascade on the server, beside the voice model: a
          sub-millisecond lexical stage decides what it is sure about, a semantic stage and a small
          LLM take only the uncertain rest, and when no stage is sure the router abstains and leaves
          the turn to the agent or a human. The policy engine refuses to run an intent that is not
          live yet.
        </CardDescription>
      </CardHeader>
      <CardContent className='flex flex-col gap-3'>
        <div className='flex gap-2'>
          <Input
            value={probe}
            onChange={(e) => setProbe(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && route(probe)}
            placeholder={
              lang === 'tr'
                ? 'ör. kredi kartımın yıllık ücretini iade eder misiniz'
                : 'e.g. can you waive my card annual fee'
            }
          />
          <Button onClick={() => route(probe)} disabled={busy || !probe.trim()}>
            {busy ? (
              <Icons.spinner className='size-4 animate-spin' />
            ) : (
              <Icons.route className='size-4' />
            )}{' '}
            Route
          </Button>
        </div>
        <div className='flex flex-wrap gap-1.5'>
          {EXAMPLES[lang].map((x) => (
            <button
              type='button'
              key={x}
              onClick={() => {
                setProbe(x);
                void route(x);
              }}
              className='hover:bg-muted text-muted-foreground rounded-full border px-2.5 py-0.5 text-xs'
            >
              {x}
            </button>
          ))}
        </div>
        {err && <p className='text-destructive text-sm'>Routing failed: {err}</p>}

        {res && (
          <div className='flex flex-col gap-2 text-sm'>
            <div
              className={cn(
                'rounded-md border px-3 py-2',
                routed
                  ? 'border-emerald-500/40 bg-emerald-500/10'
                  : 'border-amber-500/40 bg-amber-500/10'
              )}
            >
              <div className='flex flex-wrap items-baseline gap-x-2'>
                <span className='font-semibold'>
                  {routed ? 'Routed' : 'Abstained'} by the{' '}
                  {STAGE_LABEL[res.decidedBy].toLowerCase()} stage
                </span>
                <span className='text-muted-foreground text-xs tabular-nums'>
                  “{res.text}” · {fmtMs(res.ms)} total
                  {routed ? ` · confidence ${res.confidence.toFixed(2)}` : ''}
                </span>
              </div>
              <p className='text-xs'>
                {res.reason}
                {!routed &&
                  !res.signal &&
                  ' The agent answers from its instructions or hands off; nothing is gated on a guess.'}
                {routed &&
                  res.signal === 'abuse' &&
                  ' Profanity was set aside before routing and the call is flagged for the conduct policy.'}
              </p>
            </div>

            <div className='grid gap-2 md:grid-cols-4'>
              {res.stages.map((s) => (
                <div
                  key={s.stage}
                  className={cn('rounded-md border px-3 py-2 text-xs', VERDICT_STYLE[s.verdict])}
                >
                  <div className='flex items-baseline justify-between gap-2'>
                    <span className='text-sm font-medium'>{STAGE_LABEL[s.stage]}</span>
                    <span className='tabular-nums'>
                      {s.verdict === 'skipped' ? '–' : fmtMs(s.ms)}
                    </span>
                  </div>
                  <div className='text-muted-foreground'>{STAGE_WHAT[s.stage]}</div>
                  <div className='mt-1 font-medium'>
                    {VERDICT_TEXT[s.verdict]}
                    {s.confidence !== undefined && s.verdict !== 'skipped'
                      ? ` · confidence ${s.confidence.toFixed(2)}`
                      : ''}
                  </div>
                  {s.top && (
                    <code className='text-muted-foreground block truncate text-[11px]'>
                      {s.top.intentId}
                    </code>
                  )}
                  <div className='text-muted-foreground mt-0.5 break-words'>{s.note}</div>
                </div>
              ))}
              {(['gate', 'lexical', 'semantic', 'llm'] as StageName[])
                .filter((n) => !res.stages.some((s) => s.stage === n))
                .map((n) => (
                  <div
                    key={n}
                    className='rounded-md border border-dashed px-3 py-2 text-xs opacity-60'
                  >
                    <div className='flex items-baseline justify-between'>
                      <span className='text-sm font-medium'>{STAGE_LABEL[n]}</span>
                      <span>–</span>
                    </div>
                    <div className='text-muted-foreground'>{STAGE_WHAT[n]}</div>
                    <div className='mt-1'>not needed</div>
                  </div>
                ))}
            </div>

            {routed && res.hits.length > 0 && (
              <span className='text-muted-foreground text-xs'>
                Chosen intent and the runners-up
              </span>
            )}
            {!routed && res.hits.length > 0 && (
              <button
                type='button'
                onClick={() => setShowCands((v) => !v)}
                className='text-muted-foreground hover:text-foreground self-start text-xs underline-offset-2 hover:underline'
              >
                {showCands ? 'Hide' : 'Show'} the {res.hits.length} nearest catalog entries the
                router looked at and rejected
              </button>
            )}
            {(routed || showCands ? res.hits : []).map((h) => (
              <button
                type='button'
                key={h.id}
                onClick={() => onOpenIntent(h.id)}
                className={cn(
                  'hover:bg-muted/50 flex cursor-pointer items-center gap-3 rounded-md border px-3 py-2 text-left',
                  routed && h.id === res.intentId && 'border-[#2EC4B6]',
                  !routed && 'opacity-60'
                )}
              >
                <span className='text-muted-foreground w-28 shrink-0 text-[11px] tabular-nums'>
                  lex {h.lexical !== null ? h.lexical.toFixed(2) : '–'} · sem{' '}
                  {h.semantic !== null ? h.semantic.toFixed(2) : '–'}
                </span>
                <span className='flex-1'>{lbl(h.label)}</span>
                <code className='text-muted-foreground hidden text-[11px] md:inline'>{h.id}</code>
                <Badge variant='outline'>{h.capability}</Badge>
                <span className={cn('rounded px-2 py-0.5 text-xs', STATUS_STYLE[h.status])}>
                  {h.status}
                </span>
              </button>
            ))}
          </div>
        )}

        <div className='mt-2 flex flex-col gap-2 border-t pt-3'>
          <div className='flex flex-wrap items-center justify-between gap-2'>
            <div>
              <div className='text-sm font-medium'>Out-of-distribution eval</div>
              <div className='text-muted-foreground text-xs'>
                {report
                  ? `${report.n} held-out utterances written from the caller’s side (paraphrases, noisy ASR, life events, off-domain). ${
                      ev?.live ? 'Run on this server' : 'Snapshot shipped with the code'
                    }: ${report.mode}${
                      report.models.embed
                        ? ` · ${report.models.embed} + ${report.models.judge ?? 'no judge'}`
                        : ''
                    }.`
                  : 'Loading…'}
              </div>
            </div>
            <Button variant='outline' size='sm' onClick={runEval} disabled={evBusy || !bankId}>
              {evBusy ? (
                <Icons.spinner className='size-4 animate-spin' />
              ) : (
                <Icons.play className='size-4' />
              )}{' '}
              {evBusy ? 'Running…' : 'Run on this server'}
            </Button>
          </div>
          {ev && !ev.router.available && (
            <p className='text-muted-foreground text-xs'>
              No model key on this server: only the gate and the lexical stage run here.
            </p>
          )}
          {ev?.router.semanticError && (
            <p className='text-destructive text-xs'>Semantic stage: {ev.router.semanticError}</p>
          )}
          {report && (
            <>
              {before && (
                <div className='rounded-md border px-3 py-2 text-xs'>
                  <span className='font-semibold'>Before and after, same utterances.</span>{' '}
                  {before.label}: {pct(before.overall.correct, before.overall.n)} right decisions (
                  {before.overall.correct} of {before.overall.n}), {before.overall.wrongRoute} wrong
                  routes, abstained on {before.outOfScope.correct} of {before.outOfScope.n}{' '}
                  off-domain. This cascade: {pct(report.overall.correct, report.overall.n)} right (
                  {report.overall.correct} of {report.overall.n}), {report.overall.wrongRoute} wrong
                  routes, abstained on {report.outOfScope.correct} of {report.outOfScope.n}{' '}
                  off-domain.
                </div>
              )}
              <div className='grid gap-2 md:grid-cols-4'>
                {[
                  {
                    t: 'Right decision',
                    v: pct(report.overall.correct, report.overall.n),
                    d: `${report.overall.correct} of ${report.overall.n}: right intent, or abstain when nothing fits`
                  },
                  {
                    t: 'Wrong route',
                    v: pct(report.overall.wrongRoute, report.overall.n),
                    d: `${report.overall.wrongRoute} utterances acted on the wrong intent`
                  },
                  {
                    t: 'Off-domain abstained',
                    v: pct(report.outOfScope.correct, report.outOfScope.n),
                    d: `${report.outOfScope.correct} of ${report.outOfScope.n} with no matching intent`
                  },
                  {
                    t: 'Latency p50 / p95',
                    v: `${fmtMs(report.latency.p50Ms)} / ${fmtMs(report.latency.p95Ms)}`,
                    d: 'whole cascade, per utterance'
                  }
                ].map((k) => (
                  <div key={k.t} className='rounded-md border px-3 py-2'>
                    <div className='text-muted-foreground text-xs'>{k.t}</div>
                    <div className='text-xl font-semibold tabular-nums'>{k.v}</div>
                    <div className='text-muted-foreground text-xs'>{k.d}</div>
                  </div>
                ))}
              </div>
              <div className='grid gap-x-6 gap-y-2 md:grid-cols-2'>
                <table className='w-full text-xs'>
                  <thead className='text-muted-foreground'>
                    <tr>
                      <th className='py-1 text-left font-normal'>Stage</th>
                      <th className='text-right font-normal'>Decided</th>
                      <th className='text-right font-normal'>Right</th>
                      <th className='text-right font-normal'>p50</th>
                      <th className='text-right font-normal'>p95</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(['gate', 'lexical', 'semantic', 'llm'] as StageName[]).map((n) => {
                      const s = report.byStage[n];
                      return (
                        <tr key={n} className='border-t'>
                          <td className='py-1'>{STAGE_LABEL[n]}</td>
                          <td className='text-right tabular-nums'>
                            {s?.decided ?? 0} ({pct(s?.decided ?? 0, report.n)})
                          </td>
                          <td className='text-right tabular-nums'>
                            {s?.decided ? pct(s.correct, s.decided) : '–'}
                          </td>
                          <td className='text-right tabular-nums'>
                            {s && s.p50Ms ? fmtMs(s.p50Ms) : '–'}
                          </td>
                          <td className='text-right tabular-nums'>
                            {s && s.p95Ms ? fmtMs(s.p95Ms) : '–'}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <table className='w-full text-xs'>
                  <thead className='text-muted-foreground'>
                    <tr>
                      <th className='py-1 text-left font-normal'>Category</th>
                      <th className='text-right font-normal'>Right</th>
                      <th className='text-right font-normal'>Wrong route</th>
                      <th className='text-right font-normal'>Abstained in scope</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(report.byCategory).map(([c, b]) => (
                      <tr key={c} className='border-t'>
                        <td className='py-1'>{CAT_LABEL[c] ?? c}</td>
                        <td className='text-right tabular-nums'>
                          {b.correct}/{b.n}
                        </td>
                        <td className='text-right tabular-nums'>{b.wrongRoute}</td>
                        <td className='text-right tabular-nums'>{b.missed}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
