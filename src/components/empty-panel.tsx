import type { ReactNode } from 'react';
import { Icons } from '@/components/icons';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle
} from '@/components/ui/empty';
import { cn } from '@/lib/utils';

type Props = {
  icon: keyof typeof Icons;
  title: string;
  description?: ReactNode;
  /** Buttons or links that get the user out of the empty state */
  children?: ReactNode;
  /** `success` for "nothing to do" states that are good news (empty exception queue) */
  tone?: 'default' | 'success';
  className?: string;
};

/**
 * Compact empty state for cards and panels: icon tile, one-line title, a sentence that says
 * what will appear here and how to make it appear. Built on shadcn's Empty.
 */
export function EmptyPanel({
  icon,
  title,
  description,
  children,
  tone = 'default',
  className
}: Props) {
  const Icon = Icons[icon];
  return (
    <Empty className={cn('gap-3 border border-dashed px-4 py-8', className)}>
      <EmptyHeader className='gap-1.5'>
        <EmptyMedia
          variant='icon'
          className={cn(
            'mb-1 size-9 rounded-full',
            tone === 'success' && 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
          )}
        >
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && (
          <EmptyDescription className='text-xs/relaxed'>{description}</EmptyDescription>
        )}
      </EmptyHeader>
      {children && (
        <EmptyContent className='flex-row flex-wrap justify-center gap-2'>{children}</EmptyContent>
      )}
    </Empty>
  );
}
