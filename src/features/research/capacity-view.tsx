'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Figure, Hero, Pill, Prose, ResearchShell, Section, VIZ } from './components/editorial';
import { useLang } from './lang';

/**
 * Peak capacity plan: a design and planning page for a production platform
 * that serves banks from a fixed GPU pool. It is not a description of how the
 * prototype is served. Every number on it is a published figure with its
 * source next to it, or arithmetic on the reader's own input. Nothing here is
 * measured by this system, and no chart shows invented data.
 */

type Tr = (en: string, tr: string) => string;

const SRC = {
  technion: {
    label: 'Technion, US bank call-centre data',
    url: 'https://aviman.technion.ac.il/files/References/Empirical%20Analysis%20of%20Call%20Center%20Traffic,%20talk.pdf'
  },
  bankrate: {
    label: 'Bankrate, Talkdesk data',
    url: 'https://www.bankrate.com/banking/how-to-avoid-long-call-center-holds/'
  },
  cch: {
    label: 'Call Centre Helper',
    url: 'https://www.callcentrehelper.com/whens-the-best-time-to-ring-a-call-centre-207047.htm'
  },
  tbb: {
    label: 'TBB statistics, Q3 2026 (via alomaliye)',
    url: 'https://www.alomaliye.com/2026/11/03/bankalara-uc-ayda-112-milyon-cagri/'
  }
};

/** Published inputs used in the arithmetic of Figure 2. */
const TALK_SECONDS = 193; // TBB, Q3 2026: average talk time
const FIRST_QUARTER_SHARE = 0.4; // Call Centre Helper: at least 40% of an hour's calls

function Src({ s }: { s: { label: string; url: string } }) {
  return (
    <a
      href={s.url}
      target='_blank'
      rel='noreferrer'
      className='hover:text-foreground underline underline-offset-2'
    >
      {s.label}
    </a>
  );
}

function Status({ kind, t }: { kind: 'proto' | 'design'; t: Tr }) {
  return kind === 'proto' ? (
    <Pill tone='pass'>{t('Runs in our prototype', 'Prototipimizde çalışıyor')}</Pill>
  ) : (
    <Pill tone='muted'>{t('Design proposal', 'Tasarım önerisi')}</Pill>
  );
}

function Schematic({ t }: { t: Tr }) {
  return (
    <div className='text-muted-foreground mb-4 text-[11px] font-medium tracking-widest uppercase'>
      {t('Schematic, not measured data', 'Şematik çizim, ölçüm verisi değil')}
    </div>
  );
}

/* ───────────────────────── Figure 1: when peaks happen ───────────────────────── */

function PeakLayers({ t }: { t: Tr }) {
  const days = [
    { d: t('Mon', 'Pzt'), hot: true },
    { d: t('Tue', 'Sal') },
    { d: t('Wed', 'Çar') },
    { d: t('Thu', 'Per') },
    { d: t('Fri', 'Cum') },
    { d: t('Sat', 'Cmt'), low: true },
    { d: t('Sun', 'Paz'), low: true }
  ];
  const hours = Array.from({ length: 24 }, (_, h) => h);
  const busy = (h: number) => h === 10 || h === 11 || h === 14;
  const quiet = (h: number) => h >= 19 || h < 7;
  const row = 'grid gap-4 md:grid-cols-[150px_1fr_220px] md:items-center';
  const name = 'text-sm font-semibold';
  const note = 'text-muted-foreground text-xs leading-relaxed';
  return (
    <div className='space-y-7'>
      <div className={row}>
        <div>
          <div className={name}>{t('Day of the week', 'Haftanın günü')}</div>
          <div className={note}>{t('Monday is the busiest', 'En yoğun gün Pazartesi')}</div>
        </div>
        <div className='grid grid-cols-7 gap-1.5'>
          {days.map((x) => (
            <div
              key={x.d}
              className={cn(
                'rounded-md border py-2 text-center text-xs font-medium',
                x.low && 'text-muted-foreground border-dashed'
              )}
              style={x.hot ? { background: VIZ.human, color: '#fff', borderColor: VIZ.human } : {}}
            >
              {x.d}
            </div>
          ))}
        </div>
        <div className={note}>
          {t(
            'At one US bank: Monday about 15% above Tuesday to Friday (300 vs 257-269 units a day). Saturday about a third, Sunday about a sixth.',
            'Bir ABD bankasında: Pazartesi, Salı-Cuma’nın yaklaşık %15 üstünde (günde 300’e karşı 257-269 birim). Cumartesi yaklaşık üçte bir, Pazar altıda bir.'
          )}
        </div>
      </div>

      <div className={row}>
        <div>
          <div className={name}>{t('Hour of the day', 'Günün saati')}</div>
          <div className={note}>
            {t('Late morning, then early afternoon', 'Öğleden önce, sonra öğleden hemen sonra')}
          </div>
        </div>
        <div>
          <div
            className='grid gap-px'
            style={{ gridTemplateColumns: 'repeat(24, minmax(0, 1fr))' }}
          >
            {hours.map((h) => (
              <div
                key={h}
                className={cn('h-8 rounded-[3px]', !busy(h) && 'bg-muted')}
                style={busy(h) ? { background: VIZ.human } : { opacity: quiet(h) ? 0.45 : 1 }}
              />
            ))}
          </div>
          <div className='text-muted-foreground mt-1 flex justify-between text-[10px] tabular-nums'>
            {['00', '06', '12', '18', '24'].map((x) => (
              <span key={x}>{x}:00</span>
            ))}
          </div>
        </div>
        <div className={note}>
          {t(
            'Busiest 10:00-12:00 and 14:00-15:00. Quiet after 19:00. The strip marks which hours, not how high.',
            'En yoğun 10:00-12:00 ve 14:00-15:00. 19:00’dan sonra sakin. Şerit hangi saatleri gösterir, yüksekliği değil.'
          )}
        </div>
      </div>

      <div className={row}>
        <div>
          <div className={name}>{t('Inside the hour', 'Saatin içi')}</div>
          <div className={note}>{t('The first quarter', 'İlk çeyrek')}</div>
        </div>
        <div className='grid grid-cols-4 gap-1.5 text-center text-xs font-medium'>
          <div className='rounded-md py-2 text-white' style={{ background: VIZ.human }}>
            :00-:15 · {t('40% or more', '%40 ve üstü')}
          </div>
          <div className='bg-muted text-muted-foreground col-span-3 rounded-md py-2'>
            :15-:60 · {t('the rest, over three quarters', 'kalanı, üç çeyreğe yayılır')}
          </div>
        </div>
        <div className={note}>
          {t(
            'At least 40% of an hour’s calls arrive in its first 15 minutes. People call on the hour.',
            'Bir saatteki çağrıların en az %40’ı ilk 15 dakikada gelir. İnsanlar saat başında arar.'
          )}
        </div>
      </div>

      <div className={cn(row, 'border-t pt-6')}>
        <div>
          <div className={name}>{t('The bank’s own calendar', 'Bankanın kendi takvimi')}</div>
          <div className={note}>{t('No published numbers', 'Yayınlanmış sayı yok')}</div>
        </div>
        <div className='flex flex-wrap gap-1.5'>
          {[
            t('Salary days, month end', 'Maaş günleri, ay sonu'),
            t('Card statement and due dates', 'Ekstre ve son ödeme günleri'),
            t('After a campaign or bulk SMS', 'Kampanya ya da toplu SMS sonrası'),
            t('Before public holidays', 'Bayram öncesi'),
            t('Mobile app outage', 'Mobil uygulama arızası'),
            t('Fraud wave', 'Dolandırıcılık dalgası')
          ].map((x, i) => (
            <span
              key={x}
              className={cn('rounded-full border px-2.5 py-1 text-xs', i >= 4 && 'border-dashed')}
            >
              {x}
            </span>
          ))}
        </div>
        <div className={note}>
          {t(
            'Known in the industry, but we found no sourced figures, so none are shown. Outages and fraud waves (dashed) cannot be forecast and are the steepest.',
            'Sektörde bilinir ama kaynaklı sayı bulamadık, o yüzden sayı vermiyoruz. Arıza ve dolandırıcılık dalgası (kesikli) öngörülemez ve en dik piki yapar.'
          )}
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 2: capacity arithmetic ───────────────────────── */

function CapacityMath({ t, lang }: { t: Tr; lang: 'en' | 'tr' }) {
  const [calls, setCalls] = useState(1000);
  const nf = new Intl.NumberFormat(lang === 'tr' ? 'tr-TR' : 'en-US');
  const avg = (calls * TALK_SECONDS) / 3600;
  const peakRate = calls * FIRST_QUARTER_SHARE * 4;
  const peak = (peakRate * TALK_SECONDS) / 3600;
  const bars = [
    {
      label: t('Sized by the hourly average', 'Saatlik ortalamaya göre'),
      sub: t(
        `${nf.format(calls)} calls an hour, spread evenly`,
        `saatte ${nf.format(calls)} arama, eşit dağılmış`
      ),
      v: avg,
      color: VIZ.muted
    },
    {
      label: t('Sized by the first 15 minutes', 'İlk 15 dakikaya göre'),
      sub: t(
        `40% of them in one quarter: a rate of ${nf.format(peakRate)} an hour`,
        `%40’ı tek çeyrekte: saatte ${nf.format(peakRate)} arama hızı`
      ),
      v: peak,
      color: VIZ.human
    }
  ];
  return (
    <div className='space-y-6'>
      <div className='bg-muted/40 rounded-lg px-4 py-3 text-center text-sm md:text-base'>
        <span className='font-semibold'>{t('calls in progress', 'aynı anda süren arama')}</span>
        {' = '}
        {t('calls arriving per second', 'saniyede gelen arama')}
        {' × '}
        {t('seconds per call', 'arama süresi (saniye)')}
      </div>
      <label className='flex flex-wrap items-center gap-3 text-sm'>
        <span className='text-muted-foreground'>
          {t('Your busiest hour (your input):', 'En yoğun saatiniz (siz girin):')}
        </span>
        <input
          type='range'
          min={100}
          max={5000}
          step={100}
          value={calls}
          onChange={(e) => setCalls(Number(e.target.value))}
          className='w-48 accent-current'
          aria-label={t('Calls in the busiest hour', 'En yoğun saatteki arama sayısı')}
        />
        <span className='font-semibold tabular-nums'>
          {nf.format(calls)} {t('calls / hour', 'arama / saat')}
        </span>
      </label>
      <div className='space-y-4'>
        {bars.map((b) => (
          <div key={b.label} className='grid gap-2 md:grid-cols-[230px_1fr] md:items-center'>
            <div>
              <div className='text-sm font-medium'>{b.label}</div>
              <div className='text-muted-foreground text-xs'>{b.sub}</div>
            </div>
            <div className='flex items-center gap-3'>
              <div
                className='h-9 rounded-md transition-all'
                style={{ width: `${(b.v / peak) * 78}%`, background: b.color }}
              />
              <div className='text-xl font-semibold whitespace-nowrap tabular-nums'>
                ≈ {nf.format(Math.round(b.v))}
                <span className='text-muted-foreground ml-1.5 text-xs font-normal'>
                  {t('calls at once', 'eşzamanlı arama')}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className='text-muted-foreground border-t pt-3 text-xs leading-relaxed'>
        {t(
          `Arithmetic only: the call volume is your input, ${TALK_SECONDS} s is the average talk time at Turkish banks, 40% is the first-quarter share. It is not a forecast and says nothing about GPUs per call.`,
          `Sadece aritmetik: arama hacmi sizin girdiniz, ${TALK_SECONDS} sn Türk bankalarındaki ortalama konuşma süresi, %40 ilk çeyreğin payı. Tahmin değildir ve arama başına GPU hakkında bir şey söylemez.`
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 3: what each model scales with ───────────────────────── */

const LANES: { key: 'stt' | 'llm' | 'tts'; seg: [number, number][] }[] = [
  {
    key: 'stt',
    seg: [
      [0, 14],
      [38, 50],
      [72, 80]
    ]
  },
  {
    key: 'llm',
    seg: [
      [14, 18],
      [50, 54],
      [80, 83]
    ]
  },
  {
    key: 'tts',
    seg: [
      [18, 38],
      [54, 72],
      [83, 100]
    ]
  }
];

function ModelAxes({ t }: { t: Tr }) {
  const meta = {
    stt: {
      name: t('Speech to text', 'Speech to text (STT)'),
      when: t('busy while the customer speaks', 'müşteri konuşurken çalışır'),
      axis: t('Scales with calls in progress', 'Eşzamanlı arama sayısıyla ölçeklenir'),
      color: VIZ.agent
    },
    llm: {
      name: 'LLM',
      when: t('a short burst between turns', 'turlar arasında kısa bir an'),
      axis: t(
        'Scales with turns per second, shared by many calls',
        'Saniyedeki tur sayısıyla ölçeklenir, birçok arama paylaşır'
      ),
      color: VIZ.human
    },
    tts: {
      name: t('Text to speech', 'Text to speech (TTS)'),
      when: t('busy while the agent speaks', 'agent konuşurken çalışır'),
      axis: t('Scales with calls in progress', 'Eşzamanlı arama sayısıyla ölçeklenir'),
      color: VIZ.config
    }
  };
  return (
    <div>
      <Schematic t={t} />
      <div className='space-y-3'>
        {LANES.map((l) => {
          const m = meta[l.key];
          return (
            <div key={l.key} className='grid gap-2 md:grid-cols-[170px_1fr_240px] md:items-center'>
              <div>
                <div className='text-sm font-semibold'>{m.name}</div>
                <div className='text-muted-foreground text-xs'>{m.when}</div>
              </div>
              <div className='bg-muted/50 relative h-8 overflow-hidden rounded-md'>
                {l.seg.map(([a, b]) => (
                  <div
                    key={a}
                    className='absolute inset-y-0 rounded-[3px]'
                    style={{ left: `${a}%`, width: `${b - a}%`, background: m.color }}
                  />
                ))}
              </div>
              <div className='text-xs leading-snug font-medium'>{m.axis}</div>
            </div>
          );
        })}
        <div className='text-muted-foreground grid text-[11px] md:grid-cols-[170px_1fr_240px]'>
          <span />
          <span className='flex justify-between'>
            <span>{t('call starts', 'arama başlar')}</span>
            <span>{t('one call, left to right', 'tek bir arama, soldan sağa')}</span>
            <span>{t('call ends', 'arama biter')}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 4: two pools ───────────────────────── */

function TwoPools({ t }: { t: Tr }) {
  const box = 'rounded-xl border p-4';
  const li = 'text-muted-foreground text-xs leading-relaxed';
  return (
    <div className='grid items-stretch gap-3 md:grid-cols-[1fr_auto_1fr]'>
      <div className={box} style={{ borderColor: VIZ.human }}>
        <div className='text-sm font-semibold'>{t('Live voice pool', 'Canlı ses havuzu')}</div>
        <div className={li}>
          {t('A customer is waiting on the line.', 'Hatta bekleyen bir müşteri var.')}
        </div>
        <ul className={cn(li, 'mt-3 list-disc space-y-1 pl-4')}>
          <li>{t('Inbound calls', 'Gelen aramalar')}</li>
          <li>{t('STT, LLM and TTS for those calls', 'Bu aramaların STT, LLM ve TTS’i')}</li>
          <li>
            {t(
              'Protected: nothing takes capacity from it',
              'Korunur: hiçbir iş bundan kapasite alamaz'
            )}
          </li>
        </ul>
      </div>
      <div className='flex flex-col items-center justify-center gap-1 px-2 text-center'>
        <div className='text-2xl leading-none' aria-hidden>
          ←
        </div>
        <div className='text-xs font-medium'>{t('yields at peak', 'pikte yer verir')}</div>
        <div className='text-muted-foreground max-w-[130px] text-[11px] leading-snug'>
          {t('one direction only, never the reverse', 'tek yön, tersi asla olmaz')}
        </div>
      </div>
      <div className={cn(box, 'border-dashed')}>
        <div className='text-sm font-semibold'>{t('Batch pool', 'Toplu iş havuzu')}</div>
        <div className={li}>
          {t('Nobody is waiting. It can run later.', 'Bekleyen yok. Sonra da çalışabilir.')}
        </div>
        <ul className={cn(li, 'mt-3 list-disc space-y-1 pl-4')}>
          <li>{t('Evals and persona test runs', 'Eval’ler ve persona test koşuları')}</li>
          <li>{t('Compiling a bank pack', 'Bank pack derlemesi')}</li>
          <li>
            {t(
              'Outbound collections and reminder calls',
              'Outbound tahsilat ve hatırlatma aramaları'
            )}
          </li>
        </ul>
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 5: the levers ───────────────────────── */

function Levers({ t }: { t: Tr }) {
  type Item = { what: string; why: string; kind: 'proto' | 'design' };
  const cols: { n: string; title: string; goal: string; items: Item[] }[] = [
    {
      n: 'A',
      title: t('Spend fewer GPU-seconds per call', 'Arama başına daha az GPU-saniye harca'),
      goal: t('The same GPUs carry more calls.', 'Aynı GPU’lar daha çok arama taşır.'),
      items: [
        {
          what: t('Cascade router', 'Kademeli router'),
          why: t(
            'Rules and a small model decide first. The large model runs only on the turns that need it.',
            'Önce kurallar ve küçük model karar verir. Büyük model sadece gereken turda çalışır.'
          ),
          kind: 'proto'
        },
        {
          what: t('Code writes the binding lines', 'Bağlayıcı cümleleri kod yazar'),
          why: t(
            'Read-back, confirmation and "done" lines are not generated by the LLM, so those turns cost no LLM tokens.',
            'Read-back, onay ve "yapıldı" cümlelerini LLM üretmez; bu turlarda LLM token’ı harcanmaz.'
          ),
          kind: 'proto'
        },
        {
          what: t('Cache the fixed prefix', 'Sabit öneki önbelleğe al'),
          why: t(
            'The bank pack is the same prefix on every call. Compute it once, not every turn.',
            'Bank pack her aramada aynı önektir. Her turda değil, bir kez hesaplanır.'
          ),
          kind: 'design'
        },
        {
          what: t('Small, quantised models for easy work', 'Kolay işe küçük, quantize model'),
          why: t(
            'Routing, read-only intents and end-of-turn detection. Large-model capacity is kept for hard turns.',
            'Router, sadece okuma intent’leri ve tur sonu algılama. Büyük model kapasitesi zor turlara kalır.'
          ),
          kind: 'design'
        }
      ]
    },
    {
      n: 'B',
      title: t('Move what can wait off the peak', 'Bekleyebilen işi pik dışına taşı'),
      goal: t('The peak holds only live callers.', 'Pikte sadece canlı arayanlar kalır.'),
      items: [
        {
          what: t('Two pools', 'İki havuz'),
          why: t(
            'Batch work yields to live voice, never the reverse (Figure 4).',
            'Toplu iş canlı sese yer verir, tersi olmaz (Şekil 4).'
          ),
          kind: 'design'
        },
        {
          what: t('GPU schedule by hour', 'Saate göre GPU dağılımı'),
          why: t(
            'The same GPUs serve voice by day and batch by night, loaded ahead of the forecast peak.',
            'Aynı GPU’lar gündüz sese, gece toplu işe ayrılır; modeller tahmin edilen pikten önce yüklenir.'
          ),
          kind: 'design'
        },
        {
          what: t('Choose when outbound runs', 'Outbound’un saatini biz seçeriz'),
          why: t(
            'Collections, reminders and evals run off-peak. A proactive SMS before statement day removes inbound calls.',
            'Tahsilat, hatırlatma ve eval’ler pik dışında çalışır. Ekstre günü öncesi proaktif SMS gelen aramayı azaltır.'
          ),
          kind: 'design'
        },
        {
          what: t('Cloud overflow, narrowly', 'Dar kapsamlı bulut taşması'),
          why: t(
            'Only for work with no customer data (synthetic evals, compiling), or with the bank’s explicit permission.',
            'Sadece müşteri verisi içermeyen iş için (sentetik eval, derleme) ya da bankanın açık izniyle.'
          ),
          kind: 'design'
        }
      ]
    },
    {
      n: 'C',
      title: t('When full, simplify. Never drop.', 'Dolunca sadeleştir. Asla düşürme.'),
      goal: t(
        'Scarce capacity goes to the costliest failure.',
        'Kıt kapasite en pahalı hataya gider.'
      ),
      items: [
        {
          what: t('Priority by intent', 'Intent’e göre öncelik'),
          why: t(
            'Lost card and fraud go first. A balance question gets a callback or a link to the app.',
            'Kayıp kart ve dolandırıcılık öne geçer. Bakiye sorusu geri arama ya da uygulama linki alır.'
          ),
          kind: 'design'
        },
        {
          what: t('Degradation ladder', 'Kademeli düşüş merdiveni'),
          why: t(
            'Each rung is a simpler service, not a failed call (Figure 6).',
            'Her basamak daha sade bir hizmettir, başarısız arama değil (Şekil 6).'
          ),
          kind: 'design'
        },
        {
          what: t('Changing rung is a setting', 'Basamak değiştirmek bir ayardır'),
          why: t(
            'Voice providers sit behind one route, so moving a bank to another model is configuration, not code.',
            'Ses sağlayıcıları tek bir rotanın arkasındadır; bankayı başka modele almak kod değil ayardır.'
          ),
          kind: 'proto'
        },
        {
          what: t('Rehearse the peak', 'Piki prova et'),
          why: t(
            'Simulated voice callers can replay a peak before it happens. The tool exists; we have not run a load test with it.',
            'Simüle sesli arayanlar piki önceden oynatabilir. Araç var; bununla yük testi yapmadık.'
          ),
          kind: 'proto'
        }
      ]
    }
  ];
  return (
    <div className='grid gap-4 lg:grid-cols-3'>
      {cols.map((c) => (
        <div key={c.n} className='flex flex-col rounded-xl border'>
          <div className='border-b p-4'>
            <div className='text-muted-foreground text-[11px] font-medium tracking-widest'>
              {t('LEVER', 'KOL')} {c.n}
            </div>
            <div className='mt-1 text-[15px] leading-snug font-semibold'>{c.title}</div>
            <div className='text-muted-foreground mt-1 text-xs'>{c.goal}</div>
          </div>
          <ul className='divide-y'>
            {c.items.map((i) => (
              <li key={i.what} className='space-y-1.5 p-4'>
                <div className='text-sm font-medium'>{i.what}</div>
                <div className='text-muted-foreground text-xs leading-relaxed'>{i.why}</div>
                <Status kind={i.kind} t={t} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────── Figure 6: the ladder ───────────────────────── */

function Ladder({ t }: { t: Tr }) {
  const rungs = [
    {
      name: t('Full quality', 'Tam kalite'),
      runs: t('Best speech-to-speech model, large LLM', 'En iyi speech-to-speech model, büyük LLM'),
      caller: t('The normal experience.', 'Normal deneyim.')
    },
    {
      name: t('Chained', 'Zincir'),
      runs: t('STT + small LLM + TTS', 'STT + küçük LLM + TTS'),
      caller: t(
        'Same answers, a slightly plainer voice. ElevenLabs’ own STT and TTS already sit on this rung.',
        'Aynı cevaplar, biraz daha sade bir ses. ElevenLabs’in kendi STT ve TTS’i zaten bu basamakta.'
      )
    },
    {
      name: t('Read-only on the small model', 'Küçük modelle sadece okuma'),
      runs: t(
        'Balance, debt and status are answered; requests that change something are queued',
        'Bakiye, borç ve durum cevaplanır; değişiklik isteyen işler kuyruğa girer'
      ),
      caller: t(
        'Quick questions still get an answer right away.',
        'Kısa sorular yine hemen cevap alır.'
      )
    },
    {
      name: t('Callback, link, then keypad menu', 'Geri arama, link, en son tuşlu menü'),
      runs: t(
        'A promise to call back, an SMS or app link, and last a DTMF menu',
        'Geri arama sözü, SMS ya da uygulama linki, en son DTMF menü'
      ),
      caller: t(
        'The caller leaves with a next step, not a dead line.',
        'Arayan, kapanmış bir hatla değil bir sonraki adımla ayrılır.'
      )
    }
  ];
  return (
    <div className='space-y-2'>
      <div className='text-muted-foreground flex items-center justify-between text-[11px] font-medium tracking-widest uppercase'>
        <span>{t('Normal load', 'Normal yük')}</span>
        <span>{t('step down as load rises ↓', 'yük arttıkça aşağı inilir ↓')}</span>
      </div>
      {rungs.map((r, i) => (
        <div
          key={r.name}
          className='bg-background grid gap-x-6 gap-y-1 rounded-lg border p-4 md:grid-cols-[28px_1fr_1fr]'
          style={{ marginLeft: `${i * 4}%`, borderLeftWidth: 3, borderLeftColor: VIZ.live }}
        >
          <div className='text-muted-foreground text-lg font-semibold tabular-nums'>{i + 1}</div>
          <div>
            <div className='text-sm font-semibold'>{r.name}</div>
            <div className='text-muted-foreground text-xs leading-relaxed'>{r.runs}</div>
          </div>
          <div className='text-xs leading-relaxed'>
            <span className='text-muted-foreground'>{t('For the caller: ', 'Arayan için: ')}</span>
            {r.caller}
          </div>
        </div>
      ))}
      <div
        className='mt-3 rounded-lg border border-dashed p-3 text-center text-sm font-medium'
        style={{ borderColor: VIZ.fail }}
      >
        {t(
          'Not a rung: a dropped call. Every call ends with a service.',
          'Basamak değil: düşen arama. Her arama bir hizmetle biter.'
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 7: thresholds as policy ───────────────────────── */

function PolicyRules({ t }: { t: Tr }) {
  const rules = [
    {
      when: t(
        'Live pool load passes the bank’s first threshold',
        'Canlı havuz yükü bankanın ilk eşiğini geçer'
      ),
      then: t(
        'Named low-urgency intents (balance, for example) move to callback',
        'Adı yazılı, aciliyeti düşük intent’ler (örneğin bakiye) geri aramaya geçer'
      )
    },
    {
      when: t('First-audio target for an intent is missed', 'Bir intent’in ilk ses hedefi tutmaz'),
      then: t('That intent steps down one rung', 'O intent bir basamak iner')
    },
    {
      when: t('Any load, urgent intents', 'Her yükte, acil intent’ler'),
      then: t(
        'Lost card and fraud keep the front of the queue',
        'Kayıp kart ve dolandırıcılık kuyruğun önünde kalır'
      )
    },
    {
      when: t('Load falls back under the threshold', 'Yük tekrar eşiğin altına iner'),
      then: t('Intents climb back up, one rung at a time', 'Intent’ler basamak basamak geri çıkar')
    }
  ];
  return (
    <div className='space-y-4'>
      <div className='overflow-hidden rounded-lg border'>
        <div className='bg-muted/50 text-muted-foreground grid grid-cols-2 gap-4 px-4 py-2 text-[11px] font-medium tracking-widest uppercase'>
          <span>{t('When', 'Ne zaman')}</span>
          <span>{t('Then', 'Ne olur')}</span>
        </div>
        {rules.map((r) => (
          <div key={r.when} className='grid grid-cols-2 gap-4 border-t px-4 py-3 text-sm'>
            <span>{r.when}</span>
            <span className='font-medium'>{r.then}</span>
          </div>
        ))}
      </div>
      <div className='flex flex-wrap items-center gap-2 text-xs'>
        <Pill tone='live'>{t('Lives in the bank pack', 'Bank pack’te durur')}</Pill>
        <Pill tone='live'>{t('The bank sets the thresholds', 'Eşikleri banka belirler')}</Pill>
        <Pill tone='live'>{t('The bank signs it', 'Banka imzalar')}</Pill>
        <Pill tone='muted'>{t('Design proposal', 'Tasarım önerisi')}</Pill>
      </div>
    </div>
  );
}

/* ───────────────────────── Figure 8: what to measure ───────────────────────── */

function Measures({ t }: { t: Tr }) {
  const m = [
    {
      name: t('Calls resolved per GPU-minute', 'GPU-dakika başına çözülen arama'),
      why: t(
        'The handoff rate, restated for fixed hardware. On-prem the cost is GPU time, not tokens.',
        'Handoff oranının sabit donanıma göre ifadesi. On-prem’de maliyet token değil GPU süresidir.'
      )
    },
    {
      name: t('Time to first audio, per intent', 'Intent başına ilk ses süresi'),
      why: t(
        'The target each intent must hold. Missing it is what triggers a step down.',
        'Her intent’in tutması gereken hedef. Tutmayınca basamak inilir.'
      )
    },
    {
      name: t('Share of peak calls that stepped down', 'Pikte basamak inen arama oranı'),
      why: t(
        'How often the ladder was used. If it is high every Monday, the pool is too small.',
        'Merdivenin ne sıklıkla kullanıldığı. Her Pazartesi yüksekse havuz küçüktür.'
      )
    },
    {
      name: t('Dropped calls', 'Düşen arama'),
      why: t('The target is zero, at any load.', 'Hedef her yükte sıfırdır.')
    }
  ];
  return (
    <div className='grid gap-3 sm:grid-cols-2 lg:grid-cols-4'>
      {m.map((x, i) => (
        <div key={x.name} className='rounded-xl border p-4'>
          <div className='text-muted-foreground text-[11px] tabular-nums'>{i + 1}</div>
          <div className='mt-1 text-sm leading-snug font-semibold'>{x.name}</div>
          <div className='text-muted-foreground mt-1.5 text-xs leading-relaxed'>{x.why}</div>
        </div>
      ))}
    </div>
  );
}

/* ───────────────────────── The page ───────────────────────── */

export function CapacityView() {
  const lang = useLang();
  const t: Tr = (en, tr) => (lang === 'tr' ? tr : en);
  const TOC = [
    { id: 'when', label: t('When peaks happen', 'Pik ne zaman olur') },
    { id: 'math', label: t('Capacity math', 'Kapasite hesabı') },
    { id: 'models', label: t('What each model scales with', 'Her model neyle ölçeklenir') },
    { id: 'levers', label: t('Levers on fixed GPUs', 'Sabit GPU’da kollar') },
    { id: 'ladder', label: t('Never drop a call', 'Aramayı asla düşürme') },
    { id: 'policy', label: t('Thresholds the bank signs', 'Bankanın imzaladığı eşikler') },
    { id: 'measure', label: t('What to measure', 'Ne ölçülür') },
    { id: 'limits', label: t('What we do not know', 'Bilmediklerimiz') }
  ];
  const steps: [string, string][] = [
    [
      t('Forecast', 'Tahmin'),
      t(
        'Per bank and per intent, in 15-minute intervals, from the bank’s CRM call-reason history plus its calendar (salary, statement, campaigns).',
        'Banka ve intent bazında, 15 dakikalık dilimlerle; bankanın CRM arama nedeni geçmişinden ve takviminden (maaş, ekstre, kampanya).'
      )
    ],
    [
      t('Unit cost', 'Birim maliyet'),
      t(
        'GPU-seconds and turns per intent. A lost card and a balance question are not the same load.',
        'Intent başına GPU-saniye ve tur sayısı. Kayıp kart ile bakiye sorusu aynı yük değildir.'
      )
    ],
    [
      t('Load test', 'Yük testi'),
      t(
        'For each model, concurrent streams per GPU under the latency target. Rehearse the peak with simulated voice callers.',
        'Her model için, gecikme hedefi altında GPU başına eşzamanlı akış. Pik, simüle sesli arayanlarla prova edilir.'
      )
    ],
    [
      t('Size', 'Boyutlama'),
      t(
        'The P95 interval plus a safety margin. Anything above it goes to the ladder.',
        'P95 dilimi artı güvenlik payı. Üstü merdivene kalır.'
      )
    ],
    [
      t('Operate', 'İşletme'),
      t(
        'A first-audio target per intent. When it is missed, that intent steps down one rung.',
        'Intent başına ilk ses hedefi. Tutmayınca o intent bir basamak iner.'
      )
    ]
  ];

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow={t('Peak capacity plan', 'Pik kapasite planı')}
        title={t(
          'Fixed GPUs, moving peaks: how the platform should carry the busiest quarter-hour',
          'Sabit GPU, değişen pik: platform en yoğun 15 dakikayı nasıl taşımalı'
        )}
        abstract={t(
          'A bank’s GPUs are fixed, and on-prem there is no shared pool to borrow from: each installation carries its own peak. The plan has three levers. Spend fewer GPU-seconds per call, move everything that can wait off the peak, and when the pool is full, simplify the service and never drop the call. Size for the 95th-percentile interval, not the maximum; the ladder carries the difference.',
          'Bankanın GPU’su sabittir ve on-prem’de ödünç alınacak ortak havuz yoktur: her kurulum kendi pikini taşır. Planın üç kolu var. Arama başına daha az GPU-saniye harca, bekleyebilen her işi pik dışına taşı, havuz dolunca hizmeti sadeleştir ve aramayı asla düşürme. Maksimuma göre değil, P95 dilimine göre boyutla; aradaki farkı merdiven taşır.'
        )}
        stats={[
          {
            value: '~15%',
            label: t(
              'more calls on Monday than Tuesday to Friday',
              'Pazartesi, Salı-Cuma’dan daha fazla arama'
            ),
            hint: t('one US bank · Technion', 'bir ABD bankası · Technion')
          },
          {
            value: '40%+',
            label: t(
              'of an hour’s calls arrive in its first 15 minutes',
              'saatlik çağrıların ilk 15 dakikada gelen payı'
            ),
            hint: 'Call Centre Helper'
          },
          {
            value: lang === 'tr' ? '112 mn' : '112M',
            label: t(
              'calls to 28 Turkish banks, July to September 2026',
              '28 Türk bankasına gelen çağrı, Temmuz-Eylül 2026'
            ),
            hint: t('45% ended in the IVR · TBB', '%45’i IVR’da bitti · TBB')
          },
          {
            value: lang === 'tr' ? '193 sn' : '193 s',
            label: t(
              'average talk time at Turkish banks',
              'Türk bankalarında ortalama konuşma süresi'
            ),
            hint: 'TBB, Q3 2026'
          }
        ]}
        meta={t(
          'A design and planning page for the production platform. It does not describe how this prototype is served. Published figures carry their source; nothing on this page is measured by this system.',
          'Üretim platformu için bir tasarım ve planlama sayfası. Bu prototipin nasıl çalıştırıldığını anlatmaz. Yayınlanmış sayıların kaynağı yanındadır; bu sayfadaki hiçbir şey bu sistemde ölçülmedi.'
        )}
      />

      <Section
        id='when'
        n={1}
        kicker={t('When do calls peak?', 'Aramalar ne zaman pik yapar?')}
        title={t('When peaks happen', 'Pik ne zaman olur')}
        takeaway={t(
          'Monday, late morning, the first quarter of the hour. Those three layers are predictable. The fourth, the bank’s own calendar, is read from its call history.',
          'Pazartesi, öğleden önce, saatin ilk çeyreği. Bu üç katman öngörülebilir. Dördüncüsü, yani bankanın kendi takvimi, arama geçmişinden okunur.'
        )}
      >
        <Figure
          n={1}
          title={t(
            'Three predictable layers and one bank-specific',
            'Üç öngörülebilir katman, bir bankaya özel katman'
          )}
          caption={t(
            'Orange marks when, not how much: these are highlights of published findings, not a volume chart.',
            'Turuncu ne zaman olduğunu gösterir, ne kadar olduğunu değil: bunlar yayınlanmış bulguların işaretidir, hacim grafiği değildir.'
          )}
          source={
            <>
              <Src s={SRC.technion} /> · <Src s={SRC.cch} /> · <Src s={SRC.bankrate} />
            </>
          }
        >
          <PeakLayers t={t} />
        </Figure>
        <Prose>
          <p>
            {t(
              'No hourly or daily call distribution is published for Turkish banks; TBB publishes quarterly totals only. The day and hour patterns above come from a US bank and from general call-centre sources. ',
              'Türk bankaları için saatlik ya da günlük çağrı dağılımı yayınlanmıyor; TBB sadece çeyreklik toplam veriyor. Yukarıdaki gün ve saat örüntüleri bir ABD bankasından ve genel çağrı merkezi kaynaklarından geliyor. '
            )}
            <strong>
              {t(
                'The real curve comes from each bank’s own CRM history.',
                'Gerçek eğri her bankanın kendi CRM geçmişinden çıkar.'
              )}
            </strong>
          </p>
        </Prose>
      </Section>

      <Section
        id='math'
        n={2}
        kicker={t('How many GPUs is that?', 'Bu kaç GPU eder?')}
        title={t('Capacity math', 'Kapasite hesabı')}
        takeaway={t(
          'Capacity is set by how many calls are in progress at the same moment, not by calls per day. Plan in 15-minute intervals, and size for the P95 interval, not the worst one.',
          'Kapasiteyi günlük arama sayısı değil, aynı anda süren arama sayısı belirler. 15 dakikalık dilimlerle planla; en kötü dilime göre değil P95 dilimine göre boyutla.'
        )}
      >
        <Figure
          n={2}
          title={t('The same hour, sized two ways', 'Aynı saat, iki farklı boyutlama')}
          caption={t(
            'Because calls bunch up at the top of the hour, the first quarter needs 1.6 times the capacity the hourly average suggests. Move the slider to your own busiest hour.',
            'Çağrılar saat başına yığıldığı için ilk çeyrek, saatlik ortalamanın gösterdiğinin 1,6 katı kapasite ister. Kaydırıcıyı kendi en yoğun saatinize getirin.'
          )}
          source={
            <>
              <Src s={SRC.tbb} /> · <Src s={SRC.cch} />
            </>
          }
        >
          <CapacityMath t={t} lang={lang} />
        </Figure>
        <div className='grid gap-6 lg:grid-cols-2'>
          <Prose>
            <p>
              <strong>{t('Why P95 and not the maximum.', 'Neden maksimum değil P95.')}</strong>{' '}
              {t(
                'The single worst interval of the year is usually an outage or a fraud wave. Buying GPUs for it means they sit idle the rest of the year. Size the pool for the 95th-percentile interval plus a margin, and let the degradation ladder carry what is above it.',
                'Yılın en kötü dilimi genellikle bir arıza ya da dolandırıcılık dalgasıdır. Ona göre GPU almak, yılın geri kalanında boş duran donanım demektir. Havuzu P95 dilimine artı bir paya göre boyutla; üstünü kademeli düşüş merdiveni taşır.'
              )}
            </p>
          </Prose>
          <ol className='space-y-2.5'>
            {steps.map(([name, body], i) => (
              <li key={name} className='grid grid-cols-[24px_1fr] gap-2 text-sm'>
                <span className='text-muted-foreground tabular-nums'>{i + 1}</span>
                <span>
                  <span className='font-semibold'>{name}. </span>
                  <span className='text-muted-foreground'>{body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </Section>

      <Section
        id='models'
        n={3}
        kicker={t(
          'Is there one "calls per GPU" number?',
          'Tek bir "GPU başına arama" sayısı var mı?'
        )}
        title={t('What each model scales with', 'Her model neyle ölçeklenir')}
        takeaway={t(
          'No. Speech models are busy for the whole call; the LLM is busy for a moment between turns. Each model is measured and sized on its own axis.',
          'Hayır. Ses modelleri arama boyunca çalışır; LLM turlar arasında bir an çalışır. Her model kendi ekseninde ölçülür ve boyutlanır.'
        )}
      >
        <Figure
          n={3}
          title={t(
            'One call, three models, three duty cycles',
            'Bir arama, üç model, üç çalışma düzeni'
          )}
          caption={t(
            'STT and TTS hold a stream per call, so they scale with calls in progress. The LLM works in short bursts and can be shared across many calls, so it scales with turns per second.',
            'STT ve TTS her arama için bir akış tutar, bu yüzden eşzamanlı arama sayısıyla ölçeklenir. LLM kısa anlarda çalışır ve birçok arama arasında paylaşılır, bu yüzden saniyedeki tur sayısıyla ölçeklenir.'
          )}
        >
          <ModelAxes t={t} />
        </Figure>
        <Figure
          n={4}
          title={t('Two pools: live voice and batch', 'İki havuz: canlı ses ve toplu iş')}
          caption={t(
            'Work with a customer on the line and work that can wait never compete as equals. GPUs that would idle at night do the batch work; at peak they go back to voice.',
            'Hatta müşteri olan iş ile bekleyebilen iş asla eşit şartta yarışmaz. Gece boş kalacak GPU’lar toplu işi yapar; pikte sese geri döner.'
          )}
        >
          <TwoPools t={t} />
        </Figure>
      </Section>

      <Section
        id='levers'
        n={4}
        kicker={t('The GPUs are fixed. What can move?', 'GPU sabit. Ne değişebilir?')}
        title={t('Levers on fixed GPUs', 'Sabit GPU’da kollar')}
        takeaway={t(
          'Three levers, in this order: make each call cheaper, move deferrable work off the peak, and decide in advance what gets simpler when the pool is full.',
          'Üç kol, bu sırayla: her aramayı ucuzlat, ertelenebilir işi pik dışına taşı ve havuz dolunca neyin sadeleşeceğine önceden karar ver.'
        )}
      >
        <Figure
          n={5}
          title={t('Three levers, and what already exists', 'Üç kol ve bugün var olanlar')}
          caption={t(
            'Green items run in our prototype today. Grey items are the design for the production platform and have not been built or load tested by us.',
            'Yeşil maddeler bugün prototipimizde çalışıyor. Gri maddeler üretim platformu için tasarımdır; bizim tarafımızdan kurulmadı ve yük testi yapılmadı.'
          )}
        >
          <Levers t={t} />
        </Figure>
      </Section>

      <Section
        id='ladder'
        n={5}
        kicker={t('What happens when the pool is full?', 'Havuz dolunca ne olur?')}
        title={t('Never drop a call', 'Aramayı asla düşürme')}
        takeaway={t(
          'A full pool lowers the quality tier, one rung at a time. The caller gets a simpler service, never a dead line.',
          'Dolu havuz kalite seviyesini basamak basamak indirir. Arayan daha sade bir hizmet alır, asla kapanmış bir hat almaz.'
        )}
      >
        <Figure
          n={6}
          title={t('The degradation ladder', 'Kademeli düşüş merdiveni')}
          caption={t(
            'Urgent intents hold the top rungs longest; low-urgency intents step down first. Which intent sits where is the bank’s decision (next section).',
            'Acil intent’ler üst basamakları en uzun süre tutar; aciliyeti düşük intent’ler önce iner. Hangi intent’in nerede duracağı bankanın kararıdır (sonraki bölüm).'
          )}
        >
          <Ladder t={t} />
        </Figure>
      </Section>

      <Section
        id='policy'
        n={6}
        kicker={t('Who decides when to step down?', 'Ne zaman inileceğine kim karar verir?')}
        title={t('Thresholds the bank signs', 'Bankanın imzaladığı eşikler')}
        takeaway={t(
          'The bank does. Capacity thresholds are policy in the bank pack, set and signed by the bank like any other rule, not a hidden engineering setting.',
          'Banka. Kapasite eşikleri bank pack’teki policy’dir; gizli bir mühendislik ayarı değil, diğer kurallar gibi bankanın belirlediği ve imzaladığı kurallardır.'
        )}
      >
        <Figure
          n={7}
          title={t(
            'Capacity rules as bank-pack policy',
            'Bank pack policy’si olarak kapasite kuralları'
          )}
          caption={t(
            'The shape of the rules, without numbers: the thresholds and the list of intents are the bank’s to set. Changes go through the same eval gate and test-team sign-off as any policy change.',
            'Kuralların şekli, sayılar olmadan: eşikler ve intent listesi bankanındır. Değişiklikler her policy değişikliği gibi aynı eval kapısından ve test ekibi onayından geçer.'
          )}
        >
          <PolicyRules t={t} />
        </Figure>
      </Section>

      <Section
        id='measure'
        n={7}
        kicker={t('How do we know the plan works?', 'Planın işlediğini nereden bileceğiz?')}
        title={t('What to measure', 'Ne ölçülür')}
        takeaway={t(
          'The measure is still resolved calls without a human, now per GPU-minute. Three more numbers say whether the pool is the right size.',
          'Ölçü yine insana devretmeden çözülen arama, bu kez GPU-dakika başına. Üç sayı daha, havuzun doğru boyutta olup olmadığını söyler.'
        )}
      >
        <Figure
          n={8}
          title={t(
            'Four numbers for the capacity review',
            'Kapasite değerlendirmesi için dört sayı'
          )}
          caption={t(
            'None of these has a value here: they are what the production platform should report, per bank and per intent.',
            'Bunların hiçbirinin burada bir değeri yok: üretim platformunun banka ve intent bazında raporlaması gereken sayılardır.'
          )}
        >
          <Measures t={t} />
        </Figure>
      </Section>

      <Section
        id='limits'
        n={8}
        kicker={t('Where does this page stop?', 'Bu sayfa nerede duruyor?')}
        title={t('What we do not know', 'Bilmediklerimiz')}
        takeaway={t(
          'This is a design. We have not run a load test, and we give no "calls per GPU" figure until it is measured on ElevenLabs’ own models.',
          'Bu bir tasarım. Yük testi yapmadık; ElevenLabs’in kendi modellerinde ölçülene kadar "GPU başına arama" sayısı vermiyoruz.'
        )}
      >
        <ul className='max-w-3xl space-y-2 text-[15px] leading-relaxed'>
          {[
            t(
              'No load test and no capacity measurement has been run on the prototype. It uses hosted model APIs, not on-prem GPUs.',
              'Prototipte yük testi ve kapasite ölçümü yapılmadı. Prototip on-prem GPU değil, barındırılan model API’leri kullanıyor.'
            ),
            t(
              'Concurrent streams per GPU must be measured per model, under the latency target, on ElevenLabs’ own STT, TTS and LLM.',
              'GPU başına eşzamanlı akış, ElevenLabs’in kendi STT, TTS ve LLM’inde, gecikme hedefi altında, model model ölçülmelidir.'
            ),
            t(
              'No hourly or daily data is published for Turkish banks. Day and hour patterns here are from a US bank and general call-centre sources.',
              'Türk bankaları için saatlik ya da günlük veri yayınlanmıyor. Buradaki gün ve saat örüntüleri bir ABD bankasından ve genel çağrı merkezi kaynaklarından.'
            ),
            t(
              'We found no sourced numbers for salary-day or statement-day peaks, so the page gives none.',
              'Maaş günü ve ekstre günü pikleri için kaynaklı sayı bulamadık; sayfa bu yüzden sayı vermiyor.'
            ),
            t(
              'Thresholds, safety margins and the intent order on the ladder are the bank’s decisions. We propose the mechanism, not the values.',
              'Eşikler, güvenlik payları ve merdivendeki intent sırası bankanın kararıdır. Biz mekanizmayı öneriyoruz, değerleri değil.'
            )
          ].map((x) => (
            <li key={x} className='text-muted-foreground grid grid-cols-[16px_1fr] gap-2'>
              <span aria-hidden>·</span>
              <span>{x}</span>
            </li>
          ))}
        </ul>
        <div className='text-muted-foreground max-w-3xl border-t pt-4 text-xs leading-relaxed'>
          <span className='text-foreground font-medium'>{t('Sources', 'Kaynaklar')}: </span>
          <Src s={SRC.technion} /> · <Src s={SRC.bankrate} /> · <Src s={SRC.cch} /> ·{' '}
          <Src s={SRC.tbb} />
        </div>
      </Section>
    </ResearchShell>
  );
}
