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
  if (!r.ok) {
    const e = j as { error?: string; unmapped?: OpsRequestError['unmapped'] };
    throw new OpsRequestError(e.error ?? `HTTP ${r.status}`, e.unmapped);
  }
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
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: OPS_KEY });
      void qc.invalidateQueries({ queryKey: GAPS_KEY });
    }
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

export interface GapsState {
  bankId: string;
  gaps: import('@/platform/ops/gaps').Gap[];
  requests: import('@/platform/ops/requests').PlatformRequest[];
}

export const GAPS_KEY = ['ops-gaps'] as const;

export function useGaps() {
  return useQuery({
    queryKey: GAPS_KEY,
    queryFn: () => call<GapsState>('/ops/gaps'),
    refetchInterval: 5000
  });
}

export function useTeach() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (b: { gapKey: string; instruction?: string; speaker: string; role: string }) =>
      call<PolicyChange>('/ops/gaps/teach', b),
    onError: (e) => toast.error(e.message),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: OPS_KEY });
      void qc.invalidateQueries({ queryKey: GAPS_KEY });
    }
  });
}

/** A refused typed request carries `unmapped` (the platform-backlog entry) alongside the error. */
export class OpsRequestError extends Error {
  constructor(
    message: string,
    public unmapped?: import('@/platform/ops/requests').PlatformRequest & { note?: string }
  ) {
    super(message);
  }
}
