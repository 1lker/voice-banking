'use client';

import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { LangToggle, useT } from '../lang';

/**
 * Editorial primitives for the system-card style pages: numbered sections,
 * captioned figures with their data source, hero figures. Chart colours are
 * CSS variables (light + dark steps of one validated categorical palette).
 */
export const VIZ = {
  agent: 'var(--viz-1)',
  human: 'var(--viz-2)',
  config: 'var(--viz-3)',
  pass: 'var(--viz-pass)',
  fail: 'var(--viz-fail)',
  warn: 'var(--viz-warn)',
  live: 'var(--viz-live)',
  muted: 'var(--viz-muted)',
  grid: 'var(--viz-grid)'
};

const STYLE = `
.viz-root{--viz-1:#257de0;--viz-2:#f47230;--viz-3:#00b894;--viz-pass:#008a17;--viz-fail:#ec4647;--viz-warn:#f2a600;--viz-live:#2EC4B6;--viz-muted:#a3a3a3;--viz-grid:#e5e5e5}
.dark .viz-root{--viz-1:#338ced;--viz-2:#e76624;--viz-3:#00a888;--viz-pass:#0aac23;--viz-fail:#eb6263;--viz-warn:#d28e05;--viz-live:#2EC4B6;--viz-muted:#6b6b6b;--viz-grid:#2e2e2e}
@keyframes viz-dash{to{stroke-dashoffset:-24}}
.viz-flow{stroke-dasharray:4 8;animation:viz-dash 1.2s linear infinite}
@media (prefers-reduced-motion: reduce){.viz-flow{animation:none}}
`;

export function ResearchShell({
  toc,
  children
}: {
  toc: { id: string; label: string }[];
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className='viz-root relative'>
      <style>{STYLE}</style>
      <div className='grid gap-10 xl:grid-cols-[1fr_200px]'>
        <article className='min-w-0 max-w-5xl space-y-16 pb-24'>
          <LangToggle className='xl:hidden' />
          {children}
        </article>
        <nav className='hidden xl:block'>
          <div className='sticky top-6 space-y-1 border-l pl-4 text-sm'>
            <LangToggle className='mb-4' />
            <div className='text-muted-foreground mb-2 text-[11px] font-medium tracking-widest uppercase'>
              {t('Contents', 'İçindekiler')}
            </div>
            {toc.map((t, i) => (
              <a
                key={t.id}
                href={`#${t.id}`}
                className='text-muted-foreground hover:text-foreground block py-0.5 transition-colors'
              >
                <span className='mr-2 tabular-nums opacity-60'>{i + 1}</span>
                {t.label}
              </a>
            ))}
          </div>
        </nav>
      </div>
    </div>
  );
}

export function Hero({
  eyebrow,
  title,
  abstract,
  meta,
  stats
}: {
  eyebrow: string;
  title: string;
  abstract: ReactNode;
  meta?: ReactNode;
  stats: { value: ReactNode; label: string; hint?: string }[];
}) {
  return (
    <header className='space-y-6 border-b pb-10'>
      <div className='text-muted-foreground text-xs font-medium tracking-[0.2em] uppercase'>
        {eyebrow}
      </div>
      <h1 className='max-w-3xl text-4xl leading-[1.05] font-semibold tracking-tight md:text-5xl'>
        {title}
      </h1>
      <p className='text-muted-foreground max-w-3xl text-lg leading-relaxed'>{abstract}</p>
      <dl className='grid grid-cols-2 gap-x-8 gap-y-6 pt-2 md:grid-cols-4'>
        {stats.map((s) => (
          <div key={s.label} className='border-t pt-3'>
            <dd className='text-3xl font-semibold tracking-tight tabular-nums'>{s.value}</dd>
            <dt className='text-muted-foreground mt-1 text-xs leading-snug'>
              {s.label}
              {s.hint && <span className='block opacity-70'>{s.hint}</span>}
            </dt>
          </div>
        ))}
      </dl>
      {meta && <div className='text-muted-foreground text-xs'>{meta}</div>}
    </header>
  );
}

export function Section({
  id,
  n,
  title,
  kicker,
  takeaway,
  lede,
  children
}: {
  id: string;
  n: number;
  title: string;
  /** The plain-language question this section answers. */
  kicker?: string;
  /** The answer in one sentence, for someone who reads nothing else. */
  takeaway?: ReactNode;
  lede?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className='scroll-mt-20 space-y-6'>
      <div className='space-y-3'>
        <div className='text-muted-foreground text-xs font-medium tracking-[0.2em] uppercase tabular-nums'>
          {String(n).padStart(2, '0')}
          {kicker && <span className='tracking-normal normal-case'> · {kicker}</span>}
        </div>
        <h2 className='text-2xl font-semibold tracking-tight md:text-3xl'>{title}</h2>
        {takeaway && (
          <p
            className='max-w-3xl border-l-2 pl-3 text-base leading-relaxed font-medium'
            style={{ borderColor: 'var(--viz-live)' }}
          >
            {takeaway}
          </p>
        )}
        {lede && (
          <div className='text-muted-foreground max-w-3xl text-[15px] leading-relaxed'>{lede}</div>
        )}
      </div>
      {children}
    </section>
  );
}

/** "In one minute": the page's argument as a few numbered cards, each linking to its section. */
export function KeyPoints({
  points
}: {
  points: { href: string; title: string; body: ReactNode }[];
}) {
  return (
    <div className='space-y-3'>
      <div className='text-muted-foreground text-xs font-medium tracking-[0.2em] uppercase'>
        In one minute
      </div>
      <ol className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
        {points.map((p, i) => (
          <li key={p.href}>
            <a
              href={p.href}
              className='bg-card hover:border-foreground/40 block h-full rounded-xl border p-4 transition-colors'
            >
              <div className='text-muted-foreground text-[11px] tabular-nums'>{i + 1}</div>
              <div className='mt-1 text-sm font-semibold leading-snug'>{p.title}</div>
              <div className='text-muted-foreground mt-1.5 text-xs leading-relaxed'>{p.body}</div>
            </a>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Secondary detail, closed by default so each figure carries one idea. */
export function Details({ label, children }: { label?: string; children: ReactNode }) {
  const t = useT();
  label ??= t('Show details', 'Detayları göster');
  return (
    <details className='group mt-4 border-t pt-3'>
      <summary className='text-muted-foreground hover:text-foreground cursor-pointer list-none text-xs select-none'>
        <span className='mr-1 inline-block transition-transform group-open:rotate-90'>›</span>
        {label}
      </summary>
      <div className='pt-3'>{children}</div>
    </details>
  );
}

export function Figure({
  n,
  title,
  caption,
  source,
  className,
  children
}: {
  n: string | number;
  title?: string;
  caption?: ReactNode;
  source?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <figure className={cn('space-y-3', className)}>
      <div className='bg-card rounded-xl border p-4 md:p-6'>{children}</div>
      <figcaption className='text-muted-foreground max-w-3xl text-sm leading-relaxed'>
        <span className='text-foreground font-medium'>
          {t('Figure', 'Şekil')} {n}.{title ? ` ${title}.` : ''}
        </span>{' '}
        {caption}
        {source && (
          <span className='mt-1 block text-xs opacity-80'>
            {t('Source', 'Kaynak')}: {source}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

export function Prose({ children }: { children: ReactNode }) {
  return (
    <div className='text-muted-foreground max-w-3xl space-y-3 text-[15px] leading-relaxed [&_strong]:text-foreground [&_code]:bg-muted [&_code]:rounded [&_code]:px-1 [&_code]:text-[13px]'>
      {children}
    </div>
  );
}

export function Legend({ items }: { items: { color: string; label: string; hatch?: boolean }[] }) {
  return (
    <div className='text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-xs'>
      {items.map((i) => (
        <span key={i.label} className='inline-flex items-center gap-1.5'>
          <span
            className='inline-block size-2.5 rounded-[3px]'
            style={{
              background: i.hatch
                ? `repeating-linear-gradient(135deg, ${i.color} 0 2px, transparent 2px 5px)`
                : i.color,
              boxShadow: i.hatch ? `inset 0 0 0 1px ${i.color}` : undefined
            }}
          />
          {i.label}
        </span>
      ))}
    </div>
  );
}

export function Pill({
  tone = 'muted',
  children
}: {
  tone?: 'pass' | 'fail' | 'warn' | 'live' | 'muted';
  children: ReactNode;
}) {
  const c = {
    pass: VIZ.pass,
    fail: VIZ.fail,
    warn: VIZ.warn,
    live: VIZ.live,
    muted: VIZ.muted
  }[tone];
  return (
    <span className='text-foreground inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap'>
      <span className='size-1.5 rounded-full' style={{ background: c }} />
      {children}
    </span>
  );
}

export const pct = (x: number, d = 0) => `${(x * 100).toFixed(d)}%`;
export const ms = (x: number) => (x < 10 ? `${x.toFixed(1)} ms` : `${Math.round(x)} ms`);

export function ago(iso: string, lang: 'en' | 'tr' = 'en', now = Date.now()) {
  const s = Math.max(0, Math.round((now - Date.parse(iso)) / 1000));
  const tr = lang === 'tr';
  if (s < 60) return tr ? `${s} sn önce` : `${s}s ago`;
  if (s < 3600) return tr ? `${Math.round(s / 60)} dk önce` : `${Math.round(s / 60)} min ago`;
  return tr ? `${Math.round(s / 3600)} sa önce` : `${Math.round(s / 3600)} h ago`;
}

export function Skeleton({ h = 240 }: { h?: number }) {
  return <div className='bg-muted/50 animate-pulse rounded-lg' style={{ height: h }} />;
}
