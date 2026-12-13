'use client';

import { useQuery } from '@tanstack/react-query';
import type { FlywheelView } from '@/platform/studio/flywheel-types';
import { humanTotal } from '@/platform/studio/flywheel-types';
import { useT } from '../lang';

/**
 * The whole product in one minute, in plain words, for the top of every
 * Under-the-hood page. Two pictures: how one bank goes live, and why the next
 * bank is faster. The numbers come from the Studio's deployment ledger.
 */

async function fetchFlywheel(): Promise<FlywheelView> {
  const r = await fetch('/api/studio/flywheel');
  if (!r.ok) throw new Error(`flywheel ${r.status}`);
  return r.json();
}

type Tr = (en: string, tr: string) => string;
const pipe = (t: Tr) => [
  {
    t: t('Bank documents', 'Banka dokümanları'),
    d: t(
      'test scenarios, procedures, fee tables, API spec',
      'test senaryoları, prosedürler, ücret tabloları, API şeması'
    )
  },
  {
    t: t('Compiler', 'Compiler'),
    d: t('reads them and writes the settings', 'okur ve ayarları yazar')
  },
  { t: 'Bank pack', d: t('one settings file for this bank', 'bu bankaya ait tek ayar dosyası') },
  {
    t: t('Tests + replay', 'Testler + replay'),
    d: t('every scenario, decided without acting', 'her senaryo, aksiyon almadan karar verilerek')
  },
  { t: t('Live', 'Canlı'), d: t('one call reason at a time', 'her seferinde bir arama nedeni') }
];

const layers = (t: Tr) => [
  {
    t: 'Core',
    who: t('same at every bank', 'her bankada aynı'),
    eg: t(
      'block a card, open a dispute, never act without the customer’s yes',
      'kart bloke etmek, itiraz açmak, müşterinin onayı olmadan asla işlem yapmamak'
    )
  },
  {
    t: 'Market pack',
    who: t(
      'shared by banks in one country (TR or US)',
      'bir ülkedeki bankaların ortak paketi (TR ya da US)'
    ),
    eg: t(
      'EFT / FAST, KVKK, fee types, how things are said',
      'EFT / FAST, KVKK, ücret türleri, nasıl ifade edildiği'
    )
  },
  {
    t: 'Bank pack',
    who: t('only this bank', 'yalnızca bu banka'),
    eg: t('its limits, its fees, its persona', 'kendi limitleri, ücretleri, persona’sı')
  }
];

function Arrow() {
  return (
    <svg
      viewBox='0 0 16 16'
      className='text-muted-foreground/60 hidden size-4 shrink-0 self-center md:block'
      aria-hidden
    >
      <path d='M2 8h11M9 4l4 4-4 4' fill='none' stroke='currentColor' strokeWidth='1.5' />
    </svg>
  );
}

export function PlainExplainer() {
  const { data: fw } = useQuery({
    queryKey: ['studio', 'flywheel', 'explainer'],
    queryFn: fetchFlywheel,
    staleTime: 30_000
  });
  const live = fw?.deployments.filter((d) => d.status === 'live') ?? [];
  const last = live.at(-1);
  const pack = fw?.marketPack;
  const t = useT();
  const PIPE = pipe(t);
  const LAYERS = layers(t);

  return (
    <section className='space-y-6' aria-label='In one minute'>
      <div className='text-muted-foreground text-xs font-medium tracking-[0.2em] uppercase'>
        {t('In one minute', 'Bir dakikada')}
      </div>

      {/* 1. How one bank goes live */}
      <div className='bg-card space-y-3 rounded-xl border p-5'>
        <p className='text-[15px] font-semibold'>
          {t('How a bank goes live', 'Bir banka nasıl canlıya alınır')}
        </p>
        <ol className='flex flex-col gap-2 md:flex-row md:items-stretch'>
          {PIPE.map((s, i) => (
            <li key={s.t} className='flex flex-1 gap-2 md:contents'>
              <div className='bg-background flex-1 rounded-lg border p-3'>
                <div className='text-muted-foreground text-[10px] tabular-nums'>{i + 1}</div>
                <div className='text-sm font-medium'>{s.t}</div>
                <div className='text-muted-foreground mt-0.5 text-xs leading-snug'>{s.d}</div>
              </div>
              {i < PIPE.length - 1 && <Arrow />}
            </li>
          ))}
        </ol>
        <p className='text-sm leading-relaxed'>
          {t('The voice agent runs on the bank pack.', 'Sesli agent bank pack üzerinde çalışır.')}{' '}
          <strong>
            {t('The AI suggests; code decides.', 'Yapay zekâ önerir; kod karar verir.')}
          </strong>{' '}
          {t(
            'Nothing touches money or a card unless the bank’s rules allow it and the customer says yes.',
            'Bankanın kuralları izin vermedikçe ve müşteri evet demedikçe paraya ya da karta hiçbir şey dokunmaz.'
          )}
        </p>
      </div>

      {/* 2. Why the next bank is faster */}
      <div className='bg-card space-y-4 rounded-xl border p-5'>
        <p className='text-[15px] font-semibold'>
          {t(
            'Why every bank makes the next one faster',
            'Neden her banka bir sonrakini hızlandırır'
          )}
        </p>
        <div className='grid gap-4 lg:grid-cols-3'>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              {t('1 · We collect', '1 · Topluyoruz')}
            </div>
            <p className='text-sm font-medium'>{t('Approved decisions', 'Onaylanmış kararlar')}</p>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t(
                'The bank’s test team approves scenarios and rules. Each approval is saved with who approved it, at which bank, and when.',
                'Bankanın test ekibi senaryoları ve kuralları onaylar. Her onay kimin, hangi bankada ve ne zaman onayladığıyla birlikte kaydedilir.'
              )}
            </p>
          </div>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              {t('2 · We sort them into three layers', '2 · Üç katmana ayırıyoruz')}
            </div>
            <div className='space-y-1'>
              {LAYERS.map((l, i) => (
                <div
                  key={l.t}
                  className='rounded-md border px-2.5 py-1.5'
                  style={{ marginLeft: i * 10 }}
                >
                  <div className='text-xs'>
                    <span className='font-medium'>{l.t}</span>
                    <span className='text-muted-foreground'> · {l.who}</span>
                  </div>
                  <div className='text-muted-foreground text-[11px] leading-snug'>{l.eg}</div>
                </div>
              ))}
            </div>
          </div>
          <div className='space-y-1.5'>
            <div className='text-muted-foreground text-[10px] tracking-wide uppercase'>
              {t('3 · The next bank reuses them', '3 · Sonraki banka yeniden kullanır')}
            </div>
            <p className='text-sm font-medium'>
              {t('Matches arrive pre-approved', 'Eşleşenler önceden onaylı gelir')}
            </p>
            <p className='text-muted-foreground text-xs leading-relaxed'>
              {t(
                'The next bank’s documents are compiled and compared with what is already approved. Matches come pre-approved, so its test team only reviews the differences. Each bank adds to the market pack, so the one after needs even fewer.',
                'Sonraki bankanın dokümanları derlenir ve zaten onaylanmış olanlarla karşılaştırılır. Eşleşenler önceden onaylı gelir; test ekibi yalnızca farkları inceler. Her banka market pack’e ekleme yapar, böylece bir sonrakine daha da az iş kalır.'
              )}
            </p>
          </div>
        </div>
        <p className='text-muted-foreground border-t pt-3 text-xs leading-relaxed'>
          {!fw
            ? t('Loading the deployment ledger…', 'Kurulum kayıtları yükleniyor…')
            : last
              ? t(
                  `Measured on this server: ${live.length} ${live.length === 1 ? 'bank has' : 'banks have'} gone live through the Studio. The latest, ${last.bankName}, got ${last.human.scenariosInherited} scenarios pre-approved and needed ${humanTotal(last.human)} human decisions. The ${pack?.market ?? 'market'} pack holds ${pack?.templates.length ?? 0} approved scenarios.`,
                  `Bu sunucuda ölçülen: Studio üzerinden ${live.length} banka canlıya alındı. Sonuncusu ${last.bankName}: ${last.human.scenariosInherited} senaryo önceden onaylı geldi, ${humanTotal(last.human)} insan kararı gerekti. ${pack?.market ?? 'Market'} pack’inde ${pack?.templates.length ?? 0} onaylı senaryo var.`
                )
              : t(
                  'No bank has gone live through the Studio on this server yet, so there is nothing to reuse yet. Deploy one in the Studio and the numbers appear here.',
                  'Bu sunucuda henüz Studio üzerinden canlıya alınan banka yok, yani yeniden kullanılacak bir şey de yok. Studio’dan bir banka deploy edin, sayılar burada görünür.'
                )}
        </p>
      </div>
    </section>
  );
}
