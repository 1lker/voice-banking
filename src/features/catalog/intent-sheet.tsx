'use client';

import { Badge } from '@/components/ui/badge';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { cn } from '@/lib/utils';
import { useEffect, useState } from 'react';

type Status = 'live' | 'shadow' | 'off';
type L = { tr?: string; en?: string };

interface IntentDetail {
  id: string;
  domain: string;
  domainLabel: L;
  label: L;
  capability: string;
  status: Status;
  risk: string;
  source: string;
  examples: string[];
  answer?: L;
  policyRefs: string[];
  sourceCalls?: string[];
  evals?: { say: string; expect: { intent?: string; tool?: string; decision?: string } }[];
  routed: { top1: boolean; top3: boolean; got: string } | null;
}

/** What the agent actually does when a call lands on this intent, in plain words. */
const HANDLING: Record<string, { tool: string; what: string; confirm: boolean }> = {
  card_freeze: {
    tool: 'card_freeze',
    what: 'Blocks or freezes the card and orders a replacement.',
    confirm: true
  },
  dispute_charge: {
    tool: 'dispute_charge',
    what: 'Finds the charge, opens a dispute and hands it to the back-office dispute agent.',
    confirm: true
  },
  balance_spending: {
    tool: 'get_balance_spending',
    what: 'Reads balances and recent transactions from the core.',
    confirm: false
  },
  transfer_status: {
    tool: 'get_transfer_status',
    what: 'Looks up the transfer, why it is held or returned, and when it arrives.',
    confirm: false
  },
  fee_explain: {
    tool: 'explain_fee',
    what: 'Explains the fee from the bank’s fee schedule and offers a refund within policy.',
    confirm: true
  },
  human_handoff: {
    tool: 'human_handoff',
    what: 'Transfers to a person with a full summary, so the customer does not repeat themselves.',
    confirm: false
  },
  handoff: {
    tool: 'human_handoff',
    what: 'Transfers to a person with a full summary, so the customer does not repeat themselves.',
    confirm: false
  },
  faq: {
    tool: '—',
    what: 'Answers from the bank’s approved text below. No core-banking action.',
    confirm: false
  }
};

const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  shadow: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  off: 'bg-muted text-muted-foreground'
};

export function IntentSheet({
  bankId,
  intentId,
  lang,
  onClose,
  onTry,
  onStatus
}: {
  bankId?: string;
  intentId: string | null;
  lang: 'tr' | 'en';
  onClose: () => void;
  onTry: (text: string) => void;
  onStatus: (id: string, s: Status) => void;
}) {
  const [d, setD] = useState<IntentDetail | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!intentId) return;
    let alive = true;
    setD(null);
    setFailed(false);
    const p = new URLSearchParams({ bankId: bankId ?? '', id: intentId });
    fetch(`/api/catalog/intent?${p}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((x) => alive && setD(x))
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [bankId, intentId]);

  const lbl = (l?: L) => (l ? (l[lang] ?? l.en ?? l.tr ?? '') : '');
  const h = d ? (HANDLING[d.capability] ?? HANDLING.faq) : null;

  return (
    <Sheet open={!!intentId} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className='w-full overflow-y-auto sm:max-w-lg'>
        <SheetHeader>
          <SheetTitle>{d ? lbl(d.label) : failed ? 'Intent not found' : 'Loading…'}</SheetTitle>
          <SheetDescription>
            {d ? (
              <span className='flex flex-wrap items-center gap-2'>
                <code className='text-[11px]'>{d.id}</code>
                <span>· {lbl(d.domainLabel) || d.domain}</span>
              </span>
            ) : (
              intentId
            )}
          </SheetDescription>
        </SheetHeader>

        {d && h && (
          <div className='flex flex-col gap-5 px-4 pb-6 text-sm'>
            <section className='flex flex-col gap-2'>
              <h3 className='text-muted-foreground text-xs font-medium uppercase'>Go-live</h3>
              <div className='flex items-center gap-3'>
                <div className='inline-flex overflow-hidden rounded-md border'>
                  {(['live', 'shadow', 'off'] as Status[]).map((s) => (
                    <button
                      key={s}
                      type='button'
                      onClick={() => {
                        setD({ ...d, status: s });
                        onStatus(d.id, s);
                      }}
                      className={cn(
                        'px-2.5 py-1 text-xs capitalize',
                        d.status === s
                          ? STATUS_STYLE[s] + ' font-semibold'
                          : 'text-muted-foreground hover:bg-muted'
                      )}
                    >
                      {s}
                    </button>
                  ))}
                </div>
                <span className='text-muted-foreground text-xs capitalize'>
                  {d.risk} risk · {d.source}
                </span>
              </div>
            </section>

            <section className='flex flex-col gap-2'>
              <h3 className='text-muted-foreground text-xs font-medium uppercase'>
                How the agent handles it
              </h3>
              <p>{h.what}</p>
              <div className='flex flex-wrap gap-2'>
                <Badge variant='outline'>{d.capability}</Badge>
                {h.tool !== '—' && <Badge variant='secondary'>tool: {h.tool}</Badge>}
                {h.confirm && <Badge variant='secondary'>customer confirms first</Badge>}
                {d.status === 'shadow' && (
                  <Badge variant='secondary'>shadow: suggested, a person decides</Badge>
                )}
                {d.status === 'off' && <Badge variant='secondary'>off: routed to a person</Badge>}
              </div>
              {d.answer && lbl(d.answer) && (
                <blockquote className='bg-muted/50 rounded-md border-l-2 p-3 text-sm'>
                  {lbl(d.answer)}
                </blockquote>
              )}
            </section>

            {d.policyRefs.length > 0 && (
              <section className='flex flex-col gap-2'>
                <h3 className='text-muted-foreground text-xs font-medium uppercase'>
                  Bank rules it checks
                </h3>
                <div className='flex flex-wrap gap-1.5'>
                  {d.policyRefs.map((p) => (
                    <code key={p} className='bg-muted rounded px-1.5 py-0.5 text-[11px]'>
                      {p}
                    </code>
                  ))}
                </div>
              </section>
            )}

            <section className='flex flex-col gap-2'>
              <h3 className='text-muted-foreground text-xs font-medium uppercase'>
                How customers say it ({d.examples.length})
              </h3>
              <ul className='flex flex-col gap-1'>
                {d.examples.map((e) => (
                  <li key={e} className='flex items-center justify-between gap-2'>
                    <span className='italic'>“{e}”</span>
                    <button
                      type='button'
                      className='text-primary shrink-0 text-xs hover:underline'
                      onClick={() => onTry(e)}
                    >
                      Route it
                    </button>
                  </li>
                ))}
              </ul>
            </section>

            <section className='flex flex-col gap-2'>
              <h3 className='text-muted-foreground text-xs font-medium uppercase'>Evals</h3>
              {d.routed ? (
                <p>
                  Held-out phrasing routes here:{' '}
                  {d.routed.top1 ? (
                    <span className='text-emerald-600'>yes, top match</span>
                  ) : d.routed.top3 ? (
                    <span className='text-amber-600'>in top 3 (top match: {d.routed.got})</span>
                  ) : (
                    <span className='text-destructive'>no (went to {d.routed.got})</span>
                  )}
                </p>
              ) : (
                <p className='text-muted-foreground'>Needs two or more examples to measure.</p>
              )}
              {d.evals?.map((e) => (
                <div key={e.say} className='rounded-md border p-2 text-xs'>
                  <div className='italic'>“{e.say}”</div>
                  <div className='text-muted-foreground'>
                    expects{' '}
                    {[e.expect.intent, e.expect.tool, e.expect.decision]
                      .filter(Boolean)
                      .join(' · ')}
                  </div>
                </div>
              ))}
            </section>

            {d.sourceCalls && d.sourceCalls.length > 0 && (
              <section className='flex flex-col gap-2'>
                <h3 className='text-muted-foreground text-xs font-medium uppercase'>
                  Compiled from {d.sourceCalls.length} bank calls
                </h3>
                <div className='text-muted-foreground flex flex-wrap gap-1.5 text-[11px]'>
                  {d.sourceCalls.slice(0, 12).map((c) => (
                    <code key={c}>{c}</code>
                  ))}
                </div>
              </section>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}
