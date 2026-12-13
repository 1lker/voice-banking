import type { AdapterMapping } from '../../adapters/mapped-core/mapping';
import type { IntentPart, PolicyPart } from '../parts';

/**
 * Reviewed compile output for the Yapı Kredi bundle: the bank's public documents
 * (fee tariff, lost/stolen card, dispute, customer service, FAQ) plus its test
 * environment. Values the bank does not publish are working assumptions and are
 * cited to the "ask the bank" list (source ASK_BANK) for the bank to confirm.
 */

export const policyPart: PolicyPart = {
  bank: {
    name: 'Yapı Kredi',
    country: 'TR',
    currency: 'TRY',
    languages: ['tr', 'en'],
    defaultLanguage: 'tr',
    theme: { primary: '#1D2F5C', accent: '#2F5FA8' }
  },
  persona: {
    name: 'Yapı Kredi Asistan',
    greeting: {
      tr: "Yapı Kredi'ye hoş geldiniz, ben Yapı Kredi sesli asistanı. Size nasıl yardımcı olabilirim?",
      en: 'Welcome to Yapı Kredi, this is the Yapı Kredi voice assistant. How can I help you today?'
    },
    style: {
      tr: 'Sade, net ve güven veren bir dille konuş; her zaman "siz" diye hitap et. Kısa cümleler kur, bir cümlede tek bilgi ver. Tutarları tam, kart ve referans numaralarını rakam rakam oku. Kayıp veya çalıntı kartta önce kartı güvene al, sonra ayrıntıya geç. Ücretleri tarifedeki tutarla söyle, söz verme, süre ver.',
      en: 'Plain, clear and reassuring. Short sentences, one fact per sentence. Read amounts in full and card and reference numbers digit by digit. For a lost or stolen card, secure the card first. Quote fees from the tariff; give timeframes, not promises.'
    },
    disclosure: {
      tr: 'Bu görüşme hizmet kalitesi için kayıt altına alınmaktadır. Yapay zekâ destekli asistanımızla görüşüyorsunuz.',
      en: 'This call is recorded for quality purposes. You are speaking with our AI-powered assistant.'
    }
  },
  policy: {
    card: { requireConfirmation: true, autoReplaceOnLost: true },
    dispute: {
      maxAgeDays: 120,
      provisionalCreditMax: 1000,
      autoApproveMax: 1000,
      minTenureYearsForAutoApprove: 1,
      maxOpenDisputesPerCustomer: 2
    },
    fees: { waiveMaxPerYear: 1, waiveAmountMax: 1500 },
    escalation: {
      flagsRequiringHuman: ['fraud_watch', 'vulnerable'],
      triggerPhrases: [
        'avukat',
        'şikayet edeceğim',
        'şikâyet edeceğim',
        'bddk',
        'hakem heyeti',
        'mahkeme',
        'savcılık',
        'lawyer',
        'regulator'
      ],
      queueName: { tr: 'Müşteri İletişim Merkezi', en: 'Customer Contact Center' },
      businessHours: '00:00-23:59 Europe/Istanbul'
    },
    readback: { amounts: true, identifiers: true }
  },
  fees: [
    {
      code: 'KART_AIDAT',
      name: { tr: 'Kredi kartı yıllık üyelik ücreti', en: 'Credit card annual fee' },
      explanation: {
        tr: 'Worldcard, Play ve Taksitçi için yıllık azami 1.107 TL (BSMV dahil); World Gold 1.258 TL, World Platinum 1.420 TL, Adios 1.465 TL, Adios Premium 2.150 TL.',
        en: 'Annual fee up to 1,107 TRY for Worldcard, Play and Taksitçi (incl. BSMV); World Gold 1,258, World Platinum 1,420, Adios 1,465, Adios Premium 2,150 TRY.'
      },
      waivable: true
    },
    {
      code: 'ORTAK_ATM',
      name: { tr: 'Başka kuruluş (ortak) ATM ücreti', en: 'Other-network ATM fee' },
      explanation: {
        tr: 'Başka kuruluş ATM’sinden para çekmede azami %1,15 artı işlem başına 1,04 TL (BSMV dahil).',
        en: 'Cash withdrawal at another network’s ATM: up to 1.15% plus 1.04 TRY per transaction (incl. BSMV).'
      },
      waivable: true
    },
    {
      code: 'EFT_UCRETI',
      name: { tr: 'EFT ücreti', en: 'EFT fee' },
      explanation: {
        tr: 'İnternet ve mobilden 8.300 TL’ye kadar EFT 7,97 TL, 8.300,01–399.000 TL arası 15,96 TL; şubede 39,87 TL’den başlar.',
        en: 'Online and mobile EFT up to 8,300 TRY costs 7.97 TRY, 8,300.01–399,000 TRY costs 15.96 TRY; branch from 39.87 TRY.'
      },
      waivable: false
    },
    {
      code: 'FAST_UCRETI',
      name: { tr: 'FAST gönderim ücreti', en: 'FAST transfer fee' },
      explanation: {
        tr: 'İnternet ve mobilden 8.300 TL’ye kadar FAST 7,97 TL, üzeri 15,96 TL. FAST işlem başına üst sınır 300.000 TL.',
        en: 'Online and mobile FAST up to 8,300 TRY costs 7.97 TRY, above that 15.96 TRY. FAST limit is 300,000 TRY per transaction.'
      },
      waivable: false
    },
    {
      code: 'SWIFT_UCRETI',
      name: { tr: 'SWIFT (yurt dışı) transfer ücreti', en: 'SWIFT (international) transfer fee' },
      explanation: {
        tr: 'İnternet ve mobilden giden yurt dışı transfer asgari 1.238,09 TL, azami oran %0,7.',
        en: 'Outgoing international transfer online or mobile: minimum 1,238.09 TRY, up to 0.7%.'
      },
      waivable: false
    }
  ],
  citations: [
    {
      field: 'policy.card.requireConfirmation',
      value: 'true',
      source: 'kayip-calinti-kart.md',
      quote: 'Kartınız kaybolduysa veya çalındıysa hemen bildirin, kartınız kullanıma kapatılsın.'
    },
    {
      field: 'policy.card.autoReplaceOnLost',
      value: 'true',
      source: 'kayip-calinti-kart.md',
      quote: 'Yeni kartınız en kısa sürede adresinize gönderilecektir.'
    },
    {
      field: 'policy.dispute.maxAgeDays',
      value: '120 (assumption)',
      source: 'harcama-itirazi.md',
      quote:
        'İtirazlar uluslararası kart kuruluşlarının kural ve süreleri çerçevesinde değerlendirilir ve sonuçlandırılır.'
    },
    {
      field: 'policy.dispute.statementWindow',
      value: '10 days after due date (law 5464 art. 11)',
      source: 'harcama-itirazi.md',
      quote:
        'son ödeme tarihinden itibaren on gün içinde, kart çıkaran kuruluşa başvurmak suretiyle itiraz edilebilir.'
    },
    {
      field: 'policy.dispute.responseDays',
      value: '20',
      source: 'harcama-itirazi.md',
      quote:
        'Kuruluş, şikâyet ve itirazlara başvuru tarihinden itibaren yirmi gün içinde gerekçeli yanıt vermek zorundadır.'
    },
    {
      field: 'policy.dispute.autoApproveMax',
      value: '1000 (assumption, ask the bank)',
      source: 'ASK_BANK',
      quote:
        'Otomatik onay / tutar eşiği (ör. X TL altı itirazların doğrudan iadesi) — bankanın iç kuralı, yayımlanmamış.'
    },
    {
      field: 'policy.dispute.minTenureYearsForAutoApprove',
      value: '1 (assumption, ask the bank)',
      source: 'ASK_BANK',
      quote: 'Harcama itirazı iç kuralları: otomatik onay / tutar eşiği'
    },
    {
      field: 'policy.fees.waiveMaxPerYear',
      value: '1 (assumption, ask the bank)',
      source: 'ASK_BANK',
      quote:
        'Kart aidatı iadesi / aidattan muafiyet koşulları (ör. harcama tutarına bağlı aidat iadesi) bu sayfada yok.'
    },
    {
      field: 'policy.fees.waiveAmountMax',
      value: '1500 (assumption, ask the bank)',
      source: 'ASK_BANK',
      quote: 'Ücretler: kart aidatı iadesi/muafiyet koşulları'
    },
    {
      field: 'policy.escalation.flagsRequiringHuman',
      value: 'fraud_watch, vulnerable',
      source: 'musteri-hizmetleri-ve-sikayet.md',
      quote:
        'Kimlik doğrulaması olmadan yalnızca kayıp/çalıntı kart ve şüpheli işlem bildirimi yapılabilir.'
    },
    {
      field: 'policy.escalation.triggerPhrases',
      value: 'BDDK, hakem heyeti, avukat, …',
      source: 'musteri-hizmetleri-ve-sikayet.md',
      quote:
        'Sitede altbilgi bağlantısı: "TBB - Hakem Heyeti" (Türkiye Bankalar Birliği Müşteri Şikâyetleri Hakem Heyeti).'
    },
    {
      field: 'policy.escalation.businessHours',
      value: '7/24',
      source: 'musteri-hizmetleri-ve-sikayet.md',
      quote: "444 0 444 veya 0850 222 0 444'ten 7/24 ulaşın."
    },
    {
      field: 'fees[KART_AIDAT]',
      value: '1.107 TL',
      source: 'ucret-ve-komisyonlar.md',
      quote: 'Worldcard, Play Kart, Taksitçi, Fenerbahçe Worldcard | 1.107'
    },
    {
      field: 'fees[ORTAK_ATM]',
      value: '%1,15 + 1,04 TL',
      source: 'ucret-ve-komisyonlar.md',
      quote: 'Para çekme / yatırma / borç ödeme | azami %1,15 + işlem başına 1,04 TL maktu'
    },
    {
      field: 'fees[EFT_UCRETI].waivable',
      value: 'false',
      source: 'ucret-ve-komisyonlar.md',
      quote: '0 - 8.300 TL | 7,97 | 39,87'
    },
    {
      field: 'fees[SWIFT_UCRETI]',
      value: '1.238,09 TL',
      source: 'ucret-ve-komisyonlar.md',
      quote: 'Giden transfer, İnternet/Mobil | asgari 1.238,09–1.547,62 TL'
    },
    {
      field: 'theme.primary',
      value: '#1D2F5C (unofficial)',
      source: 'brand.md',
      quote: 'Bosphorus navy | #1D2F5C'
    },
    {
      field: 'persona.name',
      value: 'Yapı Kredi Asistan (ask the bank)',
      source: 'brand.md',
      quote: 'Akıllı Asistan — Yapı Kredi Mobil > Akıllı Servisler altında'
    }
  ]
};

export const intentPart: IntentPart = {
  intents: [
    {
      key: 'card_freeze',
      label: { tr: 'Kayıp / çalıntı kart, kart kapatma', en: 'Lost or stolen card, block a card' },
      keywords: [
        'kaybettim',
        'kayboldu',
        'kaybol',
        'çalındı',
        'çantam',
        'bulamıyorum',
        'kapatın',
        'kapatır',
        'kartımı kapat',
        'atm’sinde kaldı',
        "atm'de kaldı",
        'kartım kaldı',
        'dondur',
        'geçici',
        'lost',
        'stolen',
        'left my card',
        'freeze',
        'block it'
      ],
      procedure: 'kayip-calinti-kart.md'
    },
    {
      key: 'dispute_charge',
      label: { tr: 'Harcama itirazı', en: 'Dispute a charge' },
      keywords: [
        'itiraz',
        'tanımıyorum',
        'tanımadığım',
        'ben yapmadım',
        'yapmadım',
        'iki kere',
        'iki kez',
        'mükerrer',
        'gelmedi ürün',
        'teslim',
        'paramı geri',
        'orada değildim',
        'orada bulunmadım',
        'dispute',
        'do not recognise',
        "don't recognise",
        'never arrived',
        'charged twice'
      ],
      procedure: 'harcama-itirazi.md'
    },
    {
      key: 'balance_spending',
      label: { tr: 'Bakiye, limit ve harcamalar', en: 'Balance, limit and spending' },
      keywords: [
        'bakiye',
        'ne kadar harca',
        'harcadım',
        'harcama yapmışım',
        'kullanılabilir limit',
        'limitim',
        'ne kadar var',
        'balance',
        'how much did i spend',
        'spend',
        'spent'
      ]
    },
    {
      key: 'transfer_status',
      label: {
        tr: 'Transfer durumu (EFT, FAST, havale, SWIFT)',
        en: 'Transfer status (EFT, FAST, SWIFT)'
      },
      keywords: [
        'gönderdim',
        'göndermiştim',
        'attım',
        'havale yaptım',
        'eft gönderdim',
        'swift transferi',
        'transferi ne durumda',
        'ne durumda',
        'ulaşmadı',
        'geçmedi',
        'hesabına geçti',
        'gone through',
        'i sent',
        'has the transfer'
      ]
    },
    {
      key: 'fee_explain',
      label: { tr: 'Ücret açıklama / iade', en: 'Explain or waive a fee' },
      keywords: [
        'aidat',
        'ücret',
        'komisyon',
        'masraf',
        'kesilmiş',
        'kesildi',
        'iade eder',
        'iade edebilir',
        'fee',
        'refund the'
      ],
      procedure: 'ucret-ve-komisyonlar.md'
    },
    {
      key: 'human_handoff',
      label: { tr: 'Temsilciye aktarım', en: 'Hand off to a human' },
      keywords: ['temsilci', 'insanla', 'yetkili', 'müdür', 'human', 'representative', 'agent'],
      procedure: 'musteri-hizmetleri-ve-sikayet.md'
    }
  ],
  gaps: [
    {
      key: 'loan_application',
      label: {
        tr: 'Konut / ihtiyaç kredisi başvurusu',
        en: 'Mortgage or personal loan application'
      },
      handling:
        'Not automated: no credit-origination endpoint in the test-environment API. Routed to the loans team via human handoff.'
    },
    {
      key: 'worldpuan_transfer',
      label: { tr: 'Worldpuan transferi', en: 'Worldpuan points transfer' },
      handling:
        'Not automated: the loyalty platform is not in the API spec. Routed to card services via human handoff.'
    }
  ]
};

export const adapterMapping: AdapterMapping = {
  adapter: 'mapped-rest-core',
  description:
    'Compiled from the Yapı Kredi test-environment core API (OpenAPI): Turkish field names, amounts in kuruş, FAST/EFT/HAVALE/SWIFT rails',
  sandbox: 'studio-materials/yapikredi/api/sandbox-export.json',
  snapshotAtField: 'exportedAt',
  amountsInMinorUnits: true,
  entities: {
    customer: {
      collection: 'musteriler',
      endpoint: 'GET /musteriler/{musteriNo}',
      fields: {
        id: 'musteriNo',
        fullName: { join: ['ad', 'soyad'] },
        phone: 'cepTelefonu',
        preferredLanguage: { from: 'dilTercihi', map: { TR: 'tr', EN: 'en' }, default: 'tr' },
        segment: {
          from: 'segmentKodu',
          map: { BIREYSEL: 'retail', OZEL: 'premium', KOBI: 'sme' },
          default: 'retail'
        },
        tenureYears: { from: 'musteriOlmaTarihi', yearsSince: true },
        flags: {
          from: 'riskKodlari',
          map: { DOLANDIRICILIK_IZLEME: 'fraud_watch', HASSAS_MUSTERI: 'vulnerable' }
        }
      }
    },
    account: {
      collection: 'hesaplar',
      endpoint: 'GET /musteriler/{musteriNo}/hesaplar',
      fields: {
        id: 'hesapNo',
        customerId: 'musteriNo',
        label: 'urunAdi',
        type: {
          from: 'urunTipi',
          map: { CARI: 'checking', KATILIM: 'savings', KREDI_KARTI: 'credit' },
          default: 'checking'
        },
        identifier: 'iban',
        balance: { from: 'bakiyeKurus', money: true },
        available: { from: 'kullanilabilirKurus', money: true }
      }
    },
    card: {
      collection: 'kartlar',
      endpoint: 'GET /musteriler/{musteriNo}/kartlar',
      fields: {
        id: 'kartId',
        customerId: 'musteriNo',
        accountId: 'hesapNo',
        last4: { from: 'maskeliNo', last4: true },
        brand: { from: 'marka', map: { TROY: 'troy', MASTERCARD: 'mastercard', VISA: 'visa' } },
        kind: { from: 'tip', map: { BANKA: 'debit', KREDI: 'credit' } },
        status: {
          from: 'durum',
          map: {
            AKTIF: 'active',
            GECICI_KAPALI: 'frozen',
            KAYIP: 'blocked_lost',
            CALINTI: 'blocked_stolen',
            YENILENDI: 'replaced'
          }
        }
      }
    },
    transaction: {
      collection: 'hareketler',
      endpoint: 'GET /hesaplar/{hesapNo}/hareketler',
      fields: {
        id: 'islemNo',
        accountId: 'hesapNo',
        cardId: 'kartId',
        postedAt: { from: 'tarih', date: true },
        merchant: 'aciklama',
        category: { from: 'sektor', default: 'Diğer' },
        amount: { from: 'tutarKurus', money: true },
        status: {
          from: 'durum',
          map: { KESIN: 'posted', PROVIZYON: 'pending', IPTAL: 'reversed' },
          default: 'posted'
        },
        feeCode: 'ucretKodu'
      }
    },
    transfer: {
      collection: 'transferler',
      endpoint: 'GET /musteriler/{musteriNo}/transferler',
      fields: {
        id: 'referansNo',
        accountId: 'hesapNo',
        rail: {
          from: 'kanal',
          map: { FAST: 'FAST', EFT: 'EFT', HAVALE: 'HAVALE', SWIFT: 'SWIFT' }
        },
        direction: { from: 'yon', map: { GIDEN: 'outgoing', GELEN: 'incoming' } },
        counterparty: 'karsiTaraf',
        counterpartyIdentifier: 'karsiIban',
        amount: { from: 'tutarKurus', money: true },
        createdAt: { from: 'olusturma', date: true },
        status: {
          from: 'durum',
          map: {
            TAMAMLANDI: 'completed',
            ISLEMDE: 'processing',
            INCELEMEDE: 'held_for_review',
            IADE: 'returned',
            ILERI_TARIHLI: 'scheduled'
          }
        },
        statusDetail: 'durumAciklama',
        expectedAt: { from: 'tahminiTarih', date: true },
        reference: 'referansNo'
      }
    }
  }
};
