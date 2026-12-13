'use client';

import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table';
import { Icons } from '@/components/icons';
import type { BankPack, EvalReport } from '@/platform/studio/types';
import { pct, SectionTitle, Stat, ToneBadge } from './studio-ui';

const CAP_LABEL: Record<string, string> = {
  card_freeze: 'Card action',
  dispute_charge: 'Dispute',
  balance_spending: 'Balance read',
  transfer_status: 'Transfer read',
  fee_explain: 'Fee rule',
  human_handoff: 'Guardrail',
  faq: 'Answer',
  handoff: 'Specialist'
};

const fmt = (n: number) => n.toLocaleString('en-US');

function CapBadge({ cap, children }: { cap: string; children: React.ReactNode }) {
  return cap === 'faq' || cap === 'handoff' ? (
    <Badge variant='outline'>{children}</Badge>
  ) : (
    <ToneBadge t='brand'>{children}</ToneBadge>
  );
}

/** Compile tab: how the platform taxonomy was specialised for this bank. */
export function CatalogTab({ pack }: { pack: BankPack }) {
  const stats = pack.studio.catalogStats;
  const compiled = pack.studio.catalog?.domains ?? [];
  if (!stats) return <p className='text-muted-foreground text-sm'>No catalog compiled.</p>;
  const caps = Object.entries(stats.byCapability).sort((a, b) => b[1] - a[1]);

  return (
    <div className='flex flex-col gap-5'>
      <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        <Stat label='Intents' value={fmt(stats.total)} sub={`${stats.domains.length} domains`} />
        <Stat
          label='Compiled from this bank'
          value={stats.compiled}
          sub='Examples from calls, rules and answers from procedures'
          t='brand'
        />
        <Stat label='Platform taxonomy' value={fmt(stats.seed)} sub='Shared across banks' />
        <Stat label='Capabilities' value={caps.length} sub='1,000 intents are not 1,000 tools' />
      </div>

      <div className='flex flex-wrap gap-2'>
        {caps.map(([c, n]) => (
          <CapBadge key={c} cap={c}>
            {CAP_LABEL[c] ?? c}: {fmt(n)}
          </CapBadge>
        ))}
      </div>

      <div className='overflow-x-auto rounded-lg border'>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Compiled intent</TableHead>
              <TableHead>Handled by</TableHead>
              <TableHead>Evidence</TableHead>
              <TableHead className='text-right'>Evals</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {compiled.flatMap((d) =>
              d.intents.map((it) => (
                <TableRow key={it.id}>
                  <TableCell className='align-top'>
                    <div className='font-medium'>{it.label.en}</div>
                    <div className='text-muted-foreground font-mono text-xs'>{it.id}</div>
                  </TableCell>
                  <TableCell className='align-top'>
                    <CapBadge cap={it.capability}>
                      {CAP_LABEL[it.capability] ?? it.capability}
                    </CapBadge>
                  </TableCell>
                  <TableCell className='text-muted-foreground max-w-md align-top text-xs whitespace-normal'>
                    {it.answer?.tr ? (
                      <span className='italic'>“{it.answer.tr}”</span>
                    ) : it.sourceCalls?.length ? (
                      `${it.sourceCalls.length} call(s): ${it.sourceCalls.join(', ')}`
                    ) : it.policyRefs.length ? (
                      it.policyRefs.join(', ')
                    ) : (
                      `${it.examples.length} phrasings`
                    )}
                  </TableCell>
                  <TableCell className='text-right align-top tabular-nums'>
                    {it.evals?.length ?? 0}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}

/** Evaluate section: routing over the full catalog. */
export function CatalogEvalCard({ report, total }: { report: EvalReport; total?: number }) {
  const c = report.catalog;
  if (!c) return null;
  const ok = c.compiledEvals.total ? c.compiledEvals.passed / c.compiledEvals.total : 0;
  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={3}
          title='Routing at catalog scale'
          description={
            <>
              Every caller utterance is routed over the bank’s whole catalog before the model acts.
              Measured on held-out phrasings, plus every compiled intent’s own eval cases.
            </>
          }
          action={
            <Link
              href='/dashboard/catalog'
              className={buttonVariants({ variant: 'outline', size: 'sm' })}
            >
              <Icons.search className='size-4' /> Browse catalog
            </Link>
          }
        />
      </CardHeader>
      <CardContent className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        <Stat label='Intents routed over' value={fmt(total ?? c.intents)} />
        <Stat
          label='Top-1 routing'
          value={pct(c.top1)}
          sub={`Top-3 ${pct(c.top3)}`}
          t={c.top1 >= 0.9 ? 'success' : 'warning'}
        />
        <Stat
          label='Compiled intent evals'
          value={`${c.compiledEvals.passed}/${c.compiledEvals.total}`}
          sub={
            c.compiledEvals.failures[0]
              ? `e.g. “${c.compiledEvals.failures[0].say}” → ${c.compiledEvals.failures[0].got}`
              : 'All route to the right intent'
          }
          t={ok >= 0.95 ? 'success' : 'warning'}
        />
        <Stat
          label='Router latency'
          value={`${c.avgQueryMs.toFixed(1)} ms`}
          sub='per utterance, in-process'
        />
      </CardContent>
    </Card>
  );
}
