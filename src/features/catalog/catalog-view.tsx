'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { useBanks } from '@/features/platform/use-platform';
import { useCallback, useEffect, useState } from 'react';
import { IntentDetail } from './intent-detail';
import { RouterPanel } from './router-panel';

type Status = 'live' | 'shadow' | 'off';
type L = { tr?: string; en?: string };
interface Row {
  id: string;
  domain: string;
  label: L;
  capability: string;
  status: Status;
  risk: string;
  source: string;
  examples: string[];
  routed: boolean | null;
}
interface Data {
  bankId: string;
  stats: {
    total: number;
    shipped?: number;
    seed?: number;
    compiled?: number;
    live: number;
    shadow: number;
    off: number;
    domains: number;
    routing: { top1: number; top3: number; avgQueryMs: number; n: number };
  };
  domains: { id: string; label: L; n: number; live: number }[];
  total: number;
  page: number;
  size: number;
  rows: Row[];
}
const STATUS_STYLE: Record<Status, string> = {
  live: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  shadow: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  off: 'bg-muted text-muted-foreground'
};
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

const RISK_DOT: Record<string, string> = {
  low: 'bg-muted-foreground/40',
  medium: 'bg-amber-500',
  high: 'bg-destructive'
};

export function CatalogView() {
  const { data: banks } = useBanks();
  const bankId = banks?.activeId;
  const lang = banks?.banks.find((b) => b.id === bankId)?.country === 'US' ? 'en' : 'tr';
  const [data, setData] = useState<Data | null>(null);
  const [q, setQ] = useState('');
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(0);
  const [tryText, setTryText] = useState<{ text: string; n: number } | null>(null);

  const load = useCallback(async () => {
    if (!bankId) return;
    const p = new URLSearchParams({ bankId, q, domain, status, page: String(page), size: '50' });
    setData(await (await fetch(`/api/catalog?${p}`)).json());
  }, [bankId, q, domain, status, page]);
  useEffect(() => {
    const id = setTimeout(load, 150);
    return () => clearTimeout(id);
  }, [load]);

  const [openId, setOpenId] = useState<string | null>(null);
  const [ver, setVer] = useState(0);
  const setIntent = async (intentId: string, s: Status) => {
    setData(
      (d) => d && { ...d, rows: d.rows.map((r) => (r.id === intentId ? { ...r, status: s } : r)) }
    );
    await fetch('/api/catalog/status', {
      method: 'POST',
      body: JSON.stringify({ bankId, intentId, status: s })
    });
    void load();
  };
  const st = data?.stats;
  const pages = data ? Math.ceil(data.total / data.size) : 0;
  const lbl = (l: L) => l[lang] ?? l.en ?? l.tr ?? '';

  return (
    <div className='flex flex-col gap-4'>
      <div className='grid gap-4 md:grid-cols-5'>
        {[
          {
            t: 'Intents',
            v: st?.total ?? '…',
            d: st
              ? `${st.shipped ?? '…'} hand-written core · ${st.seed ?? '…'} templated seed · ${st.compiled ?? 0} compiled`
              : ''
          },
          {
            t: 'Live',
            v: st?.live ?? '…',
            d: 'allowed to run live: a platform action, an approved answer, or a handoff'
          },
          { t: 'Shadow', v: st?.shadow ?? '…', d: 'agent drafts, human handles' },
          {
            t: 'In-catalog recall',
            v: st ? pct(st.routing.top1) : '…',
            d: st
              ? `top-3 ${pct(st.routing.top3)} · the catalog’s own held-out examples, an upper bound; real numbers are in the eval below`
              : ''
          },
          {
            t: 'Fast-path latency',
            v: st ? `${st.routing.avgQueryMs.toFixed(2)} ms` : '…',
            d: 'lexical stage, in-process; slower stages only for the uncertain tail'
          }
        ].map((k) => (
          <Card key={k.t}>
            <CardHeader className='pb-2'>
              <CardDescription className='text-xs'>{k.t}</CardDescription>
              <CardTitle className='text-2xl tabular-nums'>{k.v}</CardTitle>
            </CardHeader>
            <CardContent className='text-muted-foreground text-xs'>{k.d}</CardContent>
          </Card>
        ))}
      </div>

      <RouterPanel bankId={bankId} lang={lang} onOpenIntent={setOpenId} request={tryText} />

      <Card>
        <CardHeader className='gap-3'>
          <div>
            <CardTitle className='text-base'>Catalog</CardTitle>
            <CardDescription>
              {data ? `${data.total} of ${st?.total} intents` : 'Loading…'} · shipped core intents
              plus intents compiled from the bank’s calls and procedures
            </CardDescription>
          </div>
          {/* One toolbar row, every control the same height (was a 32px input next to 36px selects) */}
          <div className='flex flex-wrap items-center gap-2'>
            <div className='relative min-w-56 flex-1'>
              <Icons.search className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2' />
              <Input
                className='pl-8'
                placeholder='Search intents or examples'
                value={q}
                onChange={(e) => (setQ(e.target.value), setPage(0))}
              />
            </div>
            <NativeSelect
              aria-label='Domain'
              className='min-w-48'
              value={domain}
              onChange={(e) => (setDomain(e.target.value), setPage(0))}
            >
              <NativeSelectOption value=''>All domains</NativeSelectOption>
              {data?.domains.map((d) => (
                <NativeSelectOption key={d.id} value={d.id}>
                  {lbl(d.label)} ({d.live}/{d.n} live)
                </NativeSelectOption>
              ))}
            </NativeSelect>
            <NativeSelect
              aria-label='Go-live status'
              value={status}
              onChange={(e) => (setStatus(e.target.value), setPage(0))}
            >
              <NativeSelectOption value=''>Any status</NativeSelectOption>
              <NativeSelectOption value='live'>Live</NativeSelectOption>
              <NativeSelectOption value='shadow'>Shadow</NativeSelectOption>
              <NativeSelectOption value='off'>Off</NativeSelectOption>
            </NativeSelect>
          </div>
        </CardHeader>
        <CardContent>
          <table className='w-full text-sm'>
            <thead>
              <tr className='text-muted-foreground border-b text-left text-[11px] font-medium tracking-wide uppercase'>
                <th className='py-2'>Intent</th>
                <th>Capability</th>
                <th>Risk</th>
                <th>Source</th>
                <th title='Held-out example routes back to this intent'>Eval</th>
                <th className='w-56'>Go-live</th>
              </tr>
            </thead>
            <tbody>
              {data?.rows.map((r) => (
                <tr
                  key={r.id}
                  className='hover:bg-muted/50 cursor-pointer border-b last:border-0'
                  onClick={() => setOpenId(r.id)}
                  title='Open intent details'
                >
                  <td className='py-2'>
                    <div className='font-medium underline-offset-2 hover:underline'>
                      {lbl(r.label)}
                    </div>
                    <code className='text-muted-foreground text-[10px]'>{r.id}</code>
                    <div className='text-muted-foreground truncate text-[11px] italic'>
                      “{r.examples[0]}”
                    </div>
                  </td>
                  <td>
                    <Badge variant='outline'>{r.capability}</Badge>
                  </td>
                  <td>
                    <span className='inline-flex items-center gap-1.5 text-xs capitalize'>
                      <span
                        className={cn('size-1.5 rounded-full', RISK_DOT[r.risk] ?? RISK_DOT.low)}
                      />
                      {r.risk}
                    </span>
                  </td>
                  <td className='text-muted-foreground text-xs'>{r.source}</td>
                  <td className='text-xs'>
                    {r.routed == null ? (
                      '–'
                    ) : r.routed ? (
                      <span className='text-emerald-600'>✓</span>
                    ) : (
                      <span className='text-destructive'>✗</span>
                    )}
                  </td>
                  <td>
                    <div className='inline-flex overflow-hidden rounded-md border'>
                      {(['live', 'shadow', 'off'] as Status[]).map((s) => (
                        <button
                          key={s}
                          type='button'
                          onClick={(e) => {
                            e.stopPropagation();
                            void setIntent(r.id, s).then(() => setVer((v) => v + 1));
                          }}
                          className={cn(
                            'px-2.5 py-1 text-xs capitalize',
                            r.status === s
                              ? STATUS_STYLE[s] + ' font-semibold'
                              : 'text-muted-foreground hover:bg-muted'
                          )}
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {pages > 1 && (
            <div className='mt-3 flex items-center justify-end gap-2 text-sm'>
              <Button
                variant='outline'
                size='sm'
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <Icons.chevronLeft className='size-4' />
              </Button>
              <span className='tabular-nums'>
                {page + 1} / {pages}
              </span>
              <Button
                variant='outline'
                size='sm'
                disabled={page + 1 >= pages}
                onClick={() => setPage(page + 1)}
              >
                <Icons.chevronRight className='size-4' />
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
      <IntentDetail
        bankId={bankId}
        intentId={openId}
        lang={lang}
        version={ver}
        onClose={() => setOpenId(null)}
        onTry={(text) => {
          setOpenId(null);
          setTryText({ text, n: Date.now() });
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onStatus={(id, st) => void setIntent(id, st).then(() => setVer((v) => v + 1))}
      />
    </div>
  );
}
