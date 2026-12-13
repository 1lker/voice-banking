'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import type { StudioState } from '@/platform/studio/types';
import { CompilePanel } from './compile-panel';
import { CatalogEvalCard } from './catalog-panel';
import { EvalPanel } from './eval-panel';
import { FlywheelPanel } from './flywheel-panel';
import { MaterialsPanel } from './materials-panel';
import { ReceiptPanel } from './receipt-panel';
import { ScenariosPanel } from './scenarios-panel';
import { DeployBanner, RolloutPanel } from './rollout-panel';
import {
  useCompile,
  useCompileRun,
  useDeploy,
  useEvaluate,
  useResetStudio,
  useStudioState
} from './use-studio';

const STEPS = [
  { id: 'studio-materials', title: 'Sources', sub: 'What the bank can share' },
  { id: 'studio-compile', title: 'Compile', sub: 'Bank pack + adapter' },
  {
    id: 'studio-scenarios',
    title: 'Scenarios',
    sub: 'Reviewed by bank QA'
  },
  { id: 'studio-evaluate', title: 'Evaluate', sub: 'Evals + shadow mode' },
  {
    id: 'studio-deploy',
    title: 'Deploy & roll out',
    sub: 'Live, intent by intent'
  }
] as const;

function scrollTo(id: string) {
  // Wait one frame so a newly revealed section exists before scrolling.
  window.setTimeout(() => {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    // A brief outline confirms the click even when the section is already on screen
    // (Sources sits right under the stepper, so scrolling alone looked like a dead click).
    el.dataset.flash = 'true';
    window.setTimeout(() => delete el.dataset.flash, 900);
  }, 120);
}

function Stepper({ state, busyIndex }: { state: StudioState | undefined; busyIndex: number }) {
  const scenarios = state?.scenarios ?? [];
  const scenariosDone =
    scenarios.some((s) => s.origin === 'generated') &&
    !scenarios.some((s) => s.review.status === 'pending');
  const done = [!!state, !!state?.pack, scenariosDone, !!state?.report, !!state?.deployed];
  // Scenarios are optional on the way to evals: evals only need a compiled pack.
  const needs = [-1, 0, 1, 1, 3];
  const current = done.findIndex((d) => !d);
  return (
    <ol className='bg-card grid grid-cols-2 gap-2 rounded-xl border p-2 md:grid-cols-5'>
      {STEPS.map((s, i) => {
        const isDone = done[i];
        const isBusy = busyIndex === i;
        const isCurrent = !isDone && i === current;
        const reachable = needs[i] === -1 || done[needs[i]];
        return (
          <li key={s.id}>
            <button
              type='button'
              disabled={!reachable}
              onClick={() => scrollTo(s.id)}
              className={cn(
                'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
                reachable && 'hover:bg-muted/60',
                isCurrent && 'bg-brand/10',
                !reachable && 'opacity-50'
              )}
            >
              <span
                className={cn(
                  'flex size-8 shrink-0 items-center justify-center rounded-full border-2 text-sm font-bold',
                  isDone && 'border-call-accept bg-call-accept text-white',
                  !isDone && (isCurrent || isBusy) && 'border-brand text-brand',
                  !isDone && !isCurrent && !isBusy && 'text-muted-foreground'
                )}
              >
                {isBusy ? (
                  <Icons.spinner className='size-4 animate-spin' />
                ) : isDone ? (
                  <Icons.check className='size-4' />
                ) : (
                  i + 1
                )}
              </span>
              <span className='min-w-0'>
                <span className='block truncate text-sm font-semibold'>{s.title}</span>
                <span className='text-muted-foreground block truncate text-xs'>{s.sub}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}

function LoadingState() {
  return (
    <div className='flex flex-col gap-4'>
      {[0, 1].map((i) => (
        <Card key={i}>
          <CardHeader>
            <Skeleton className='h-7 w-72' />
            <Skeleton className='h-4 w-96' />
          </CardHeader>
          <CardContent className='grid gap-4 lg:grid-cols-5'>
            <div className='flex flex-col gap-3 lg:col-span-2'>
              <Skeleton className='h-36 w-full' />
              <Skeleton className='h-10 w-full' />
            </div>
            <Skeleton className='h-52 w-full lg:col-span-3' />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function LockedHint({ n, title, text }: { n: number; title: string; text: string }) {
  return (
    <div className='text-muted-foreground flex items-center gap-3 rounded-xl border border-dashed p-4 text-sm'>
      <span className='flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-bold'>
        {n}
      </span>
      <span>
        <span className='text-foreground font-medium'>{title}</span> · {text}
      </span>
    </div>
  );
}

/** Pipeline nav links (#sources, #compile, #shadow, #live) map onto this page's sections. */
const HASH_TO_SECTION: Record<string, string> = {
  sources: 'studio-materials',
  compile: 'studio-compile',
  scenarios: 'studio-scenarios',
  evals: 'studio-evaluate',
  shadow: 'studio-evaluate',
  live: 'studio-deploy',
  flywheel: 'studio-flywheel'
};

function useHashScroll(ready: boolean) {
  useEffect(() => {
    if (!ready) return;
    const go = () => {
      const id = HASH_TO_SECTION[window.location.hash.slice(1)];
      if (id) scrollTo(id);
    };
    go();
    window.addEventListener('hashchange', go);
    return () => window.removeEventListener('hashchange', go);
  }, [ready]);
}

export function StudioView() {
  const { data: state, isPending, isError, error, refetch } = useStudioState();
  useHashScroll(!!state);
  const run = useCompileRun();
  const compile = useCompile();
  const evaluate = useEvaluate();
  const deploy = useDeploy();

  const compiling = compile.isPending || run.running;
  const busyIndex = compiling ? 1 : evaluate.isPending ? 3 : deploy.isPending ? 4 : -1;

  return (
    <div className='flex flex-col gap-4'>
      <Stepper state={state} busyIndex={busyIndex} />

      {isPending ? (
        <LoadingState />
      ) : isError || !state ? (
        <Card>
          <CardContent className='flex flex-col items-center gap-3 py-10 text-center'>
            <Icons.alertCircle className='text-destructive size-8' />
            <div className='font-medium'>Could not load the Deployment Studio</div>
            <div className='text-muted-foreground text-sm'>{error?.message}</div>
            <Button variant='outline' onClick={() => void refetch()}>
              <Icons.refresh className='size-4' /> Retry
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <section
            id='studio-materials'
            className='scroll-mt-20 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            <MaterialsPanel
              state={state}
              compiling={compiling}
              onCompile={() => {
                scrollTo('studio-compile');
                compile.mutate();
              }}
            />
          </section>

          <section
            id='studio-compile'
            className='scroll-mt-20 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            {state.pack || run.steps.length > 0 || compiling ? (
              <CompilePanel
                state={state}
                run={run}
                evaluating={evaluate.isPending}
                onEvaluate={() =>
                  evaluate.mutate(undefined, {
                    onSuccess: () => scrollTo('studio-evaluate')
                  })
                }
              />
            ) : (
              <LockedHint
                n={2}
                title='Compile'
                text='Compile the bank’s sources to generate the bank pack.'
              />
            )}
          </section>

          <section
            id='studio-scenarios'
            className='scroll-mt-20 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            {state.pack ? (
              <ScenariosPanel state={state} />
            ) : (
              <LockedHint
                n={3}
                title='Scenarios & bank QA'
                text='Once the pack is compiled, generate test scenarios from the sources for the bank’s test team to review.'
              />
            )}
          </section>

          <section
            id='studio-evaluate'
            className='flex scroll-mt-20 flex-col gap-4 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            {state.pack && state.report ? (
              <EvalPanel
                report={state.report}
                deployed={state.deployed}
                deploying={deploy.isPending}
                onDeploy={() =>
                  deploy.mutate(undefined, {
                    onSuccess: () => scrollTo('studio-deploy')
                  })
                }
              />
            ) : evaluate.isPending ? (
              <Card>
                <CardContent className='flex items-center gap-3 py-8'>
                  <Icons.spinner className='size-5 animate-spin text-brand' />
                  <span className='text-sm'>
                    Running the eval suite and replaying calls and bank test scenarios in shadow
                    mode…
                  </span>
                </CardContent>
              </Card>
            ) : (
              <LockedHint
                n={4}
                title='Evaluate'
                text='Run evals and shadow mode once the bank pack is compiled.'
              />
            )}
            {state.pack && state.report && (
              <CatalogEvalCard
                report={state.report}
                total={state.pack.studio.catalogStats?.total}
              />
            )}
          </section>

          <section
            id='studio-deploy'
            className='flex scroll-mt-20 flex-col gap-4 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            {state.deployed && state.pack ? (
              <>
                <DeployBanner callLink={state.callLink} />
                <RolloutPanel state={state} />
                {state.receipt && (
                  <ReceiptPanel receipt={state.receipt} bankName={state.pack.config.name} />
                )}
              </>
            ) : (
              <LockedHint
                n={5}
                title='Deploy & roll out'
                text='Deploy once the evaluation report is in, then the bank test team signs off each intent for live.'
              />
            )}
          </section>

          <section
            id='studio-flywheel'
            className='scroll-mt-20 rounded-xl transition-shadow duration-500 data-flash:ring-2 data-flash:ring-brand/50'
          >
            <FlywheelPanel />
          </section>
        </>
      )}
    </div>
  );
}

export function ResetDemoButton() {
  const reset = useResetStudio();
  const [open, setOpen] = useState(false);
  return (
    <AlertDialog open={open} onOpenChange={setOpen}>
      <AlertDialogTrigger render={<Button variant='ghost' size='sm' disabled={reset.isPending} />}>
        {reset.isPending ? (
          <Icons.spinner className='size-4 animate-spin' />
        ) : (
          <Icons.undo className='size-4' />
        )}
        Reset demo
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reset the Deployment Studio?</AlertDialogTitle>
          <AlertDialogDescription>
            Undeploys the Studio bank, clears the compiled pack and evaluation report, and restores
            the Yapı Kredi demo sources. Use this between rehearsals.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction
            variant='destructive'
            onClick={() => {
              setOpen(false);
              reset.mutate(undefined, {
                onSuccess: () => scrollTo('studio-materials')
              });
            }}
          >
            Reset
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
