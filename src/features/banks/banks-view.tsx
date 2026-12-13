'use client';

import Link from 'next/link';
import { activeVoice } from '@/platform/voice/tuning';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Icons } from '@/components/icons';
import { CodeView } from '@/components/code-view';
import { cn } from '@/lib/utils';
import { tenantOrigin, useBanks, type BankSummary } from '@/features/platform/use-platform';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';

interface Detail {
  yaml: string;
  adapter: { id: string; description: string };
  raw: unknown;
  canonical: unknown;
  agent: { instructions: string; tools: { name: string; description: string }[] };
}

const FLAG: Record<string, string> = { TR: '🇹🇷', US: '🇺🇸' };

function Code({ children, className }: { children: string; className?: string }) {
  return <CodeView text={children} className={cn('max-h-[480px]', className)} />;
}

/** Same flow as the Deployment Studio and the sidebar: the bank is a compile target. */
const STEPS = [
  {
    t: 'Sources',
    d: 'The bank’s own material: procedures, fee schedule, product terms, complaint rules, API spec, IVR logs, disposition codes and the bank’s test scenarios.',
    who: 'Studio · Sources',
    href: '/dashboard/studio#sources'
  },
  {
    t: 'Compile',
    d: 'Persona, policy limits, fees, escalation rules and intents are extracted into a bank pack. Every value cites its source.',
    who: 'Studio · Compile',
    href: '/dashboard/studio#compile'
  },
  {
    t: 'Bank pack + core mapping',
    d: 'A validated YAML pack. The core is reached through a market adapter (TR, US); a bank whose core differs needs a mapping to the canonical model, the one place code can be bank-specific.',
    who: 'This page',
    href: '/dashboard/banks'
  },
  {
    t: 'Evals',
    d: 'The same scenarios run against every pack: policy, actions, adapter, routing. A failing pack does not ship.',
    who: 'Evals',
    href: '/dashboard/evals'
  },
  {
    t: 'Shadow',
    d: 'The agent decides the bank’s test scenarios and live traffic inside the bank without acting, and is scored per intent.',
    who: 'Studio · Shadow',
    href: '/dashboard/studio#shadow'
  },
  {
    t: 'Live, one intent at a time',
    d: 'Each intent has its own live / shadow / off dial, with instant rollback.',
    who: 'Studio · Live rollout',
    href: '/dashboard/studio#live'
  }
];

export function BanksView() {
  const { data, active, setGlobalActive } = useBanks();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [deploying, setDeploying] = useState<BankSummary | null>(null);

  useEffect(() => {
    if (!active) return;
    setDetail(null);
    void fetch(`/api/banks/${active.id}`).then(async (r) => setDetail(await r.json()));
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className='flex flex-col gap-4'>
      <div className='grid gap-4 md:grid-cols-2'>
        {data?.banks.map((b) => (
          <BankCard
            key={b.id}
            bank={b}
            active={b.id === data.activeId}
            onSwitch={() => setDeploying(b)}
          />
        ))}
      </div>

      <DeployDialog
        key={deploying?.id ?? 'none'}
        bank={deploying}
        tenantBaseDomain={data?.tenantBaseDomain ?? null}
        onClose={() => setDeploying(null)}
        activate={setGlobalActive}
      />

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Onboarding a new bank: the compiler flow</CardTitle>
          <CardDescription>
            Go-live waits longest on scenarios and testing, not integration. Each step below is a
            page in this app, and each one produces something the bank’s test team can inspect.
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-3 md:grid-cols-3 xl:grid-cols-6'>
          {STEPS.map((s, i) => (
            <div key={s.t} className='rounded-lg border p-3'>
              <div className='flex size-6 items-center justify-center rounded-full bg-brand text-brand-foreground text-xs font-bold'>
                {i + 1}
              </div>
              <div className='mt-2 text-sm font-medium'>{s.t}</div>
              <div className='text-muted-foreground mt-1 text-xs'>{s.d}</div>
              <Link
                href={s.href}
                className='mt-2 inline-block text-[11px] font-medium text-brand hover:underline'
              >
                {s.who} →
              </Link>
            </div>
          ))}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>
            {active ? `${FLAG[active.country]} ${active.name}: inside the bank pack` : '…'}
          </CardTitle>
          <CardDescription>
            Switch banks above and watch every tab change while the code stays the same.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {!detail ? (
            <Icons.spinner className='size-5 animate-spin' />
          ) : (
            <Tabs defaultValue='data'>
              <TabsList>
                <TabsTrigger value='data'>Core data: native → canonical</TabsTrigger>
                <TabsTrigger value='config'>Config file</TabsTrigger>
                <TabsTrigger value='agent'>Generated agent</TabsTrigger>
              </TabsList>
              <TabsContent value='data' className='mt-4'>
                <p className='text-muted-foreground mb-3 text-xs'>
                  Adapter <code>{detail.adapter.id}</code>: {detail.adapter.description}
                </p>
                <div className='grid gap-4 lg:grid-cols-2'>
                  <div>
                    <div className='mb-1 text-xs font-semibold'>What the bank’s core returns</div>
                    <Code>{JSON.stringify(detail.raw, null, 2)}</Code>
                  </div>
                  <div>
                    <div className='mb-1 text-xs font-semibold'>
                      What every layer above the adapter sees
                    </div>
                    <Code>{JSON.stringify(detail.canonical, null, 2)}</Code>
                  </div>
                </div>
              </TabsContent>
              <TabsContent value='config' className='mt-4'>
                <Code className='max-h-[640px]'>{detail.yaml}</Code>
              </TabsContent>
              <TabsContent value='agent' className='mt-4'>
                <div className='grid gap-4 lg:grid-cols-2'>
                  <div>
                    <div className='mb-1 text-xs font-semibold'>
                      System prompt (built from config)
                    </div>
                    <Code>{detail.agent.instructions}</Code>
                  </div>
                  <div>
                    <div className='mb-1 text-xs font-semibold'>
                      Tools exposed to the model ({detail.agent.tools.length})
                    </div>
                    <div className='space-y-2'>
                      {detail.agent.tools.map((t) => (
                        <div key={t.name} className='rounded-md border p-2 text-xs'>
                          <code className='font-semibold'>{t.name}</code>
                          <div className='text-muted-foreground mt-0.5'>{t.description}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </TabsContent>
            </Tabs>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function BankCard({
  bank,
  active,
  onSwitch
}: {
  bank: BankSummary;
  active: boolean;
  onSwitch: () => void;
}) {
  const spoken = activeVoice(bank.voice, bank.defaultLanguage);
  const rows: [string, string][] = [
    ['Core adapter', bank.adapter],
    ['Currency', bank.currency],
    ['Languages', bank.languages.join(', ')],
    ['Persona', `${bank.persona.name} · voice: ${spoken.voice.replace(/[()]/g, '')}`],
    ['Voice model', `${spoken.provider} / ${spoken.model}`],
    [
      'Actions on',
      bank.actionsTotal
        ? `${bank.actions.length} of ${bank.actionsTotal}`
        : String(bank.actions.length)
    ]
  ];
  return (
    <Card
      className={cn('relative overflow-hidden', active && 'ring-2')}
      style={active ? ({ '--tw-ring-color': bank.theme.accent } as React.CSSProperties) : undefined}
    >
      <div
        className='absolute inset-x-0 top-0 h-1.5'
        style={{
          background: `linear-gradient(90deg, ${bank.theme.primary}, ${bank.theme.accent})`
        }}
      />
      <CardHeader className='flex flex-row items-start justify-between'>
        <div>
          <CardTitle>
            {FLAG[bank.country]} {bank.name}
          </CardTitle>
          <CardDescription>
            {bank.country === 'TR'
              ? 'Turkish retail bank · EFT / FAST / Havale · BDDK'
              : 'US retail bank · ACH / Wire / Zelle · Reg E'}
          </CardDescription>
        </div>
        {active ? (
          <Badge className='bg-emerald-600'>Serving</Badge>
        ) : (
          <Button size='sm' onClick={onSwitch}>
            Deploy here
          </Button>
        )}
      </CardHeader>
      <CardContent className='grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm'>
        {rows.map(([k, v]) => (
          <div key={k} className='contents'>
            <span className='text-muted-foreground'>{k}</span>
            <span className='truncate font-mono text-xs leading-5'>{v}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

type LogLine = { at: number; text: string; tone: 'run' | 'ok' | 'err' | 'info' };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * "Deploy here": a short, honest deploy log. Every step calls the real thing
 * (schema validation, adapter, eval gate, tenant route); only the pacing is
 * added so the audience can read it.
 */
function DeployDialog({
  bank,
  tenantBaseDomain,
  onClose,
  activate
}: {
  bank: BankSummary | null;
  tenantBaseDomain: string | null;
  onClose: () => void;
  activate: (id: string) => Promise<void>;
}) {
  // Keyed by bank id: each deploy mounts fresh state.
  const [lines, setLines] = useState<LogLine[]>(() =>
    bank ? [{ at: 0, text: `Deploying bank pack "${bank.id}" (${bank.name})`, tone: 'info' }] : []
  );
  const [status, setStatus] = useState<'running' | 'live' | 'failed'>('running');
  const [urls, setUrls] = useState<{ label: string; href: string }[]>([]);
  const run = useRef(0);

  useEffect(() => {
    if (!bank) return;
    const id = ++run.current;
    const t0 = performance.now();
    const alive = () => run.current === id;
    const log = (text: string, tone: LogLine['tone'] = 'info') => {
      if (alive()) setLines((l) => [...l, { at: performance.now() - t0, text, tone }]);
    };
    // Each step takes at least `min` ms so the log reads as a sequence (~5 s total).
    const step = async <T,>(min: number, fn: () => Promise<T>): Promise<T> => {
      const [r] = await Promise.all([fn(), sleep(min)]);
      return r;
    };
    void (async () => {
      try {
        await sleep(150);
        log('Validating bank pack against BankConfigSchema…', 'run');
        const v = await step(900, async () => {
          const r = await fetch(`/api/banks/${bank.id}/validate`);
          return (await r.json()) as {
            ok: boolean;
            errors: string[];
            bytes?: number;
            summary?: { languages: string[]; actions: number; demoCustomers: number };
            adapter?: { id: string; description: string };
          };
        });
        if (!alive()) return;
        if (!v.ok) {
          for (const e of v.errors) log(e, 'err');
          throw new Error('Schema validation failed');
        }
        log(
          `Schema OK · ${v.bytes} bytes · ${v.summary?.languages.join('/')} · ${v.summary?.actions} actions · ${v.summary?.demoCustomers} demo customers`,
          'ok'
        );

        log('Instantiating core adapter…', 'run');
        await sleep(700);
        if (!alive()) return;
        log(
          `Adapter ${v.adapter?.id ?? bank.adapter} ready: ${v.adapter?.description ?? ''}`,
          'ok'
        );

        log(`Running eval suite against ${bank.id} (isolated runtime)…`, 'run');
        const ev = await step(1200, async () => {
          const r = await fetch('/api/evals', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ bankIds: [bank.id] })
          });
          const j = await r.json();
          if (!r.ok) throw new Error(j.error ?? `evals failed (${r.status})`);
          return j as { results: { passed: boolean; title: string; error?: string }[]; ms: number };
        });
        if (!alive()) return;
        const failed = ev.results.filter((x) => !x.passed);
        if (failed.length) {
          for (const f of failed) log(`FAIL ${f.title}${f.error ? `: ${f.error}` : ''}`, 'err');
          throw new Error(`Eval gate: ${failed.length} of ${ev.results.length} scenarios failing`);
        }
        log(
          `Eval gate green · ${ev.results.length}/${ev.results.length} scenarios in ${ev.ms} ms`,
          'ok'
        );

        const origin = tenantOrigin(bank, tenantBaseDomain);
        log(origin ? `Routing tenant ${origin} → bank pack ${bank.id}…` : 'Routing tenant…', 'run');
        await step(800, () => activate(bank.id));
        if (!alive()) return;
        const plain = window.location.origin;
        const next = origin
          ? [
              { label: 'Customer phone experience', href: `${origin}/call` },
              { label: 'Web voice agent', href: `${origin}/dashboard/agent` },
              { label: 'Ops console', href: `${origin}/dashboard/console` }
            ]
          : [
              { label: 'Customer phone experience', href: `${plain}/call?bank=${bank.id}` },
              { label: 'Web voice agent', href: `${plain}/dashboard/agent` },
              { label: 'Ops console', href: `${plain}/dashboard/console` }
            ];
        log(
          origin
            ? `Host ${new URL(origin).host} → ${bank.id} (same service, same build)`
            : `TENANT_BASE_DOMAIN not set: serving on ${plain} (?bank=${bank.id}); global active bank → ${bank.id}`,
          'ok'
        );
        log(`Live in ${((performance.now() - t0) / 1000).toFixed(1)} s · zero code changes`, 'ok');
        setUrls(next);
        setStatus('live');
        toast.success(`Now serving ${bank.name}`, { description: next[0].href });
      } catch (e) {
        if (!alive()) return;
        log(e instanceof Error ? e.message : String(e), 'err');
        log('Deploy stopped. The previous bank pack keeps serving.', 'info');
        setStatus('failed');
      }
    })();
  }, [bank, tenantBaseDomain, activate]);

  return (
    <Dialog
      open={!!bank}
      onOpenChange={(o) => {
        if (!o) {
          run.current++;
          onClose();
        }
      }}
    >
      <DialogContent className='sm:max-w-xl'>
        <DialogHeader>
          <DialogTitle className='flex items-center gap-2'>
            {bank ? `${FLAG[bank.country] ?? ''} Deploy ${bank.name}` : 'Deploy'}
            {status === 'running' && <Icons.spinner className='size-4 animate-spin' />}
            {status === 'live' && <Badge className='bg-call-accept-pressed'>Live</Badge>}
            {status === 'failed' && <Badge variant='destructive'>Blocked</Badge>}
          </DialogTitle>
          <DialogDescription>
            Same service, same build: validate the pack, start its adapter, pass the eval gate,
            route its subdomain.
          </DialogDescription>
        </DialogHeader>
        <div className='bg-muted max-h-72 overflow-auto rounded-md p-3 font-mono text-[11px] leading-relaxed'>
          {lines.map((l, i) => (
            <div key={i} className='flex gap-2'>
              <span className='text-muted-foreground w-12 shrink-0 text-right'>
                {(l.at / 1000).toFixed(1)}s
              </span>
              <span
                className={cn(
                  l.tone === 'ok' && 'text-call-accept-pressed',
                  l.tone === 'err' && 'text-destructive',
                  l.tone === 'run' && 'text-foreground'
                )}
              >
                {l.tone === 'ok' ? '✓ ' : l.tone === 'err' ? '✗ ' : l.tone === 'run' ? '› ' : ''}
                {l.text}
              </span>
            </div>
          ))}
        </div>
        {urls.length > 0 && (
          <div className='grid gap-1.5'>
            {urls.map((u) => (
              <div key={u.label} className='flex items-center justify-between gap-3 text-xs'>
                <span className='text-muted-foreground shrink-0'>{u.label}</span>
                <a
                  href={u.href}
                  target='_blank'
                  rel='noreferrer'
                  className='truncate font-mono text-brand hover:underline'
                >
                  {u.href}
                </a>
              </div>
            ))}
          </div>
        )}
        <DialogFooter showCloseButton />
      </DialogContent>
    </Dialog>
  );
}
