'use client';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Icons } from '@/components/icons';
import { EmptyPanel } from '@/components/empty-panel';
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

export function AgentStudio() {
  const { data, active } = useBanks();
  const [customerId, setCustomerId] = useState<string>();
  const [lang, setLang] = useState<'tr' | 'en'>('tr');
  const [text, setText] = useState('');
  const [pressing, setPressing] = useState(false);
  const [provider, setProvider] = useState<VoiceProvider>('openai-realtime');

  useEffect(() => {
    if (active) {
      setCustomerId(active.demoCustomers[0].id);
      setLang(active.defaultLanguage);
    }
  }, [active?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const v = useAgentSession({ mode: 'ptt', lang, channel: 'web', customerId, provider });
  const live = v.state === 'live';
  const busy = live || v.state === 'connecting';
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
                onClick={() => setProvider(p.id)}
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
        <VoiceTuningCard bankId={active?.id} disabled={busy} />
      </div>

      {/* Center: the conversation */}
      <Card className='flex h-[calc(100dvh-10rem)] min-h-[32rem] flex-col'>
        <CardHeader className='flex flex-row items-center justify-between gap-2 border-b'>
          <div>
            <CardTitle className='text-base'>
              {active ? `${active.persona.name} · ${active.name}` : '…'}
            </CardTitle>
            <CardDescription>
              {provider === 'gemini-live' ? 'Gemini Live' : active?.voice.model} ·{' '}
              {providerInfo.transport} speech-to-speech · {customer?.name}
            </CardDescription>
          </div>
          <div className='flex items-center gap-2'>
            {data && provider === 'openai-realtime' && !data.voiceReady && (
              <Badge variant='destructive'>OPENAI_API_KEY missing</Badge>
            )}
            {data && provider === 'gemini-live' && data.geminiReady === false && (
              <Badge variant='destructive'>GOOGLE_AI_API_KEY missing</Badge>
            )}
            <Badge
              variant={live ? 'default' : 'secondary'}
              className={cn(live && 'bg-emerald-600')}
            >
              {v.state}
            </Badge>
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
          {v.error && (
            <div className='rounded-md bg-red-500/10 p-3 text-sm text-red-600'>{v.error}</div>
          )}
          {v.transcript.length === 0 && !v.error && (
            <div className='text-muted-foreground flex h-full flex-col items-center justify-center gap-2 text-center text-sm'>
              <Icons.mic className='size-8 opacity-40' />
              <p>Start a session, then hold the button (or the space bar) and talk.</p>
              <p className='text-xs'>
                Try: “{lang === 'tr' ? 'Kartımı kaybettim' : 'I lost my card'}” · “
                {lang === 'tr'
                  ? 'Dün gece tanımadığım bir harcama var'
                  : "There's a charge I don't recognize"}
                ” · “{lang === 'tr' ? 'EFT’m neden gitmedi?' : 'Where is my wire?'}”
              </p>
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
                  {t.text || '…'}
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
            disabled={!live}
            onPointerDown={() => {
              setPressing(true);
              v.pttDown();
            }}
            onPointerUp={() => {
              setPressing(false);
              v.pttUp();
            }}
            onPointerLeave={() => {
              if (pressing) {
                setPressing(false);
                v.pttUp();
              }
            }}
            className={cn(
              'relative flex size-20 select-none items-center justify-center rounded-full text-white shadow-lg transition-all',
              !live
                ? 'bg-muted-foreground/30'
                : pressing
                  ? 'scale-110 bg-red-500'
                  : 'bg-[#2EC4B6] hover:scale-105',
              v.agentSpeaking && !pressing && 'ring-4 ring-[#2EC4B6]/40'
            )}
          >
            {pressing && (
              <span className='absolute inset-0 animate-ping rounded-full bg-red-500/40' />
            )}
            <Icons.mic className='size-8' />
          </button>
          <div className='text-muted-foreground text-xs'>
            {!live
              ? 'Not connected'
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
                <pre className='bg-muted mt-2 max-h-48 overflow-auto rounded p-2 text-[10px]'>
                  {JSON.stringify({ args: t.args, result: t.result }, null, 2)}
                </pre>
              </details>
            ))}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
