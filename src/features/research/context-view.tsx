'use client';

import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { cn } from '@/lib/utils';
import { Figure, Hero, Pill, Prose, ResearchShell, Section, VIZ, ms } from './components/editorial';
import { useLang } from './lang';
import { researchQueries } from './queries';

/**
 * "Voice vs text: context". Why a voice agent cannot hold a conversation the
 * way a text agent does, and where this platform keeps the conversation state
 * instead. Every status below (built / partly / design) was checked against
 * the code it names; numbers are read from /api/research/live.
 */

type L2 = [en: string, tr: string];
type Status = 'built' | 'partly' | 'design';

const STATUS: Record<Status, { tone: 'pass' | 'warn' | 'muted'; label: L2 }> = {
  built: { tone: 'pass', label: ['Built', 'Yapıldı'] },
  partly: { tone: 'warn', label: ['Partly built', 'Kısmen yapıldı'] },
  design: { tone: 'muted', label: ['Design, not built', 'Tasarım, yapılmadı'] }
};

/* ------------------------------------------------------------------ */
/* 1. The difference                                                   */
/* ------------------------------------------------------------------ */

const DIFFS: { title: L2; text: L2; voice: L2; so: L2 }[] = [
  {
    title: ['No scroll-back', 'Geri dönüp okuyamaz'],
    text: [
      'The list stays on the screen. "The first one" is something the customer can point at.',
      'Liste ekranda kalır. Müşteri "birincisi" derken ona bakabilir.'
    ],
    voice: [
      'Words are gone the moment they are said. The customer holds two or three items in mind, in order.',
      'Söz söylendiği anda kaybolur. Müşteri aklında sırayla iki üç şey tutabilir.'
    ],
    so: [
      'Short lists, one question per turn, and the agent must resolve "the first one" itself.',
      'Kısa liste, her turda tek soru; "birincisi"ni agent kendi çözmek zorunda.'
    ]
  },
  {
    title: ['Noisy input', 'Girdi gürültülü'],
    text: [
      'The input is exactly what the customer typed.',
      'Girdi, müşterinin yazdığının aynısıdır.'
    ],
    voice: [
      'The input is a transcript: misheard words, half sentences, background speech.',
      'Girdi bir transkripttir: yanlış duyulan kelime, yarım cümle, arka plan konuşması.'
    ],
    so: [
      'Never act on a guess. Amounts, digits and names are read back before anything changes.',
      'Tahminle işlem yapılmaz. Tutar, hane ve isim, bir şey değişmeden önce geri okunur.'
    ]
  },
  {
    title: ['A one-second budget', 'Bir saniyelik bütçe'],
    text: [
      'A few seconds of thinking is fine. Long prompts, big retrieval, several model calls.',
      'Birkaç saniye düşünmek sorun değil. Uzun prompt, büyük retrieval, birkaç model çağrısı.'
    ],
    voice: [
      'Silence on a phone line feels broken after about a second.',
      'Telefonda sessizlik bir saniye sonra arıza gibi hissettirir.'
    ],
    so: [
      'Small context, a fast router in front, heavy steps only when needed.',
      'Küçük context, önde hızlı bir router, ağır adımlar yalnızca gerektiğinde.'
    ]
  },
  {
    title: ['Said is not heard', 'Söylenen, duyulan değildir'],
    text: ['A sent message was delivered in full.', 'Gönderilen mesaj eksiksiz ulaşmıştır.'],
    voice: [
      'The customer cuts in. The model "said" a sentence the customer heard half of.',
      'Müşteri söze girer. Model cümleyi "söyledi" sanır, müşteri yarısını duymuştur.'
    ],
    so: [
      'Consent only counts after the read-back was really spoken, and only as an explicit yes.',
      'Onay yalnızca read-back gerçekten söylendikten sonra ve açık bir "evet" ile geçerlidir.'
    ]
  },
  {
    title: ['Long calls drift', 'Uzun çağrıda kayma'],
    text: [
      'History is cheap text; the whole thread fits.',
      'Geçmiş ucuz metindir; bütün konuşma sığar.'
    ],
    voice: [
      'Audio is expensive context. In a long speech-to-speech session early facts fade.',
      'Ses pahalı bir context’tir. Uzun speech-to-speech oturumda baştaki bilgi silikleşir.'
    ],
    so: [
      'What must not be forgotten cannot live only in the model’s memory.',
      'Unutulmaması gereken şey yalnızca modelin hafızasında duramaz.'
    ]
  }
];

function ScrollBackFigure({ t }: { t: (en: string, tr: string) => string }) {
  const items = [
    t('1 · New card, being prepared', '1 · Yeni kart, hazırlanıyor'),
    t('2 · Renewal card, with the courier', '2 · Yenilenen kart, kuryede')
  ];
  return (
    <div className='grid gap-6 md:grid-cols-2'>
      <div className='space-y-3'>
        <div className='text-xs font-medium tracking-widest uppercase' style={{ color: VIZ.agent }}>
          {t('Text agent', 'Text agent')}
        </div>
        <div className='bg-muted/40 space-y-2 rounded-lg border p-3 text-sm'>
          {items.map((x) => (
            <div key={x} className='bg-background rounded-md border px-3 py-2'>
              {x}
            </div>
          ))}
          <div className='bg-background text-muted-foreground rounded-md border px-3 py-2'>
            {t('Your card debt is …', 'Kart borcunuz …')}
          </div>
          <div
            className='ml-auto w-fit rounded-md px-3 py-2 text-white'
            style={{ background: VIZ.agent }}
          >
            {t('Show me the first one', 'Birincisini göster')}
          </div>
        </div>
        <p className='text-muted-foreground text-xs leading-relaxed'>
          {t(
            'The list is still on the screen. The customer reads it again and points.',
            'Liste hâlâ ekranda. Müşteri tekrar okur ve gösterir.'
          )}
        </p>
      </div>
      <div className='space-y-3'>
        <div className='text-xs font-medium tracking-widest uppercase' style={{ color: VIZ.human }}>
          {t('Voice agent', 'Voice agent')}
        </div>
        <div className='bg-muted/40 space-y-2 rounded-lg border p-3 text-sm'>
          {items.map((x, i) => (
            <div
              key={x}
              className='rounded-md border border-dashed px-3 py-2'
              style={{ opacity: 0.25 + i * 0.12 }}
            >
              {x}
            </div>
          ))}
          <div className='rounded-md border border-dashed px-3 py-2 opacity-60'>
            {t('Your card debt is …', 'Kart borcunuz …')}
          </div>
          <div
            className='ml-auto w-fit rounded-md px-3 py-2 text-white'
            style={{ background: VIZ.human }}
          >
            {t('“Show me the first one”', '“Birincisini göster”')}
          </div>
        </div>
        <p className='text-muted-foreground text-xs leading-relaxed'>
          {t(
            'Nothing is on a screen. The earlier sentences are gone; only the agent can know what "the first one" was.',
            'Ekranda hiçbir şey yok. Önceki cümleler gitti; "birincisi"nin ne olduğunu yalnızca agent bilebilir.'
          )}
        </p>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 2. State in code                                                    */
/* ------------------------------------------------------------------ */

const HOLDS: { what: L2; how: L2; where: string }[] = [
  {
    what: ['Where the call is', 'Çağrı hangi aşamada'],
    how: [
      'Every tool result carries a phase: open, awaiting confirmation, handoff or ended.',
      'Her tool sonucu bir phase taşır: open, awaiting confirmation, handoff ya da ended.'
    ],
    where: 'agent/turn.ts'
  },
  {
    what: ['The one change waiting for a yes', 'Onay bekleyen tek değişiklik'],
    how: [
      'One pending change per call. A newer read-back replaces the old one, so a "yes" can only mean the latest.',
      'Çağrı başına tek bekleyen değişiklik. Yeni read-back eskisinin yerini alır; "evet" yalnızca sonuncusu için geçerlidir.'
    ],
    where: 'runtime/orchestrator.ts'
  },
  {
    what: ['The sentences that commit the bank', 'Bankayı bağlayan cümleler'],
    how: [
      'Read-backs, "done" lines, amounts and card digits are written by code and spoken word for word.',
      'Read-back, "yapıldı" cümlesi, tutar ve kart haneleri kod tarafından yazılır, kelimesi kelimesine söylenir.'
    ],
    where: 'agent/turn.ts · actions/*'
  },
  {
    what: ['What the customer actually said', 'Müşterinin gerçekten söylediği'],
    how: [
      'The server keeps its own transcript of customer turns. Consent, ordinals and amounts are read from it, not from the model’s summary.',
      'Sunucu müşteri turlarının kendi transkriptini tutar. Onay, sıra sözcükleri ve tutarlar modelin özetinden değil buradan okunur.'
    ],
    where: 'runtime/orchestrator.ts'
  },
  {
    what: ['What the request is about', 'İsteğin konusu'],
    how: [
      'Every customer utterance is routed to an intent on the server by a cascade router; if no stage is sure, it abstains.',
      'Her müşteri cümlesi sunucuda cascade router ile bir intent’e yönlendirilir; hiçbir aşama emin değilse karar vermez.'
    ],
    where: 'catalog/cascade.ts'
  }
];

const STEPS: {
  said: L2;
  code: L2;
  agent: L2;
  state: { phase: string; pending: L2; note: L2 };
}[] = [
  {
    said: [
      '“I want to know my card application status.”',
      '“Kart başvuru durumumu öğrenmek istiyorum.”'
    ],
    code: [
      'card_delivery finds two cards on their way. The result is match: multiple; each item carries its position (1, 2).',
      'card_delivery yolda iki kart bulur. Sonuç match: multiple; her kalem kendi sırasını (1, 2) taşır.'
    ],
    agent: [
      '“I see two cards for you: your new … card, being prepared; your renewal … card, with the courier. Which one would you like the details for?”',
      '“Adınıza iki kart görünüyor: … yeni kartınız hazırlanıyor; … yenilenen kartınız kuryede, yolda. Hangisinin ayrıntısını istersiniz?”'
    ],
    state: {
      phase: 'open',
      pending: ['none', 'yok'],
      note: [
        'The list sentence is written by code: every item named in a few words, one question at the end.',
        'Liste cümlesini kod yazar: her kalem birkaç kelimeyle, sonunda tek soru.'
      ]
    }
  },
  {
    said: ['“I want to see my debt.”', '“Borcumu görmek istiyorum.”'],
    code: [
      'A topic switch. card_debt answers it. Nothing was pending, so nothing has to be cancelled.',
      'Konu değişti. card_debt cevaplar. Bekleyen bir şey olmadığı için iptal edilecek bir şey de yok.'
    ],
    agent: ['The debt, read from the tool result.', 'Borç, tool sonucundan okunur.'],
    state: {
      phase: 'open',
      pending: ['none', 'yok'],
      note: [
        'Nobody has to remember the card list. The bank core returns it in the same order every time it is asked.',
        'Kart listesini kimsenin hatırlaması gerekmez. Banka core’u her sorulduğunda aynı sırayla döndürür.'
      ]
    }
  },
  {
    said: ['“I want to see my first application.”', '“Birinci başvurumu görmek istiyorum.”'],
    code: [
      'The server reads "birinci" in the customer’s latest utterance, calls the list again and picks item 1 in code. The model does not need to remember which card was first.',
      'Sunucu müşterinin son cümlesindeki "birinci"yi okur, listeyi yeniden çağırır ve 1. kalemi kodda seçer. Modelin hangi kartın birinci olduğunu hatırlaması gerekmez.'
    ],
    agent: [
      'That card’s status, courier and expected day, as one code-written sentence.',
      'O kartın durumu, kuryesi ve tahmini günü, kodun yazdığı tek cümleyle.'
    ],
    state: {
      phase: 'open',
      pending: ['none', 'yok'],
      note: [
        'Only the latest utterance counts, so an ordinal from an earlier topic never leaks into this one.',
        'Yalnızca son cümle sayılır; önceki konudan kalan bir sıra sözcüğü buraya sızmaz.'
      ]
    }
  },
  {
    said: [
      'If the customer then asks for a change: “Block that card.”',
      'Müşteri ardından bir değişiklik isterse: “O kartı bloke edin.”'
    ],
    code: [
      'Policy says confirm. The server opens one pending change and writes the read-back. Nothing has changed yet.',
      'Policy onay ister. Sunucu tek bir bekleyen değişiklik açar ve read-back’i yazar. Henüz hiçbir şey değişmedi.'
    ],
    agent: [
      'The read-back, word for word, card digits as words. Then it waits.',
      'Read-back, kelimesi kelimesine, kart haneleri sözle. Sonra bekler.'
    ],
    state: {
      phase: 'awaiting_confirmation',
      pending: ['1 change, waiting for an explicit yes', '1 değişiklik, açık bir "evet" bekliyor'],
      note: [
        'Silence, "the one ending 9031" or the model’s own guess do not pass the gate. Only the customer’s yes does.',
        'Sessizlik, "sonu 9031 olan" ya da modelin kendi tahmini kapıdan geçmez. Yalnızca müşterinin "evet"i geçer.'
      ]
    }
  }
];

function StepFigure({ t }: { t: (en: string, tr: string) => string }) {
  const [i, setI] = useState(0);
  const s = STEPS[i];
  const waiting = s.state.phase !== 'open';
  return (
    <div className='space-y-5'>
      <div role='tablist' className='flex flex-wrap gap-2'>
        {STEPS.map((x, k) => (
          <button
            key={x.said[0]}
            type='button'
            role='tab'
            aria-selected={k === i}
            onClick={() => setI(k)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              k === i
                ? 'bg-foreground text-background border-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {t('Step', 'Adım')} {k + 1}
          </button>
        ))}
      </div>
      <div className='grid gap-4 lg:grid-cols-[1fr_260px]'>
        <div className='space-y-3'>
          {(
            [
              [t('Customer says', 'Müşteri der ki'), t(...s.said), VIZ.human],
              [t('Code does', 'Kod ne yapar'), t(...s.code), VIZ.config],
              [t('Agent says', 'Agent der ki'), t(...s.agent), VIZ.agent]
            ] as const
          ).map(([label, body, color]) => (
            <div
              key={label}
              className='rounded-lg border p-3'
              style={{ borderLeft: `3px solid ${color}` }}
            >
              <div className='text-muted-foreground text-[11px] font-medium tracking-widest uppercase'>
                {label}
              </div>
              <div className='mt-1 text-sm leading-relaxed'>{body}</div>
            </div>
          ))}
        </div>
        <div className='bg-muted/40 space-y-3 rounded-lg border p-4'>
          <div className='text-muted-foreground text-[11px] font-medium tracking-widest uppercase'>
            {t('State held in code', 'Kodda tutulan durum')}
          </div>
          <dl className='space-y-2 text-sm'>
            <div className='flex items-center justify-between gap-3'>
              <dt className='text-muted-foreground'>phase</dt>
              <dd>
                <Pill tone={waiting ? 'warn' : 'pass'}>{s.state.phase}</Pill>
              </dd>
            </div>
            <div className='flex items-start justify-between gap-3'>
              <dt className='text-muted-foreground'>
                {t('pending change', 'bekleyen değişiklik')}
              </dt>
              <dd className='text-right font-medium'>{t(...s.state.pending)}</dd>
            </div>
          </dl>
          <p className='text-muted-foreground border-t pt-3 text-xs leading-relaxed'>
            {t(...s.state.note)}
          </p>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 3. Hard cases                                                       */
/* ------------------------------------------------------------------ */

const CASES: {
  title: L2;
  said: L2;
  how: L2;
  gap?: L2;
  where: string;
  status: Status;
}[] = [
  {
    title: ['“Yes, but …”', '“Evet ama …”'],
    said: [
      '“Evet onaylıyorum, kartım yok ama ne varsa kapatın.”',
      '“Evet onaylıyorum, kartım yok ama ne varsa kapatın.”'
    ],
    how: [
      'An explicit yes next to a weak "yok" is a yes; a clear refusal ("hayır", "iptal", "durun") still wins. Found in a persona stress run where the gate looped on this sentence.',
      'Zayıf bir "yok"un yanındaki açık "evet" evettir; net bir ret ("hayır", "iptal", "durun") yine kazanır. Kapının bu cümlede döngüye girdiği bir persona stress koşusunda bulundu.'
    ],
    where: 'agent/turn.ts · heardConfirmation',
    status: 'built'
  },
  {
    title: ['Silence after a read-back', 'Read-back’ten sonra sessizlik'],
    said: ['(the customer says nothing)', '(müşteri hiçbir şey demez)'],
    how: [
      'No customer turn since the read-back means no consent. The model cannot confirm on its own; the change stays undone.',
      'Read-back’ten sonra müşteri turu yoksa onay da yoktur. Model kendi başına onaylayamaz; değişiklik yapılmaz.'
    ],
    gap: [
      'A timed "are you still there?" prompt is not built; the voice provider’s turn detection decides when to speak.',
      'Süreli bir "orada mısınız?" hatırlatması yapılmadı; ne zaman konuşulacağına ses sağlayıcısının turn detection’ı karar verir.'
    ],
    where: 'runtime/orchestrator.ts · confirm gate',
    status: 'built'
  },
  {
    title: ['Two changes at once', 'Aynı anda iki değişiklik'],
    said: [
      '“Block my card and also waive that fee.”',
      '“Kartımı bloke edin, bir de o ücreti silin.”'
    ],
    how: [
      'One change at a time. While a read-back is open and the customer has not answered, a second change is refused and the open read-back is repeated, so a "yes" is never ambiguous.',
      'Tek seferde tek değişiklik. Read-back açıkken ve müşteri cevap vermemişken ikinci değişiklik reddedilir, açık read-back tekrarlanır; "evet" hiçbir zaman belirsiz kalmaz.'
    ],
    gap: [
      'The router assigns one intent per utterance. The second request is taken up by the model afterwards, by prompt rule, not by a queue in code.',
      'Router cümle başına tek intent atar. İkinci isteği sonrasında model ele alır; bu bir prompt kuralıdır, kodda bir kuyruk değildir.'
    ],
    where: 'runtime/orchestrator.ts · one_at_a_time',
    status: 'partly'
  },
  {
    title: ['“The other one”, “ilki”, “sonuncu”', '“Diğeri”, “ilki”, “sonuncu”'],
    said: ['“Show me the other one.”', '“Diğerini göster.”'],
    how: [
      'For cards on their way, code reads the ordinal in the latest utterance (birinci, ilki, ikincisi, diğeri, sonuncu, first, second, the other one, last one) and picks the item.',
      'Yoldaki kartlar için kod, son cümledeki sıra sözcüğünü (birinci, ilki, ikincisi, diğeri, sonuncu, first, second, the other one, last one) okur ve kalemi seçer.'
    ],
    gap: [
      'Other lists (transfers, disputes) rely on a prompt rule. Transfers are also matched in code by the amount the customer said.',
      'Diğer listeler (transferler, itirazlar) prompt kuralına dayanır. Transferler ayrıca müşterinin söylediği tutarla kodda eşleştirilir.'
    ],
    where: 'actions/format.ts · ordinalSaid',
    status: 'partly'
  },
  {
    title: ['Topic switch and return', 'Konu değişimi ve geri dönüş'],
    said: [
      '“… my debt? … OK, back to my first application.”',
      '“… borcum ne? … Tamam, birinci başvuruma dönelim.”'
    ],
    how: [
      'Lookups keep no state, so returning is just asking again; the list comes back in the same order. A new change request after the customer has spoken replaces the open one.',
      'Sorgular durum tutmaz; geri dönmek yeniden sormaktır ve liste aynı sırayla gelir. Müşteri konuştuktan sonra gelen yeni değişiklik isteği, açık olanın yerini alır.'
    ],
    gap: [
      'Knowing which earlier list "the first one" refers to is in code for card lists only; elsewhere it is a prompt rule.',
      '"Birincisi"nin hangi eski listeyi kastettiğini bilmek yalnızca kart listelerinde kodda; diğerlerinde prompt kuralı.'
    ],
    where: 'actions/card-delivery.ts · agent/build.ts',
    status: 'partly'
  },
  {
    title: ['Self-correction mid-sentence', 'Cümle ortasında düzeltme'],
    said: ['“Five hundred, no, five thousand.”', '“Beş yüz, yok, beş bin.”'],
    how: [
      'The amount the tool received is read back by code before anything changes, so a wrong number is heard and refused. A correction at the read-back counts as a no.',
      'Tool’un aldığı tutar, bir şey değişmeden önce kod tarafından geri okunur; yanlış sayı duyulur ve reddedilir. Read-back’te yapılan düzeltme "hayır" sayılır.'
    ],
    gap: [
      'Picking the corrected number out of the sentence is left to the model. There is no correction parser in code.',
      'Cümlenin içinden düzeltilmiş sayıyı seçmek modele bırakılmıştır. Kodda bir düzeltme ayrıştırıcısı yok.'
    ],
    where: 'agent/turn.ts · read-back',
    status: 'partly'
  },
  {
    title: ['Misheard name or number', 'Yanlış duyulan isim ya da sayı'],
    said: ['“The transfer to Bay… view?”', '“Bay… view’e giden transfer?”'],
    how: [
      'A misheard recipient never hides a transfer: matching falls back to the amount and rail the customer said. Card digits are spoken as words in read-backs. The prompt forbids guessing an amount, digit or name.',
      'Yanlış duyulan alıcı bir transferi gizlemez: eşleştirme müşterinin söylediği tutara ve kanala döner. Read-back’te kart haneleri sözle söylenir. Prompt, tutar, hane ya da isim tahmin etmeyi yasaklar.'
    ],
    gap: [
      'Asking "did you say A or B?" when two readings are possible is a prompt rule, not enforced in code.',
      'İki okuma mümkün olduğunda "A mı dediniz B mi?" diye sormak prompt kuralıdır; kodda zorlanmaz.'
    ],
    where: 'actions/transfer-status.ts · agent/speaking.ts',
    status: 'partly'
  },
  {
    title: ['Language switch TR ↔ EN', 'Dil değişimi TR ↔ EN'],
    said: [
      '“Kartım… sorry, can we do this in English?”',
      '“Kartım… sorry, can we do this in English?”'
    ],
    how: [
      'The agent follows the customer for a full request in the other language, not for a single foreign word.',
      'Agent, diğer dilde söylenen tam bir istekte müşteriyi izler; tek bir yabancı kelimede izlemez.'
    ],
    gap: [
      'This is a prompt rule. Code-written lines (read-backs, done lines) stay in the language the call started in.',
      'Bu bir prompt kuralı. Kodun yazdığı cümleler (read-back, "yapıldı" cümlesi) çağrının başladığı dilde kalır.'
    ],
    where: 'agent/speaking.ts · agent/build.ts',
    status: 'partly'
  },
  {
    title: ['Barge-in during a read-back', 'Read-back sırasında söze girme'],
    said: ['(the customer talks over the read-back)', '(müşteri read-back’in üstüne konuşur)'],
    how: [
      'The voice provider stops speaking when the customer cuts in. A yes only counts once the read-back has had time to be spoken.',
      'Müşteri söze girince ses sağlayıcısı konuşmayı keser. "Evet", ancak read-back söylenecek kadar süre geçtiyse sayılır.'
    ],
    gap: [
      'We do not yet record how much of a sentence the customer actually heard. The server transcript keeps the full line.',
      'Müşterinin bir cümlenin ne kadarını duyduğunu henüz kaydetmiyoruz. Sunucu transkripti cümlenin tamamını tutar.'
    ],
    where: 'voice/tuning.ts · runtime/orchestrator.ts',
    status: 'partly'
  },
  {
    title: ['A very long call', 'Çok uzun bir çağrı'],
    said: ['(twenty minutes, six topics)', '(yirmi dakika, altı konu)'],
    how: [
      'What must not be lost (pending change, phase, the customer’s words) already lives on the server, outside the model.',
      'Kaybolmaması gereken şeyler (bekleyen değişiklik, phase, müşterinin sözleri) zaten modelin dışında, sunucuda durur.'
    ],
    gap: [
      'Compressing older turns into a short summary for the voice model is not built.',
      'Eski turları ses modeli için kısa bir özete sıkıştırmak yapılmadı.'
    ],
    where: '',
    status: 'design'
  }
];

function CaseGallery({ t }: { t: (en: string, tr: string) => string }) {
  const [f, setF] = useState<Status | 'all'>('all');
  const count = (s: Status) => CASES.filter((c) => c.status === s).length;
  const shown = CASES.filter((c) => f === 'all' || c.status === f);
  return (
    <div className='space-y-4'>
      <div className='flex flex-wrap gap-2'>
        {(['all', 'built', 'partly', 'design'] as const).map((k) => (
          <button
            key={k}
            type='button'
            aria-pressed={f === k}
            onClick={() => setF(k)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              f === k
                ? 'bg-foreground text-background border-foreground'
                : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {k === 'all'
              ? `${t('All', 'Tümü')} · ${CASES.length}`
              : `${t(...STATUS[k].label)} · ${count(k)}`}
          </button>
        ))}
      </div>
      <ul className='grid gap-3 md:grid-cols-2'>
        {shown.map((c) => (
          <li key={c.title[0]} className='bg-card flex flex-col gap-2 rounded-xl border p-4'>
            <div className='flex items-start justify-between gap-3'>
              <h3 className='text-sm leading-snug font-semibold'>{t(...c.title)}</h3>
              <Pill tone={STATUS[c.status].tone}>{t(...STATUS[c.status].label)}</Pill>
            </div>
            <p className='text-muted-foreground text-sm italic'>{t(...c.said)}</p>
            <p className='text-sm leading-relaxed'>{t(...c.how)}</p>
            {c.gap && (
              <p className='text-muted-foreground text-xs leading-relaxed'>
                <span className='text-foreground font-medium'>{t('Not yet', 'Henüz değil')}:</span>{' '}
                {t(...c.gap)}
              </p>
            )}
            {c.where && (
              <code className='text-muted-foreground mt-auto pt-1 text-[11px]'>{c.where}</code>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 4. Screen channels and next                                         */
/* ------------------------------------------------------------------ */

const NEXT: { title: L2; body: L2 }[] = [
  {
    title: ['Record what was heard', 'Duyulanı kaydet'],
    body: [
      'When the customer cuts in, write only the part they heard into the context, so the agent never assumes a sentence landed.',
      'Müşteri söze girdiğinde context’e yalnızca duyduğu kısmı yaz; agent bir cümlenin ulaştığını varsaymasın.'
    ]
  },
  {
    title: ['Summarise long calls', 'Uzun çağrıları özetle'],
    body: [
      'Fold older turns into a short running summary, so the voice model’s context stays small and fast.',
      'Eski turları kısa, güncel bir özete katla; ses modelinin context’i küçük ve hızlı kalsın.'
    ]
  },
  {
    title: ['Ordinals for every list', 'Her liste için sıra sözcükleri'],
    body: [
      'Move "the first one / diğeri" resolution from the card list into the shared list layer, so transfers and disputes get it in code too.',
      '"Birincisi / diğeri" çözümünü kart listesinden ortak liste katmanına taşı; transferler ve itirazlar da kodda çözülsün.'
    ]
  },
  {
    title: ['A queue for two requests', 'İki istek için kuyruk'],
    body: [
      'When one sentence carries two requests, keep the second in code and offer it after the first is settled.',
      'Tek cümlede iki istek geldiğinde ikincisini kodda tut ve birincisi sonuçlanınca öner.'
    ]
  }
];

/* ------------------------------------------------------------------ */

export function ContextView() {
  const lang = useLang();
  const t = (en: string, tr: string) => (lang === 'tr' ? tr : en);
  const { data: live } = useQuery(researchQueries.live());
  const bank = live?.banks.find((b) => b.id === live.activeBankId) ?? live?.banks[0];
  const routing = live?.catalogs.find((c) => c.bankId === bank?.id)?.routing;
  const fa = live?.voice.firstAudio;
  const tm = live?.voice.toolMs;
  const wait = live ? '—' : '…';
  const n = (x: number) => x.toLocaleString(lang === 'tr' ? 'tr-TR' : 'en-US');

  const TOC = [
    { id: 'difference', label: t('The difference', 'Fark') },
    { id: 'state', label: t('State lives in code', 'Durum kodda yaşar') },
    {
      id: 'example',
      label: t('One call, step by step', 'Bir çağrı, adım adım')
    },
    { id: 'hard', label: t('Hard cases', 'Zor vakalar') },
    { id: 'screen', label: t('When there is a screen', 'Ekran olduğunda') },
    { id: 'next', label: t('What we would build next', 'Sırada ne var') }
  ];

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow={t('Voice vs text: context', 'Voice ve text: context')}
        title={t(
          'In voice the customer cannot scroll back, so the conversation state lives in code',
          'Seste müşteri geri dönüp okuyamaz; bu yüzden konuşmanın durumu kodda yaşar'
        )}
        abstract={t(
          'A text agent and a voice agent can run the same tools and the same policy. What differs is the conversation itself: spoken words disappear, the input is a noisy transcript, and the answer has to start in about a second. So we do not ask the voice model to remember the things that matter. The server holds them.',
          'Text agent ile voice agent aynı tool’ları ve aynı policy’yi çalıştırabilir. Fark konuşmanın kendisindedir: söylenen söz kaybolur, girdi gürültülü bir transkripttir ve cevap yaklaşık bir saniyede başlamak zorundadır. Bu yüzden önemli şeyleri ses modelinin hatırlamasını beklemiyoruz. Onları sunucu tutar.'
        )}
        stats={[
          {
            value: routing ? ms(routing.avgQueryMs) : wait,
            label: t(
              'average time to route one utterance to an intent',
              'bir cümleyi intent’e yönlendirme ortalama süresi'
            ),
            hint: routing
              ? t(`${n(routing.n)} held-out utterances`, `${n(routing.n)} ayrılmış cümle`)
              : undefined
          },
          {
            value: bank ? n(bank.context.instructionChars) : wait,
            label: t(
              'characters of instructions the voice model carries',
              'ses modelinin taşıdığı talimat karakteri'
            ),
            hint: bank ? bank.name : undefined
          },
          {
            value: tm ? ms(tm.p50) : wait,
            label: t(
              'median server time for one tool call (validate, policy, execute)',
              'bir tool çağrısı için medyan sunucu süresi (doğrula, policy, çalıştır)'
            ),
            hint: tm
              ? t(
                  `${tm.n} tool calls in voice-to-voice runs`,
                  `voice-to-voice koşularında ${tm.n} tool çağrısı`
                )
              : undefined
          },
          {
            value: bank ? String(bank.context.tools) : wait,
            label: t('tools the voice model can call', 'ses modelinin çağırabildiği tool'),
            hint: bank ? bank.name : undefined
          }
        ]}
        meta={t(
          'Numbers are read from the running system (/api/research/live). A dash means that run has not happened on this server yet.',
          'Sayılar çalışan sistemden okunur (/api/research/live). Çizgi, o koşunun bu sunucuda henüz yapılmadığı anlamına gelir.'
        )}
      />

      <Section
        id='difference'
        n={1}
        kicker={t('What is the most obvious difference?', 'En bariz fark nedir?')}
        title={t('Text stays. Speech disappears.', 'Yazı kalır. Söz kaybolur.')}
        takeaway={t(
          'In text, the screen is the shared memory of the conversation. In voice there is no shared memory, so the agent has to be it.',
          'Yazıda konuşmanın ortak hafızası ekrandır. Seste ortak hafıza yoktur; o hafıza agent’ın kendisi olmak zorundadır.'
        )}
      >
        <Figure
          n={1}
          title={t('The same conversation, twice', 'Aynı konuşma, iki kez')}
          caption={t(
            'On the left the customer can still see the list when they say "the first one". On the right the list was spoken a minute ago and is gone.',
            'Solda müşteri "birincisi" derken listeyi hâlâ görür. Sağda liste bir dakika önce söylendi ve artık yok.'
          )}
        >
          <ScrollBackFigure t={t} />
        </Figure>
        <Figure
          n={2}
          title={t(
            'Five differences and what each one forces',
            'Beş fark ve her birinin zorunlu kıldığı şey'
          )}
          caption={t(
            'Read across: what a text agent can assume, what a voice agent faces, and the design rule that follows.',
            'Soldan sağa okuyun: text agent neyi varsayabilir, voice agent neyle karşılaşır ve bundan çıkan tasarım kuralı.'
          )}
        >
          <div className='divide-y'>
            <div className='text-muted-foreground hidden grid-cols-[150px_1fr_1fr_1fr] gap-4 pb-2 text-[11px] font-medium tracking-widest uppercase md:grid'>
              <span />
              <span style={{ color: VIZ.agent }}>Text</span>
              <span style={{ color: VIZ.human }}>Voice</span>
              <span>{t('So we', 'Bu yüzden')}</span>
            </div>
            {DIFFS.map((d) => (
              <div
                key={d.title[0]}
                className='grid gap-x-4 gap-y-1 py-3 text-sm leading-relaxed md:grid-cols-[150px_1fr_1fr_1fr]'
              >
                <div className='font-semibold'>{t(...d.title)}</div>
                <div className='text-muted-foreground'>{t(...d.text)}</div>
                <div className='text-muted-foreground'>{t(...d.voice)}</div>
                <div>{t(...d.so)}</div>
              </div>
            ))}
          </div>
        </Figure>
        <Prose>
          <p>
            {t(
              'Where we are on the one-second target, measured: ',
              'Bir saniyelik hedefte neredeyiz, ölçülmüş hâliyle: '
            )}
            <strong>
              {fa
                ? t(
                    `median ${ms(fa.p50)} from the end of the caller’s audio to the agent’s first audio, over ${fa.n} agent turns in voice-to-voice runs`,
                    `voice-to-voice koşularındaki ${fa.n} agent turunda, arayanın sesinin bitişinden agent’ın ilk sesine medyan ${ms(fa.p50)}`
                  )
                : t('not measured on this server yet', 'bu sunucuda henüz ölçülmedi')}
            </strong>
            {t(
              '. That includes turns where the agent calls a tool first. The server’s own share is the small part; the rest is the voice model.',
              '. Buna agent’ın önce tool çağırdığı turlar da dahildir. Sunucunun payı küçük kısımdır; kalanı ses modelidir.'
            )}
          </p>
        </Prose>
      </Section>

      <Section
        id='state'
        n={2}
        kicker={t('How do you close the gap?', 'Farkı nasıl kapatıyorsunuz?')}
        title={t('The model talks. The code remembers.', 'Model konuşur. Kod hatırlar.')}
        takeaway={t(
          'Anything that would hurt if it were forgotten or misheard is held by the server, not by the voice model’s memory.',
          'Unutulduğunda ya da yanlış duyulduğunda zarar verecek her şeyi ses modelinin hafızası değil, sunucu tutar.'
        )}
        lede={t(
          'The voice model is good at sounding human and at understanding messy speech. It is not a safe place to keep a pending payment. So the split is simple: the model handles the talking, and five things stay in code.',
          'Ses modeli insan gibi konuşmakta ve dağınık konuşmayı anlamakta iyidir. Bekleyen bir ödemeyi saklamak için güvenli bir yer değildir. Ayrım basit: konuşmayı model yürütür, beş şey kodda kalır.'
        )}
      >
        <Figure
          n={3}
          title={t('What the server holds during a call', 'Çağrı boyunca sunucunun tuttukları')}
          caption={t(
            'Each row is a piece of conversation state that never depends on the model remembering it.',
            'Her satır, modelin hatırlamasına bağlı olmayan bir konuşma durumu parçasıdır.'
          )}
          source={<code>src/platform/agent · runtime · actions · catalog</code>}
        >
          <ol className='divide-y'>
            {HOLDS.map((h, i) => (
              <li
                key={h.what[0]}
                className='grid gap-x-4 gap-y-1 py-3 md:grid-cols-[28px_220px_1fr]'
              >
                <span className='text-muted-foreground text-sm tabular-nums'>{i + 1}</span>
                <span className='text-sm font-semibold'>{t(...h.what)}</span>
                <span className='text-sm leading-relaxed'>
                  {t(...h.how)}
                  <code className='text-muted-foreground mt-1 block text-[11px]'>{h.where}</code>
                </span>
              </li>
            ))}
          </ol>
        </Figure>
      </Section>

      <Section
        id='example'
        n={3}
        kicker={t('Show me on a real call', 'Gerçek bir çağrıda göster')}
        title={t('Two cards, a detour to debt, and back', 'İki kart, borca sapış ve geri dönüş')}
        takeaway={t(
          'When the customer says "my first application" after changing the subject, the server resolves "first", not the model’s memory.',
          'Müşteri konuyu değiştirdikten sonra "birinci başvurum" dediğinde, "birinci"yi modelin hafızası değil sunucu çözer.'
        )}
        lede={t(
          'This call happened on the live system. The first time, the agent lost the thread at step 3; the fix moved the resolution into code. Click through the steps.',
          'Bu çağrı canlı sistemde yaşandı. İlk seferde agent 3. adımda ipin ucunu kaçırdı; düzeltme çözümü koda taşıdı. Adımlara tıklayın.'
        )}
      >
        <Figure
          n={4}
          title={t('The call, one turn at a time', 'Çağrı, tur tur')}
          caption={t(
            'Left: what was said and what the code did. Right: the state the server holds at that moment. Card details are shortened with "…".',
            'Solda: ne söylendi ve kod ne yaptı. Sağda: o anda sunucunun tuttuğu durum. Kart ayrıntıları "…" ile kısaltıldı.'
          )}
          source={
            <>
              <code>actions/card-delivery.ts</code>, <code>actions/format.ts</code>,{' '}
              <code>evals/turn-controller.test.ts</code>
            </>
          }
        >
          <StepFigure t={t} />
        </Figure>
      </Section>

      <Section
        id='hard'
        n={4}
        kicker={t('What about harder cases?', 'Daha zor vakalar?')}
        title={t('Ten hard cases, and where each one stands', 'On zor vaka ve her birinin durumu')}
        takeaway={t(
          'The cases that can move money or block a card are closed in code. The cases about convenience are partly prompt rules today, and we say which.',
          'Para hareket ettirebilecek ya da kart bloke edebilecek vakalar kodda kapalı. Kolaylıkla ilgili olanlar bugün kısmen prompt kuralı; hangileri olduğunu söylüyoruz.'
        )}
        lede={t(
          '"Built" means enforced in code and covered by a test. "Partly built" means the risky half is in code and the rest is a prompt rule. "Design" means not built.',
          '"Yapıldı": kodda zorlanıyor ve testle kapsanıyor. "Kısmen yapıldı": riskli yarısı kodda, kalanı prompt kuralı. "Tasarım": yapılmadı.'
        )}
      >
        <CaseGallery t={t} />
        <Prose>
          <p>
            {t(
              'Status was checked against the files named on each card. Prompt rules work most of the time but are not guarantees, which is why they are not counted as built.',
              'Durumlar, her kartta adı geçen dosyalara bakılarak doğrulandı. Prompt kuralları çoğu zaman çalışır ama garanti değildir; bu yüzden "yapıldı" sayılmadı.'
            )}
          </p>
        </Prose>
      </Section>

      <Section
        id='screen'
        n={5}
        kicker={t('Can a screen help?', 'Ekran yardımcı olur mu?')}
        title={t('When there is a screen, give the memory back', 'Ekran varsa hafızayı geri ver')}
        takeaway={t(
          'On the branch kiosk the list is shown as touch cards while the agent speaks, so the customer can see, hear and tap.',
          'Şube kiosk’unda agent konuşurken liste dokunmatik kartlar olarak gösterilir; müşteri görür, duyar ve dokunur.'
        )}
      >
        <Figure
          n={5}
          title={t('The same agent on two channels', 'Aynı agent, iki kanalda')}
          caption={t(
            'The agent, tools and policy are the same. Only the channel changes how much the customer has to hold in mind.',
            'Agent, tool’lar ve policy aynıdır. Yalnızca kanal, müşterinin aklında ne kadar şey tutması gerektiğini değiştirir.'
          )}
          source={<code>src/features/kiosk/branch-kiosk.tsx · screen-items.ts</code>}
        >
          <div className='grid gap-4 md:grid-cols-2'>
            {(
              [
                [
                  t('Phone call', 'Telefon çağrısı'),
                  [
                    t(
                      'Lists are spoken: a few words per item, then one question.',
                      'Liste söylenir: kalem başına birkaç kelime, sonra tek soru.'
                    ),
                    t(
                      'The customer points with words: "the first one", an amount, the last digits.',
                      'Müşteri sözle gösterir: "birincisi", bir tutar, son haneler.'
                    ),
                    t(
                      'Confirmation is a spoken yes after a spoken read-back.',
                      'Onay, sözlü read-back’ten sonra sözlü bir "evet"tir.'
                    )
                  ]
                ],
                [
                  t('Branch kiosk (/kiosk)', 'Şube kiosk’u (/kiosk)'),
                  [
                    t(
                      'The latest lookup is on the screen; several results become touch cards.',
                      'Son sorgunun sonucu ekrandadır; birden fazla sonuç dokunmatik karta dönüşür.'
                    ),
                    t(
                      'The customer can tap a card or say it. Speech stays short.',
                      'Müşteri karta dokunabilir ya da söyleyebilir. Konuşma kısa kalır.'
                    ),
                    t(
                      'Confirmation is a button on the screen, resolved by the platform itself.',
                      'Onay ekrandaki bir düğmedir; platformun kendisi sonuçlandırır.'
                    )
                  ]
                ]
              ] as const
            ).map(([title, rows]) => (
              <div key={title} className='rounded-lg border p-4'>
                <div className='text-sm font-semibold'>{title}</div>
                <ul className='text-muted-foreground mt-2 space-y-1.5 text-sm leading-relaxed'>
                  {rows.map((r) => (
                    <li key={r} className='flex gap-2'>
                      <span style={{ color: VIZ.live }}>•</span>
                      <span>{r}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Figure>
      </Section>

      <Section
        id='next'
        n={6}
        kicker={t('What is still open?', 'Açık kalan ne?')}
        title={t('What we would build next', 'Sırada ne var')}
        lede={t(
          'None of these are built. They are the "not yet" lines from the hard cases, in the order we would take them.',
          'Bunların hiçbiri yapılmadı. Zor vakalardaki "henüz değil" satırlarıdır; ele alacağımız sırayla.'
        )}
      >
        <ol className='grid gap-3 sm:grid-cols-2'>
          {NEXT.map((x, i) => (
            <li key={x.title[0]} className='bg-card rounded-xl border p-4'>
              <div className='text-muted-foreground text-[11px] tabular-nums'>{i + 1}</div>
              <div className='mt-1 text-sm font-semibold'>{t(...x.title)}</div>
              <p className='text-muted-foreground mt-1.5 text-sm leading-relaxed'>{t(...x.body)}</p>
            </li>
          ))}
        </ol>
      </Section>
    </ResearchShell>
  );
}
