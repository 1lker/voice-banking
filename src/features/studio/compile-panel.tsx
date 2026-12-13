'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { BankPack, CompileStep, Coverage, StudioState } from '@/platform/studio/types';
import type { CompileRun } from './use-studio';
import { CatalogTab } from './catalog-panel';
import { CodeBlock, pct, SectionTitle, ToneBadge, tone } from './studio-ui';

const STEP_ORDER: { id: CompileStep['id']; title: string; hint: string }[] = [
  { id: 'parse', title: 'Parse materials', hint: 'SOPs, call reasons, scenarios, API spec' },
  { id: 'intents', title: 'Mine intents', hint: 'What customers actually call about' },
  { id: 'policy', title: 'Extract policy', hint: 'Limits, fees, escalation rules' },
  { id: 'adapter', title: 'Map core API', hint: 'Native fields to canonical model' },
  { id: 'validate', title: 'Validate pack', hint: 'Schema + cross-checks' },
  { id: 'catalog', title: 'Specialise catalog', hint: '~1,000 intents, bank evidence on top' }
];

/** Loose view of the adapter mapping, so the UI survives small contract changes. */
type MappingView = {
  entities?: Record<string, { collection?: string; fields?: Record<string, unknown> }>;
};

function compact(v: unknown): string {
  if (typeof v === 'string') return v;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

function StepRow({ step, index }: { step: CompileStep | undefined; index: number }) {
  const meta = STEP_ORDER[index];
  const status = step?.status;
  return (
    <div
      className={cn(
        'flex flex-col gap-2 rounded-lg border p-3 transition-colors',
        status === 'running' && 'border-brand bg-brand/5',
        status === 'done' && tone.success.box,
        status === 'fallback' && tone.warning.box,
        status === 'error' && tone.danger.box,
        !status && 'opacity-60'
      )}
    >
      <div className='flex items-center gap-2'>
        {status === 'running' ? (
          <Icons.spinner className='size-5 shrink-0 animate-spin text-brand' />
        ) : status === 'done' ? (
          <Icons.circleCheck className={cn('size-5 shrink-0', tone.success.text)} />
        ) : status === 'fallback' ? (
          <Icons.circleCheck className={cn('size-5 shrink-0', tone.warning.text)} />
        ) : status === 'error' ? (
          <Icons.circleX className='text-destructive size-5 shrink-0' />
        ) : (
          <Icons.circle className='text-muted-foreground size-5 shrink-0' />
        )}
        <div className='min-w-0 flex-1 text-sm font-medium'>{step?.title ?? meta.title}</div>
      </div>
      <div className='text-muted-foreground min-h-8 text-xs leading-snug'>
        {step?.detail ?? meta.hint}
      </div>
      <div className='flex items-center gap-1.5'>
        {step?.engine && (
          <ToneBadge
            t={step.engine === 'llm' ? 'brand' : step.engine === 'cached' ? 'warning' : 'success'}
          >
            {step.engine === 'llm' ? 'LLM' : step.engine === 'cached' ? 'reviewed cache' : 'code'}
          </ToneBadge>
        )}
        {typeof step?.ms === 'number' && (
          <span className='text-muted-foreground ml-auto text-xs tabular-nums'>{step.ms} ms</span>
        )}
      </div>
    </div>
  );
}

export function CompilePanel({
  state,
  run,
  onEvaluate,
  evaluating
}: {
  state: StudioState;
  run: CompileRun;
  onEvaluate: () => void;
  evaluating: boolean;
}) {
  const pack = state.pack;
  const hasLive = run.steps.length > 0;
  // After a page reload there is no live stream; show the stored result as completed steps.
  const steps: (CompileStep | undefined)[] = STEP_ORDER.map((s) => {
    const live = run.steps.find((x) => x.id === s.id);
    if (live || hasLive || !pack) return live;
    return { id: s.id, title: s.title, status: 'done' } satisfies CompileStep;
  });

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={2}
          title='Compile the bank pack'
          description='Sources in, a validated YAML config out. Every value is traceable to a document.'
          action={
            <>
              {(run.engine ?? state.compileEngine) && !run.running && pack && (
                <span className='text-muted-foreground text-xs'>
                  Engine:{' '}
                  <span className='text-foreground font-medium'>
                    {run.engine ?? state.compileEngine}
                  </span>
                  {run.ms !== null && <> · {(run.ms / 1000).toFixed(1)} s</>}
                </span>
              )}
              {pack && (
                <Button onClick={onEvaluate} disabled={evaluating || run.running}>
                  {evaluating ? (
                    <Icons.spinner className='size-4 animate-spin' />
                  ) : (
                    <Icons.play className='size-4' />
                  )}
                  {evaluating ? 'Running…' : 'Run evals & scenario replay'}
                </Button>
              )}
            </>
          }
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-6'>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-3'>
          {steps.map((s, i) => (
            <StepRow key={STEP_ORDER[i].id} step={s} index={i} />
          ))}
        </div>
        {run.error && (
          <div className={cn('rounded-lg border p-3 text-sm', tone.danger.box, tone.danger.text)}>
            <Icons.alertCircle className='mr-1.5 inline size-4' />
            {run.error}
          </div>
        )}
        {pack?.studio.coverage && !run.running && <CoverageCard coverage={pack.studio.coverage} />}
        {pack && !run.running && <PackTabs pack={pack} />}
      </CardContent>
    </Card>
  );
}

const TOP_REASONS = 8;
const fmt = (n: number) => n.toLocaleString('en-US');

/** Share of the bank's monthly call volume the compiled capabilities can serve (CRM dispositions). */
function CoverageCard({ coverage }: { coverage: Coverage }) {
  const reasons = coverage.reasons
    .toSorted((a, b) => b.monthlyVolume - a.monthlyVolume)
    .slice(0, TOP_REASONS);
  const max = Math.max(1, ...reasons.map((r) => r.monthlyVolume));
  return (
    <div className='grid gap-4 rounded-lg border p-4 md:grid-cols-[200px_1fr]'>
      <div className='flex flex-col justify-center'>
        <div className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
          Call volume coverage
        </div>
        <div className={cn('mt-1 text-4xl font-semibold tabular-nums', tone.success.text)}>
          {pct(coverage.pct)}
        </div>
        <div className='text-muted-foreground mt-1 text-xs'>
          of monthly calls automatable:{' '}
          <span className='text-foreground font-medium tabular-nums'>
            {fmt(coverage.automatableMonthly)}
          </span>{' '}
          of {fmt(coverage.totalMonthly)} calls/month, from the bank’s CRM call reasons
        </div>
      </div>
      <div className='flex flex-col gap-1.5'>
        {reasons.map((r) => (
          <div key={r.code} className='grid grid-cols-[minmax(0,1fr)_90px_64px] items-center gap-3'>
            <div className='min-w-0'>
              <div className='truncate text-sm' title={r.label.tr}>
                {r.label.en}
              </div>
              <div className='bg-muted mt-1 h-1.5 overflow-hidden rounded-full'>
                <div
                  className={cn(
                    'h-full rounded-full',
                    r.automatable ? 'bg-call-accept' : 'bg-muted-foreground/40'
                  )}
                  style={{ width: `${(r.monthlyVolume / max) * 100}%` }}
                />
              </div>
            </div>
            <div className='text-muted-foreground text-right text-xs tabular-nums'>
              {fmt(r.monthlyVolume)}/mo
            </div>
            <ToneBadge t={r.automatable ? 'success' : 'warning'} className='justify-self-end'>
              {r.automatable ? 'Agent' : 'Human'}
            </ToneBadge>
          </div>
        ))}
      </div>
    </div>
  );
}

function PackTabs({ pack }: { pack: BankPack }) {
  const { intents, gaps, citations } = pack.studio;
  const mapping = pack.studio.adapterMapping as unknown as MappingView | undefined;
  const entities = Object.entries(mapping?.entities ?? {});

  return (
    <Tabs defaultValue='yaml'>
      <TabsList>
        <TabsTrigger value='yaml'>Bank pack YAML</TabsTrigger>
        <TabsTrigger value='intents'>Intents ({intents.length})</TabsTrigger>
        <TabsTrigger value='provenance'>Provenance ({citations.length})</TabsTrigger>
        <TabsTrigger value='mapping'>Adapter mapping</TabsTrigger>
        {pack.studio.catalogStats && (
          <TabsTrigger value='catalog'>
            Catalog ({pack.studio.catalogStats.total.toLocaleString('en-US')})
          </TabsTrigger>
        )}
      </TabsList>

      <TabsContent value='catalog' className='mt-4'>
        <CatalogTab pack={pack} />
      </TabsContent>

      <TabsContent value='intents' className='mt-4 flex flex-col gap-4'>
        <div className='overflow-x-auto rounded-lg border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Intent</TableHead>
                <TableHead>Customer phrasings</TableHead>
                <TableHead className='text-right'>Calls / scenarios</TableHead>
                <TableHead>Procedure</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {intents.map((it) => (
                <TableRow key={it.key}>
                  <TableCell className='align-top'>
                    <div className='font-medium'>{it.label.en}</div>
                    <div className='text-muted-foreground text-xs'>{it.label.tr}</div>
                  </TableCell>
                  <TableCell className='max-w-md align-top whitespace-normal'>
                    <div className='text-xs font-medium'>{it.examples.length} examples</div>
                    {it.examples.slice(0, 2).map((e) => (
                      <div key={e} className='text-muted-foreground truncate text-xs italic'>
                        “{e}”
                      </div>
                    ))}
                  </TableCell>
                  <TableCell className='text-right align-top tabular-nums'>
                    {it.sourceCalls.length}
                  </TableCell>
                  <TableCell className='align-top text-xs'>
                    {it.procedure ? (
                      <span className='font-mono'>{it.procedure}</span>
                    ) : (
                      <span className='text-muted-foreground'>–</span>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        {gaps.length > 0 && (
          <div className={cn('rounded-lg border p-4', tone.warning.box)}>
            <div
              className={cn('flex items-center gap-1.5 text-sm font-semibold', tone.warning.text)}
            >
              <Icons.warning className='size-4' /> Gaps found: {gaps.length} customer needs the
              platform does not automate
            </div>
            <p className='text-muted-foreground mt-1 text-xs'>
              Found in the bank’s sources. Not guessed at: these are routed to a human agent.
            </p>
            <div className='mt-3 grid gap-2 md:grid-cols-2'>
              {gaps.map((g) => (
                <div key={g.key} className='bg-background rounded-md border p-3 text-sm'>
                  <div className='flex items-center justify-between gap-2'>
                    <span className='font-medium'>{g.label.en}</span>
                    <span className='text-muted-foreground text-xs'>
                      {g.calls.length} call{g.calls.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className='text-muted-foreground mt-1 text-xs'>
                    <Icons.headset className='mr-1 inline size-3.5' />
                    {g.handling}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </TabsContent>

      <TabsContent value='provenance' className='mt-4'>
        <p className='text-muted-foreground mb-3 text-sm'>
          Every limit, fee and rule in the pack points back to the bank’s own document and the exact
          sentence it came from.
        </p>
        <div className='max-h-[520px] overflow-auto rounded-lg border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Field</TableHead>
                <TableHead>Value</TableHead>
                <TableHead>Source</TableHead>
                <TableHead>Quote</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {citations.map((c, i) => (
                <TableRow key={`${c.field}-${i}`}>
                  <TableCell className='align-top font-mono text-xs'>{c.field}</TableCell>
                  <TableCell className='align-top font-semibold'>{c.value}</TableCell>
                  <TableCell className='text-muted-foreground align-top font-mono text-xs'>
                    {c.source}
                  </TableCell>
                  <TableCell className='max-w-lg align-top text-xs whitespace-normal italic'>
                    <Icons.quote className='text-muted-foreground mr-1 inline size-3.5' />
                    {c.quote}
                  </TableCell>
                </TableRow>
              ))}
              {citations.length === 0 && (
                <TableRow>
                  <TableCell colSpan={4} className='text-muted-foreground text-center text-sm'>
                    No citations in this pack.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </TabsContent>

      <TabsContent value='mapping' className='mt-4'>
        <p className='text-muted-foreground mb-3 text-sm'>
          Generated from the bank’s OpenAPI spec and checked against the sandbox export. This
          replaces the hand-written core adapter.
        </p>
        {entities.length === 0 ? (
          <CodeBlock>{compact(pack.studio.adapterMapping)}</CodeBlock>
        ) : (
          <div className='grid gap-4 lg:grid-cols-2'>
            {entities.map(([name, e]) => (
              <div key={name} className='rounded-lg border'>
                <div className='bg-muted/50 flex items-center justify-between border-b px-3 py-2'>
                  <span className='text-sm font-semibold'>{name}</span>
                  {e.collection && (
                    <code className='text-muted-foreground text-xs'>{e.collection}</code>
                  )}
                </div>
                <div className='divide-y'>
                  {Object.entries(e.fields ?? {}).map(([field, rule]) => (
                    <div key={field} className='flex items-start gap-2 px-3 py-1.5 text-xs'>
                      <code className='w-36 shrink-0 font-semibold'>{field}</code>
                      <Icons.arrowRight className='text-muted-foreground mt-0.5 size-3 shrink-0' />
                      <code className='text-muted-foreground min-w-0 flex-1 break-all'>
                        {compact(rule)}
                      </code>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </TabsContent>

      <TabsContent value='yaml' className='mt-4'>
        <CodeBlock copy className='max-h-[560px]'>
          {pack.yaml}
        </CodeBlock>
      </TabsContent>
    </Tabs>
  );
}
