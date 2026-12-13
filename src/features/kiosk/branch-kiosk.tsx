'use client';

import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icons } from '@/components/icons';
import { FALLBACK_TINT, toCallBank, type BankApiShape } from '@/features/call/lib/bank-display';
import type { CallBank, CallLang } from '@/features/call/lib/types';
import { useAgentSession, type VoiceProvider } from '@/platform/voice/use-agent-session';
import { KIOSK_JOBS, KIOSK_UI, tellerRequest, type KioskCustomer } from './kiosk-copy';
import { pickUtterance, screenItems } from './screen-items';

type Step = 'welcome' | 'session' | 'teller' | 'done';

interface KioskBank extends CallBank {
  customers: KioskCustomer[];
}

function pickProvider(pack?: string): VoiceProvider {
  const p = (pack ?? '').toLowerCase();
  if (p.startsWith('gemini')) return 'gemini-live';
  if (p.startsWith('eleven')) return 'elevenlabs';
  return 'openai-realtime';
}

export function BranchKiosk({ bankParam, langParam }: { bankParam?: string; langParam?: string }) {
  const [bank, setBank] = useState<KioskBank | null>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await fetch('/api/banks', { cache: 'no-store' });
      const d = (await r.json()) as { activeId: string; banks: BankApiShape[] };
      const wanted = bankParam
        ? d.banks.find(
            (x) => x.id === bankParam || x.country.toLowerCase() === bankParam.toLowerCase()
          )
        : undefined;
      // The bank travels with the session (bankId), so the kiosk never switches the active bank.
      const b = wanted ?? d.banks.find((x) => x.id === d.activeId) ?? d.banks[0];
      if (alive && b) setBank({ ...toCallBank(b), customers: b.demoCustomers ?? [] });
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [bankParam]);

  if (!bank) return <Frame tint={FALLBACK_TINT} />;
  const lang: CallLang =
    (langParam === 'en' || langParam === 'tr') && bank.languages.includes(langParam)
      ? langParam
      : bank.defaultLanguage;
  return <Kiosk key={`${bank.id}-${lang}`} bank={bank} initialLang={lang} />;
}

function Frame({ tint, children }: { tint: [string, string]; children?: React.ReactNode }) {
  return (
    <div
      className='call-root fixed inset-0 flex flex-col overflow-hidden text-white'
      style={{
        background: `linear-gradient(160deg, ${tint[0]} 0%, ${tint[1]} 70%)`
      }}
    >
      {children}
    </div>
  );
}

function Kiosk({ bank, initialLang }: { bank: KioskBank; initialLang: CallLang }) {
  const [lang, setLang] = useState<CallLang>(initialLang);
  const [customer, setCustomer] = useState<KioskCustomer | null>(null);
  const [step, setStep] = useState<Step>('welcome');
  const [queue, setQueue] = useState<string | null>(null);
  const [answering, setAnswering] = useState(false);

  const v = useAgentSession({
    mode: 'hands-free',
    lang,
    channel: 'web',
    customerId: customer?.id,
    bankId: bank.id,
    provider: pickProvider(bank.voiceProvider)
  });
  // The voice hook returns a fresh object each render; effects and handlers read it via a ref.
  const vRef = useRef(v);
  useEffect(() => {
    vRef.current = v;
  });

  // Start once the simulated ID step has put a customer on the session.
  const pendingStart = useRef(false);
  useEffect(() => {
    if (!pendingStart.current || !customer) return;
    pendingStart.current = false;
    void vRef.current.start();
  }, [customer]);

  // A request tapped on the welcome screen is sent once the agent has greeted the customer.
  const [firstJob, setFirstJob] = useState<number | null>(null);
  const greeted = v.transcript.some((l) => l.role === 'agent' && l.final);
  useEffect(() => {
    if (step !== 'session' || firstJob === null || v.state !== 'live') return;
    if (!greeted || v.agentSpeaking) return;
    const t = setTimeout(() => {
      vRef.current.sendText(KIOSK_JOBS[firstJob].say[lang]);
      setFirstJob(null);
    }, 400);
    return () => clearTimeout(t);
  }, [step, firstJob, v.state, greeted, v.agentSpeaking, lang]);

  const identify = (c: KioskCustomer) => {
    pendingStart.current = true;
    setQueue(null);
    setCustomer(c);
    setStep('session');
  };

  // Handoff: the platform moved the session to the bank's human queue.
  const handoff = useMemo(() => {
    for (const e of v.toolEvents) {
      const r = e.result as
        | {
            status?: string;
            queue?: string;
            handoff?: { status?: string; queue?: string };
          }
        | undefined;
      if (r?.handoff?.status === 'transferred') return r.handoff.queue ?? '';
      if (e.name === 'human_handoff' && r?.status === 'transferred') return r.queue ?? '';
    }
    return null;
  }, [v.toolEvents]);

  useEffect(() => {
    if (step !== 'session' || handoff === null) return;
    const t = setTimeout(() => {
      setQueue(handoff);
      setStep('teller');
    }, 0);
    return () => clearTimeout(t);
  }, [step, handoff]);

  // On the ticket screen the agent finishes its closing line, then the microphone closes.
  const tellerSince = useRef<number | null>(null);
  useEffect(() => {
    if (step !== 'teller') {
      tellerSince.current = null;
      return;
    }
    tellerSince.current ??= Date.now();
    const since = Date.now() - tellerSince.current;
    const wait = v.agentSpeaking ? 12_000 - since : Math.max(0, 3000 - since);
    const t = setTimeout(() => vRef.current.stop(), Math.max(0, wait) + 600);
    return () => clearTimeout(t);
  }, [step, v.agentSpeaking]);

  // The agent said goodbye (end_call) or the line dropped.
  useEffect(() => {
    if (step !== 'session' || v.state !== 'ended' || handoff !== null) return;
    const t = setTimeout(() => setStep('done'), 0);
    return () => clearTimeout(t);
  }, [step, v.state, handoff]);

  const reset = () => {
    vRef.current.stop();
    setCustomer(null);
    setQueue(null);
    setFirstJob(null);
    setStep('welcome');
  };

  const confirm = async (ok: boolean) => {
    setAnswering(true);
    try {
      await vRef.current.confirm(ok);
    } finally {
      setAnswering(false);
    }
  };

  // Records from the latest lookup go on the screen; several of them become a touch choice.
  const items = useMemo(() => {
    const last = [...v.toolEvents].reverse().find((e) => e.result !== undefined);
    return last ? screenItems(last.result, lang) : [];
  }, [v.toolEvents, lang]);
  // What the agent handed to the human queue with the transfer.
  const tellerBrief = useMemo(() => {
    const h = [...v.toolEvents].reverse().find((e) => e.name === 'human_handoff');
    const s = (h?.args as { summary?: unknown } | undefined)?.summary;
    return typeof s === 'string' && s.trim() ? s.trim() : null;
  }, [v.toolEvents]);

  const lines = v.transcript.filter((l) => l.role !== 'system' && l.text.trim());
  const agentLine = [...lines].reverse().find((l) => l.role === 'agent')?.text;
  const userLine = [...lines].reverse().find((l) => l.role === 'user')?.text;
  const live = v.state === 'live';
  const T = KIOSK_UI[lang];
  const persona = bank.personaName ?? T.fallbackPersona;

  return (
    <Frame tint={bank.tint}>
      <header className='flex items-center justify-between gap-4 px-6 pt-5 sm:px-10'>
        <div className='flex items-center gap-3'>
          {bank.logo ? (
            <span className='flex size-11 items-center justify-center overflow-hidden rounded-full bg-white'>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={bank.logo} alt='' className='size-8 object-contain' />
            </span>
          ) : null}
          <div>
            <p className='text-lg leading-tight font-semibold'>{bank.name}</p>
            <p className='text-sm text-white/60'>{T.subtitle}</p>
          </div>
        </div>
        <div className='flex items-center gap-2'>
          {step === 'welcome' && bank.languages.length > 1 ? (
            <div className='flex rounded-full bg-white/10 p-1 text-sm'>
              {(['tr', 'en'] as const)
                .filter((l) => bank.languages.includes(l))
                .map((l) => (
                  <button
                    key={l}
                    type='button'
                    onClick={() => setLang(l)}
                    aria-pressed={lang === l}
                    className={`rounded-full px-4 py-1.5 font-medium transition ${lang === l ? 'bg-white text-black' : 'text-white/70'}`}
                  >
                    {l === 'tr' ? 'Türkçe' : 'English'}
                  </button>
                ))}
            </div>
          ) : null}
          {step === 'welcome' ? (
            <Link
              href='/dashboard/overview'
              className='rounded-full bg-white/10 px-4 py-2 text-sm text-white/70 transition hover:bg-white/15'
            >
              {T.exit}
            </Link>
          ) : (
            <button
              type='button'
              onClick={reset}
              className='rounded-full bg-white/10 px-4 py-2 text-sm text-white/80 transition hover:bg-white/15'
            >
              {step === 'session' ? T.finish : T.startOver}
            </button>
          )}
        </div>
      </header>

      {step === 'welcome' && (
        <main className='animate-in fade-in mx-auto grid w-full max-w-7xl flex-1 items-center gap-8 overflow-y-auto px-6 pb-8 duration-500 sm:px-10 lg:grid-cols-[1fr_27rem]'>
          <div>
            <h1 className='text-4xl font-semibold tracking-tight text-balance sm:text-6xl'>
              {T.headline(persona)}
            </h1>
            <p className='mt-4 max-w-2xl text-lg text-white/70 sm:text-xl'>{T.intro}</p>
            <p className='mt-8 text-sm font-medium text-white/60'>{T.jobsWelcome}</p>
            <div className='mt-3 grid max-w-2xl gap-3 sm:grid-cols-2'>
              {KIOSK_JOBS.map((j, n) => (
                <button
                  key={j.label.en}
                  type='button'
                  aria-pressed={firstJob === n}
                  onClick={() => setFirstJob(firstJob === n ? null : n)}
                  className={`flex items-center justify-between gap-3 rounded-2xl px-5 py-4 text-left text-lg font-medium transition active:scale-[0.98] ${firstJob === n ? 'bg-white text-black' : 'bg-white/10 hover:bg-white/15'}`}
                >
                  {j.label[lang]}
                  {firstJob === n ? <Icons.check className='size-5 shrink-0' /> : null}
                </button>
              ))}
            </div>
          </div>
          <section
            aria-label={T.idTitle}
            className='rounded-3xl bg-black/30 p-6 ring-1 ring-white/10'
          >
            <div className='flex items-center justify-between gap-3'>
              <h2 className='text-xl font-medium'>{T.idTitle}</h2>
              <span className='shrink-0 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold tracking-wide uppercase'>
                {T.simulated}
              </span>
            </div>
            <div className='mt-5 grid grid-cols-2 gap-3'>
              <div className='flex flex-col items-center gap-3 rounded-2xl bg-white/5 p-4 text-center'>
                <span className='relative flex size-20 items-center justify-center'>
                  <span className='absolute inset-0 animate-ping rounded-full bg-white/10 [animation-duration:2.4s]' />
                  <span className='absolute inset-3 rounded-full ring-1 ring-white/25' />
                  <Icons.creditCard className='relative size-9' />
                </span>
                <span className='text-sm text-white/70'>{T.readerNfc}</span>
              </div>
              <div className='flex flex-col items-center gap-3 rounded-2xl bg-white/5 p-4 text-center'>
                <span className='relative flex size-20 items-center justify-center rounded-2xl ring-1 ring-white/25'>
                  <span className='absolute inset-x-2 top-1/2 h-px animate-pulse bg-white/60' />
                  <Icons.user className='size-9 text-white/80' />
                </span>
                <span className='text-sm text-white/70'>{T.readerCam}</span>
              </div>
            </div>
            <p className='mt-4 text-sm text-white/60'>{T.idNote}</p>
            <div className='mt-5 grid gap-3'>
              {bank.customers.map((c) => (
                <button
                  key={c.id}
                  type='button'
                  onClick={() => identify(c)}
                  className='flex items-center gap-3 rounded-2xl bg-white px-5 py-4 text-left text-black transition hover:bg-white/90 active:scale-[0.98]'
                >
                  <Icons.user className='size-6 shrink-0' />
                  <span>
                    <span className='block text-lg leading-tight font-semibold'>{c.name}</span>
                    <span className='block text-sm text-black/55'>{T.tapId}</span>
                  </span>
                </button>
              ))}
              {bank.customers.length === 0 && <p className='text-white/70'>{T.noCustomers}</p>}
            </div>
          </section>
        </main>
      )}

      {step === 'session' && (
        <main className='mx-auto grid w-full max-w-6xl flex-1 gap-6 overflow-hidden px-6 pt-6 pb-8 sm:px-10 lg:grid-cols-[1fr_22rem]'>
          <section className='flex min-h-0 flex-col justify-between gap-6'>
            <div className='flex items-center gap-3 text-sm text-white/70'>
              <span
                className={`size-3 rounded-full ${live ? 'bg-call-accept animate-pulse' : 'bg-white/40'}`}
              />
              {v.state === 'error'
                ? T.error
                : !live
                  ? T.connecting
                  : v.muted
                    ? T.micOff
                    : v.agentSpeaking
                      ? T.speaking(persona)
                      : v.userSpeaking
                        ? T.hearing
                        : T.listening}
              {customer ? (
                <span className='ml-auto rounded-full bg-white/10 px-3 py-1 text-xs'>
                  {customer.name} · {T.simulatedId}
                </span>
              ) : null}
            </div>

            <div className='min-h-0 flex-1 overflow-y-auto'>
              {v.pendingConfirmation ? (
                <div className='animate-in fade-in slide-in-from-bottom-3 rounded-3xl bg-white p-7 text-black shadow-2xl duration-300'>
                  <p className='flex items-center gap-2 text-sm font-semibold tracking-wide uppercase'>
                    <Icons.shield className='size-5' /> {T.check}
                  </p>
                  <h2 className='mt-2 text-3xl font-semibold tracking-tight'>
                    {v.pendingConfirmation.title}
                  </h2>
                  <dl className='mt-5 divide-y divide-black/10'>
                    {v.pendingConfirmation.lines.map((l) => (
                      <div key={l.label} className='flex justify-between gap-6 py-3 text-xl'>
                        <dt className='text-black/55'>{l.label}</dt>
                        <dd className='text-right font-mono font-semibold'>{l.value}</dd>
                      </div>
                    ))}
                  </dl>
                  <p className='mt-4 text-base text-black/60 italic'>
                    “{v.pendingConfirmation.readback}”
                  </p>
                  <div className='mt-6 grid grid-cols-2 gap-4'>
                    <button
                      type='button'
                      disabled={answering}
                      onClick={() => void confirm(false)}
                      className='rounded-2xl bg-black/10 py-5 text-xl font-semibold transition active:scale-[0.98] disabled:opacity-50'
                    >
                      {T.cancel}
                    </button>
                    <button
                      type='button'
                      disabled={answering}
                      onClick={() => void confirm(true)}
                      className='bg-call-accept flex items-center justify-center gap-2 rounded-2xl py-5 text-xl font-semibold text-white transition active:scale-[0.98] disabled:opacity-50'
                    >
                      <Icons.check className='size-6' /> {T.confirm}
                    </button>
                  </div>
                </div>
              ) : (
                <div aria-live='polite' className='flex h-full flex-col justify-center gap-5'>
                  <p className='text-3xl leading-snug font-medium text-balance sm:text-4xl'>
                    {agentLine ?? (live || v.state === 'error' ? '' : T.wait)}
                  </p>
                  {v.state === 'error' ? (
                    <button
                      type='button'
                      onClick={() => void v.start()}
                      className='self-start rounded-2xl bg-white px-5 py-4 text-lg font-semibold text-black transition hover:bg-white/90'
                    >
                      {T.retry}
                    </button>
                  ) : null}
                  {userLine ? (
                    <p className='text-xl text-white/50'>
                      <span className='mr-2 text-sm tracking-wide uppercase'>{T.you}</span>
                      {userLine}
                    </p>
                  ) : null}
                  {items.length > 0 ? (
                    <div className='animate-in fade-in slide-in-from-bottom-2 grid gap-3 duration-300 sm:grid-cols-2'>
                      {items.map((it) => (
                        <button
                          key={it.position}
                          type='button'
                          disabled={!live || items.length < 2}
                          onClick={() => v.sendText(pickUtterance(it.position, lang))}
                          className='rounded-2xl bg-white p-5 text-left text-black transition enabled:hover:bg-white/90 enabled:active:scale-[0.98]'
                        >
                          <dl className='space-y-1.5'>
                            {it.fields.map((f, n) => (
                              <div key={f.label} className='flex justify-between gap-4'>
                                <dt className='text-sm text-black/55'>{f.label}</dt>
                                <dd
                                  className={`text-right ${n === 0 ? 'text-lg font-semibold' : 'font-mono text-sm font-medium'}`}
                                >
                                  {f.value}
                                </dd>
                              </div>
                            ))}
                          </dl>
                          {items.length > 1 ? (
                            <p className='mt-3 text-sm font-semibold'>{T.choose}</p>
                          ) : null}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              )}
            </div>

            <div className='flex flex-wrap gap-3'>
              <button
                type='button'
                disabled={!live}
                onClick={() => v.setMuted(!v.muted)}
                aria-pressed={v.muted}
                className={`flex items-center gap-2 rounded-2xl px-5 py-4 text-lg font-medium transition active:scale-[0.98] disabled:opacity-40 ${v.muted ? 'bg-white text-black' : 'bg-white/10'}`}
              >
                <Icons.mic className='size-5' /> {v.muted ? T.micOffBtn : T.mute}
              </button>
              <button
                type='button'
                disabled={!live || !!v.pendingConfirmation}
                onClick={() => v.sendText(tellerRequest[lang])}
                className='flex flex-1 items-center justify-center gap-2 rounded-2xl bg-white px-5 py-4 text-lg font-semibold text-black transition hover:bg-white/90 active:scale-[0.98] disabled:opacity-40'
              >
                <Icons.headset className='size-5' /> {T.teller}
              </button>
            </div>
          </section>

          <aside className='flex min-h-0 flex-col gap-3 overflow-y-auto rounded-3xl bg-black/25 p-5 ring-1 ring-white/10'>
            <h2 className='text-sm font-medium text-white/60'>{T.jobsTitle}</h2>
            {KIOSK_JOBS.map((j) => (
              <button
                key={j.label.en}
                type='button'
                disabled={!live || !!v.pendingConfirmation}
                onClick={() => v.sendText(j.say[lang])}
                className='rounded-2xl bg-white/10 px-4 py-4 text-left text-lg font-medium transition hover:bg-white/15 active:scale-[0.98] disabled:opacity-40'
              >
                {j.label[lang]}
              </button>
            ))}
            <div className='mt-auto border-t border-white/10 pt-4'>
              <h2 className='text-sm font-medium text-white/60'>{T.activity}</h2>
              {v.toolEvents.length === 0 ? (
                <p className='mt-2 text-xs text-white/45'>{T.activityEmpty}</p>
              ) : (
                <ul className='mt-2 space-y-2'>
                  {v.toolEvents.slice(-4).map((e) => (
                    <li key={e.id} className='flex items-center justify-between gap-3 text-sm'>
                      <span className='truncate font-mono text-white/80'>{e.name}</span>
                      <span className='shrink-0 rounded-full bg-white/10 px-2.5 py-0.5 text-xs'>
                        {e.decision ? T.decision[e.decision] : T.running}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <p className='mt-3 text-xs text-white/45'>{T.privacy}</p>
            </div>
          </aside>
        </main>
      )}

      {step === 'teller' && (
        <main className='animate-in fade-in mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 pb-10 duration-500 sm:px-10'>
          <div className='rounded-3xl bg-white p-8 text-black shadow-2xl'>
            <p className='flex items-center gap-2 text-sm font-semibold tracking-wide uppercase'>
              <Icons.headset className='size-5' /> {T.ticketKicker}
            </p>
            <h1 className='mt-2 text-4xl font-semibold tracking-tight'>{T.ticketTitle}</h1>
            <dl className='mt-6 divide-y divide-black/10 text-lg'>
              <div className='flex justify-between gap-6 py-3'>
                <dt className='text-black/55'>{T.queue}</dt>
                <dd className='text-right font-semibold'>{queue || T.queueFallback}</dd>
              </div>
              {v.callId ? (
                <div className='flex justify-between gap-6 py-3'>
                  <dt className='text-black/55'>{T.ticket}</dt>
                  <dd className='text-right font-mono font-semibold'>
                    {v.callId.slice(-6).toUpperCase()}
                  </dd>
                </div>
              ) : null}
              <div className='flex justify-between gap-6 py-3'>
                <dt className='text-black/55'>{T.tellerHas}</dt>
                <dd className='text-right font-semibold'>{T.tellerHasValue}</dd>
              </div>
            </dl>
            {tellerBrief ? (
              <div className='mt-4 rounded-2xl bg-black/5 p-4'>
                <p className='text-sm font-semibold tracking-wide text-black/55 uppercase'>
                  {T.brief}
                </p>
                <p className='mt-1 text-lg'>{tellerBrief}</p>
              </div>
            ) : agentLine ? (
              <p className='mt-4 text-base text-black/60 italic'>“{agentLine}”</p>
            ) : null}
          </div>
          <p className='text-sm text-white/60'>{T.ticketNote}</p>
          <div className='flex flex-wrap gap-3'>
            <Link
              href='/dashboard/console'
              className='rounded-2xl bg-white px-5 py-4 text-lg font-semibold text-black transition hover:bg-white/90'
            >
              {T.openConsole}
            </Link>
            {v.callId ? (
              <Link
                href={`/dashboard/calls/${v.callId}`}
                className='rounded-2xl bg-white/10 px-5 py-4 text-lg font-medium transition hover:bg-white/15'
              >
                {T.record}
              </Link>
            ) : null}
          </div>
        </main>
      )}

      {step === 'done' && (
        <main className='animate-in fade-in mx-auto flex w-full max-w-3xl flex-1 flex-col justify-center gap-6 px-6 pb-10 duration-500 sm:px-10'>
          <h1 className='text-5xl font-semibold tracking-tight'>{T.done}</h1>
          {agentLine ? <p className='text-xl text-white/70'>“{agentLine}”</p> : null}
          <div className='flex flex-wrap gap-3'>
            <button
              type='button'
              onClick={reset}
              className='rounded-2xl bg-white px-5 py-4 text-lg font-semibold text-black transition hover:bg-white/90'
            >
              {T.next}
            </button>
            {v.callId ? (
              <Link
                href={`/dashboard/calls/${v.callId}`}
                className='rounded-2xl bg-white/10 px-5 py-4 text-lg font-medium transition hover:bg-white/15'
              >
                {T.record}
              </Link>
            ) : null}
          </div>
        </main>
      )}
    </Frame>
  );
}
