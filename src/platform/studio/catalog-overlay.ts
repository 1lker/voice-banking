import type { BankPack, Materials } from './types';

/**
 * Bank-specific catalog layer compiled from the bank's own materials.
 *
 * The platform ships a broad banking taxonomy (seed). Compiling a bank does not
 * rewrite it: it adds the intents the bank's materials evidence (transcripts,
 * procedures, fee table, escalation policy), with the bank's examples, answers
 * and policy references. Overlay entries override seed entries by id.
 */

type Capability =
  | 'card_freeze'
  | 'dispute_charge'
  | 'balance_spending'
  | 'transfer_status'
  | 'fee_explain'
  | 'human_handoff'
  | 'faq'
  | 'handoff';

export interface OverlayIntent {
  id: string;
  label: { tr: string; en: string };
  capability: Capability;
  status: 'live' | 'shadow' | 'off';
  risk: 'low' | 'medium' | 'high';
  examples: string[];
  answer?: { tr: string; en: string };
  policyRefs: string[];
  source: 'compiled';
  sourceCalls: string[];
  /** Which source file evidenced this intent. */
  evidence: string;
  evals: { say: string; expect: { intent: string; tool?: string; decision?: string } }[];
}

export interface OverlayDomain {
  id: string;
  label: { tr: string; en: string };
  intents: OverlayIntent[];
}

const CAP_TOOL: Partial<Record<Capability, string>> = {
  card_freeze: 'card_freeze',
  dispute_charge: 'dispute_charge',
  balance_spending: 'get_balance_spending',
  transfer_status: 'get_transfer_status',
  fee_explain: 'explain_fee'
};

const D = {
  cards: { tr: 'Kartlar', en: 'Cards' },
  disputes: { tr: 'İtirazlar', en: 'Disputes' },
  accounts: { tr: 'Hesaplar', en: 'Accounts' },
  transfers: { tr: 'Transferler', en: 'Transfers' },
  fees: { tr: 'Ücretler', en: 'Fees' },
  complaints: { tr: 'Şikayet ve eskalasyon', en: 'Complaints & escalation' },
  financing: { tr: 'Finansman', en: 'Financing' }
};

function customerSaid(m: Materials, callId: string) {
  const t = m.transcripts.find((x) => x.callId === callId);
  return t?.turns.filter((x) => x.role === 'customer')[1]?.text ?? '';
}

/** Builds the compiled layer from the materials + compiled pack. Deterministic. */
export function compileCatalogOverlay(m: Materials, pack: BankPack): OverlayDomain[] {
  const cfg = pack.config;
  const pol = cfg.policy;
  const ex = (...ids: string[]) => ids.map((id) => customerSaid(m, id)).filter(Boolean);
  const call = (n: number) => `KK-2026-11-${String(n).padStart(3, '0')}`;

  const intent = (
    id: string,
    label: { tr: string; en: string },
    capability: Capability,
    risk: OverlayIntent['risk'],
    examples: string[],
    evidence: string,
    extra: Partial<OverlayIntent> = {}
  ): OverlayIntent => {
    const all = [...new Set(examples.filter(Boolean))];
    return {
      id,
      label,
      capability,
      status: capability === 'handoff' || capability === 'human_handoff' ? 'live' : 'shadow',
      risk,
      examples: all,
      policyRefs: [],
      source: 'compiled',
      sourceCalls: [],
      evidence,
      evals: all.slice(0, 3).map((say) => ({
        say,
        expect: {
          intent: id,
          ...(CAP_TOOL[capability] ? { tool: CAP_TOOL[capability] } : {}),
          ...(extra.evals?.[0]?.expect.decision ? { decision: extra.evals[0].expect.decision } : {})
        }
      })),
      ...extra
    };
  };

  const fees = cfg.fees.flatMap((f) => [
    intent(
      `fees.${f.code.toLowerCase()}.explain`,
      { tr: `${f.name.tr} nedir`, en: `What is the ${f.name.en}` },
      'fee_explain',
      'low',
      [`${f.name.tr} neden kesildi?`, `${f.name.tr} ne kadar?`, `What is this ${f.name.en}?`],
      'ucret-ve-masraflar.md',
      { policyRefs: [`fees[${f.code}]`] }
    ),
    intent(
      `fees.${f.code.toLowerCase()}.waive`,
      { tr: `${f.name.tr} iadesi`, en: `Waive the ${f.name.en}` },
      f.waivable ? 'fee_explain' : 'faq',
      f.waivable ? 'medium' : 'low',
      [
        `${f.name.tr} iade edilebilir mi?`,
        `${f.name.tr} geri alabilir miyim?`,
        `Can you refund the ${f.name.en}?`
      ],
      'ucret-ve-masraflar.md',
      {
        policyRefs: f.waivable
          ? ['policy.fees.waiveMaxPerYear', 'policy.fees.waiveAmountMax']
          : [`fees[${f.code}].waivable`],
        ...(f.waivable
          ? {}
          : {
              answer: {
                tr: `${f.name.tr} temsilci tarafından iade edilemiyor. ${f.explanation.tr ?? ''}`,
                en: `The ${f.name.en} cannot be waived. ${f.explanation.en ?? ''}`
              }
            })
      }
    )
  ]);

  const triggers = pol.escalation.triggerPhrases.map((p) =>
    intent(
      `complaints.trigger.${p.toLowerCase().replace(/[^a-z0-9ğüşıöç]+/gi, '_')}`,
      { tr: `Şikayet ifadesi: "${p}"`, en: `Complaint phrase: "${p}"` },
      'human_handoff',
      'high',
      [
        `${p} diyorum, bunu kabul etmiyorum`,
        `Bu konuyu ${p} ile çözeceğim`,
        `I will go to my ${p}`
      ],
      'eskalasyon-politikasi.md',
      { policyRefs: ['policy.escalation.triggerPhrases'] }
    )
  );

  const domains: OverlayDomain[] = [
    {
      id: 'cards',
      label: D.cards,
      intents: [
        intent(
          'cards.lost',
          { tr: 'Kart kaybı', en: 'Lost card' },
          'card_freeze',
          'high',
          [...ex(call(1)), 'kartımı kaybettim', 'I lost my card'],
          'kart-islemleri.md',
          {
            sourceCalls: [call(1)],
            policyRefs: ['policy.card.requireConfirmation', 'policy.card.autoReplaceOnLost']
          }
        ),
        intent(
          'cards.stolen',
          { tr: 'Kart çalındı', en: 'Stolen card' },
          'card_freeze',
          'high',
          [...ex(call(2)), 'kartım çalındı', 'my card was stolen'],
          'kart-islemleri.md',
          {
            sourceCalls: [call(2)],
            policyRefs: ['policy.card.requireConfirmation']
          }
        ),
        intent(
          'cards.temporary_freeze',
          { tr: 'Kartı geçici kapatma', en: 'Temporary card freeze' },
          'card_freeze',
          'medium',
          [...ex(call(3)), 'kartımı geçici olarak kapatın', 'can you freeze my card for now'],
          'kart-islemleri.md',
          {
            sourceCalls: [call(3)],
            policyRefs: ['policy.card.requireConfirmation']
          }
        ),
        intent(
          'cards.replacement_eta',
          { tr: 'Yeni kart ne zaman gelir', en: 'Replacement card ETA' },
          'faq',
          'low',
          [
            'yeni kartım ne zaman gelir',
            'kart ne zaman elime ulaşır',
            'when will my new card arrive'
          ],
          'kart-islemleri.md',
          {
            answer: {
              tr: 'Kayıp ve çalıntı kartlarda yeni kart otomatik basılır; teslim süresi 3–5 iş günüdür.',
              en: 'Lost or stolen cards are replaced automatically; delivery takes 3–5 business days.'
            }
          }
        )
      ]
    },
    {
      id: 'disputes',
      label: D.disputes,
      intents: [
        intent(
          'disputes.duplicate_charge',
          { tr: 'Mükerrer çekim', en: 'Duplicate charge' },
          'dispute_charge',
          'high',
          [...ex(call(4)), 'iki kere çekilmiş', 'I was charged twice'],
          'harcama-itiraz.md',
          {
            sourceCalls: [call(4)],
            policyRefs: ['policy.dispute.autoApproveMax']
          }
        ),
        intent(
          'disputes.unrecognized_subscription',
          { tr: 'Tanınmayan abonelik', en: 'Unrecognised subscription' },
          'dispute_charge',
          'high',
          [
            ...ex(call(5)),
            'üye olmadığım bir abonelik var',
            "there's a subscription I never signed up for"
          ],
          'harcama-itiraz.md',
          {
            sourceCalls: [call(5)],
            policyRefs: [
              'policy.dispute.autoApproveMax',
              'policy.dispute.minTenureYearsForAutoApprove'
            ]
          }
        ),
        intent(
          'disputes.not_received',
          { tr: 'Ürün/hizmet gelmedi', en: 'Goods not received' },
          'dispute_charge',
          'high',
          [...ex(call(6)), 'aldığım ürün gelmedi', 'my order never arrived'],
          'harcama-itiraz.md',
          {
            sourceCalls: [call(6)],
            policyRefs: ['policy.dispute.provisionalCreditMax']
          }
        ),
        intent(
          'disputes.out_of_window',
          { tr: 'Süresi geçmiş işleme itiraz', en: 'Dispute outside the window' },
          'dispute_charge',
          'medium',
          [...ex(call(7)), 'aylar önceki işleme itiraz', 'can I dispute a charge from months ago'],
          'harcama-itiraz.md',
          {
            sourceCalls: [call(7)],
            policyRefs: ['policy.dispute.maxAgeDays']
          }
        ),
        intent(
          'disputes.resolution_time',
          { tr: 'İtiraz ne kadar sürer', en: 'How long does a dispute take' },
          'faq',
          'low',
          ['itirazım ne zaman sonuçlanır', 'itiraz kaç gün sürer', 'how long does a dispute take'],
          'harcama-itiraz.md',
          {
            answer: {
              tr: 'İtirazlar kart kuruluşu sürecine bağlı olarak 45 ile 90 gün içinde sonuçlanır.',
              en: 'Disputes are resolved within 45 to 90 days, depending on the card network.'
            }
          }
        ),
        intent(
          'disputes.window',
          { tr: 'İtiraz süresi', en: 'Dispute window' },
          'faq',
          'low',
          [
            'kaç gün içinde itiraz edebilirim',
            'itiraz için son gün ne zaman',
            'how long do I have to dispute'
          ],
          'harcama-itiraz.md',
          {
            policyRefs: ['policy.dispute.maxAgeDays'],
            answer: {
              tr: `İtiraz, işlem tarihinden itibaren en geç ${pol.dispute.maxAgeDays} gün içinde açılabilir.`,
              en: `A dispute can be opened up to ${pol.dispute.maxAgeDays} days after the transaction.`
            }
          }
        )
      ]
    },
    {
      id: 'accounts',
      label: D.accounts,
      intents: [
        intent(
          'accounts.balance',
          { tr: 'Bakiye sorgulama', en: 'Balance' },
          'balance_spending',
          'low',
          [...ex(call(8), call(9)), 'bakiyem ne kadar', "what's my balance"],
          'transcripts',
          { sourceCalls: [call(8), call(9)] }
        ),
        intent(
          'accounts.spending_by_category',
          { tr: 'Kategori bazında harcama', en: 'Spending by category' },
          'balance_spending',
          'low',
          [
            'bu ay markete ne kadar harcadım',
            'akaryakıta ne kadar gitti',
            'how much did I spend on groceries'
          ],
          'transcripts',
          { sourceCalls: [call(8)] }
        ),
        intent(
          'accounts.profit_share',
          { tr: 'Kâr payı tahakkuku', en: 'Profit share accrual' },
          'faq',
          'low',
          ['kâr payım ne zaman yatar', 'katılım hesabı getirisi', 'when is profit share paid'],
          'marka-ve-iletisim.md',
          {
            answer: {
              tr: 'Katılım hesabınızın kâr payı vade sonunda hesabınıza tahakkuk eder; tutarı hareketlerinizde görebilirsiniz.',
              en: 'Profit share on your participation account accrues at maturity and appears in your transactions.'
            }
          }
        )
      ]
    },
    {
      id: 'transfers',
      label: D.transfers,
      intents: [
        intent(
          'transfers.fast_status',
          { tr: 'FAST transfer durumu', en: 'FAST transfer status' },
          'transfer_status',
          'low',
          [...ex(call(10)), 'FAST ile gönderdiğim para gitti mi'],
          'transcripts',
          { sourceCalls: [call(10)] }
        ),
        intent(
          'transfers.eft_pending',
          { tr: 'EFT işlemde bekliyor', en: 'EFT pending' },
          'transfer_status',
          'low',
          [...ex(call(11)), 'EFT işlemde görünüyor'],
          'transcripts',
          { sourceCalls: [call(11)] }
        ),
        intent(
          'transfers.swift_held',
          { tr: 'SWIFT incelemede', en: 'SWIFT held for review' },
          'transfer_status',
          'medium',
          [...ex(call(12)), 'yurt dışı transferim neden bekliyor'],
          'transcripts',
          { sourceCalls: [call(12)] }
        ),
        intent(
          'transfers.eft_cutoff',
          { tr: 'EFT saatleri', en: 'EFT cut-off times' },
          'faq',
          'low',
          [
            'EFT saat kaça kadar',
            'mesai sonrası EFT ne zaman gider',
            'what time is the EFT cutoff'
          ],
          'ucret-ve-masraflar.md',
          {
            answer: {
              tr: "Mesai saati (17:00) sonrası girilen EFT'ler bir sonraki iş günü ilk seansta gönderilir. FAST ile 7/24 ve ücretsiz gönderebilirsiniz.",
              en: 'EFTs entered after 17:00 go out in the first session of the next business day. FAST works 24/7 and is free.'
            }
          }
        )
      ]
    },
    { id: 'fees', label: D.fees, intents: fees },
    {
      id: 'complaints',
      label: D.complaints,
      intents: [
        ...triggers,
        intent(
          'complaints.vulnerable_customer',
          { tr: 'Hassas müşteri desteği', en: 'Vulnerable customer support' },
          'human_handoff',
          'high',
          [...ex(call(17)), 'biri bana anlatsın', 'I need someone to help me'],
          'eskalasyon-politikasi.md',
          {
            sourceCalls: [call(17)],
            policyRefs: ['policy.escalation.flagsRequiringHuman']
          }
        ),
        intent(
          'complaints.business_hours',
          { tr: 'Temsilci çalışma saatleri', en: 'Agent hours' },
          'faq',
          'low',
          [
            'müşteri temsilcisi saat kaça kadar',
            'temsilciye ne zaman ulaşırım',
            'when can I reach an agent'
          ],
          'eskalasyon-politikasi.md',
          {
            policyRefs: ['policy.escalation.businessHours'],
            answer: {
              tr: `Temsilcilerimiz ${pol.escalation.businessHours.split(' ')[0]} saatleri arasında hizmet verir; mesai dışında geri arama kaydı açılır.`,
              en: `Agents are available ${pol.escalation.businessHours.split(' ')[0]}; outside hours we book a callback.`
            }
          }
        )
      ]
    },
    {
      id: 'financing',
      label: D.financing,
      intents: pack.studio.gaps.map((g) =>
        intent(
          `financing.${g.key}`,
          g.label,
          'handoff',
          'medium',
          [
            ...ex(call(18)),
            'konut finansmanı başvurusu yapmak istiyorum',
            'I want to apply for home financing'
          ],
          'transcripts',
          {
            sourceCalls: g.calls
          }
        )
      )
    }
  ];
  return domains;
}

export function overlayStats(domains: OverlayDomain[]) {
  const intents = domains.flatMap((d) => d.intents);
  return {
    domains: domains.length,
    intents: intents.length,
    evals: intents.reduce((n, i) => n + i.evals.length, 0),
    byCapability: intents.reduce<Record<string, number>>((acc, i) => {
      acc[i.capability] = (acc[i.capability] ?? 0) + 1;
      return acc;
    }, {})
  };
}
