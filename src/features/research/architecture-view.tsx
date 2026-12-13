'use client';

import { PlainExplainer } from './components/plain-explainer';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { LAYERS } from '@/features/platform/layers';
import type { CodebaseFacts, LiveFacts } from './api/types';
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
import { GuardChain } from './components/guard-chain';
import { LatencyBudget } from './components/latency-budget';
import { PolicyFlow } from './components/policy-flow';
import { BankMatrix, CodeComposition } from './components/portability';
import { RouterDiagram, ScalingChart } from './components/scaling';
import { SystemDiagram } from './components/system-diagram';
import { Topology } from './components/topology';
import { VoiceStack } from './components/voice-stack';
import { researchQueries } from './queries';
import { useLang, useT } from './lang';

const tocOf = (t: (en: string, tr: string) => string) => [
  { id: 'system', label: t('How a call flows', 'Bir çağrı nasıl akar') },
  { id: 'policy', label: t('Model proposes, code decides', 'Model önerir, kod karar verir') },
  { id: 'guards', label: t('Optional guards', 'Opsiyonel guard’lar') },
  { id: 'latency', label: t('Speed', 'Hız') },
  { id: 'voice', label: t('Voice model choice', 'Ses modeli seçimi') },
  { id: 'portability', label: t('One platform, many banks', 'Tek platform, çok banka') },
  { id: 'scale', label: t('1000 intents', '1000 intent') },
  { id: 'onprem', label: t('Inside the bank', 'Bankanın içinde') },
  { id: 'limits', label: t('Limitations', 'Sınırlar') }
];

function layerFacts(id: string, live?: LiveFacts, code?: CodebaseFacts): string[] {
  if (!live) return [];
  const b = live.banks;
  switch (id) {
    case 'caller':
      return [
        'Verified upstream by the bank’s IVR (auth is out of scope here).',
        'Phone (DTMF 1/2 confirms) or web (on-screen confirmation card).'
      ];
    case 'channel':
      return [
        'Browser: WebRTC straight to the model, audio never transits our server.',
        'Phone: SIP gateway in the bank, same session contract.'
      ];
    case 'voice':
      return b.map(
        (x) =>
          `${x.name}: ${x.voice.provider} · ${x.voice.model} · voice ${x.voice.voice} · ${x.turn.type} (${x.turn.eagerness}), reasoning ${x.turn.reasoningEffort}`
      );
    case 'agent':
      return b.map(
        (x) =>
          `${x.name}: persona ${x.persona}, ${x.context.tools} tools (${x.context.toolSchemaChars.toLocaleString('en-US')} chars of schema), ${x.context.instructionChars.toLocaleString('en-US')} chars of instructions, generated from the pack`
      );
    case 'policy': {
      const rules = new Set(
        live.suite.runs.flatMap((r) => r.steps.flatMap((s) => s.rules.map((x) => x.id)))
      );
      return [
        `${rules.size} distinct rules fired across the eval suite, ${[...rules].filter((r) => r.startsWith('global.')).length} of them global.`,
        'Decisions: allow · confirm (read-back + yes) · deny · escalate to a human.'
      ];
    }
    case 'actions':
      return live.actions.map((a) => `${a.tool}: ${a.description}`);
    case 'adapter': {
      const per = code?.areas.find((a) => a.id === 'per-bank');
      return [
        ...b.map(
          (x) =>
            `${x.name}: ${x.adapter}${x.source === 'studio' ? ' (generated declarative mapping)' : ''}`
        ),
        ...(per
          ? [`${per.lines} lines of hand-written adapter code across ${per.files} banks.`]
          : [])
      ];
    }
    case 'core':
      return [
        'Simulated here with realistic shapes: Turkish legacy fields in kuruş, US nested JSON in cents with MCCs.'
      ];
    default:
      return [];
  }
}

export function ArchitectureView() {
  const { data: live } = useQuery(researchQueries.live());
  const { data: code } = useQuery(researchQueries.codebase());
  const [sel, setSel] = useState('policy');
  const t = useT();
  const lang = useLang();
  const layer = LAYERS.find((l) => l.id === sel);

  const suitePass = live
    ? live.suite.runs.filter((r) => r.passed).length / live.suite.runs.length
    : null;
  const perBank = code
    ? (() => {
        const shared = code.areas
          .filter((a) => a.kind === 'shared')
          .reduce((s, a) => s + a.lines, 0);
        const pb =
          (code.areas.find((a) => a.id === 'per-bank')?.lines ?? 0) +
          (code.areas.find((a) => a.id === 'config')?.lines ?? 0);
        const n = Math.max(1, code.bankFiles.length);
        return pb / n / (shared + pb);
      })()
    : null;

  return (
    <ResearchShell toc={tocOf(t)}>
      <Hero
        eyebrow={t('System card · Architecture', 'Sistem kartı · Mimari')}
        title={t(
          'A voice agent a bank can actually deploy',
          'Bir bankanın gerçekten devreye alabileceği bir sesli agent'
        )}
        abstract={t(
          'A voice model talks to the caller. Anything that touches money or a card is decided by plain code with the bank’s own rules, never by the AI. Everything that differs between banks lives in a reviewed settings file. Every number on this page is read from the running system, so it stays current.',
          'Arayanla bir ses modeli konuşur. Paraya ya da karta dokunan her şeye yapay zekâ değil, bankanın kendi kurallarını uygulayan sade kod karar verir. Bankadan bankaya değişen her şey gözden geçirilmiş tek bir ayar dosyasında (bank pack) durur. Bu sayfadaki her sayı çalışan sistemden okunur, bu yüzden hep günceldir.'
        )}
        stats={[
          {
            value: live ? live.banks.length : '…',
            label: t('banks running on the same code path', 'aynı kod üzerinde çalışan banka')
          },
          {
            value: suitePass !== null ? pct(suitePass) : '…',
            label: t('deterministic eval scenarios passing', 'geçen deterministik eval senaryosu'),
            hint: live
              ? `${live.suite.runs.length} ${t('runs', 'koşu')}, ${ago(live.suite.ranAt, lang)}`
              : undefined
          },
          {
            value: live ? ms(live.toolPath.read.p95) : '…',
            label: t(
              'p95 server tool path (policy + actions)',
              'sunucu tool yolu p95 (policy + aksiyonlar)'
            ),
            hint: t('in-process, simulated core', 'süreç içi, simüle core')
          },
          {
            value: perBank !== null ? pct(perBank, 1) : '…',
            label: t('of a bank’s code is bank-specific', 'bir bankanın koduna özgü kısım'),
            hint: t('adapter + pack vs shared platform', 'adapter + pack, ortak platforma karşı')
          }
        ]}
        meta={
          <>
            {t('Live facts', 'Canlı veriler')}{' '}
            {live
              ? `${t('computed', 'hesaplandı:')} ${ago(live.generatedAt, lang)}`
              : t('loading', 'yükleniyor')}{' '}
            · {t('code facts from build', 'kod verileri build’den')}{' '}
            {code?.commit ? <code>{code.commit}</code> : ''} {code ? `(${ago(code.builtAt)})` : ''}
          </>
        }
      />

      <PlainExplainer />

      <Section
        id='system'
        n={1}
        kicker={t('How does a call flow?', 'Bir çağrı nasıl akar?')}
        title={t('The path of a call', 'Bir çağrının yolu')}
        takeaway={t(
          'The caller talks to a voice model; every action the model wants goes through our server, where the bank’s rules decide.',
          'Arayan bir ses modeliyle konuşur; modelin istediği her aksiyon bizim sunucumuzdan geçer ve orada bankanın kuralları karar verir.'
        )}
        lede={t(
          'Click any box to see what it does and what changes from one bank to another. Boxes light up while a call is happening.',
          'Bir kutuya tıklayın: ne yaptığını ve bankadan bankaya neyin değiştiğini görün. Çağrı sürerken kutular yanar.'
        )}
      >
        <Figure
          n={1}
          title={t('Request path', 'İstek yolu')}
          caption={t(
            'Audio goes from the caller straight to the voice model. Every tool call the model makes crosses into our server, where policy decides. Line counts are measured from the source tree at build time.',
            'Ses arayandan doğrudan ses modeline gider. Modelin yaptığı her tool çağrısı bizim sunucumuza geçer ve orada policy karar verir. Satır sayıları build sırasında kaynak koddan ölçülür.'
          )}
          source='/api/research/live, /api/research/codebase, live event stream'
        >
          {code || live ? (
            <SystemDiagram live={live} code={code} selected={sel} onSelect={setSel} />
          ) : (
            <Skeleton h={260} />
          )}
          <div className='mt-6 grid gap-6 border-t pt-5 md:grid-cols-[220px_1fr]'>
            <div>
              <div className='text-sm font-semibold capitalize'>{layer?.name ?? sel}</div>
              <div className='text-muted-foreground text-xs'>{layer?.what}</div>
              {layer && (
                <div className='text-muted-foreground mt-2 text-xs'>
                  {t('Per bank', 'Bankaya göre')}: {layer.perBank}
                </div>
              )}
            </div>
            <ul className='text-muted-foreground space-y-1 text-xs'>
              {layerFacts(sel, live, code).map((f) => (
                <li key={f} className='border-b pb-1 last:border-0'>
                  {f}
                </li>
              ))}
            </ul>
          </div>
        </Figure>
      </Section>

      <Section
        id='policy'
        n={2}
        kicker={t(
          'Can the AI move money on its own?',
          'Yapay zekâ kendi başına para hareket ettirebilir mi?'
        )}
        title={t('The model proposes, code decides', 'Model önerir, kod karar verir')}
        takeaway={t(
          'No. The AI can only ask. Plain code checks the request against the bank’s rules and answers allow, confirm, deny or hand to a human.',
          'Hayır. Yapay zekâ yalnızca isteyebilir. Sade kod isteği bankanın kurallarıyla karşılaştırır ve izin ver, onay iste, reddet ya da insana aktar der.'
        )}
        lede={t(
          'Pick a test scenario on the left to see each check it went through and the decision it got.',
          'Soldan bir test senaryosu seçin: geçtiği her kontrolü ve aldığı kararı görün.'
        )}
      >
        <Figure
          n={2}
          title={t(
            'Policy trace, replayed from the eval suite',
            'Eval suite’ten yeniden oynatılan policy izi'
          )}
          caption={t(
            'Each scenario of the deterministic suite runs in a throw-away runtime; the trace below is what the policy engine recorded. The bar is the distribution of outcomes over every proposal the suite made.',
            'Deterministik suite’in her senaryosu kullanılıp atılan bir runtime’da çalışır; aşağıdaki iz policy engine’in kaydettiğidir. Çubuk, suite’in yaptığı tüm önerilerdeki sonuç dağılımıdır.'
          )}
          source='/api/research/live → suite.runs[].steps'
        >
          {live ? <PolicyFlow live={live} /> : <Skeleton h={420} />}
        </Figure>
      </Section>

      <Section
        id='guards'
        n={3}
        kicker={t('What extra safety can a bank switch on?', 'Banka hangi ek güvenliği açabilir?')}
        title={t('Optional guards per layer', 'Katman başına opsiyonel guard’lar')}
        takeaway={t(
          'Each bank can turn on extra checks, like hiding card numbers or blocking prompt tricks. They cost microseconds and can only make a decision stricter.',
          'Her banka kart numarasını gizlemek ya da prompt hilelerini engellemek gibi ek kontroller açabilir. Mikrosaniyeler sürer ve bir kararı yalnızca daha sıkı yapabilir.'
        )}
        lede={t(
          'Switches here change the bank on this server right away.',
          'Buradaki anahtarlar bu sunucudaki bankayı hemen değiştirir.'
        )}
      >
        <Figure
          n={3}
          title={t('Guards per stage, live', 'Aşama başına guard’lar, canlı')}
          caption={t(
            'Switches change the selected bank on this server immediately (the next call uses them). Costs are live p50s once a guard has run, otherwise an in-process benchmark; a guard flashes when it fires on a real call.',
            'Anahtarlar seçili bankayı bu sunucuda hemen değiştirir (bir sonraki çağrı kullanır). Maliyetler, guard çalıştıysa canlı p50, değilse süreç içi benchmark’tır; gerçek bir çağrıda tetiklenen guard yanıp söner.'
          )}
          source='/api/guards, guard.hit events, /api/research/live → guardBench'
        >
          {live ? <GuardChain live={live} /> : <Skeleton h={260} />}
        </Figure>
      </Section>

      <Section
        id='latency'
        n={4}
        kicker={t('How fast does the agent answer?', 'Agent ne kadar hızlı cevap verir?')}
        title={t('Where the time goes in one turn', 'Bir turda zaman nereye gidiyor')}
        takeaway={t(
          'Most of a turn is the voice model and the caller’s own pause. Our own checks take about a millisecond, so safety does not slow the agent down.',
          'Bir turun çoğu ses modeli ve arayanın kendi duraklamasıdır. Bizim kontrollerimiz yaklaşık bir milisaniye sürer; güvenlik agent’ı yavaşlatmaz.'
        )}
        lede={t(
          'Solid bars are measured or come from the bank’s settings. Striped bars are targets we have not measured yet. Hover a bar for its source.',
          'Dolu çubuklar ölçülmüştür ya da bankanın ayarlarından gelir. Çizgili çubuklar henüz ölçmediğimiz hedeflerdir. Kaynağı için çubuğun üzerine gelin.'
        )}
      >
        <Figure
          n={4}
          title={t('Where the milliseconds go', 'Milisaniyeler nereye gidiyor')}
          caption={t(
            'End-of-turn settings come from the bank pack. The server path is timed live; model first-audio uses the voice-to-voice eval median once a run is committed. With preambles on, the caller hears “let me check” while the tool runs, so perceived latency stops at the first audio. Hover a segment for its source.',
            'Tur sonu ayarları bank pack’ten gelir. Sunucu yolu canlı ölçülür; modelin ilk sesi, bir koşu kaydedildiğinde voice-to-voice eval medyanını kullanır. Ön cümleler açıkken arayan tool çalışırken “hemen bakıyorum” duyar, yani hissedilen gecikme ilk seste biter. Kaynak için bir parçanın üzerine gelin.'
          )}
          source='bank pack voice.tuning, /api/research/live → toolPath + traffic, evals/results/voice.json'
        >
          {live ? (
            <LatencyBudget live={live} snapshots={code?.snapshots ?? []} />
          ) : (
            <Skeleton h={220} />
          )}
        </Figure>
      </Section>

      <Section
        id='voice'
        n={5}
        kicker={t('Which voice model, and why?', 'Hangi ses modeli, neden?')}
        title={t('Voice model choice', 'Ses modeli seçimi')}
        takeaway={t(
          'We buy the voice and own the brain: the model can be swapped per bank, while rules, tools and logs stay with us.',
          'Sesi satın alıyoruz, beyin bizde: model bankaya göre değiştirilebilir; kurallar, tool’lar ve kayıtlar bizde kalır.'
        )}
        lede={t(
          'Bars rank the models we compared on a public benchmark. Click one for its details.',
          'Çubuklar karşılaştırdığımız modelleri açık bir benchmark’a göre sıralar. Detay için birine tıklayın.'
        )}
      >
        <Figure
          n={5}
          title={t('Speech models we evaluated', 'Değerlendirdiğimiz konuşma modelleri')}
          caption={t(
            'Public benchmark numbers with their sources, plus our own blind A/B votes on Turkish and English banking lines from the Voice lab. The models currently running come from the loaded bank packs.',
            'Kaynaklarıyla açık benchmark sayıları, artı Voice lab’de Türkçe ve İngilizce bankacılık cümleleri üzerinde kendi kör A/B oylarımız. Şu an çalışan modeller yüklü bank pack’lerden gelir.'
          )}
          source='src/platform/voice/benchmarks.ts, /api/research/live → banks, voiceLab'
        >
          <VoiceStack live={live} />
        </Figure>
      </Section>

      <Section
        id='portability'
        n={6}
        kicker={t('What changes for a new bank?', 'Yeni bir banka için ne değişir?')}
        title={t('One platform, many banks', 'Tek platform, çok banka')}
        takeaway={t(
          'Only settings and, at most, a small adapter to the bank’s systems. The rest of the code is shared by every bank.',
          'Yalnızca ayarlar ve en fazla bankanın sistemlerine küçük bir adapter. Kodun geri kalanı tüm bankalarda ortaktır.'
        )}
      >
        <Figure
          n={6}
          title={t('Every bank, side by side', 'Tüm bankalar yan yana')}
          caption={t(
            'Read from the configs the runtime has loaded right now, including any bank deployed from the Studio in this session.',
            'Runtime’ın şu an yüklü olduğu config’lerden okunur; bu oturumda Studio’dan deploy edilen bankalar dahil.'
          )}
          source='/api/research/live → banks'
        >
          {live ? <BankMatrix live={live} /> : <Skeleton h={380} />}
        </Figure>
        <Figure
          n={7}
          title={t('Who owns which line of code', 'Hangi kod satırı kime ait')}
          caption={t(
            'Non-blank lines in the source tree. Simulated cores and the UI are excluded from the ratio; they are not what a bank deployment ships.',
            'Kaynak koddaki boş olmayan satırlar. Simüle core’lar ve arayüz orana dahil değildir; bir banka kurulumunda gönderilen şey onlar değildir.'
          )}
          source='/api/research/codebase (computed at build)'
        >
          {code ? <CodeComposition code={code} live={live} /> : <Skeleton h={200} />}
        </Figure>
      </Section>

      <Section
        id='scale'
        n={7}
        kicker={t(
          'Does this work for a thousand call reasons?',
          'Bin farklı arama nedeninde de çalışır mı?'
        )}
        title={t('Scaling to 1000 intents', '1000 intent’e ölçeklemek')}
        takeaway={t(
          'Yes. A fast router maps each of ~1000 call reasons onto a handful of actions, so the AI always sees the same few tools.',
          'Evet. Hızlı bir router ~1000 arama nedeninin her birini birkaç aksiyondan birine eşler; yapay zekâ hep aynı az sayıda tool’u görür.'
        )}
        lede={t(
          'Giving the AI one tool per reason would make every call slower and less accurate (orange). Routing keeps it flat (blue).',
          'Her neden için ayrı bir tool vermek her çağrıyı yavaşlatır ve doğruluğu düşürür (turuncu). Router bunu sabit tutar (mavi).'
        )}
      >
        <Figure
          n={8}
          title={t(
            'Context per turn vs. catalog size',
            'Katalog büyüklüğüne göre tur başına context'
          )}
          caption={t(
            'Projection from measured numbers: today’s tool schema and instruction sizes, at ~4 characters per token. Drag K to change how many tools the router hands to the voice model.',
            'Ölçülmüş sayılardan projeksiyon: bugünkü tool şeması ve talimat boyutları, token başına ~4 karakter. Router’ın ses modeline kaç tool verdiğini değiştirmek için K’yı sürükleyin.'
          )}
          source='/api/research/live → banks[].context'
        >
          {live ? <ScalingChart live={live} /> : <Skeleton h={300} />}
        </Figure>
        <Figure
          n={9}
          title={t('The shipped router, on the live catalog', 'Canlı katalogda çalışan router')}
          caption={t(
            'Catalog size, capability mapping and routing accuracy on held-out synthetic phrasings (generated test sentences, not real calls) are computed from the active bank’s catalog on every refresh.',
            'Katalog büyüklüğü, yetenek eşlemesi ve ayrılmış sentetik ifadelerdeki (gerçek çağrılar değil, üretilmiş test cümleleri) routing doğruluğu her yenilemede aktif bankanın kataloğundan hesaplanır.'
          )}
          source='/api/research/live → catalogs'
        >
          {live ? <RouterDiagram live={live} /> : <Skeleton h={120} />}
        </Figure>
      </Section>

      <Section
        id='onprem'
        n={8}
        kicker={t('Where does it run?', 'Nerede çalışır?')}
        title={t('Inside the bank', 'Bankanın içinde')}
        takeaway={t(
          'One container on the bank’s own servers. Customer data and decisions stay inside; only the voice audio goes to the model provider.',
          'Bankanın kendi sunucularında tek bir container. Müşteri verisi ve kararlar içeride kalır; yalnızca ses, model sağlayıcısına gider.'
        )}
      >
        <Figure
          n={10}
          title={t('Deployment inside the bank', 'Banka içinde kurulum')}
          caption={t(
            'Bank pack files and runtime variables are read from the repository at build time.',
            'Bank pack dosyaları ve runtime değişkenleri build sırasında repodan okunur.'
          )}
          source='/api/research/codebase → bankFiles, env'
        >
          {code ? <Topology code={code} live={live} /> : <Skeleton h={360} />}
        </Figure>
      </Section>

      <Section
        id='limits'
        n={9}
        kicker={t('What is not real yet?', 'Henüz gerçek olmayan ne?')}
        title={t('Limitations', 'Sınırlar')}
      >
        <Prose>
          <p>
            <strong>{t('Simulated:', 'Simüle:')}</strong>{' '}
            {t(
              'the bank cores (realistic shapes, sandbox data) and telephony (browser and a simulated phone; SIP is the production path). Calls, recordings and runs are stored in Postgres and Cloud Storage. Authentication is out of scope: the caller is assumed verified by the bank’s IVR.',
              'banka core’ları (gerçekçi yapılar, sandbox verisi) ve telefon hattı (tarayıcı ve simüle telefon; üretimde SIP). Çağrılar, kayıtlar ve koşular Postgres ve Cloud Storage’da tutulur. Kimlik doğrulama kapsam dışı: arayanın bankanın IVR’ı tarafından doğrulandığı varsayılır.'
            )}
          </p>
          <p>
            <strong>{t('Not yet measured:', 'Henüz ölçülmedi:')}</strong>{' '}
            {t(
              'segments drawn hatched in Figure 4 are design budgets. They are replaced automatically when the voice-to-voice evals commit a run, and by live timings once real calls flow through this server.',
              'Şekil 4’te çizgili gösterilen parçalar tasarım bütçeleridir. Voice-to-voice eval’ler bir koşu kaydettiğinde ve bu sunucudan gerçek çağrılar geçtiğinde otomatik olarak ölçülen değerlerle değişir.'
            )}
          </p>
          <p>
            <strong>{t('Projection:', 'Projeksiyon:')}</strong>{' '}
            {t(
              'the all-tools line in Figure 8 is a counterfactual extrapolated from measured schema sizes; the routed design is what runs.',
              'Şekil 8’deki tüm-tool’lar çizgisi, ölçülen şema boyutlarından türetilmiş bir karşı-senaryodur; çalışan tasarım router’lı olandır.'
            )}
          </p>
        </Prose>
      </Section>
    </ResearchShell>
  );
}
