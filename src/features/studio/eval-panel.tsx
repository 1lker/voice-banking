'use client';

import { useStudioState } from './use-studio';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { cn } from '@/lib/utils';
import type { EvalReport, IntentReport } from '@/platform/studio/types';
import { VoiceGateButton } from './voice-gate-button';
import { DecisionBadge, pct, ratio, SectionTitle, Stat, ToneBadge, tone } from './studio-ui';

function VoiceCell({ v }: { v: IntentReport['voice'] }) {
  if (!v || (!v.roundtrip && !v.v2v))
    return <span className='text-muted-foreground'>not sampled</span>;
  return (
    <span className={cn('font-medium tabular-nums', v.ok ? tone.success.text : tone.danger.text)}>
      {v.roundtrip && `RT ${v.roundtrip.passed}/${v.roundtrip.total}`}
      {v.roundtrip && v.v2v && ' · '}
      {v.v2v && `V2V ${v.v2v.passed}/${v.v2v.total}`}
      {v.robustness && (
        <span className={cn('block font-normal', tone.warning.text)}>
          noisy {v.robustness.passed}/{v.robustness.total}
        </span>
      )}
    </span>
  );
}

function agreementTone(v: number) {
  const r = ratio(v);
  if (r >= 0.9) return tone.success.text;
  if (r >= 0.7) return tone.warning.text;
  return tone.danger.text;
}

export function EvalPanel({
  report,
  deployed,
  onDeploy,
  deploying
}: {
  report: EvalReport;
  deployed: boolean;
  onDeploy: () => void;
  deploying: boolean;
}) {
  const cases = report.shadowCases ?? [];
  const agreed = cases.filter((c) => c.agree).length;
  const overall = cases.length ? agreed / cases.length : 0;
  const deviations = cases.filter((c) => !c.agree && c.humanDeviation).length;
  const conflicts = cases.filter(
    (c) => !c.agree && c.humanDeviation && c.source === 'bank_scenario'
  ).length;
  const scenarios = cases.filter((c) => c.source === 'bank_scenario').length;
  const policyOverall = cases.length ? (agreed + deviations) / cases.length : 0;
  const ready = report.intents.filter((i) => i.recommendation === 'live').length;
  const suiteOk = report.suite.passed === report.suite.total;
  const studio = useStudioState().data;
  const shortName = studio?.pack?.config.name ?? studio?.materials.bankName.split(' ')[0] ?? 'bank';

  return (
    <Card>
      <CardHeader>
        <SectionTitle
          n={4}
          title='Evaluate: eval suite + scenario replay'
          description={
            <>
              Platform scenarios run against the new pack, then the agent replays the bank’s test
              scenarios{cases.length > scenarios ? ' and past calls' : ''} next to the expected
              outcome. Shadow mode on live traffic runs inside the bank after deploy. Ran in{' '}
              {report.ms} ms.
            </>
          }
          action={
            <>
              <VoiceGateButton />
              <Button onClick={onDeploy} disabled={deploying}>
                {deploying ? (
                  <Icons.spinner className='size-4 animate-spin' />
                ) : (
                  <Icons.rocket className='size-4' />
                )}
                {deploying ? 'Deploying…' : `${deployed ? 'Redeploy' : 'Deploy'} ${shortName}`}
              </Button>
            </>
          }
        />
      </CardHeader>
      <CardContent className='flex flex-col gap-6'>
        <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
          <Stat
            label='Eval suite'
            value={`${report.suite.passed}/${report.suite.total}`}
            sub='scenarios passed'
            t={suiteOk ? 'success' : 'danger'}
          />
          <Stat
            label='Replay agreement'
            value={pct(overall)}
            sub={`${pct(policyOverall)} once documented deviations from procedure are excluded`}
            t={ratio(overall) >= 0.9 ? 'success' : 'warning'}
          />
          <Stat
            label='Cases replayed'
            value={cases.length}
            sub={`${cases.length > scenarios ? `${cases.length - scenarios} past calls · ` : ''}${scenarios} bank test scenarios`}
          />
          <Stat
            label='Ready for live'
            value={`${ready}/${report.intents.length}`}
            sub='intents recommended for live'
            t='brand'
          />
        </div>

        <div className='overflow-x-auto rounded-lg border'>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Intent</TableHead>
                <TableHead className='text-center'>Suite</TableHead>
                <TableHead className='text-right'>Intent accuracy</TableHead>
                <TableHead className='text-right'>Agreement</TableHead>
                <TableHead className='text-right'>Policy agreement</TableHead>
                <TableHead className='text-center'>Voice</TableHead>
                <TableHead>Recommendation</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.intents.map((it) => {
                const ok = it.suite.passed === it.suite.total;
                return (
                  <TableRow key={it.key}>
                    <TableCell className='align-top'>
                      <div className='font-medium'>{it.label.en}</div>
                      <div className='text-muted-foreground text-xs'>
                        {it.shadow.calls} replayed case{it.shadow.calls === 1 ? '' : 's'}
                      </div>
                    </TableCell>
                    <TableCell className='text-center align-top'>
                      <span
                        className={cn(
                          'font-semibold tabular-nums',
                          ok ? tone.success.text : tone.danger.text
                        )}
                        title={it.suite.failures
                          .map((f) => `${f.id}${f.error ? `: ${f.error}` : ''}`)
                          .join('\n')}
                      >
                        {it.suite.passed}/{it.suite.total}
                      </span>
                    </TableCell>
                    <TableCell className='text-right align-top tabular-nums'>
                      {it.shadow.calls ? pct(it.shadow.intentAccuracy) : '–'}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right align-top font-medium tabular-nums',
                        it.shadow.calls && agreementTone(it.shadow.agreement)
                      )}
                    >
                      {it.shadow.calls ? pct(it.shadow.agreement) : '–'}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right align-top font-medium tabular-nums',
                        it.shadow.calls && agreementTone(it.shadow.policyAgreement)
                      )}
                    >
                      {it.shadow.calls ? pct(it.shadow.policyAgreement) : '–'}
                    </TableCell>
                    <TableCell className='text-center align-top text-xs'>
                      <VoiceCell v={it.voice} />
                    </TableCell>
                    <TableCell className='max-w-xs align-top whitespace-normal'>
                      <ToneBadge t={it.recommendation === 'live' ? 'success' : 'warning'}>
                        {it.recommendation === 'live' ? 'Go live' : 'Keep in shadow'}
                      </ToneBadge>
                      <div className='text-muted-foreground mt-1 text-xs'>{it.reason}</div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </div>

        <div>
          <div className='mb-2 flex flex-wrap items-baseline justify-between gap-2'>
            <div className='text-sm font-semibold'>Scenario replay</div>
            <div className='text-muted-foreground text-xs'>
              {agreed} agree · {cases.length - agreed} disagree
              {deviations - conflicts > 0 && (
                <> · {deviations - conflicts} where the human deviated from procedure</>
              )}
              {conflicts > 0 && (
                <>
                  {' '}
                  · {conflicts} spec conflict{conflicts === 1 ? '' : 's'} sent to bank QA
                </>
              )}
            </div>
          </div>
          <div className='max-h-[460px] overflow-y-auto rounded-lg border'>
            <Table>
              <TableHeader className='bg-background sticky top-0 z-10'>
                <TableRow>
                  <TableHead className='w-8' />
                  <TableHead>Case</TableHead>
                  <TableHead>Customer said</TableHead>
                  <TableHead>Expected</TableHead>
                  <TableHead>Agent</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {cases.map((c) => (
                  <TableRow
                    key={c.callId}
                    className={cn(
                      !c.agree && (c.humanDeviation ? 'bg-[#f59e0b]/5' : 'bg-destructive/5')
                    )}
                  >
                    <TableCell className='align-top'>
                      {c.agree ? (
                        <Icons.circleCheck className={cn('size-4', tone.success.text)} />
                      ) : c.humanDeviation ? (
                        <Icons.warning className={cn('size-4', tone.warning.text)} />
                      ) : (
                        <Icons.circleX className='text-destructive size-4' />
                      )}
                    </TableCell>
                    <TableCell className='align-top'>
                      <div className='font-mono text-xs'>{c.callId}</div>
                      <div className='mt-1 flex items-center gap-1'>
                        {c.source === 'bank_scenario' ? (
                          <ToneBadge t='brand'>Bank scenario</ToneBadge>
                        ) : (
                          <Badge variant='outline'>Call</Badge>
                        )}
                        <span className='text-muted-foreground text-xs uppercase'>
                          {c.language}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className='max-w-md align-top whitespace-normal'>
                      <div className='line-clamp-2 text-sm' title={c.customerUtterance}>
                        “{c.customerUtterance}”
                      </div>
                      {!c.agree && c.humanDeviation && (
                        <div className='mt-1.5'>
                          <ToneBadge t='warning'>
                            {c.source === 'bank_scenario'
                              ? 'Spec conflict → bank QA'
                              : 'Human deviated from procedure'}
                          </ToneBadge>
                        </div>
                      )}
                      {!c.agree && c.explanation && (
                        <div className='text-muted-foreground mt-1 text-xs'>{c.explanation}</div>
                      )}
                    </TableCell>
                    <TableCell className='align-top'>
                      <div className='flex flex-col items-start gap-1'>
                        <DecisionBadge d={c.humanDecision} />
                        <span className='text-muted-foreground font-mono text-xs'>
                          {c.humanIntent}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className='align-top'>
                      <div className='flex flex-col items-start gap-1'>
                        <DecisionBadge d={c.agentDecision} />
                        <span
                          className={cn(
                            'font-mono text-xs',
                            c.agentIntent === c.humanIntent
                              ? 'text-muted-foreground'
                              : tone.danger.text
                          )}
                        >
                          {c.agentIntent}
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {cases.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={5} className='text-muted-foreground text-center text-sm'>
                      No shadow cases in this report.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
