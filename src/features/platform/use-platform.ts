'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { CallRecord, ExceptionItem, PlatformEvent } from '@/platform/runtime/types';
import type { Dispute } from '@/platform/domain/types';

export interface BankSummary {
  id: string;
  name: string;
  country: 'TR' | 'US';
  currency: string;
  languages: ('tr' | 'en')[];
  defaultLanguage: 'tr' | 'en';
  theme: { primary: string; accent: string };
  persona: { name: string };
  adapter: string;
  voice: { provider: string; model: string; voice: string; costPerMinuteUsd: number };
  actions: string[];
  demoCustomers: {
    id: string;
    name: string;
    phone: string;
    scenario: { tr?: string; en?: string };
  }[];
}

export interface Snapshot {
  bankId: string;
  activeId: string;
  metrics: {
    calls: number;
    live: number;
    resolutionRate: number;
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
  pending: { callId: string; card: { id: string; title: string } }[];
  lastEventId: number;
}

/** Bank list + active bank. Re-reads when another tab switches bank. */
export function useBanks() {
  const [data, setData] = useState<{
    activeId: string;
    voiceReady: boolean;
    geminiReady?: boolean;
    banks: BankSummary[];
  } | null>(null);
  const load = useCallback(async () => setData(await (await fetch('/api/banks')).json()), []);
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
  const switchBank = useCallback(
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
  const active = data?.banks.find((b) => b.id === data.activeId);
  return { data, active, switchBank, reload: load };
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
