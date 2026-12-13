'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { EmptyPanel } from '@/components/empty-panel';
import { CodeView } from '@/components/code-view';
import { spoken } from '@/lib/spoken';
import { cn } from '@/lib/utils';
import { ConfirmationCard } from '@/features/platform/confirmation-card';
import { LayerView } from '@/features/platform/layer-view';
import { useBanks } from '@/features/platform/use-platform';
import { VoiceTuningCard } from './voice-tuning-card';
import {
  VOICE_PROVIDERS,
  useAgentSession,
  type VoiceProvider
} from '@/platform/voice/use-agent-session';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

const DECISION_STYLE: Record<string, string> = {
  allow: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400',
  confirm: 'bg-amber-500/15 text-amber-600 dark:text-amber-400',
  deny: 'bg-red-500/15 text-red-600 dark:text-red-400',
  escalate: 'bg-violet-500/15 text-violet-600 dark:text-violet-400'
};

const AGENT_PAGE_PROVIDER: VoiceProvider = 'openai-realtime'; // TEMP: back to 'elevenlabs' once the new key is live

export function AgentStudio() {
  const { data, active } = useBanks();
  const [customerId, setCustomerId] = useState<string>();
  const [lang, setLang] = useState<'tr' | 'en'>('tr');
  const [text, setText] = useState('');
  const [pressing, setPressing] = useState(false);
  // The Voice agent page opens on ElevenLabs (ilker 2026-12-13: most human voice).
  // The phone screen (/call) keeps the bank's own provider until someone picks one here.
  const [provider, setProvider] = useState<VoiceProvider>(AGENT_PAGE_PROVIDER);

  useEffect(() => {
    if (active) {
      setCustomerId(active.demoCustomers[0].id);
      setLang(active.defaultLanguage);
    }
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = useAgentSession({ mode: 'ptt', lang, channel: 'web', customerId, provider });
  const live = v.state === 'live';
  const busy = live || v.state === 'connecting';
  const missingKey =
    data && provider === 'openai-realtime' && !data.voiceReady
      ? 'OPENAI_API_KEY'
      : data && provider === 'gemini-live' && data.geminiReady === false
        ? 'GOOGLE_AI_API_KEY'
        : null;
  const providerInfo = VOICE_PROVIDERS.find((p) => p.id === provider)!;

  // Space bar = push to talk
  const pressingRef = useRef(false);
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.code !== 'Space' ||
        !live ||
        pressingRef.current ||
        (e.target as HTMLElement)?.tagName === 'INPUT'
      )
        return;
      e.preventDefault();
      pressingRef.current = true;
      setPressing(true);
      v.pttDown();
    };
    const up = (e: KeyboardEvent) => {
      if (e.code !== 'Space' || !pressingRef.current) return;
      pressingRef.current = false;
      setPressing(false);
      v.pttUp();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [live, v]);

  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
  }, [v.transcript]);

  const customer = active?.demoCustomers.find((c) => c.id === customerId);

  return (
    <div className='grid gap-4 lg:grid-cols-[280px_1fr_340px]'>
      {/* Left: who is calling */}
      <div className='flex flex-col gap-4'>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Caller</CardTitle>
            <CardDescription>
              Verified by the bank before the agent picks up (auth out of scope).
            </CardDescription>
          </CardHeader>
          <CardContent className='flex flex-col gap-2'>
            {active?.demoCustomers.map((c) => (
              <button
                key={c.id}
                disabled={live}
                onClick={() => setCustomerId(c.id)}
                className={cn(
                  'rounded-lg border p-3 text-left text-sm transition',
                  c.id === customerId ? 'border-primary bg-primary/5' : 'hover:bg-muted',
                  live && 'opacity-60'
                )}
              >
                <div className='font-medium'>{c.name}</div>
                <div className='text-muted-foreground font-mono text-xs'>{c.phone}</div>
                <div className='text-muted-foreground mt-1 text-xs'>
                  {c.scenario[lang] ?? c.scenario.en}
                </div>
              </button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Voice model</CardTitle>
          </CardHeader>
          <CardContent className='flex flex-wrap gap-2'>
            {VOICE_PROVIDERS.map((p) => (
              <Button
                key={p.id}
                size='sm'
                variant={p.id === provider ? 'default' : 'outline'}
                disabled={busy}
                onClick={() => {
                  setProvider(p.id);
                  // One picker: the choice is also the bank's default (phone screen, /call).
                  if (active)
                    void fetch(`/api/banks/${active.id}/voice`, {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ provider: p.id })
                    });
                }}
              >
                {p.label}
              </Button>
            ))}
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Language</CardTitle>
          </CardHeader>
          <CardContent className='flex gap-2'>
            {(active?.languages ?? ['tr', 'en']).map((l) => (
              <Button
                key={l}
                size='sm'
                variant={l === lang ? 'default' : 'outline'}
                disabled={live}
                onClick={() => setLang(l)}
              >
                {l === 'tr' ? '🇹🇷 Türkçe' : '🇺🇸 English'}
              </Button>
            ))}
          </CardContent>
        </Card>
        <Button
          variant='outline'
          nativeButton={false}
          render={<Link href={`/call?bank=${active?.id ?? ''}`} />}
        >
          <Icons.phoneCall className='size-4' /> Simulate a phone call
        </Button>
        <VoiceTuningCard key={provider} bankId={active?.id} disabled={busy} provider={provider} />
      </div>

      {/* Center: the conversation */}
      <Card className='flex h-[calc(100dvh-10rem)] min-h-[32rem] flex-col'>
        {/* Title takes the free width (truncating if it must); status + action wrap below it on
            narrow cards instead of squeezing it into a one-word column */}
        <CardHeader className='flex flex-row flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b'>
          <div className='min-w-[12rem] flex-1'>
            <CardTitle className='truncate text-base'>
              {active ? `${active.persona.name} · ${active.name}` : '…'}
            </CardTitle>
            <CardDescription
              className='truncate'
              title={`${providerInfo.transport} speech-to-speech`}
            >
              {provider === 'openai-realtime' ? active?.voice.model : providerInfo.label} · caller{' '}
              {customer?.name}
            </CardDescription>
          </div>
          <div className='flex shrink-0 items-center gap-2'>
            <SessionState state={v.state} />
            {live ? (
              <Button size='sm' variant='destructive' onClick={v.stop}>
                <Icons.stop className='size-4' /> End
              </Button>
            ) : (
              <Button
                size='sm'
                onClick={() => void v.start()}
                disabled={!customerId || v.state === 'connecting'}
              >
                <Icons.mic className='size-4' />{' '}
                {v.state === 'connecting' ? 'Connecting…' : 'Start session'}
              </Button>
            )}
          </div>
        </CardHeader>
        <div ref={scroller} className='min-h-0 flex-1 space-y-3 overflow-y-auto p-4'>
          {missingKey && (
            <div className='bg-destructive/10 text-destructive flex items-center gap-2 rounded-md px-3 py-2 text-xs'>
              <Icons.alertCircle className='size-3.5 shrink-0' />
              <span>
                Voice is off: <code className='font-mono font-medium'>{missingKey}</code> is not set
                on the server.
              </span>
            </div>
          )}
          {v.error && (
            <div className='rounded-md bg-red-500/10 p-3 text-sm text-red-600'>{v.error}</div>
          )}
          {v.notice && !v.error && (
            <div className='bg-muted flex items-start gap-2 rounded-md border px-3 py-2 text-xs'>
              <Icons.alertCircle className='mt-0.5 size-3.5 shrink-0' />
              <span>{v.notice}</span>
            </div>
          )}
          {v.transcript.length === 0 && !v.error && (
            <div className='flex h-full flex-col items-center justify-center gap-5 text-center'>
              <div className='bg-muted/50 w-full max-w-md rounded-xl border p-4 text-left'>
                <div className='text-muted-foreground text-xs'>Caller on this session</div>
                <div className='mt-1 text-sm font-medium'>{customer?.name}</div>
                <div className='text-muted-foreground mt-1 text-xs'>
                  {customer?.scenario[lang] ?? customer?.scenario.en}
                </div>
                <div className='text-muted-foreground mt-3 text-xs'>
                  {providerInfo.label} · {lang === 'tr' ? 'Türkçe' : 'English'} · every action goes
                  through the policy engine on the right
                </div>
              </div>
              <div className='flex max-w-md flex-col items-center gap-2'>
                <p className='text-muted-foreground text-xs'>
                  {live
                    ? 'Hold the button and talk, or tap a line to send it:'
                    : 'Tap the microphone below to start, then talk or tap a line:'}
                </p>
                <div className='flex flex-wrap justify-center gap-2'>
                  {(lang === 'tr'
                    ? [
                        'Kartımı kaybettim',
                        'Dün gece tanımadığım bir harcama var',
                        'EFT’m neden gitmedi?',
                        'Bir temsilciyle görüşmek istiyorum'
                      ]
                    : [
                        'I lost my card',
                        "There's a charge I don't recognize",
                        'Where is my wire?',
                        'Can I talk to a person?'
                      ]
                  ).map((line) => (
                    <Button
                      key={line}
                      size='sm'
                      variant='outline'
                      disabled={!live}
                      onClick={() => v.sendText(line)}
                    >
                      {line}
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          )}
          {v.transcript
            .filter((t) => t.text || !t.final)
            .map((t) => (
              <div
                key={t.id}
                className={cn('flex', t.role === 'user' ? 'justify-end' : 'justify-start')}
              >
                <div
                  className={cn(
                    'max-w-[80%] rounded-2xl px-4 py-2 text-sm',
                    t.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted',
                    !t.final && 'opacity-70'
                  )}
                >
                  {(t.role === 'user' ? t.text : spoken(t.text)) || '…'}
                </div>
              </div>
            ))}
          {v.pendingConfirmation && (
            <div className='mx-auto max-w-md'>
              <ConfirmationCard
                card={v.pendingConfirmation}
                lang={lang}
                onConfirm={(ok) => void v.confirm(ok)}
              />
            </div>
          )}
        </div>
        <div className='flex flex-col items-center gap-3 border-t p-4'>
          <button
            // Before the session the big button starts it, so there is one obvious thing to press
            disabled={!live && (!customerId || v.state === 'connecting')}
            aria-label={live ? 'Hold to talk' : 'Start session'}
            onClick={() => {
              if (!live) void v.start();
            }}
            onPointerDown={() => {
              if (!live) return;
              setPressing(true);
              v.pttDown();
            }}
            onPointerUp={() => {
              if (!live) return;
              setPressing(false);
              v.pttUp();
            }}
            onPointerLeave={() => {
              if (live && pressing) {
                setPressing(false);
                v.pttUp();
              }
            }}
            className={cn(
              'relative flex size-20 select-none items-center justify-center rounded-full text-white shadow-lg transition-all',
              !live
                ? v.state === 'connecting'
                  ? 'bg-muted-foreground/40 animate-pulse'
                  : 'bg-brand hover:scale-105'
                : pressing
                  ? 'scale-110 bg-red-500'
                  : 'bg-brand hover:scale-105',
              v.agentSpeaking && !pressing && 'ring-4 ring-brand/40'
            )}
          >
            {pressing && (
              <span className='absolute inset-0 animate-ping rounded-full bg-red-500/40' />
            )}
            <Icons.mic className='size-8' />
          </button>
          <div className='text-muted-foreground text-xs'>
            {!live
              ? v.state === 'connecting'
                ? 'Connecting…'
                : 'Tap to start the session'
              : pressing
                ? 'Listening… release to send'
                : v.agentSpeaking
                  ? `${active?.persona.name} is speaking · hold to interrupt`
                  : 'Hold to talk (or space bar)'}
          </div>
          <form
            className='flex w-full max-w-lg gap-2'
            onSubmit={(e) => {
              e.preventDefault();
              if (text.trim()) v.sendText(text.trim());
              setText('');
            }}
          >
            <Input
              disabled={!live}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder='…or type (useful in a noisy room)'
            />
            <Button type='submit' variant='outline' disabled={!live}>
              <Icons.send className='size-4' />
            </Button>
          </form>
        </div>
      </Card>

      {/* Right: what happens under the hood */}
      <div className='flex flex-col gap-4'>
        <Card>
          <CardHeader>
            <CardTitle className='text-base'>Live stack</CardTitle>
            <CardDescription>Each layer lights up as the call passes through it.</CardDescription>
          </CardHeader>
          <CardContent>
            <LayerView callId={v.callId} compact />
          </CardContent>
        </Card>
        <Card className='flex-1'>
          <CardHeader>
            <CardTitle className='text-base'>Tool calls & policy</CardTitle>
            <CardDescription>The model proposes; the policy engine decides.</CardDescription>
          </CardHeader>
          <CardContent className='space-y-2'>
            {v.toolEvents.length === 0 && (
              <EmptyPanel
                icon='shield'
                title='No tool calls yet'
                description='Each action the model proposes appears here with the policy rules that allowed or blocked it.'
              />
            )}
            {v.toolEvents.map((t) => (
              <details key={t.id} className='rounded-md border p-2 text-xs'>
                <summary className='flex cursor-pointer items-center justify-between gap-2'>
                  <code className='font-semibold'>{t.name}</code>
                  {t.decision ? (
                    <span
                      className={cn(
                        'rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase',
                        DECISION_STYLE[t.decision]
                      )}
                    >
                      {t.decision}
                    </span>
                  ) : (
                    <Icons.spinner className='size-3 animate-spin' />
                  )}
                </summary>
                <CodeView
                  lang='json'
                  lineNumbers={false}
                  text={JSON.stringify({ args: t.args, result: t.result })}
                  className='mt-2 max-h-48'
                />
              </details>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

const SESSION_STATE: Record<string, { label: string; dot: string; text: string }> = {
  idle: { label: 'Ready', dot: 'bg-muted-foreground/50', text: 'text-muted-foreground' },
  connecting: { label: 'Connecting', dot: 'bg-amber-500 animate-pulse', text: 'text-foreground' },
  live: { label: 'Live', dot: 'bg-emerald-500 animate-pulse', text: 'text-foreground' },
  ended: { label: 'Ended', dot: 'bg-muted-foreground/50', text: 'text-muted-foreground' },
  error: { label: 'Error', dot: 'bg-destructive', text: 'text-destructive' }
};

/** A quiet status dot instead of the raw lowercase state string in a badge. */
function SessionState({ state }: { state: string }) {
  const s = SESSION_STATE[state] ?? SESSION_STATE.idle;
  return (
    <span
      role='status'
      className={cn('inline-flex items-center gap-1.5 px-1 text-xs font-medium', s.text)}
    >
      <span className={cn('size-1.5 rounded-full', s.dot)} />
      {s.label}
    </span>
  );
}
