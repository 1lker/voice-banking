'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks, type BankSummary } from '@/features/platform/use-platform';
import { useEffect, useState } from 'react';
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
  return (
    <pre
      className={cn(
        'bg-muted max-h-[480px] overflow-auto rounded-md p-3 text-[11px] leading-relaxed',
        className
      )}
    >
      {children}
    </pre>
  );
}

const STEPS = [
  {
    t: 'Copy a bank pack',
    d: 'Start from the closest existing YAML (country, rails, products).',
    who: 'FDE · minutes'
  },
  {
    t: 'Set persona, limits, fees, escalation',
    d: 'From the bank’s SOPs and fee schedule. Validated by schema at startup.',
    who: 'FDE + bank ops · hours'
  },
  {
    t: 'Implement the core adapter',
    d: '~15 methods mapping the bank core to the canonical model. The only bank-specific code.',
    who: 'FDE · days'
  },
  {
    t: 'Run the eval suite against the bank',
    d: 'Same scenarios, every bank: policy, actions, conversation. Must pass to ship.',
    who: 'CI · minutes'
  },
  {
    t: 'Shadow mode, then go live',
    d: 'Agent listens next to humans, scored on resolution and policy breaches; then takes traffic.',
    who: 'Bank + FDE'
  }
];

export function BanksView() {
  const { data, active, switchBank } = useBanks();
  const [detail, setDetail] = useState<Detail | null>(null);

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
            onSwitch={async () => {
              const t0 = performance.now();
              await switchBank(b.id);
              toast.success(`Now serving ${b.name}`, {
                description: `New config + ${b.adapter} adapter in ${Math.round(performance.now() - t0)} ms. Same build, zero code changes.`
              });
            }}
          />
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Onboarding a new bank: what actually changes</CardTitle>
          <CardDescription>
            The deployment gap is mostly integration and configuration. We make both explicit, small
            and testable.
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-3 md:grid-cols-5'>
          {STEPS.map((s, i) => (
            <div key={s.t} className='rounded-lg border p-3'>
              <div className='flex size-6 items-center justify-center rounded-full bg-[#2EC4B6] text-xs font-bold text-white'>
                {i + 1}
              </div>
              <div className='mt-2 text-sm font-medium'>{s.t}</div>
              <div className='text-muted-foreground mt-1 text-xs'>{s.d}</div>
              <div className='mt-2 text-[11px] font-medium text-[#2EC4B6]'>{s.who}</div>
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
  const rows: [string, string][] = [
    ['Core adapter', bank.adapter],
    ['Currency', bank.currency],
    ['Languages', bank.languages.join(', ')],
    ['Persona', `${bank.persona.name} (${bank.voice.voice})`],
    ['Voice model', `${bank.voice.provider} / ${bank.voice.model}`],
    ['Actions on', `${bank.actions.length} of 6`]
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
              : 'US community bank · ACH / Wire / Zelle · Reg E'}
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
