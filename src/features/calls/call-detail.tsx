'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { CodeView } from '@/components/code-view';
import { spoken } from '@/lib/spoken';
import { cn } from '@/lib/utils';
import { useBanks, useEvents } from '@/features/platform/use-platform';
import type { AuditEvent, CallRecord, PolicyRuleResult } from '@/platform/runtime/types';
import { callCost, durationMs, fmtDuration, usd } from './format';

interface Detail {
  call: CallRecord;
  events: AuditEvent[];
  source: 'memory' | 'db';
}

const DEC: Record<string, string> = {
  allow: 'text-emerald-600',
  confirm: 'text-amber-600',
  deny: 'text-red-600',
  escalate: 'text-violet-600'
};

type Row =
  | { kind: 'say'; id: string; at: string; role: string; text: string; via: string }
  | {
      kind: 'tool';
      id: string;
      at: string;
      name: string;
      args: unknown;
      decision?: string;
      rules?: PolicyRuleResult[];
      latencyMs?: number;
      result?: unknown;
    }
  | { kind: 'latency'; id: string; at: string; turn: number; ms: number; from: string }
  | { kind: 'note'; id: string; at: string; text: string; tone: 'info' | 'warn' | 'error' };

function buildTimeline(call: CallRecord, events: AuditEvent[]): Row[] {
  const rows: Row[] = [];
  const browserSays = call.transcript.filter((t) => t.role !== 'system');
  if (browserSays.length) {
    for (const t of call.transcript)
      rows.push({ kind: 'say', id: t.id, at: t.at, role: t.role, text: t.text, via: 'client' });
  } else {
    // Browser transcript missing (tab closed, network): fall back to the server sideband.
    for (const e of events)
      if (
        e.source === 'sideband' &&
        (e.type === 'conversation.item.input_audio_transcription.completed' ||
          e.type === 'response.output_audio_transcript.done')
      )
        rows.push({
          kind: 'say',
          id: `a${e.id}`,
          at: e.at,
          role: String(e.data.role ?? 'agent'),
          text: String(e.data.transcript ?? ''),
          via: 'sideband'
        });
  }
  for (const t of call.toolCalls)
    rows.push({
      kind: 'tool',
      id: t.id,
      at: t.at,
      name: t.name,
      args: t.args,
      decision: t.decision,
      rules: t.rules,
      latencyMs: t.latencyMs,
      result: t.result
    });
  for (const e of events) {
    const d = e.data as Record<string, any>;
    if (e.type === 'turn.latency')
      rows.push({
        kind: 'latency',
        id: `a${e.id}`,
        at: e.at,
        turn: Number(d.turn),
        ms: Number(d.latencyMs),
        from: String(d.from ?? '')
      });
    else if (e.type === 'confirmation.requested')
      rows.push({
        kind: 'note',
        id: `a${e.id}`,
        at: e.at,
        tone: 'info',
        text: `Confirmation requested: ${d.card?.title ?? ''}`
      });
    else if (e.type === 'confirmation.resolved')
      rows.push({
        kind: 'note',
        id: `a${e.id}`,
        at: e.at,
        tone: d.approved ? 'info' : 'warn',
        text: `Customer ${d.approved ? 'confirmed' : 'declined'} via ${d.via}`
      });
    else if (e.type === 'exception.created')
      rows.push({
        kind: 'note',
        id: `a${e.id}`,
        at: e.at,
        tone: 'warn',
        text: `Exception for a human: ${d.exception?.title ?? ''}`
      });
    else if (e.source === 'sideband' && e.type === 'error')
      rows.push({
        kind: 'note',
        id: `a${e.id}`,
        at: e.at,
        tone: 'error',
        text: `Model error: ${d.error?.message ?? JSON.stringify(d.error)}`
      });
  }
  return rows.sort((a, b) => a.at.localeCompare(b.at));
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <div className='text-muted-foreground text-[11px] uppercase'>{label}</div>
      <div className='text-sm font-medium'>{children}</div>
    </div>
  );
}

/** Calls stored before the demo banks were renamed still carry the old ids. */
const RETIRED_BANKS: Record<string, string> = {
  bogazici: 'Boğaziçi Bank',
  harbor: 'Harbor Trust Bank'
};

export function CallDetail({ id, initial }: { id: string; initial: Detail }) {
  const [detail, setDetail] = useState<Detail>(initial);
  const [audioKey, setAudioKey] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await fetch(`/api/calls/${id}`);
      if (!r.ok) return;
      const next = (await r.json()) as Detail;
      setDetail((prev) => {
        if (!prev.call.hasRecording && next.call.hasRecording) setAudioKey((k) => k + 1);
        return next;
      });
    } catch {}
  }, [id]);

  useEvents((e) => {
    if (e.callId === id) void load();
  });
  // The recording and the final usage arrive just after the call ends: poll briefly.
  const { call, events } = detail;
  const endedAt = call.endedAt;
  const hasRecording = !!call.hasRecording;
  const sidebandOpen = call.sideband === 'connected';
  useEffect(() => {
    const settling = () =>
      !endedAt || sidebandOpen || (!hasRecording && Date.now() - Date.parse(endedAt) < 30_000);
    if (!settling()) return;
    const t = setInterval(() => {
      if (settling()) void load();
      else clearInterval(t);
    }, 3000);
    return () => clearInterval(t);
  }, [endedAt, hasRecording, sidebandOpen, load]);

  // Times and live durations depend on the viewer's clock/timezone: render after mount.
  const { data: banks } = useBanks();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const timeline = useMemo(() => buildTimeline(call, events), [call, events]);
  const cost = callCost(call);
  const bankName =
    banks?.banks.find((b) => b.id === call.bankId)?.name ??
    RETIRED_BANKS[call.bankId] ??
    call.bankId;
  const latencies = timeline.filter((r) => r.kind === 'latency').map((r) => r.ms);
  const avgLatency = latencies.length
    ? Math.round(latencies.reduce((s, x) => s + x, 0) / latencies.length)
    : null;

  if (!mounted) return <p className='text-muted-foreground text-sm'>Loading call {id}…</p>;

  return (
    <div className='flex flex-col gap-4'>
      <div className='text-xs'>
        <Link href='/dashboard/calls' className='text-primary hover:underline'>
          ← All calls
        </Link>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className='flex flex-wrap items-center gap-2 text-base'>
            {call.simulated
              ? `Simulated caller · ${call.simPersona ?? call.customerName}`
              : `Call with ${call.customerName}`}
            {call.simulated && (
              <Badge variant='outline' className='text-[10px]'>
                {call.simSlice === 'mix' ? 'simulated · routine mix' : 'simulated · stress test'}
              </Badge>
            )}
            {!call.endedAt ? (
              <Badge className='bg-emerald-600 text-[10px]'>LIVE</Badge>
            ) : (
              <Badge variant='secondary' className='text-[10px]'>
                {call.outcome}
              </Badge>
            )}
          </CardTitle>
          <CardDescription className='font-mono text-xs'>
            {call.id}
            {call.providerCallId ? ` · ${call.providerCallId}` : ''}
            {detail.source === 'db' ? ' · from database' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent className='grid gap-4 sm:grid-cols-3 lg:grid-cols-6'>
          <Field label='Bank'>{bankName}</Field>
          <Field label='Channel'>
            {call.channel} · {call.mode} · {call.lang}
          </Field>
          <Field label='Provider / model'>
            {call.provider} · {call.model}
          </Field>
          <Field label='Started'>{new Date(call.startedAt).toLocaleString()}</Field>
          <Field label='Duration'>{fmtDuration(durationMs(call))}</Field>
          <Field label={cost.real ? 'Cost (real, from usage)' : 'Cost (estimate)'}>
            {usd(cost.usd)}
            {cost.real && (
              <span className='text-muted-foreground ml-1 text-[11px]'>
                est. {usd(call.costUsd)}
              </span>
            )}
          </Field>
          {call.usage && (
            <Field label='Tokens (audio in/out · text in/out)'>
              <span className='tabular-nums'>
                {call.usage.audioInTokens}/{call.usage.audioOutTokens} · {call.usage.textInTokens}/
                {call.usage.textOutTokens}
              </span>
            </Field>
          )}
          <Field label='Avg turn latency'>{avgLatency !== null ? `${avgLatency} ms` : '–'}</Field>
          <Field label='Server sideband'>
            {call.sideband ??
              (call.provider === 'openai-realtime'
                ? 'not connected'
                : 'not used (latency measured in the browser)')}
          </Field>
          <Field label='Tool calls'>{call.toolCalls.length}</Field>
          <Field label='Resolved intents'>{call.resolvedIntents.join(', ') || '–'}</Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Recording</CardTitle>
          <CardDescription>
            {call.provider === 'elevenlabs'
              ? 'Caller and agent mixed (from ElevenLabs).'
              : 'Stereo: left channel = customer, right channel = agent.'}
            {call.recordingStorage
              ? ` Saved in ${call.recordingStorage === 'gcs' ? 'Google Cloud Storage' : call.recordingStorage === 'memory' ? 'server memory (lost on restart)' : call.recordingStorage}.`
              : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          {call.hasRecording ? (
            <audio
              key={audioKey}
              controls
              preload='metadata'
              className='w-full'
              src={call.recordingUrl ?? `/api/calls/${call.id}/recording`}
            />
          ) : (
            <p className='text-muted-foreground text-sm'>
              {call.endedAt
                ? 'No recording for this call (the browser did not upload one).'
                : 'Recording in progress; it is uploaded when the call ends.'}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Timeline</CardTitle>
          <CardDescription>
            Transcript merged with tool calls, policy decisions, confirmations and per-turn latency
            (end of customer speech to first agent audio).
          </CardDescription>
        </CardHeader>
        <CardContent className='space-y-2'>
          {timeline.length === 0 && <p className='text-muted-foreground text-sm'>Nothing yet.</p>}
          {timeline.map((r) => {
            const time = (
              <span className='text-muted-foreground mr-2 font-mono text-[10px] tabular-nums'>
                {new Date(r.at).toLocaleTimeString()}
              </span>
            );
            if (r.kind === 'say')
              return (
                <div key={r.id} className='text-sm'>
                  {time}
                  <span
                    className={cn(
                      'mr-2 text-xs font-semibold uppercase',
                      r.role === 'user'
                        ? 'text-primary'
                        : r.role === 'system'
                          ? 'text-muted-foreground'
                          : 'text-brand'
                    )}
                  >
                    {r.role === 'user' ? 'Customer' : r.role === 'system' ? 'System' : 'Agent'}
                  </span>
                  {r.role === 'user' ? r.text : spoken(r.text)}
                  {r.via === 'sideband' && (
                    <span className='text-muted-foreground ml-1 text-[10px]'>(server)</span>
                  )}
                </div>
              );
            if (r.kind === 'latency')
              return (
                <div key={r.id} className='text-muted-foreground text-xs'>
                  {time}⏱ turn {r.turn}: {r.ms} ms
                  <span className='ml-1 opacity-70'>({r.from} → first agent audio)</span>
                </div>
              );
            if (r.kind === 'note')
              return (
                <div
                  key={r.id}
                  className={cn(
                    'text-xs',
                    r.tone === 'error'
                      ? 'text-red-600'
                      : r.tone === 'warn'
                        ? 'text-amber-600'
                        : 'text-muted-foreground'
                  )}
                >
                  {time}
                  {r.text}
                </div>
              );
            return (
              <div key={r.id} className='bg-muted/50 rounded-md border p-2 font-mono text-xs'>
                <div className='flex items-center justify-between gap-2'>
                  <span>
                    {time}⚙ {r.name}{' '}
                    <span className='text-muted-foreground'>{JSON.stringify(r.args)}</span>
                  </span>
                  <span className={cn('font-semibold uppercase', DEC[r.decision ?? 'allow'])}>
                    {r.decision ?? 'allow'} · {r.latencyMs ?? '…'}ms
                  </span>
                </div>
                {r.rules?.map((rule) => (
                  <div
                    key={rule.id}
                    className={cn('pl-3', rule.passed ? 'text-muted-foreground' : 'text-red-600')}
                  >
                    {rule.passed ? '✓' : '✗'} {rule.id}{' '}
                    <span className='opacity-70'>({rule.detail})</span>
                  </div>
                ))}
                {r.result !== undefined && (
                  <details className='mt-1'>
                    <summary className='text-muted-foreground cursor-pointer'>result</summary>
                    <CodeView
                      lang='json'
                      lineNumbers={false}
                      text={JSON.stringify(r.result)}
                      className='mt-1 max-h-72'
                    />
                  </details>
                )}
              </div>
            );
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Audit log ({events.length} events)</CardTitle>
          <CardDescription>
            Server-side and independent of the browser: platform events, model events from the
            sideband, storage. {detail.source === 'db' ? 'Loaded from Postgres.' : ''}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <details>
            <summary className='cursor-pointer text-sm font-medium'>Show raw events</summary>
            <div className='mt-2 max-h-[60vh] space-y-1 overflow-y-auto font-mono text-[11px]'>
              {events.map((e) => (
                <details key={e.id} className='rounded border px-2 py-1'>
                  <summary className='cursor-pointer'>
                    <span className='text-muted-foreground'>
                      {new Date(e.at).toLocaleTimeString()}
                    </span>{' '}
                    [{e.source}] {e.type}
                  </summary>
                  <CodeView
                    lang='json'
                    lineNumbers={false}
                    text={JSON.stringify(e.data ?? null)}
                    className='my-1 max-h-72'
                  />
                </details>
              ))}
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
