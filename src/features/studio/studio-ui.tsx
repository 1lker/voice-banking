'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

/** Status colour classes. Theme tokens where they exist, brand/amber arbitrary values otherwise. */
export const tone = {
  success: {
    text: 'text-call-accept-pressed',
    badge: 'border-call-accept/40 bg-call-accept/10 text-call-accept-pressed',
    box: 'border-call-accept/40 bg-call-accept/5'
  },
  warning: {
    text: 'text-[#b45309] dark:text-[#fbbf24]',
    badge: 'border-[#f59e0b]/40 bg-[#f59e0b]/10 text-[#b45309] dark:text-[#fbbf24]',
    box: 'border-[#f59e0b]/40 bg-[#f59e0b]/5'
  },
  danger: {
    text: 'text-destructive',
    badge: 'border-destructive/40 bg-destructive/10 text-destructive',
    box: 'border-destructive/40 bg-destructive/5'
  },
  brand: {
    text: 'text-brand',
    badge: 'border-brand/40 bg-brand/10 text-brand',
    box: 'border-brand/40 bg-brand/5'
  }
} as const;

export type Tone = keyof typeof tone;

export function ToneBadge({
  t,
  className,
  children,
  title
}: {
  t: Tone;
  className?: string;
  children: React.ReactNode;
  /** Hover text that explains the status */
  title?: string;
}) {
  // Status labels, not chips: squarer corners and a default cursor so they don't read as
  // buttons or filters (pill-shaped outlined badges looked clickable in the QA click-through).
  return (
    <Badge
      variant='outline'
      title={title}
      className={cn('cursor-default rounded-md select-none', tone[t].badge, className)}
    >
      {children}
    </Badge>
  );
}

/** Accepts a 0..1 ratio or a 0..100 percentage. */
export function pct(v: number | null | undefined): string {
  if (v === null || v === undefined || Number.isNaN(v)) return '–';
  const p = v <= 1 ? v * 100 : v;
  return `${Math.round(p)}%`;
}

export function ratio(v: number): number {
  return v <= 1 ? v : v / 100;
}

export function formatBytes(b: number): string {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

export function CodeBlock({
  children,
  className,
  copy
}: {
  children: string;
  className?: string;
  copy?: boolean;
}) {
  return (
    <div className='relative'>
      {copy && (
        <Button
          size='sm'
          variant='outline'
          className='bg-background/80 absolute top-2 right-2 z-10 backdrop-blur'
          onClick={() => {
            void navigator.clipboard
              .writeText(children)
              .then(() => toast.success('Copied to clipboard'))
              .catch(() => toast.error('Could not copy'));
          }}
        >
          <Icons.copy className='size-3.5' /> Copy
        </Button>
      )}
      <pre
        className={cn(
          'bg-muted max-h-[480px] overflow-auto rounded-md p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap',
          className
        )}
      >
        {children}
      </pre>
    </div>
  );
}

export function SectionTitle({
  n,
  title,
  description,
  action
}: {
  n: number;
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className='flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between'>
      <div className='flex items-start gap-3'>
        <div className='flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground text-sm font-bold'>
          {n}
        </div>
        <div>
          <div className='text-lg leading-7 font-semibold'>{title}</div>
          {description && <div className='text-muted-foreground mt-0.5 text-sm'>{description}</div>}
        </div>
      </div>
      {action && <div className='flex shrink-0 flex-wrap items-center gap-2'>{action}</div>}
    </div>
  );
}

export function Stat({
  label,
  value,
  sub,
  t
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  t?: Tone;
}) {
  return (
    <div className={cn('rounded-lg border p-4', t && tone[t].box)}>
      <div className='text-muted-foreground text-xs font-medium tracking-wide uppercase'>
        {label}
      </div>
      <div className={cn('mt-1 text-3xl font-semibold tabular-nums', t && tone[t].text)}>
        {value}
      </div>
      {sub && <div className='text-muted-foreground mt-1 text-xs'>{sub}</div>}
    </div>
  );
}

export const DECISION_TONE: Record<string, Tone | undefined> = {
  allow: 'success',
  info: 'brand',
  confirm: 'warning',
  deny: 'danger',
  escalate: 'warning'
};

export function DecisionBadge({ d }: { d: string }) {
  const t = DECISION_TONE[d];
  if (!t) return <Badge variant='outline'>{d}</Badge>;
  return <ToneBadge t={t}>{d}</ToneBadge>;
}
