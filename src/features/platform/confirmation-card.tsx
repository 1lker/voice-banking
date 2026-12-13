'use client';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Icons } from '@/components/icons';
import type { ConfirmationCard as Conf } from '@/platform/runtime/types';

/** On-screen confirmation: voice reads it back, screen shows it, customer taps or says yes. */
export function ConfirmationCard({
  card,
  onConfirm,
  lang
}: {
  card: Conf;
  onConfirm: (ok: boolean) => void;
  lang: 'tr' | 'en';
}) {
  return (
    <Card className='animate-in fade-in slide-in-from-bottom-2 border-brand shadow-lg'>
      <CardHeader>
        <CardTitle className='flex items-center gap-2'>
          <Icons.shield className='size-5 text-brand' />
          {card.title}
        </CardTitle>
      </CardHeader>
      <CardContent className='space-y-2'>
        {card.lines.map((l) => (
          <div key={l.label} className='flex justify-between gap-4 text-sm'>
            <span className='text-muted-foreground'>{l.label}</span>
            <span className='font-mono font-medium'>{l.value}</span>
          </div>
        ))}
        <p className='text-muted-foreground border-t pt-2 text-xs italic'>“{card.readback}”</p>
      </CardContent>
      <CardFooter className='gap-2'>
        <Button
          className='flex-1 bg-brand text-brand-foreground hover:bg-brand/90'
          onClick={() => onConfirm(true)}
        >
          <Icons.check className='size-4' /> {lang === 'tr' ? 'Onaylıyorum' : 'Confirm'}
        </Button>
        <Button variant='outline' className='flex-1' onClick={() => onConfirm(false)}>
          {lang === 'tr' ? 'Vazgeç' : 'Cancel'}
        </Button>
      </CardFooter>
    </Card>
  );
}
