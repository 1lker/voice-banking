'use client';

import { PlainExplainer } from './components/plain-explainer';
import { shadowWords } from './components/shadow-words';
import { useQuery } from '@tanstack/react-query';
import { BankCollaboration } from './components/bank-collaboration';
import {
  Figure,
  Hero,
  Prose,
  ResearchShell,
  Section,
  Skeleton,
  ago,
  ms,
  pct
} from './components/editorial';
import {
  CompilerPipeline,
  EvalPyramid,
  ShadowFigure,
  SuiteMatrix
} from './components/methodology-figures';
import { researchQueries } from './queries';
import { useLang } from './lang';

export function MethodologyView() {
  const { data: live } = useQuery(researchQueries.live());
  const { data: code } = useQuery(researchQueries.codebase());
  const lang = useLang();
  const t = (en: string, tr: string) => (lang === 'tr' ? tr : en);
  const s = live?.shadow;
  const w = s ? shadowWords(s, lang) : null;
  const suitePassed = live?.suite.runs.filter((r) => r.passed).length ?? 0;
  const ready = s?.intents.filter((i) => i.recommendation === 'live').length;
  const TOC = [
    { id: 'bank', label: t('Working with the bank', 'Bankayla birlikte çalışmak') },
    { id: 'compiler', label: t('From documents to a live agent', 'Dokümanlardan canlı agent’a') },
    { id: 'pyramid', label: t('How we test', 'Nasıl test ediyoruz') },
    { id: 'suite', label: t('Every scenario, every bank', 'Her senaryo, her banka') },
    { id: 'shadow', label: 'Shadow' },
    { id: 'gate', label: t('When it goes live', 'Ne zaman canlıya çıkar') },
    { id: 'repro', label: t('Reproducing these numbers', 'Bu sayıları yeniden üretmek') }
  ];

  return (
    <ResearchShell toc={TOC}>
      <Hero
        eyebrow={t('Methodology', 'Metodoloji')}
        title={t(
          'From a bank’s raw materials to a live agent, with evidence at every step',
          'Bankanın ham materyalinden canlı agent’a, her adımda kanıtla'
        )}
        abstract={t(
          'The bank gives us its test scenarios, procedures and whatever else it can share; call transcripts usually stay inside the bank. We turn them into a settings file for the agent, then prove it is safe: automatic tests, a shadow replay of the bank’s scenarios against the outcomes it expects (and, inside the bank, of live calls), and a sign-off by the bank’s test team. Every number below is read from the running system.',
          'Banka bize test senaryolarını, prosedürlerini ve paylaşabildiği her şeyi verir; çağrı transkriptleri genellikle bankanın içinde kalır. Bunları agent için bir ayar dosyasına dönüştürür, sonra güvenli olduğunu kanıtlarız: otomatik testler, bankanın senaryolarının beklenen sonuçlara karşı shadow replay’i (bankanın içinde ise canlı çağrılarla) ve bankanın test ekibinin onayı. Aşağıdaki her sayı çalışan sistemden okunur.'
        )}
        stats={[
          {
            value: s ? `${s.agree}/${s.calls}` : '…',
            label: w
              ? t(`${w.unit} where the agent reached ${w.ref}`, `agent ${w.ref} ulaştı (${w.unit})`)
              : 'shadow replay',
            hint:
              s && w
                ? s.deviations > 0
                  ? t(
                      `${s.deviations === 1 ? 'In the other one' : `In ${s.deviations} others`} ${w.deviation} · ${s.bankName}`,
                      `Kalan ${s.deviations} vakada ${w.deviation} · ${s.bankName}`
                    )
                  : s.bankName
                : undefined
          },
          {
            value: live ? `${suitePassed}/${live.suite.runs.length}` : '…',
            label: t(
              'deterministic scenarios passing across all banks',
              'tüm bankalarda geçen deterministik senaryo'
            ),
            hint: live
              ? t(
                  `ran ${ago(live.suite.ranAt, lang)} in ${ms(live.suite.ms)}`,
                  `${ago(live.suite.ranAt, lang)} çalıştı, ${ms(live.suite.ms)} sürdü`
                )
              : undefined
          },
          {
            value: s ? `${ready}/${s.intents.length}` : '…',
            label: t(
              'compiled intents that clear the promotion gate',
              'canlıya geçiş kapısını geçen derlenmiş intent'
            )
          },
          {
            value: code ? `${code.tests.cases}` : '…',
            label: t('automated test cases in the repo', 'repodaki otomatik test sayısı'),
            hint: code
              ? t(
                  `${code.tests.files} test files, run before each merge; CI itself runs a typecheck`,
                  `${code.tests.files} test dosyası, her merge öncesi çalışır; CI typecheck yapar`
                )
              : undefined
          }
        ]}
        meta={
          <>
            {t('Live facts', 'Canlı veriler')}{' '}
            {live
              ? `${t('computed', 'hesaplandı:')} ${ago(live.generatedAt, lang)}`
              : t('loading', 'yükleniyor')}
            {s
              ? ` · ${t('shadow source', 'shadow kaynağı')}: ${
                  s.source === 'studio'
                    ? t('the pack currently in the Studio', 'şu an Studio’daki pack')
                    : t(
                        'the reviewed compile of the demo materials',
                        'demo materyallerinin gözden geçirilmiş derlemesi'
                      )
                }`
              : ''}
          </>
        }
      />

      <PlainExplainer />

      <Section
        id='bank'
        n={1}
        kicker={t('Who brings what?', 'Kim ne getiriyor?')}
        title={t('Working with the bank', 'Bankayla birlikte çalışmak')}
        takeaway={t(
          'The bank gives us its scenarios and joins every step. Their test team evaluates with us, and nothing reaches customers before they sign off.',
          'Banka senaryolarını verir ve her adıma katılır. Test ekibi bizimle birlikte değerlendirir; onlar onaylamadan hiçbir şey müşteriye ulaşmaz.'
        )}
      >
        <Figure
          n={1}
          title={t('Who does what, step by step', 'Adım adım kim ne yapar')}
          caption={t(
            'Our side’s numbers come from the bank currently in the Studio.',
            'Bizim taraftaki sayılar şu an Studio’daki bankadan gelir.'
          )}
          source='/api/research/live → shadow, suite'
        >
          {live ? <BankCollaboration live={live} /> : <Skeleton h={300} />}
        </Figure>
      </Section>

      <Section
        id='compiler'
        n={2}
        kicker={t('How does a new bank get onboarded?', 'Yeni bir banka nasıl devreye alınır?')}
        title={t('From documents to a live agent', 'Dokümanlardan canlı agent’a')}
        takeaway={t(
          'Six steps: the first three turn the bank’s documents into settings, the last three prove those settings are safe before any customer hears them.',
          'Altı adım: ilk üçü bankanın dokümanlarını ayarlara dönüştürür, son üçü bu ayarların herhangi bir müşteri duymadan önce güvenli olduğunu kanıtlar.'
        )}
        lede={t(
          'Click a step to see what it does.',
          'Ne yaptığını görmek için bir adıma tıklayın.'
        )}
      >
        <Figure
          n={2}
          title={t('Pipeline status', 'Pipeline durumu')}
          caption={t(
            'Click a stage. Metrics come from the Studio state on this server.',
            'Bir aşamaya tıklayın. Metrikler bu sunucudaki Studio durumundan gelir.'
          )}
          source='/api/research/live → shadow, pipeline'
        >
          {live ? <CompilerPipeline live={live} /> : <Skeleton h={160} />}
        </Figure>
      </Section>

      <Section
        id='pyramid'
        n={3}
        kicker={t('How do we know it works?', 'Çalıştığını nereden biliyoruz?')}
        title={t('Four layers of testing', 'Dört katmanlı test')}
        takeaway={t(
          'Cheap automatic checks run on every change; slower tests with real voices run less often. Each layer catches problems the one below cannot.',
          'Ucuz otomatik kontroller her değişiklikte çalışır; gerçek seslerle yapılan yavaş testler daha seyrek. Her katman, altındakinin yakalayamadığı sorunları yakalar.'
        )}
      >
        <Figure
          n={3}
          title={t('Tiers and their latest results', 'Katmanlar ve son sonuçları')}
          caption={t(
            'The bottom tier runs live on page load. Upper tiers show their latest run on this server, or the committed snapshot.',
            'En alt katman sayfa yüklenirken canlı çalışır. Üst katmanlar bu sunucudaki son koşuyu ya da kayıtlı snapshot’ı gösterir.'
          )}
          source='/api/research/live → suite, voice eval store, traffic'
        >
          {live ? (
            <EvalPyramid live={live} snapshots={code?.snapshots ?? []} />
          ) : (
            <Skeleton h={340} />
          )}
        </Figure>
      </Section>

      <Section
        id='suite'
        n={4}
        kicker={t('Does every bank pass the same tests?', 'Her banka aynı testlerden geçiyor mu?')}
        title={t('Every scenario, every bank', 'Her senaryo, her banka')}
        takeaway={t(
          'Yes. The same test scenarios run against every bank, each in a clean copy of the system. Green means it passed.',
          'Evet. Aynı test senaryoları her bankada, sistemin temiz bir kopyasında çalışır. Yeşil, geçti demek.'
        )}
        lede={t(
          'Hover a cell to see what the agent tried and what the rules decided.',
          'Agent’ın ne denediğini ve kuralların ne karar verdiğini görmek için bir hücrenin üzerine gelin.'
        )}
      >
        <Figure
          n={4}
          title={t('Scenario × bank', 'Senaryo × banka')}
          caption={t(
            'Green: pass. Hover a cell for the tool proposals and policy decisions it produced.',
            'Yeşil: geçti. Ürettiği tool önerileri ve policy kararları için bir hücrenin üzerine gelin.'
          )}
          source='/api/research/live → suite.runs'
        >
          {live ? <SuiteMatrix live={live} /> : <Skeleton h={400} />}
        </Figure>
      </Section>

      <Section
        id='shadow'
        n={5}
        kicker={t(
          'Would the agent decide what the bank expects?',
          'Agent bankanın beklediği kararı verir mi?'
        )}
        title={t('Shadow: decide, but don’t act', 'Shadow: karar ver ama işlem yapma')}
        takeaway={t(
          'Before a call reason goes live, the agent re-decides the bank’s own test scenarios without acting, and we compare each decision with the outcome the bank expects. Inside the bank, the same comparison runs in place on live calls taken by staff, so transcripts never leave.',
          'Bir arama nedeni canlıya çıkmadan önce agent, bankanın kendi test senaryolarında işlem yapmadan karar verir ve her kararı bankanın beklediği sonuçla karşılaştırırız. Bankanın içinde aynı karşılaştırma, personelin aldığı canlı çağrılarda yerinde çalışır; transkriptler dışarı çıkmaz.'
        )}
        lede={t(
          'When the bank’s expected outcome conflicts with its own written rule and the agent followed the rule, the case goes back to the bank’s test team and does not count against the agent.',
          'Bankanın beklediği sonuç kendi yazılı kuralıyla çelişiyorsa ve agent kurala uyduysa, vaka bankanın test ekibine geri gider ve agent’ın aleyhine sayılmaz.'
        )}
      >
        <Figure
          n={5}
          title={
            w
              ? t(
                  `Agent vs. ${w.refShort === 'expected' ? 'expected outcome' : 'human'}, ${w.unit}`,
                  `Agent ve ${w.refShort === 'beklenen' ? 'beklenen sonuç' : 'insan'}, ${w.unit}`
                )
              : 'Shadow replay'
          }
          caption={t(
            'Each square is one case. Raw agreement counts every difference; policy agreement excludes cases where the reference broke the bank’s written rule.',
            'Her kare bir vaka. Ham uyum her farkı sayar; policy uyumu, referansın bankanın yazılı kuralını bozduğu vakaları hariç tutar.'
          )}
          source='/api/research/live → shadow'
        >
          {s && live ? <ShadowFigure shadow={s} gate={live.gate} /> : <Skeleton h={360} />}
        </Figure>
      </Section>

      <Section
        id='gate'
        n={6}
        kicker={t('Who decides when it goes live?', 'Canlıya çıkmaya kim karar verir?')}
        title={t('When a call reason goes live', 'Bir arama nedeni ne zaman canlıya çıkar')}
      >
        <Prose>
          {live ? (
            lang === 'tr' ? (
              <p>
                Bir intent canlı trafik için yalnızca suite senaryolarının <strong>tamamı</strong>{' '}
                geçtiğinde, en az <strong>{live.gate.minCalls}</strong> shadow vakası olduğunda
                (canlı öncesi test senaryoları, banka içinde canlı çağrılar), intent doğruluğu en az{' '}
                <strong>{pct(live.gate.minIntentAccuracy)}</strong> ve policy uyumu en az{' '}
                <strong>{pct(live.gate.minPolicyAgreement)}</strong> olduğunda önerilir. Aksi halde
                shadow’da kalır: çağrıları insanlar karşılamaya devam eder, agent puanlanmaya devam
                eder. İnsana aktarma her zaman canlıdır. Bankanın test ekibi aynı kanıtları inceler
                ve intent canlıya alınmadan önce onaylar. Canlıya almak Studio’da intent başına bir
                anahtardır ve bir sonraki çağrıda devreye girer.
              </p>
            ) : (
              <p>
                An intent is recommended for live traffic only when <strong>all</strong> of its
                suite scenarios pass, it has at least <strong>{live.gate.minCalls}</strong> shadow
                cases (test scenarios before go-live, live calls inside the bank), intent accuracy
                is at least <strong>{pct(live.gate.minIntentAccuracy)}</strong> and policy agreement
                is at least <strong>{pct(live.gate.minPolicyAgreement)}</strong>. Otherwise it stays
                in shadow, where humans keep handling the calls and the agent keeps being scored.
                Human handoff is always live. The bank’s test team reviews the same evidence and
                signs off before an intent is switched live. Going live is a per-intent switch in
                the Studio and takes effect on the next call.
              </p>
            )
          ) : (
            <Skeleton h={80} />
          )}
        </Prose>
      </Section>

      <Section
        id='repro'
        n={7}
        title={t('Reproducing these numbers', 'Bu sayıları yeniden üretmek')}
      >
        <Prose>
          <p>
            <code>bun run test</code>{' '}
            {t(
              'runs the deterministic suite and the compiler tests.',
              'deterministik suite’i ve compiler testlerini çalıştırır.'
            )}{' '}
            <code>bun run eval:conversation</code>{' '}
            {t(
              'runs the text conversation evals against the real model. The live endpoint',
              'metin konuşma eval’lerini gerçek modele karşı çalıştırır. Canlı endpoint'
            )}{' '}
            <code>/api/research/live</code>{' '}
            {t(
              'recomputes the suite, the shadow replay and the timings when the server starts, and again only when a bank pack or the Studio report changes, so a live call is never slowed down;',
              'suite’i, shadow replay’i ve süreleri sunucu açılırken hesaplar, sonra yalnızca bir bank pack ya da Studio raporu değiştiğinde yeniden hesaplar; böylece canlı bir çağrı hiç yavaşlamaz.'
            )}{' '}
            <code>/api/research/codebase</code>{' '}
            {t('is generated at build', 'build sırasında üretilir')}
            {code?.commit ? (
              <>
                {' '}
                {t('from commit', 'commit:')} <code>{code.commit}</code>
              </>
            ) : null}
            .
          </p>
        </Prose>
      </Section>
    </ResearchShell>
  );
}
