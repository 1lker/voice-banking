'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

interface Row {
  key: string;
  tool: string;
  description: string;
  enabled: boolean;
}
interface EvalR {
  bankId: string;
  area: string;
  passed: boolean;
}

const AREA_FOR: Record<string, string[]> = {
  card_freeze: ['cards', 'guardrails'],
  dispute_charge: ['disputes', 'guardrails'],
  balance_spending: ['reads'],
  transfer_status: ['reads'],
  fee_explain: ['fees'],
  human_handoff: ['guardrails']
};
const LABEL: Record<string, string> = {
  card_freeze: 'Lost / stolen card, freeze',
  dispute_charge: 'Unrecognised charge, dispute',
  balance_spending: 'Balance & spending',
  transfer_status: 'EFT / ACH transfer status',
  fee_explain: 'Fee explanation & waiver',
  human_handoff: 'Human handoff'
};

type Shadow = Record<string, number | undefined>;

export function LiveRollout() {
  const { active } = useBanks();
  const [rows, setRows] = useState<Row[]>([]);
  const [evals, setEvals] = useState<EvalR[] | null>(null);
  const [shadow, setShadow] = useState<Shadow>({});

  const load = useCallback(async () => {
    if (!active) return;
    setRows((await (await fetch(`/api/banks/${active.id}/actions`)).json()).actions);
    // Shadow-mode agreement comes from the Deployment Studio when it has data for this bank.
    const s = await fetch(`/api/studio/status?bankId=${active.id}`)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    setShadow(s?.shadow ?? {});
  }, [active]);
  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    void fetch('/api/evals', { method: 'POST' }).then(async (r) =>
      setEvals((await r.json()).results)
    );
  }, [active?.id]);

  const gate = (key: string) => {
    if (!evals || !active) return null;
    const rel = evals.filter((e) => e.bankId === active.id && AREA_FOR[key]?.includes(e.area));
    return { passed: rel.filter((r) => r.passed).length, total: rel.length };
  };

  const toggle = async (r: Row, enabled: boolean) => {
    await fetch(`/api/banks/${active!.id}/actions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: r.key, enabled })
    });
    toast.success(
      `${LABEL[r.key] ?? r.key} ${enabled ? 'is live' : 'rolled back'} for ${active!.name}`,
      {
        description: enabled
          ? 'The agent gets this tool on the next call.'
          : 'The tool is removed from the agent on the next call; callers with this intent go to a human.'
      }
    );
    void load();
  };

  return (
    <div className='flex flex-col gap-4'>
      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Go live one intent at a time</CardTitle>
          <CardDescription className='max-w-3xl'>
            Banks don’t switch the whole call center on at once. Each intent goes live only when its
            evals pass and shadow-mode agreement with human agents is high enough; it can be rolled
            back instantly. Turning an intent off removes the tool from the agent, so those calls
            route to people.
          </CardDescription>
        </CardHeader>
      </Card>
      <Card>
        <CardContent className='pt-6'>
          <table className='w-full text-sm'>
            <thead>
              <tr className='text-muted-foreground border-b text-left text-xs'>
                <th className='py-2'>Intent</th>
                <th>Tool</th>
                <th className='text-center'>Eval gate</th>
                <th className='text-center'>Shadow agreement</th>
                <th className='text-center'>Live</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const g = gate(r.key);
                const ok = g ? g.passed === g.total : false;
                const sh = shadow[r.key];
                return (
                  <tr key={r.key} className='border-b last:border-0'>
                    <td className='py-3'>
                      <div className='font-medium'>{LABEL[r.key] ?? r.key}</div>
                      <div className='text-muted-foreground max-w-md text-xs'>{r.description}</div>
                    </td>
                    <td>
                      <code className='text-xs'>{r.tool}</code>
                    </td>
                    <td className='text-center'>
                      {!g ? (
                        <Icons.spinner className='mx-auto size-4 animate-spin' />
                      ) : (
                        <Badge className={cn(ok ? 'bg-emerald-600' : 'bg-red-600')}>
                          {g.passed}/{g.total}
                        </Badge>
                      )}
                    </td>
                    <td className='text-center text-xs'>
                      {sh !== undefined ? (
                        <span
                          className={cn(
                            'font-semibold',
                            sh >= 0.9 ? 'text-emerald-600' : 'text-amber-600'
                          )}
                        >
                          {Math.round(sh * 100)}%
                        </span>
                      ) : (
                        <span className='text-muted-foreground'>baseline bank</span>
                      )}
                    </td>
                    <td className='text-center'>
                      <Switch
                        checked={r.enabled}
                        disabled={!ok && !r.enabled}
                        onCheckedChange={(v) => void toggle(r, v)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className='mt-4 flex justify-end'>
            <Button
              variant='outline'
              size='sm'
              onClick={() => {
                setEvals(null);
                void fetch('/api/evals', { method: 'POST' }).then(async (r) =>
                  setEvals((await r.json()).results)
                );
              }}
            >
              <Icons.shield className='size-4' /> Re-run eval gates
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
