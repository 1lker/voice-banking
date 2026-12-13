'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Icons } from '@/components/icons';

/** Puts every bank's sandbox ledger back to its seeded state, so a warm-up call does not change the demo. */
export function ResetSandboxButton() {
  const queryClient = useQueryClient();
  const reset = useMutation({
    mutationFn: async () => {
      const r = await fetch('/api/banks/reset', { method: 'POST' });
      if (!r.ok) throw new Error(`reset failed (${r.status})`);
      return (await r.json()) as { reset: string[]; liveCalls: number };
    },
    onSuccess: (r) =>
      toast.success(
        `Demo customers reset for ${r.reset.length} bank${r.reset.length === 1 ? '' : 's'}` +
          (r.liveCalls ? ` (${r.liveCalls} call in progress continues on the fresh ledger)` : '')
      ),
    onError: (e) => toast.error(e instanceof Error ? e.message : 'Reset failed'),
    onSettled: () => {
      void queryClient.invalidateQueries();
      // The bank pack page reads the ledger once on load: show the restored one.
      setTimeout(() => window.location.reload(), 900);
    }
  });
  return (
    <Button
      variant='outline'
      size='sm'
      disabled={reset.isPending}
      onClick={() => reset.mutate()}
      title='Restore cards, accounts and transfers of the demo customers. Call history is kept.'
    >
      <Icons.refresh className='mr-1.5 size-4' />
      {reset.isPending ? 'Resetting…' : 'Reset demo customers'}
    </Button>
  );
}
