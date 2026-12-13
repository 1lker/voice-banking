'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icons } from '@/components/icons';
import { usePhoneCall } from '../hooks/use-phone-call';
import { COPY } from '../lib/copy';
import { FALLBACK_TINT, ringRegion, toCallBank, type BankApiShape } from '../lib/bank-display';
import { formatDuration } from '../lib/format';
import type { CallBank, CallLang } from '../lib/types';
import { CallAvatar } from './call-avatar';
import { Captions } from './captions';
import { ConfirmSheet } from './confirm-sheet';
import { Keypad } from './keypad';
import { EndCallButton, RoundButton, StartCallButton } from './round-button';

export function PhoneCallApp({ bankParam, langParam }: { bankParam?: string; langParam?: string }) {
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
      // The voice server answers as the active bank, so a ?bank= link switches it.
      if (wanted && wanted.id !== d.activeId) {
        await fetch('/api/banks/active', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id: wanted.id })
        });
      }
      const b = wanted ?? d.banks.find((x) => x.id === d.activeId) ?? d.banks[0];
      if (alive && b) setBank(toCallBank(b));
    })().catch(() => {});
    return () => {
      alive = false;
    };
  }, [bankParam]);

  if (!bank) return <Shell tint={FALLBACK_TINT} />;
  const lang: CallLang =
    (langParam === 'en' || langParam === 'tr') && bank.languages.includes(langParam)
      ? langParam
      : bank.defaultLanguage;
  return <CallFlow key={`${bank.id}-${lang}`} bank={bank} initialLang={lang} />;
}

function Shell({ tint, children }: { tint: [string, string]; children?: React.ReactNode }) {
  return (
    <main
      className='call-root relative flex h-dvh w-full touch-manipulation flex-col overflow-hidden text-white select-none'
      style={{ background: `radial-gradient(120% 80% at 50% 0%, ${tint[0]} 0%, ${tint[1]} 70%)` }}
    >
      <div
        className='pointer-events-none absolute inset-0 bg-black/20 backdrop-blur-3xl'
        aria-hidden
      />
      <div className='relative mx-auto flex h-full w-full max-w-[430px] flex-col pt-[max(20px,env(safe-area-inset-top))] pb-[max(24px,env(safe-area-inset-bottom))]'>
        {children}
      </div>
    </main>
  );
}

function CallFlow({ bank, initialLang }: { bank: CallBank; initialLang: CallLang }) {
  const [lang, setLang] = useState<CallLang>(initialLang);
  const t = COPY[lang];
  const call = usePhoneCall({
    lang,
    region: ringRegion(bank.country),
    customerId: bank.customerId
  });
  const [panelState, setPanel] = useState<'controls' | 'keypad'>('controls');
  const [captions, setCaptions] = useState(false);
  const [rating, setRating] = useState(0);
  const tint = bank.tint;
  const title = `${bank.name}`;

  // Leaving the page hangs up, like closing a call.
  useEffect(() => {
    const h = () => call.hangup('local');
    window.addEventListener('pagehide', h);
    return () => window.removeEventListener('pagehide', h);
  }, [call]);

  // The keypad only exists while connected.
  const panel = call.phase === 'connected' ? panelState : 'controls';

  const status = useMemo(() => {
    switch (call.phase) {
      case 'dialing':
        return t.calling;
      case 'connected':
        return call.onHold ? t.onHold : formatDuration(call.elapsed);
      case 'ended':
        return t.ended;
      case 'failed':
        return t.failed;
      default:
        return bank.phone;
    }
  }, [call.phase, call.onHold, call.elapsed, t, bank.phone]);

  /* ---------- Before the call: the link testers open ---------- */
  if (call.phase === 'idle') {
    const canSwitchLang = bank.languages.includes('tr') && bank.languages.includes('en');
    return (
      <Shell tint={tint}>
        {canSwitchLang && (
          <div className='flex justify-end px-5'>
            <div className='flex rounded-full bg-white/10 p-1 text-[13px] font-semibold'>
              {(['tr', 'en'] as const).map((l) => (
                <button
                  key={l}
                  type='button'
                  onClick={() => setLang(l)}
                  className={`rounded-full px-3 py-1 uppercase ${lang === l ? 'bg-white text-call-ink' : 'text-white/70'}`}
                >
                  {l}
                </button>
              ))}
            </div>
          </div>
        )}
        <div className='flex flex-1 flex-col items-center justify-center gap-4 px-8 text-center'>
          <CallAvatar name={bank.name} stream={null} live={false} size={128} />
          <div>
            <h1 className='text-[30px] font-semibold tracking-tight'>{title}</h1>
            <p className='mt-1 text-[17px] text-white/70'>{t.customerService}</p>
            <p className='mt-0.5 text-[15px] tabular-nums text-white/50'>
              {t.mobile} · {bank.phone}
            </p>
          </div>
        </div>
        <div className='flex flex-col items-center gap-5 px-8'>
          <StartCallButton onClick={call.dial} label={t.startCall} />
          <p className='text-[15px] font-medium'>{t.startCall}</p>
          <p className='max-w-[300px] text-center text-[13px] leading-snug text-white/50'>
            {t.testerNote}
          </p>
        </div>
      </Shell>
    );
  }

  /* ---------- After the call ---------- */
  if (call.phase === 'ended' || call.phase === 'failed') {
    const failed = call.phase === 'failed';
    return (
      <Shell tint={tint}>
        <div className='flex flex-1 flex-col items-center pt-16 text-center'>
          <CallAvatar name={bank.name} stream={null} live={false} size={96} />
          <h1 className='mt-4 text-[28px] font-semibold tracking-tight'>{title}</h1>
          <p className={`mt-1 text-[17px] ${failed ? 'text-call-error' : 'text-white/70'}`}>
            {status}
            {!failed && call.elapsed > 0 && ` · ${formatDuration(call.elapsed)}`}
          </p>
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
        <div className='flex flex-col items-center gap-3 px-8'>
          <StartCallButton onClick={call.dial} label={t.callAgain} />
          <p className='text-[15px] font-medium'>{t.callAgain}</p>
        </div>
      </Shell>
    );
  }

  /* ---------- Dialing / in call ---------- */
  const connected = call.phase === 'connected';
  const showDigits = panel === 'keypad' && call.dialed;
  return (
    <Shell tint={tint}>
      {/* Header: name + status, like a native call screen */}
      <header className='flex flex-col items-center px-6 pt-6 text-center'>
        {panel === 'controls' && !captions && (
          <div className='mb-5'>
            <CallAvatar
              name={bank.name}
              stream={call.remoteStream}
              live={connected && !call.onHold}
              size={96}
            />
          </div>
        )}
        <h1
          className={`font-medium tracking-tight ${showDigits ? 'text-[34px] tabular-nums' : 'text-[30px]'}`}
        >
          {showDigits ? call.dialed : title}
        </h1>
        <p
          className={`mt-1 text-[17px] tabular-nums text-white/70 ${call.phase === 'dialing' ? 'animate-pulse' : ''}`}
        >
          {status}
        </p>
      </header>

      <section className='relative min-h-0 flex-1'>
        {captions && panel === 'controls' && <Captions lines={call.transcript} />}
      </section>

      {panel === 'controls' ? (
        <div className='grid grid-cols-3 justify-items-center gap-x-6 gap-y-6 px-10'>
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
        <div className='flex justify-center px-6'>
          <Keypad onKey={call.pressKey} />
        </div>
      )}

      <footer className='relative mt-8 grid grid-cols-3 items-center justify-items-center px-10'>
        <span />
        <EndCallButton onClick={() => call.hangup('local')} label={t.ended} />
        {panel === 'keypad' ? (
          <button
            type='button'
            onClick={() => setPanel('controls')}
            className='text-[17px] font-medium text-white'
          >
            {t.hide}
          </button>
        ) : (
          <span />
        )}
      </footer>

      {connected && call.pendingConfirmation && (
        <ConfirmSheet
          item={call.pendingConfirmation}
          t={t}
          onAnswer={(ok) => void call.confirm(ok)}
        />
      )}
    </Shell>
  );
}
