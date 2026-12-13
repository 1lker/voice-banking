'use client';

import { queryOptions, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import type { PolicyChange } from '@/platform/ops/policy-change';

export interface OpsState {
  bankId: string;
  bankName: string;
  knobs: {
    path: string;
    type: string;
    label: string;
    value: unknown;
    locked?: string;
  }[];
  changes: PolicyChange[];
  yaml: string;
}

export const OPS_KEY = ['ops-changes'] as const;

/** Errors from these routes carry a readable `error`; surface it instead of a status code. */
async function call<T>(url: string, body?: unknown): Promise<T> {
  const r = await fetch(`/api${url}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `HTTP ${r.status}`);
  return j as T;
}

export const opsQueries = {
  state: () =>
    queryOptions({
      queryKey: OPS_KEY,
      queryFn: () => call<OpsState>('/ops/changes'),
      // Voice-proposed changes arrive server-side; keep the screen in step with the call.
      refetchInterval: 2000
    })
};

export function useOpsState() {
  return useQuery(opsQueries.state());
}

export function useProposeText() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { utterance: string; speaker: string; role: string }) =>
      call<PolicyChange>('/ops/changes', b),
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: OPS_KEY })
  });
}

export function useChangeAction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: {
      id: string;
      action: 'evaluate' | 'approve' | 'ship' | 'rollback' | 'reject';
      by?: string;
    }) => call<PolicyChange>(`/ops/changes/${b.id}/${b.action}`, { by: b.by }),
    onSuccess: (c) => {
      if (c.status === 'live')
        toast.success('Live on every channel: the next turn follows the new rule');
      if (c.status === 'rolled_back') toast.success('Rolled back');
    },
    onError: (e) => toast.error(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: OPS_KEY })
  });
}
