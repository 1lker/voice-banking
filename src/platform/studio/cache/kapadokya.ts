import type { AdapterMapping } from '../../adapters/mapped-core/mapping';
import type { IntentPart, PolicyPart } from '../parts';

/**
 * Reviewed compile output for the Kapadokya materials. Used when no LLM key is
 * configured or a model call fails validation, so the live demo never depends
 * on a network call. Each part has exactly the shape the LLM must return.
 */

export const policyPart: PolicyPart = {
  bank: {
    name: 'Kapadokya Katılım Bankası',
    country: 'TR',
    currency: 'TRY',
    languages: ['tr', 'en'],
    defaultLanguage: 'tr',
    theme: { primary: '#7A2E1F', accent: '#D9A441' }
  },
  persona: {
    name: 'Ece',
    greeting: {
      tr: "Kapadokya Katılım Bankası'na hoş geldiniz, ben Ece. Size nasıl yardımcı olabilirim?",
      en: 'Welcome to Kapadokya Participation Bank, this is Ece. How may I help you today?'
    },
    style: {
      tr: 'Sıcak ve saygılı konuş, her zaman "siz" diye hitap et. Kısa cümleler kur, bir cümlede tek bilgi ver. Tutarları tam ve yavaş, kart ve referans numaralarını rakam rakam oku. Stresli durumlarda önce endişeyi kabul et. "Faiz" deme, "kâr payı" de. Söz verme, süre ver.',
      en: 'Warm and respectful. Short sentences, one fact per sentence. Read amounts in full and slowly, card and reference numbers digit by digit. Acknowledge worry first in stressful situations. Say "profit share", never "interest". Give timeframes, not promises.'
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
      provisionalCreditMax: 2500,
      autoApproveMax: 1500,
      minTenureYearsForAutoApprove: 1,
      maxOpenDisputesPerCustomer: 2
    },
    fees: { waiveMaxPerYear: 1, waiveAmountMax: 750 },
    escalation: {
      flagsRequiringHuman: ['fraud_watch', 'vulnerable'],
      triggerPhrases: [
        'avukat',
        'şikayet edeceğim',
        'bddk',
        'tüketici hakem heyeti',
        'mahkeme',
        'lawyer'
      ],
      queueName: { tr: 'Müşteri Deneyimi Operasyon', en: 'Customer Experience Operations' },
      businessHours: '08:30-19:00 Europe/Istanbul'
    },
    readback: { amounts: true, identifiers: true }
  },
  fees: [
    {
      code: 'KART_AIDAT',
      name: { tr: 'Kart yıllık aidatı', en: 'Annual card fee' },
      explanation: {
        tr: 'Kredi kartı yıllık üyelik ücreti, 650 TL; kart yıldönümünde tahsil edilir.',
        en: 'Annual credit card membership fee, 650 TRY, charged on the card anniversary.'
      },
      waivable: true
    },
    {
      code: 'EFT_UCRETI',
      name: { tr: 'EFT ücreti', en: 'EFT fee' },
      explanation: {
        tr: 'Başka bankaya EFT ücreti, 11,50 TL. FAST ile gönderimler ücretsizdir.',
        en: 'Fee for an EFT to another bank, 11.50 TRY. FAST transfers are free.'
      },
      waivable: false
    },
    {
      code: 'ATM_KOMISYON',
      name: { tr: 'Diğer banka ATM komisyonu', en: 'Other-bank ATM fee' },
      explanation: {
        tr: "Başka banka ATM'sinden nakit çekim komisyonu, 95 TL.",
        en: "Commission for cash withdrawal at another bank's ATM, 95 TRY."
      },
      waivable: true
    },
    {
      code: 'HESAP_ISLETIM',
      name: { tr: 'Hesap işletim ücreti', en: 'Account maintenance fee' },
      explanation: {
        tr: 'Aylık 45 TL işletim ücreti; maaş ve emekli maaşı müşterilerinden alınmaz.',
        en: 'Monthly 45 TRY maintenance fee; not charged to salary or pension customers.'
      },
      waivable: true
    },
    {
      code: 'SWIFT_MASRAF',
      name: { tr: 'SWIFT transfer masrafı', en: 'SWIFT transfer fee' },
      explanation: {
        tr: 'Yurt dışı giden transfer masrafı: binde 1, asgari 40 USD karşılığı TL.',
        en: 'Outgoing international transfer fee: 0.1%, minimum the TRY equivalent of 40 USD.'
      },
      waivable: false
    }
  ],
  citations: [
    {
      field: 'policy.dispute.maxAgeDays',
      value: '120',
      source: 'harcama-itiraz.md',
      quote:
        'İtiraz, işlem tarihinden itibaren en geç 120 gün içinde açılabilir (BKM chargeback süresi).'
    },
    {
      field: 'policy.dispute.autoApproveMax',
      value: '1500',
      source: 'harcama-itiraz.md',
      quote:
        "Müşteri ilişki süresi en az 1 yıl olan müşterilerde, 1.500 TL'ye kadar olan itirazlar … doğrudan açılır"
    },
    {
      field: 'policy.dispute.minTenureYearsForAutoApprove',
      value: '1',
      source: 'harcama-itiraz.md',
      quote: 'Otomatik onay için asgari müşteri ilişki süresi | 1 yıl'
    },
    {
      field: 'policy.dispute.provisionalCreditMax',
      value: '2500',
      source: 'harcama-itiraz.md',
      quote: 'Azami geçici alacak | 2.500 TL'
    },
    {
      field: 'policy.dispute.maxOpenDisputesPerCustomer',
      value: '2',
      source: 'harcama-itiraz.md',
      quote: 'Müşteri başına aynı anda en fazla 2 açık itiraz'
    },
    {
      field: 'policy.card.requireConfirmation',
      value: 'true',
      source: 'kart-islemleri.md',
      quote: 'Kapatma işlemi müşterinin sözlü onayı alınmadan yapılmaz.'
    },
    {
      field: 'policy.card.autoReplaceOnLost',
      value: 'true',
      source: 'kart-islemleri.md',
      quote: 'Kayıp ve çalıntı kartlarda yeni kart otomatik olarak basıma gönderilir'
    },
    {
      field: 'policy.fees.waiveMaxPerYear',
      value: '1',
      source: 'ucret-ve-masraflar.md',
      quote: 'müşteri başına takvim yılı içinde en fazla 1 (bir) kez ücret iadesi yapabilir'
    },
    {
      field: 'policy.fees.waiveAmountMax',
      value: '750',
      source: 'ucret-ve-masraflar.md',
      quote: "Tek seferde iade edilebilecek azami tutar 750 TL'dir."
    },
    {
      field: 'policy.escalation.flagsRequiringHuman',
      value: 'fraud_watch, vulnerable',
      source: 'eskalasyon-politikasi.md',
      quote:
        'DOLANDIRICILIK_IZLEME ve HASSAS_MUSTERI risk kodlu müşteriler her zaman insan temsilciye'
    },
    {
      field: 'policy.escalation.triggerPhrases',
      value: 'avukat, şikayet edeceğim, BDDK, …',
      source: 'eskalasyon-politikasi.md',
      quote: 'talep konusu ne olursa olsun görüşme insan temsilciye aktarılır'
    },
    {
      field: 'policy.escalation.businessHours',
      value: '08:30-19:00 Europe/Istanbul',
      source: 'eskalasyon-politikasi.md',
      quote: 'Çalışma saatleri | 08:30–19:00 (Europe/Istanbul), hafta içi ve cumartesi'
    },
    {
      field: 'persona.name',
      value: 'Ece',
      source: 'marka-ve-iletisim.md',
      quote: 'yapay zekâ destekli sesli asistanımız Ece için bağlayıcıdır'
    },
    {
      field: 'persona.disclosure',
      value: 'recording + AI notice',
      source: 'marka-ve-iletisim.md',
      quote: 'Zorunlu bilgilendirme cümlesi … her görüşmede ve kelimesi kelimesine okunur.'
    },
    {
      field: 'theme.primary',
      value: '#7A2E1F',
      source: 'marka-ve-iletisim.md',
      quote: 'Kapadokya Kiremit (birincil) | #7A2E1F'
    },
    {
      field: 'fees[EFT_UCRETI].waivable',
      value: 'false',
      source: 'ucret-ve-masraflar.md',
      quote: 'EFT_UCRETI ve SWIFT_MASRAF hiçbir koşulda temsilci tarafından iade edilemez'
    }
  ]
};

export const intentPart: IntentPart = {
  intents: [
    {
      key: 'card_freeze',
      label: { tr: 'Kart kapatma / dondurma', en: 'Freeze or block a card' },
      keywords: [
        'kaybettim',
        'kayboldu',
        'çalındı',
        'çantam',
        'kapatın',
        'kartımı kapat',
        'dondur',
        'geçici kapat',
        'lost',
        'stolen',
        'left my credit card',
        'freeze',
        'block'
      ],
      procedure: 'kart-islemleri.md'
    },
    {
      key: 'dispute_charge',
      label: { tr: 'Harcama itirazı', en: 'Dispute a charge' },
      keywords: [
        'itiraz',
        'iki kere çekilmiş',
        'üye olmadım',
        'ben yapmadım',
        'tanımıyorum',
        'paramı geri',
        'abonelik',
        'bozuk geldi',
        'dispute',
        'never arrived',
        'nothing',
        "don't answer",
        'charged twice',
        'recognise',
        'recognize',
        'neyin nesi',
        'hiç bulunmadım',
        'tanımadığım'
      ],
      procedure: 'harcama-itiraz.md'
    },
    {
      key: 'balance_spending',
      label: { tr: 'Bakiye ve harcamalar', en: 'Balance and spending' },
      keywords: [
        'bakiye',
        'ne kadar var',
        'ne kadar harcamış',
        'limit',
        'harcadım',
        'ne kadar param',
        'ne kadar harcama',
        'balance',
        'how much',
        'spent'
      ]
    },
    {
      key: 'transfer_status',
      label: { tr: 'Transfer durumu', en: 'Transfer status' },
      keywords: [
        'gönderdim',
        'fast',
        'eft yaptım',
        'havale',
        'swift',
        'transfer',
        'ödeme yaptım',
        'gelmedi',
        'işlemde',
        'wire',
        'sent money',
        'sent an eft',
        'will it arrive'
      ]
    },
    {
      key: 'fee_explain',
      label: { tr: 'Ücret açıklama / iade', en: 'Explain or waive a fee' },
      keywords: [
        'aidat',
        'masraf',
        'komisyon',
        'ücret',
        'kesilmiş',
        'kesmişsiniz',
        'iade edebilir',
        'fee',
        'charged a',
        'refund'
      ],
      procedure: 'ucret-ve-masraflar.md'
    },
    {
      key: 'human_handoff',
      label: { tr: 'İnsan temsilciye aktarım', en: 'Hand off to a human' },
      keywords: ['temsilci', 'müdür', 'insanla', 'yetkili', 'human', 'representative', 'manager'],
      procedure: 'eskalasyon-politikasi.md'
    }
  ],
  gaps: [
    {
      key: 'home_finance_application',
      label: { tr: 'Konut finansmanı başvurusu', en: 'Home finance application' },
      handling:
        'Not automated: no core endpoint for credit origination in the API spec. Routed to the Finansman team via human handoff.'
    }
  ]
};

export const adapterMapping: AdapterMapping = {
  adapter: 'mapped-rest-core',
  description:
    'Compiled from KKB Core Gateway v2 (OpenAPI): Turkish field names, amounts in kuruş, TROY/MC/VISA cards, FAST/EFT/HAVALE/SWIFT rails',
  sandbox: 'studio-materials/kapadokya/api/sandbox-export.json',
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
