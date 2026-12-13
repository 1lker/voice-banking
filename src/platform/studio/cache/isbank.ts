import type { AdapterMapping } from '../../adapters/mapped-core/mapping';
import type { IntentPart, PolicyPart } from '../parts';

/**
 * Reviewed compile output for the İş Bankası bundle: the bank's public documents
 * (fee tariff, lost/stolen card, dispute, customer service, FAQ) plus its test
 * environment. Values the bank does not publish are working assumptions and are
 * cited to the "ask the bank" list (source ASK_BANK) for the bank to confirm.
 */

export const policyPart: PolicyPart = {
  bank: {
    name: 'Türkiye İş Bankası',
    country: 'TR',
    currency: 'TRY',
    languages: ['tr', 'en'],
    defaultLanguage: 'tr',
    theme: { primary: '#1677C4', accent: '#031329' }
  },
  persona: {
    name: 'İş Bankası Asistan',
    greeting: {
      tr: "Türkiye İş Bankası'na hoş geldiniz, ben İş Bankası sesli asistanı. Size nasıl yardımcı olabilirim?",
      en: 'Welcome to İşbank, this is the İşbank voice assistant. How can I help you today?'
    },
    style: {
      tr: 'Sade, net ve güven veren bir dille konuş; her zaman "siz" diye hitap et. Kısa cümleler kur, bir cümlede tek bilgi ver. Tutarları tam, kart ve referans numaralarını rakam rakam oku. Kayıp veya çalıntı kartta önce kartı güvence altına al, sonra ayrıntıya geç. Ücretleri tarifedeki tutarla söyle, söz verme, süre ver.',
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
      queueName: { tr: 'Çözüm Merkezi', en: 'Solution Center' },
      businessHours: '00:00-23:59 Europe/Istanbul'
    },
    readback: { amounts: true, identifiers: true }
  },
  fees: [
    {
      code: 'KART_AIDAT',
      name: { tr: 'Kredi kartı yıllık üyelik ücreti', en: 'Credit card annual fee' },
      explanation: {
        tr: 'Maximum Klasik ve Maximum Genç için yıllık 1.471,00 TL; Maximiles 2.219,00 TL. Ek kartlar yarı fiyatına.',
        en: 'Annual fee 1,471.00 TRY for Maximum Klasik and Maximum Genç; Maximiles 2,219.00 TRY. Supplementary cards are half price.'
      },
      waivable: true
    },
    {
      code: 'ORTAK_ATM',
      name: { tr: 'Diğer banka (ortak) ATM ücreti', en: 'Other-bank ATM fee' },
      explanation: {
        tr: 'Ortak ATM’den para çekmede %1,15 artı 1,05 TL; 2.000 TL çekim için 24,05 TL.',
        en: 'Cash withdrawal at a shared ATM: 1.15% plus 1.05 TRY; 24.05 TRY for a 2,000 TRY withdrawal.'
      },
      waivable: true
    },
    {
      code: 'EFT_UCRETI',
      name: { tr: 'EFT ücreti', en: 'EFT fee' },
      explanation: {
        tr: 'İnternet ve mobilden 8.300 TL’ye kadar EFT 7,97 TL, 8.300,01–399.000 TL arası 15,96 TL; şubede 39,87 TL.',
        en: 'Online and mobile EFT up to 8,300 TRY costs 7.97 TRY, 8,300.01–399,000 TRY costs 15.96 TRY; branch 39.87 TRY.'
      },
      waivable: false
    },
    {
      code: 'FAST_UCRETI',
      name: { tr: 'FAST gönderim ücreti', en: 'FAST transfer fee' },
      explanation: {
        tr: 'İnternet ve mobilden 8.300 TL’ye kadar FAST 7,97 TL, üzeri 15,96 TL.',
        en: 'Online and mobile FAST up to 8,300 TRY costs 7.97 TRY, above that 15.96 TRY.'
      },
      waivable: false
    },
    {
      code: 'HAVALE_UCRETI',
      name: { tr: 'Havale ücreti', en: 'Internal transfer (havale) fee' },
      explanation: {
        tr: 'İnternet ve mobilden 8.300 TL’ye kadar havale 3,99 TL, 8.300,01–399.000 TL arası 7,98 TL; şubede 19,94 TL.',
        en: 'Online and mobile havale up to 8,300 TRY costs 3.99 TRY, 8,300.01–399,000 TRY costs 7.98 TRY; branch 19.94 TRY.'
      },
      waivable: false
    },
    {
      code: 'SWIFT_UCRETI',
      name: { tr: 'SWIFT (yurt dışı) transfer ücreti', en: 'SWIFT (international) transfer fee' },
      explanation: {
        tr: 'İnternet ve İşCep’ten giden SWIFT 10.000 TL’ye kadar 745 TL; şubede 2.170 TL.',
        en: 'Outgoing SWIFT online or via İşCep: 745 TRY up to 10,000 TRY; branch 2,170 TRY.'
      },
      waivable: false
    }
  ],
  citations: [
    {
      field: 'policy.card.requireConfirmation',
      value: 'true',
      source: 'kayip-calinti-kart.md',
      quote:
        'Kayıp / Çalıntı kart bildirimlerinizi lütfen 0 850 724 0 724 numaralı Telefon Şubemize iletiniz.'
    },
    {
      field: 'policy.card.autoReplaceOnLost',
      value: 'true',
      source: 'kayip-calinti-kart.md',
      quote: 'Yenilenen veya yerine verilen kart, kayıtlı adrese ya da seçilen şubeye gönderilir.'
    },
    {
      field: 'policy.dispute.maxAgeDays',
      value: '120',
      source: 'harcama-itirazi.md',
      quote:
        'İtiraz süresi genel olarak 120 gündür; bazı durumlarda daha uzun olabilir ancak 540 günü aşmaz.'
    },
    {
      field: 'policy.dispute.responseDays',
      value: '20',
      source: 'harcama-itirazi.md',
      quote:
        'Müşteri Geri Bildirim Yönetimi Politikası: kart kullanımına ilişkin şikâyet ve itirazlarda yasal yanıt süresi 20 gün.'
    },
    {
      field: 'policy.dispute.pendingNotDisputable',
      value: 'posted transactions only',
      source: 'harcama-itirazi.md',
      quote: 'İşlemin dönem içi işlemlere veya ekstreye yansımış olması gerekir.'
    },
    {
      field: 'policy.dispute.autoApproveMax',
      value: '1000',
      source: 'ic-politika-limitler.md',
      quote:
        "Müşteri ilişki süresi en az 1 yıl olan müşterilerde, 1.000 TL'ye kadar olan itirazlar sözlü onayın ardından doğrudan açılır"
    },
    {
      field: 'policy.dispute.minTenureYearsForAutoApprove',
      value: '1',
      source: 'ic-politika-limitler.md',
      quote: 'Otomatik onay için asgari müşteri ilişki süresi: 1 yıl.'
    },
    {
      field: 'policy.fees.waiveMaxPerYear',
      value: '1',
      source: 'ic-politika-limitler.md',
      quote:
        'Temsilci, müşteri başına takvim yılı içinde en fazla 1 (bir) kez ücret iadesi yapabilir.'
    },
    {
      field: 'policy.escalation.flagsRequiringHuman',
      value: 'fraud_watch, vulnerable',
      source: 'kayip-calinti-kart.md',
      quote: 'Menüde 1’e basarak müşteri temsilcisine bağlanılır'
    },
    {
      field: 'policy.escalation.triggerPhrases',
      value: 'BDDK, hakem heyeti, avukat, …',
      source: 'musteri-hizmetleri-ve-sikayet.md',
      quote: 'Türkiye Bankalar Birliği Hakemliği (Bireysel Müşteri Hakem Heyeti)'
    },
    {
      field: 'fees[KART_AIDAT]',
      value: '1.471,00 TL',
      source: 'ucret-kredi-karti.md',
      quote: 'Maximum Klasik | 1.471,00 TL | 735,50 TL'
    },
    {
      field: 'fees[ORTAK_ATM]',
      value: '%1,15 + 1,05 TL',
      source: 'ucret-mevduat-ve-atm.md',
      quote: 'Cari Hesap Para Çekme | %1,15+ 1,05 TL'
    },
    {
      field: 'fees[EFT_UCRETI].waivable',
      value: 'false',
      source: 'ucret-para-transferi.md',
      quote: 'İnternet / Mobil | 7,97 TL | 15,96 TL | 199,41 TL'
    },
    {
      field: 'fees[HAVALE_UCRETI]',
      value: '3,99 TL',
      source: 'ucret-para-transferi.md',
      quote: 'İnternet / Mobil | 3,99 TL | 7,98 TL | 99,71 TL'
    },
    {
      field: 'fees[SWIFT_UCRETI]',
      value: '745 TL',
      source: 'ucret-para-transferi.md',
      quote: 'İnternet/İşCep — Hesaptan Giden SWIFT | 745 TL'
    },
    {
      field: 'theme.primary',
      value: '#1677C4 (unofficial)',
      source: 'brand.md',
      quote: 'Denim #1677C4, Danube #79A4D8, Tangaroa #031329'
    },
    {
      field: 'persona.name',
      value: 'İş Bankası Asistan (ask the bank)',
      source: 'kayip-calinti-kart.md',
      quote: 'Maxi (kişisel asistan): Çözüm Merkezi’nde arayanları yönlendirir'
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
      procedure: 'ucret-kredi-karti.md'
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
      key: 'maxipuan_transfer',
      label: { tr: 'MaxiPuan transferi', en: 'MaxiPuan points transfer' },
      handling:
        'Not automated: the MaxiPuan platform is not in the API spec. Routed to card services via human handoff.'
    }
  ]
};

export const adapterMapping: AdapterMapping = {
  adapter: 'mapped-rest-core',
  description:
    'Compiled from the İş Bankası test-environment core API (OpenAPI): Turkish field names, amounts in kuruş, FAST/EFT/HAVALE/SWIFT rails',
  sandbox: 'studio-materials/samples/isbank/api/sandbox-export.json',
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
