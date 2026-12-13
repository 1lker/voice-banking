'use client';
import { shadowWords } from './shadow-words';

import type { LiveFacts } from '../api/types';
import { Legend, VIZ } from './editorial';
import { useLang } from '../lang';

/**
 * Who does what at each stage of onboarding a bank. Banks bring the scenarios
 * and their own test team; some data can't leave the bank, so the same
 * container runs inside it. Counts come from the Studio's current materials.
 */
export function BankCollaboration({ live }: { live: LiveFacts }) {
  const s = live.shadow;
  const lang = useLang();
  const t = (en: string, tr: string) => (lang === 'tr' ? tr : en);
  const stages = [
    {
      title: t('Bring materials', 'Materyal getir'),
      bank: t(
        'Test scenarios, procedures, call reasons, core API or sandbox; transcripts stay inside',
        'Test senaryoları, prosedürler, arama nedenleri, core API ya da sandbox; transkriptler içeride kalır'
      ),
      us: s
        ? t(
            `Read ${s.materials.files} files and list what is missing`,
            `${s.materials.files} dosyayı oku, eksikleri listele`
          )
        : t('Read the materials and list what is missing', 'Materyalleri oku, eksikleri listele')
    },
    {
      title: t('Compile', 'Derle'),
      bank: t(
        'Experts check each rule against the document it cites',
        'Uzmanlar her kuralı dayandığı dokümanla karşılaştırır'
      ),
      us: s
        ? t(
            `Turn them into a bank pack: ${s.intents.length} intents, every limit cited`,
            `Bank pack’e dönüştür: ${s.intents.length} intent, her limit kaynaklı`
          )
        : t(
            'Turn them into a bank pack with every limit cited',
            'Her limiti kaynaklı bir bank pack’e dönüştür'
          )
    },
    {
      title: t('Test', 'Test'),
      bank: t('Add their own test scenarios', 'Kendi test senaryolarını ekler'),
      us: t(
        `Run the platform suite: ${live.suite.scenarios} scenarios on every bank`,
        `Platform suite’ini çalıştır: her bankada ${live.suite.scenarios} senaryo`
      )
    },
    {
      title: 'Shadow',
      bank: t(
        'Test team reviews every disagreement; shadow on live calls runs inside the bank',
        'Test ekibi her uyuşmazlığı inceler; canlı çağrılarda shadow bankanın içinde çalışır'
      ),
      us: s
        ? t(
            `Replay ${s.calls} ${shadowWords(s).unit} and compare decisions`,
            `${s.calls} ${shadowWords(s, 'tr').unit} yeniden oynat, kararları karşılaştır`
          )
        : t(
            'Replay the bank’s scenarios and compare decisions',
            'Bankanın senaryolarını yeniden oynat, kararları karşılaştır'
          )
    },
    {
      title: t('Go live', 'Canlıya al'),
      bank: t(
        'Their test team signs off, one call reason at a time',
        'Test ekibi her seferinde bir arama nedeni için onay verir'
      ),
      us: t(
        'Switch the intent live, watch every call, roll back instantly',
        'Intent’i canlıya al, her çağrıyı izle, anında geri al'
      )
    }
  ];
  const lane = 'grid grid-cols-[88px_repeat(5,minmax(0,1fr))] gap-2';
  return (
    <div className='space-y-5'>
      <div className='overflow-x-auto'>
        <div className='min-w-[720px] space-y-2'>
          <div className={lane}>
            <div />
            {stages.map((st, i) => (
              <div key={st.title} className='text-xs font-semibold'>
                <span className='text-muted-foreground mr-1 tabular-nums'>{i + 1}</span>
                {st.title}
              </div>
            ))}
          </div>
          {(['bank', 'us'] as const).map((who) => (
            <div key={who} className={lane}>
              <div className='flex items-center gap-1.5 text-xs font-semibold'>
                <span
                  className='size-2 rounded-full'
                  style={{ background: who === 'bank' ? VIZ.human : VIZ.agent }}
                />
                {who === 'bank' ? t('The bank', 'Banka') : t('Our team', 'Ekibimiz')}
              </div>
              {stages.map((st) => (
                <div
                  key={st.title}
                  className='rounded-lg border p-2.5 text-[11.5px] leading-snug'
                  style={{
                    borderColor: `color-mix(in oklab, ${who === 'bank' ? VIZ.human : VIZ.agent} 45%, transparent)`
                  }}
                >
                  {st[who]}
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
      <Legend
        items={[
          {
            color: VIZ.human,
            label: t(
              'The bank: brings scenarios, reviews, signs off',
              'Banka: senaryoları getirir, inceler, onaylar'
            )
          },
          {
            color: VIZ.agent,
            label: t('Our team: compiles, tests, operates', 'Ekibimiz: derler, test eder, işletir')
          }
        ]}
      />
      <div className='rounded-lg border p-4'>
        <div className='text-sm font-semibold'>
          {t('When data can’t leave the bank', 'Veri bankadan çıkamadığında')}
        </div>
        <p className='text-muted-foreground mt-1 text-xs leading-relaxed'>
          {t(
            'Some useful data stays internal, for privacy law (KVKK) or for internal policy. We don’t need it to leave:',
            'Bazı faydalı veriler KVKK ya da iç politika nedeniyle içeride kalır. Dışarı çıkmasına gerek yok:'
          )}
        </p>
        <ul className='text-muted-foreground mt-2 grid gap-2 text-xs sm:grid-cols-3'>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>
              {t('Run the compiler inside the bank.', 'Compiler’ı bankanın içinde çalıştır.')}
            </span>{' '}
            {t(
              'It ships in the same container as the agent, so transcripts never leave their servers.',
              'Agent ile aynı container’da gelir; transkriptler bankanın sunucularından hiç çıkmaz.'
            )}
          </li>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>
              {t('Mask what is shared.', 'Paylaşılanı maskele.')}
            </span>{' '}
            {t(
              'The same masking the agent uses for card numbers, IBANs and ID numbers can clean transcripts before anyone outside reads them.',
              'Agent’ın kart numarası, IBAN ve kimlik numarası için kullandığı maskeleme, transkriptleri dışarıdan biri okumadan önce temizleyebilir.'
            )}
          </li>
          <li className='rounded-md border p-2.5'>
            <span className='text-foreground font-medium'>
              {t('Show the gaps.', 'Eksikleri göster.')}
            </span>{' '}
            {s && s.gaps
              ? t(
                  `${s.gaps} call reason${s.gaps > 1 ? 's' : ''} the materials did not cover ${s.gaps > 1 ? 'go' : 'goes'} to a human until the bank fills the gap.`,
                  `Materyallerin kapsamadığı ${s.gaps} arama nedeni, banka eksiği tamamlayana kadar insana gider.`
                )
              : t(
                  'Anything the materials do not cover goes to a human until the bank fills the gap.',
                  'Materyallerin kapsamadığı her şey, banka eksiği tamamlayana kadar insana gider.'
                )}
          </li>
        </ul>
      </div>
    </div>
  );
}
