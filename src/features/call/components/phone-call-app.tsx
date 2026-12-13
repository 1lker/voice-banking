'use client';

import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { Icons } from '@/components/icons';
import { usePhoneCall } from '../hooks/use-phone-call';
import { COPY } from '../lib/copy';
import { FALLBACK_TINT, ringRegion, toCallBank, type BankApiShape } from '../lib/bank-display';
import { formatDuration } from '../lib/format';
import { isIOS, isStandalone, unlockAudio } from '../lib/tones';
import type { CallBank, CallLang } from '../lib/types';
import { VOICE_PROVIDERS, type VoiceProvider } from '@/platform/voice/use-agent-session';
import { CallAvatar } from './call-avatar';
import { CallBackdrop } from './call-backdrop';
import { Captions } from './captions';
import { Keypad } from './keypad';
import { EndCallButton, RoundButton, StartCallButton } from './round-button';
import { PushBanner } from './push-banner';
import { SlideToAnswer } from './slide-to-answer';

export function PhoneCallApp({
  bankParam,
  langParam,
  modeParam,
  providerParam
}: {
  bankParam?: string;
  langParam?: string;
  modeParam?: string;
  /** openai | gemini; default: the bank pack's voice.provider. */
  providerParam?: string;
}) {
  const [bank, setBank] = useState<CallBank | null>(null);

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
      // The bank travels with each call (bankId), so opening a phone link never
      // switches the dashboard's active bank for everyone else.
      const b = wanted ?? d.banks.find((x) => x.id === d.activeId) ?? d.banks[0];
      if (alive && b) setBank(toCallBank(b));
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [bankParam]);

  if (!bank) return <Shell tint={FALLBACK_TINT} accent={FALLBACK_TINT[0]} />;
  const lang: CallLang =
    (langParam === 'en' || langParam === 'tr') && bank.languages.includes(langParam)
      ? langParam
      : bank.defaultLanguage;
  return (
    <CallFlow
      key={`${bank.id}-${lang}`}
      bank={bank}
      initialLang={lang}
      incomingFirst={modeParam === 'incoming'}
      waitForBank={modeParam === 'outbound' || modeParam === 'collections'}
      provider={pickProvider(providerParam, bank.voiceProvider)}
    />
  );
}

function providerLabel(p: VoiceProvider) {
  return VOICE_PROVIDERS.find((x) => x.id === p)?.label ?? p;
}

function pickProvider(param?: string, pack?: string): VoiceProvider {
  const p = (param ?? '').toLowerCase();
  if (p.startsWith('gemini')) return 'gemini-live';
  if (p.startsWith('eleven')) return 'elevenlabs';
  if (p.startsWith('openai')) return 'openai-realtime';
  return pack === 'gemini-live' || pack === 'elevenlabs' ? pack : 'openai-realtime';
}

function Shell({
  tint,
  accent,
  children
}: {
  tint: [string, string];
  accent: string;
  children?: React.ReactNode;
}) {
  return (
    <main className='call-root fixed inset-0 flex touch-manipulation flex-col overflow-hidden text-white select-none'>
      <CallBackdrop tint={tint} accent={accent} />
      {/* Clears the Dynamic Island / notch and the home indicator. */}
      <div className='relative mx-auto flex h-full w-full max-w-[430px] flex-col pt-[calc(env(safe-area-inset-top)+28px)] pb-[calc(env(safe-area-inset-bottom)+28px)]'>
        {children}
      </div>
    </main>
  );
}

/** Back to the platform, top-left like a native navigation bar. */
function BackLink({ label }: { label: string }) {
  return (
    <Link
      href='/dashboard/overview'
      className='-ml-1.5 flex items-center gap-0.5 rounded-full py-1 pr-3 pl-1 text-[17px] text-white/85 active:text-white/50'
    >
      <Icons.chevronLeft className='size-6' stroke={2.2} />
      {label}
    </Link>
  );
}

interface RingingJob {
  id: string;
  customerId: string;
  lang: CallLang;
}

/** Ring a waiting phone for this long before treating it as unanswered (server gives up at 60 s). */
const RING_FOR_MS = 50_000;

function CallFlow({
  bank,
  initialLang,
  incomingFirst,
  waitForBank,
  provider
}: {
  bank: CallBank;
  initialLang: CallLang;
  incomingFirst: boolean;
  /** ?mode=outbound: the phone waits for a call the console places (collections mode). */
  waitForBank: boolean;
  provider: VoiceProvider;
}) {
  const [lang, setLang] = useState<CallLang>(initialLang);
  const [armed, setArmed] = useState(false);
  const [job, setJob] = useState<RingingJob | null>(null);
  const t = COPY[lang];
  const call = usePhoneCall({
    lang,
    region: ringRegion(bank.country),
    customerId: job?.customerId ?? bank.customerId,
    outboundHint: job ? t.collectionsHint : t.outboundHint,
    outboundId: job?.id,
    bankId: bank.id,
    provider
  });
  const [panelState, setPanel] = useState<'controls' | 'keypad'>('controls');
  const [captions, setCaptions] = useState(false);
  const [rating, setRating] = useState(0);
  const [scheduled, setScheduled] = useState(false);
  const [showA2HS, setShowA2HS] = useState(false);
  const { tint, accent } = bank;
  const avatarColors: [string, string] = [tint[0], accent];
  const title = bank.name;

  // iOS Safari tab (not installed): suggest Add to Home Screen for a full-screen call.
  useEffect(() => {
    const id = setTimeout(() => setShowA2HS(isIOS() && !isStandalone()), 0);
    return () => clearTimeout(id);
  }, []);

  // Leaving the page hangs up, like closing a call.
  useEffect(() => {
    const h = () => call.hangup('local');
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, [call]);

  // "The bank calls me": a short delay so it feels like a real incoming call.
  const { ringIncoming } = call;
  useEffect(() => {
    if (!scheduled) return;
    const id = setTimeout(() => {
      setScheduled(false);
      ringIncoming();
    }, 3500);
    return () => clearTimeout(id);
  }, [scheduled, ringIncoming]);

  // ?mode=outbound: once armed, poll for a call the console placed and ring when it arrives.
  const idle = call.phase === 'idle';
  useEffect(() => {
    if (!waitForBank || !armed || !idle) return;
    let alive = true;
    const poll = async () => {
      try {
        const r = await fetch(`/api/collections/ringing?bankId=${encodeURIComponent(bank.id)}`, {
          cache: 'no-store'
        });
        const d = (await r.json()) as { jobs: RingingJob[] };
        const next = d.jobs[0];
        if (alive && next) {
          setJob(next);
          if (next.lang !== lang) setLang(next.lang);
          ringIncoming();
        }
      } catch {}
    };
    void poll();
    const id = setInterval(poll, 1500);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, [waitForBank, armed, idle, bank.id, lang, ringIncoming]);

  // A declined call returns to idle: forget its job so the next ring brings a fresh one.
  useEffect(() => {
    if (idle && job) {
      const id = setTimeout(() => setJob(null), 0);
      return () => clearTimeout(id);
    }
  }, [idle, job]);

  // An unanswered outbound call stops ringing and is logged as no answer.
  const { decline } = call;
  useEffect(() => {
    if (call.phase !== 'incoming' || !job) return;
    const id = setTimeout(() => decline('no_answer'), RING_FOR_MS);
    return () => clearTimeout(id);
  }, [call.phase, job, decline]);

  // ?mode=incoming opens straight into the incoming-call flow after one tap.
  const scheduleIncoming = () => {
    unlockAudio(); // this tap unlocks audio so the ringtone can play later
    setScheduled(true);
  };

  // The keypad only exists while connected.
  const panel = call.phase === 'connected' ? panelState : 'controls';

  const status = useMemo(() => {
    switch (call.phase) {
      case 'dialing':
        return t.calling;
      case 'answering':
        return t.connecting;
      case 'connected':
        return call.onHold ? t.onHold : formatDuration(call.elapsed);
      case 'ending':
      case 'ended':
        return t.ended;
      case 'failed':
        return t.failed;
      default:
        return bank.phone;
    }
  }, [call.phase, call.onHold, call.elapsed, t, bank.phone]);

  /* ---------- Incoming call: lock-screen style ---------- */
  if (call.phase === 'incoming') {
    return (
      <Shell tint={tint} accent={accent}>
        <div className='animate-in fade-in flex flex-1 flex-col items-center px-8 pt-10 text-center duration-500'>
          <p className='text-[15px] text-white/60'>{t.incomingLabel}</p>
          <h1 className='text-white mt-1 text-[38px] leading-tight font-normal tracking-tight'>
            {title}
          </h1>
          <div className='mt-10'>
            <CallAvatar
              name={bank.name}
              stream={null}
              live={false}
              size={120}
              colors={avatarColors}
              logo={bank.logo}
            />
          </div>
        </div>
        <div className='flex flex-col gap-10 px-8'>
          <div className='grid grid-cols-2 justify-items-center'>
            <button type='button' disabled className='flex flex-col items-center gap-2 opacity-60'>
              <Icons.clock className='size-7' stroke={1.5} />
              <span className='text-[13px]'>{t.remind}</span>
            </button>
            <button type='button' disabled className='flex flex-col items-center gap-2 opacity-60'>
              <Icons.chat className='size-7' stroke={1.5} />
              <span className='text-[13px]'>{t.message}</span>
            </button>
          </div>
          <SlideToAnswer label={t.slideToAnswer} onAnswer={call.answer} />
          <button
            type='button'
            onClick={() => call.decline()}
            className='self-center text-[15px] font-medium text-white/70 active:text-white'
          >
            {t.decline2}
          </button>
        </div>
      </Shell>
    );
  }

  /* ---------- Before the call: the link testers open ---------- */
  if (call.phase === 'idle') {
    const canSwitchLang = bank.languages.includes('tr') && bank.languages.includes('en');
    return (
      <Shell tint={tint} accent={accent}>
        <div className='flex h-9 items-center justify-between px-5'>
          <BackLink label={t.back} />
          {canSwitchLang && (
            <div className='flex rounded-full bg-white/10 p-1 text-[13px] font-semibold backdrop-blur-xl'>
              {(['tr', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type='button'
                  onClick={() => setLang(l)}
                  className={`rounded-full px-3 py-1 uppercase transition-colors ${lang === l ? 'text-call-ink bg-white' : 'text-white/70'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          )}
        </div>
        <div className='animate-in fade-in zoom-in-95 flex flex-1 flex-col items-center justify-center gap-5 px-8 text-center duration-500'>
          <CallAvatar
            name={bank.name}
            stream={null}
            live={false}
            size={136}
            colors={avatarColors}
            logo={bank.logo}
          />
          <div>
            <h1 className='text-white text-[34px] font-normal tracking-tight'>{title}</h1>
            <p className='mt-0.5 text-[17px] text-white/70'>{t.customerService}</p>
            <p className='mt-0.5 text-[15px] text-white/50 tabular-nums'>
              {t.mobile} · {bank.phone}
            </p>
            {/* Which voice stack this call will use, so the presenter can check before dialing. */}
            <p className='mt-4 inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[12px] text-white/60 backdrop-blur-xl'>
              <span className='bg-call-accept size-1.5 rounded-full' />
              {t.voice}: {providerLabel(provider)}
            </p>
          </div>
        </div>
        <div className='flex flex-col items-center gap-4 px-8'>
          {waitForBank ? (
            armed ? (
              <p className='h-[76px] max-w-[280px] animate-pulse content-center text-[15px] text-white/70'>
                {t.waitingForBank}
              </p>
            ) : (
              <div className='flex flex-col items-center gap-2'>
                <button
                  type='button'
                  onClick={() => {
                    unlockAudio(); // this tap unlocks audio so the ringtone can play later
                    setArmed(true);
                  }}
                  aria-label={t.waitForBank}
                  className='grid size-[76px] place-items-center rounded-full bg-white/[0.18] backdrop-blur-2xl transition-transform active:scale-95 active:bg-white/40'
                >
                  <Icons.notification className='size-8' stroke={1.5} />
                </button>
                <span className='text-[13px]'>{t.waitForBank}</span>
              </div>
            )
          ) : scheduled ? (
            <p className='h-[76px] animate-pulse content-center text-[15px] text-white/70'>
              {t.incomingIn}
            </p>
          ) : (
            <div className={`flex items-start gap-14 ${incomingFirst ? 'flex-row-reverse' : ''}`}>
              <div className='flex flex-col items-center gap-2'>
                <StartCallButton onClick={call.dial} label={t.startCall} />
                <span className='text-[13px]'>{t.startCall}</span>
              </div>
              <div className='flex flex-col items-center gap-2'>
                <button
                  type='button'
                  onClick={scheduleIncoming}
                  aria-label={t.bankCallsMe}
                  className='grid size-[76px] place-items-center rounded-full bg-white/[0.18] backdrop-blur-2xl transition-transform active:scale-95 active:bg-white/40'
                >
                  <Icons.notification className='size-8' stroke={1.5} />
                </button>
                <span className='text-[13px]'>{t.bankCallsMe}</span>
              </div>
            </div>
          )}
          <p className='mt-2 max-w-[300px] text-center text-[13px] leading-snug text-white/50'>
            {showA2HS ? t.addToHome : t.testerNote}
          </p>
        </div>
      </Shell>
    );
  }

  /* ---------- Summary after the call ---------- */
  if (call.phase === 'ended' || call.phase === 'failed') {
    const failed = call.phase === 'failed';
    const why =
      call.endReason === 'remote' ? t.agentEnded : call.endReason === 'dropped' ? t.dropped : null;
    return (
      <Shell tint={tint} accent={accent}>
        <div className='flex h-9 items-center px-5'>
          <BackLink label={t.back} />
        </div>
        <div className='animate-in fade-in flex flex-1 flex-col items-center pt-5 text-center duration-500'>
          <CallAvatar
            name={bank.name}
            stream={null}
            live={false}
            size={96}
            colors={avatarColors}
            logo={bank.logo}
          />
          <h1 className='text-white mt-4 text-[30px] font-normal tracking-tight'>{title}</h1>
          <p className={`mt-1 text-[17px] ${failed ? 'text-call-error' : 'text-white/70'}`}>
            {status}
            {!failed && call.elapsed > 0 && ` · ${formatDuration(call.elapsed)}`}
          </p>
          {!failed && why && <p className='mt-1 text-[13px] text-white/45'>{why}</p>}
          {failed && (
            <p className='mt-6 max-w-[300px] text-[15px] leading-snug text-white/70'>
              {call.failReason === 'mic' ? t.micDenied : t.networkFail}
            </p>
          )}
          {!failed && (
            <div className='mt-12 flex flex-col items-center gap-3'>
              <p className='text-[15px] text-white/70'>{rating ? t.thanks : t.rateCall}</p>
              <div className='flex gap-2'>
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type='button'
                    aria-label={`${n}`}
                    onClick={() => setRating(n)}
                    className={`text-[34px] leading-none transition-transform active:scale-90 ${n <= rating ? 'text-call-star' : 'text-white/25'}`}
                  >
                    ★
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        <div className='flex items-start justify-center gap-14 px-8'>
          <div className='flex flex-col items-center gap-2'>
            <StartCallButton
              onClick={() => {
                setJob(null);
                call.dial();
              }}
              label={t.callAgain}
            />
            <span className='text-[13px]'>{t.callAgain}</span>
          </div>
          <div className='flex flex-col items-center gap-2'>
            <button
              type='button'
              onClick={() => {
                setJob(null);
                call.reset();
              }}
              aria-label={t.done}
              className='grid size-[76px] place-items-center rounded-full bg-white/[0.18] backdrop-blur-2xl active:bg-white/40'
            >
              <Icons.close className='size-8' stroke={1.5} />
            </button>
            <span className='text-[13px]'>{t.done}</span>
          </div>
        </div>
      </Shell>
    );
  }

  /* ---------- Ringing / connecting / in call / just ended ---------- */
  const connected = call.phase === 'connected';
  const ending = call.phase === 'ending';
  const showDigits = panel === 'keypad' && call.dialed;
  const compact = panel === 'keypad' || captions;
  return (
    <Shell tint={tint} accent={accent}>
      <header className='flex flex-col items-center px-6 text-center'>
        <div
          className={`grid transition-all duration-300 ease-out ${compact ? 'mb-0 h-0 scale-75 opacity-0' : 'mb-5 h-[104px] opacity-100'}`}
        >
          <CallAvatar
            name={bank.name}
            stream={call.remoteStream}
            live={connected && !call.onHold}
            size={104}
            colors={avatarColors}
            logo={bank.logo}
          />
        </div>
        <h1
          className={`text-white leading-tight font-normal tracking-tight transition-all ${showDigits ? 'text-[36px] tabular-nums' : 'text-[34px]'}`}
        >
          {showDigits ? call.dialed : title}
        </h1>
        <p
          className={`mt-1 text-[17px] tabular-nums ${ending ? 'text-white' : 'text-white/65'} ${call.phase === 'dialing' || call.phase === 'answering' ? 'animate-pulse' : ''}`}
        >
          {status}
        </p>
      </header>

      <section className='relative flex min-h-0 flex-1 flex-col justify-end py-4'>
        {captions && panel === 'controls' && (
          <Captions lines={call.transcript} title={t.liveTranscript} />
        )}
      </section>

      <div
        className={`transition-opacity duration-300 ${ending ? 'pointer-events-none opacity-40' : ''}`}
      >
        {panel === 'controls' ? (
          <div className='grid grid-cols-3 justify-items-center gap-x-6 gap-y-7 px-10'>
            <RoundButton
              icon={<Icons.micOff />}
              label={t.mute}
              active={call.muted && !call.onHold}
              onClick={call.toggleMute}
              disabled={!connected || call.onHold}
            />
            <RoundButton
              icon={<Icons.keypad />}
              label={t.keypad}
              onClick={() => setPanel('keypad')}
              disabled={!connected}
            />
            <RoundButton
              icon={<Icons.speaker />}
              label={t.speaker}
              active={call.speaker}
              onClick={call.toggleSpeaker}
            />
            <RoundButton
              icon={<Icons.hold />}
              label={t.hold}
              active={call.onHold}
              onClick={call.toggleHold}
              disabled={!connected}
            />
            <RoundButton
              icon={<Icons.captions />}
              label={t.captions}
              active={captions}
              onClick={() => setCaptions((c) => !c)}
            />
            <RoundButton icon={<Icons.addCall />} label={t.addCall} disabled />
          </div>
        ) : (
          <div className='animate-in fade-in zoom-in-95 flex justify-center px-6 duration-200'>
            <Keypad onKey={call.pressKey} />
          </div>
        )}

        <footer className='relative mt-9 grid grid-cols-3 items-center justify-items-center px-10'>
          <span />
          <EndCallButton onClick={() => call.hangup('local')} label={t.ended} />
          {panel === 'keypad' ? (
            <button
              type='button'
              onClick={() => setPanel('controls')}
              className='text-[17px] font-normal text-white'
            >
              {t.hide}
            </button>
          ) : (
            <span />
          )}
        </footer>
      </div>

      {connected && call.pendingConfirmation && (
        <PushBanner
          key={call.pendingConfirmation.id}
          item={call.pendingConfirmation}
          bankName={bank.name}
          colors={avatarColors}
          logo={bank.logo}
          t={t}
          onAnswer={(ok) => void call.confirm(ok)}
        />
      )}
    </Shell>
  );
}
