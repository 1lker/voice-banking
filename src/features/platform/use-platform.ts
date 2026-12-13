'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRecord, ExceptionItem, PlatformEvent } from '@/platform/runtime/types';
import type { Dispute } from '@/platform/domain/types';

export interface BankSummary {
  id: string;
  name: string;
  /** Host label: served on <subdomain>.<tenantBaseDomain>. */
  subdomain?: string;
  country: 'TR' | 'US';
  currency: string;
  languages: ('tr' | 'en')[];
  defaultLanguage: 'tr' | 'en';
  theme: { primary: string; accent: string };
  logo?: string;
  persona: { name: string };
  adapter: string;
  voice: {
    provider: string;
    model: string;
    voice: string;
    costPerMinuteUsd: number;
    tuning?: import('@/platform/voice/tuning').VoiceTuning;
  };
  actions: string[];
  actionsTotal?: number;
  demoCustomers: {
    id: string;
    name: string;
    phone: string;
    scenario: { tr?: string; en?: string };
  }[];
}

/** Outcome shares of a set of calls (they need not sum to 1: in-progress calls are excluded). */
export interface SliceRates {
  calls: number;
  resolutionRate: number;
  handoffRate: number;
  abandonedRate?: number;
}
/** covered = the router matched a live intent the agent has a tool for; outOfScope = needs a person or no tool yet. */
export type Scope = 'covered' | 'outOfScope' | 'unclassified';

export interface Snapshot {
  bankId: string;
  activeId: string;
  metrics: {
    calls: number;
    live: number;
    resolutionRate: number;
    /** Of `calls`: placed by people vs by a simulated caller on the live stack. */
    realCalls?: number;
    simulatedCalls?: number;
    /** Same KPIs per traffic slice: people, simulated production-like mix, simulated stress test. */
    slices?: Record<'people' | 'mix' | 'stress', SliceRates & Record<Scope, SliceRates>>;
    /** Of `calls`: read back from Postgres (earlier instances). */
    storedCalls?: number;
    handoffRate: number;
    avgCostUsd: number;
    avgHandleMinutes: number;
    humanCostPerCallUsd: number;
    savingPerCallUsd: number;
    openExceptions: number;
  };
  calls: (Omit<CallRecord, 'transcript' | 'toolCalls'> & { turns: number; tools: number })[];
  exceptions: ExceptionItem[];
  disputes: Dispute[];
  /** Disputes from earlier server runs (Postgres), read-only. */
  earlierDisputes?: (Dispute & {
    origin?: 'back-office' | 'call' | 'person' | 'simulated-mix' | 'simulated-stress';
  })[];
  pending: { callId: string; card: { id: string; title: string } }[];
  lastEventId: number;
}

/**
 * Public origin a bank pack is served on: <subdomain>.<base>. Keeps the current
 * protocol/port when already browsing under the base domain (dev: *.lvh.me:3000),
 * otherwise https. Null when subdomains are not configured.
 */
export function tenantOrigin(
  bank: Pick<BankSummary, 'id' | 'subdomain'>,
  base: string | null | undefined
): string | null {
  if (!base) return null;
  const host = `${bank.subdomain ?? bank.id}.${base}`;
  if (typeof window !== 'undefined') {
    const { protocol, hostname, port } = window.location;
    if (hostname === base || hostname.endsWith(`.${base}`))
      return `${protocol}//${host}${port ? `:${port}` : ''}`;
  }
  return `https://${host}`;
}

/**
 * Bank list + active bank. Re-reads when another tab switches bank.
 * On a bank subdomain (tenantId set) the host is pinned to that bank: `active`
 * is the tenant bank and switchBank navigates to the other bank's subdomain
 * instead of changing the global active bank.
 */
export function useBanks() {
  const [data, setData] = useState<{
    /** Bank this view serves: the tenant bank on a subdomain, else the global active bank. */
    activeId: string;
    /** The global active bank (what the plain service URL serves). */
    globalActiveId?: string;
    tenantId?: string | null;
    tenantBaseDomain?: string | null;
    voiceReady: boolean;
    geminiReady?: boolean;
    banks: BankSummary[];
  } | null>(null);
  const load = useCallback(async () => {
    const json = await (await fetch('/api/banks')).json();
    // Pin the view (switcher check mark included) to the tenant bank on a subdomain.
    setData({ ...json, globalActiveId: json.activeId, activeId: json.tenantId ?? json.activeId });
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  useEvents((e) => {
    if (
      e.type === 'bank.switched' ||
      e.type === 'bank.updated' ||
      e.type === ('bank.registered' as string)
    )
      void load();
  });
  /** Always switches the global active bank (what the plain service URL serves). */
  const setGlobalActive = useCallback(
    async (id: string) => {
      await fetch('/api/banks/active', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id })
      });
      await load();
    },
    [load]
  );
  const switchBank = useCallback(
    async (id: string) => {
      const target = data?.banks.find((b) => b.id === id);
      const origin = target && data?.tenantId ? tenantOrigin(target, data.tenantBaseDomain) : null;
      if (origin && id !== data?.tenantId) {
        const { pathname, search, hash } = window.location;
        const qs = new URLSearchParams(search);
        if (qs.has('bank')) qs.set('bank', id);
        const q = qs.toString();
        window.location.assign(`${origin}${pathname}${q ? `?${q}` : ''}${hash}`);
        return;
      }
      if (data?.tenantId) return; // already on this bank's subdomain
      await setGlobalActive(id);
    },
    [data, setGlobalActive]
  );
  const active = data?.banks.find((b) => b.id === data.activeId);
  return { data, active, switchBank, setGlobalActive, reload: load };
}

/** Live platform events over SSE (one connection per hook use). */
export function useEvents(onEvent: (e: PlatformEvent) => void, since?: number) {
  const ref = useRef(onEvent);
  ref.current = onEvent;
  useEffect(() => {
    const es = new EventSource(
      `/api/events${since !== undefined ? `?since=${since}` : '?since=999999999'}`
    );
    es.onmessage = (m) => {
      try {
        ref.current(JSON.parse(m.data));
      } catch {}
    };
    return () => es.close();
  }, [since]);
}

/** Dashboard snapshot, refreshed (debounced) on every live event. */
export function useSnapshot(bankId?: string) {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const load = useCallback(async () => {
    const q = bankId ? `?bankId=${bankId}` : '';
    setSnap(await (await fetch(`/api/state${q}`)).json());
  }, [bankId]);
  useEffect(() => {
    void load();
  }, [load]);
  useEvents(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void load(), 250);
  });
  return { snap, reload: load };
}

/** Plain-language captions for the call KPIs, shared by Overview and Console. */
export function callCaptions(m: Snapshot['metrics']) {
  const people = m.realCalls ?? m.calls;
  const sim = m.simulatedCalls ?? 0;
  const resolved = Math.round(m.resolutionRate * m.calls);
  const handoff = Math.round(m.handoffRate * m.calls);
  return {
    resolved: `${resolved} of ${m.calls} completed calls, ${handoff} handed to a person`,
    who:
      sim === 0
        ? `all ${people} placed by people`
        : people === 0
          ? `all ${sim} placed by simulated callers`
          : `${people} placed by people, ${sim} by simulated callers`
  };
}
