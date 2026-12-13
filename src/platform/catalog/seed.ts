import type { BankConfig } from '../config/schema';
import type { Capability, Intent, IntentCatalog } from './schema';

/**
 * Seed catalog: what a compiled catalog for a full-service retail bank looks
 * like (~1000 call reasons). A few dozen hand-written CORE intents carry the
 * demo; the rest are generated from domain x product x situation and stand in
 * for what the compiler extracts from a bank's call recordings and procedures.
 * Seed intents are marked source: 'seed' and most start in shadow or off.
 */

type T = { tr: string; en: string };
interface Situation extends T {
  cap?: Capability;
  risk?: Intent['risk'];
}
interface DomainDef {
  id: string;
  label: T;
  cap: Capability;
  risk?: Intent['risk'];
  products: T[];
  situations: Situation[];
}

const t = (tr: string, en: string): T => ({ tr, en });
const s = (tr: string, en: string, cap?: Capability, risk?: Intent['risk']): Situation => ({
  tr,
  en,
  cap,
  risk
});

const CORE: (Omit<Intent, 'source' | 'policyRefs'> & { domain: string })[] = [
  {
    domain: 'cards',
    id: 'cards.lost_stolen',
    label: t('Kart kaybı / çalınması', 'Lost or stolen card'),
    capability: 'card_freeze',
    status: 'live',
    risk: 'high',
    examples: [
      'kartımı kaybettim',
      'kartım çalındı',
      'cüzdanımı düşürdüm kartım içindeydi',
      'kredi kartımı bulamıyorum kapatın',
      'I lost my card',
      'my card was stolen',
      'I can’t find my debit card please block it',
      'someone took my wallet with my card'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.freeze_temp',
    label: t('Kartı geçici kapatma', 'Temporarily freeze card'),
    capability: 'card_freeze',
    status: 'live',
    risk: 'medium',
    examples: [
      'kartımı geçici olarak kapatmak istiyorum',
      'kartı dondurun',
      'kartımı bir süre kullanıma kapatın',
      'freeze my card for now',
      'lock my card temporarily',
      'can you pause my card'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.unfreeze',
    label: t('Kartı tekrar açma', 'Unfreeze card'),
    capability: 'card_freeze',
    status: 'live',
    risk: 'medium',
    examples: [
      'kartımı buldum tekrar açın',
      'kartımı kullanıma açın',
      'dondurduğum kartı açmak istiyorum',
      'I found my card unlock it',
      'unfreeze my card',
      'turn my card back on'
    ]
  },
  {
    domain: 'disputes',
    id: 'disputes.unrecognized',
    label: t('Tanınmayan harcama', 'Unrecognised charge'),
    capability: 'dispute_charge',
    status: 'live',
    risk: 'high',
    examples: [
      'tanımadığım bir harcama var',
      'ben yapmadım bu işlemi',
      'ekstremde bilmediğim bir ödeme görünüyor',
      'dün gece bilmediğim bir çekim olmuş',
      'there is a charge I don’t recognize',
      'I didn’t make this purchase',
      'unknown transaction on my statement',
      'someone charged my card last night'
    ]
  },
  {
    domain: 'disputes',
    id: 'disputes.duplicate',
    label: t('Mükerrer çekim', 'Duplicate charge'),
    capability: 'dispute_charge',
    status: 'live',
    risk: 'medium',
    examples: [
      'aynı harcama iki kez çekilmiş',
      'mükerrer tahsilat var',
      'bir ödemeyi iki kere almışlar',
      'I was charged twice',
      'duplicate charge on my card',
      'the same payment went through two times'
    ]
  },
  {
    domain: 'disputes',
    id: 'disputes.not_received',
    label: t('Ürün/hizmet gelmedi', 'Goods or service not received'),
    capability: 'dispute_charge',
    status: 'live',
    risk: 'medium',
    examples: [
      'ödediğim ürün gelmedi',
      'sipariş elime ulaşmadı paramı geri istiyorum',
      'hizmeti almadım ama ücret çekildi',
      'I paid but never received the item',
      'the merchant never delivered',
      'refund for an order that never arrived'
    ]
  },
  {
    domain: 'disputes',
    id: 'disputes.status',
    label: t('İtiraz durumu', 'Dispute status'),
    capability: 'dispute_status',
    evals: [
      {
        say: 'geçen hafta itiraz etmiştim bir gelişme var mı',
        expect: { tool: 'get_dispute_status' }
      },
      {
        say: 'any news on the dispute I opened last week',
        expect: { tool: 'get_dispute_status' }
      }
    ],
    status: 'live',
    risk: 'low',
    examples: [
      'itirazım ne oldu',
      'açtığım itirazın durumu',
      'harcama itirazı sonuçlandı mı',
      'what is the status of my dispute',
      'any update on my chargeback',
      'is my dispute resolved'
    ],
    answer: t(
      'İtirazlar arka ofis ajanımız tarafından aynı gün incelenir; sonuç SMS ile bildirilir. İsterseniz durumu bir uzmana sorabilirim.',
      'Disputes are reviewed the same day by our back-office agent and you get an SMS with the outcome. I can also check with a specialist.'
    )
  },
  {
    domain: 'accounts',
    id: 'accounts.balance',
    label: t('Bakiye sorgulama', 'Balance inquiry'),
    capability: 'balance_spending',
    status: 'live',
    risk: 'low',
    examples: [
      'bakiyem ne kadar',
      'hesabımda ne kadar para var',
      'kullanılabilir limitim nedir',
      'what is my balance',
      'how much money do I have',
      'what’s my available credit'
    ]
  },
  {
    domain: 'accounts',
    id: 'accounts.spending',
    label: t('Harcama analizi', 'Spending breakdown'),
    capability: 'balance_spending',
    status: 'live',
    risk: 'low',
    examples: [
      'bu ay ne kadar harcadım',
      'market harcamalarım ne kadar',
      'son harcamalarımı söyler misiniz',
      'how much did I spend this month',
      'what did I spend on groceries',
      'tell me my recent transactions'
    ]
  },
  {
    domain: 'transfers',
    id: 'transfers.status',
    label: t('Transfer durumu', 'Transfer status'),
    capability: 'transfer_status',
    status: 'live',
    risk: 'low',
    examples: [
      'eftim neden gitmedi',
      'gönderdiğim para ulaşmadı',
      'havalem nerede',
      'fast ile gönderdiğim para geri döndü',
      'where is my wire',
      'my ACH transfer hasn’t arrived',
      'why was my transfer returned',
      'did my payment go through'
    ]
  },
  {
    domain: 'fees',
    id: 'fees.explain',
    label: t('Ücret açıklaması', 'Fee explanation'),
    capability: 'fee_explain',
    status: 'live',
    risk: 'low',
    examples: [
      'bu ücret neden alındı',
      'hesabımdan masraf kesilmiş',
      'kart aidatı ne',
      'why was I charged this fee',
      'what is this maintenance fee',
      'I see an overdraft fee'
    ]
  },
  {
    domain: 'fees',
    id: 'fees.waiver',
    label: t('Ücret iadesi talebi', 'Fee refund request'),
    capability: 'fee_explain',
    status: 'live',
    risk: 'medium',
    examples: [
      'bu ücreti iade eder misiniz',
      'aidatı geri istiyorum',
      'masrafın iadesini talep ediyorum',
      'can you refund this fee',
      'please waive the late fee',
      'I want my overdraft fee back'
    ]
  },
  {
    domain: 'security',
    id: 'security.online_password',
    label: t('İnternet / mobil şifre', 'Online banking password'),
    capability: 'password_reset',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'internet şubesine giriş yapamıyorum şifremi hatırlamıyorum',
        expect: { tool: 'reset_password' }
      },
      {
        say: "I can't log into online banking, forgot the password",
        expect: { tool: 'reset_password' }
      }
    ],
    examples: [
      'tek şifremi unuttum',
      'internet şubesi şifrem bloke oldu',
      'mobil şifremi sıfırlamak istiyorum',
      'uygulamaya giremiyorum şifre hatalı diyor',
      'şifremi üç kere yanlış girdim kilitlendi',
      'I forgot my online banking password',
      'I am locked out of the mobile app',
      'reset my internet banking password',
      'my login got locked after wrong attempts'
    ]
  },
  {
    domain: 'security',
    id: 'security.card_pin',
    label: t('Kart şifresi', 'Card PIN'),
    capability: 'password_reset',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'kartımın şifresini unuttum yeni şifre lazım',
        expect: { tool: 'reset_password' }
      },
      {
        say: 'I forgot the PIN on my card',
        expect: { tool: 'reset_password' }
      }
    ],
    examples: [
      'kredi kartı şifremi unuttum',
      'banka kartımın şifresi bloke oldu',
      'kart şifremi değiştirmek istiyorum',
      'ATMde şifremi yanlış girdim kartım bloke',
      'yeni kart şifresi almak istiyorum',
      'I forgot my card PIN',
      'my debit card PIN is blocked',
      'I need a new PIN for my credit card',
      'I entered the wrong PIN too many times'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.debt',
    label: t('Kart borcu ve ekstre', 'Card balance and statement'),
    capability: 'card_debt',
    status: 'live',
    risk: 'low',
    evals: [
      {
        say: 'kredi kartımdan bu ay ne kadar ödemem gerekiyor',
        expect: { tool: 'card_debt' }
      },
      {
        say: 'how much is due on my credit card this month',
        expect: { tool: 'card_debt' }
      }
    ],
    examples: [
      'kart borcum ne kadar',
      'kredi kartı borcumu öğrenmek istiyorum',
      'son ödeme tarihim ne zaman',
      'asgari ödeme tutarı ne kadar',
      'ekstre borcum ne kadar',
      'hesap kesim tarihim ne zaman',
      'bu ay karta ne kadar ödeme yapmam lazım',
      'how much do I owe on my credit card',
      'when is my credit card payment due',
      'what is my minimum payment',
      'what is my statement balance'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.pay_debt',
    label: t('Kart borcu ödeme', 'Pay card balance'),
    capability: 'card_debt',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'kart borcunu vadesiz hesabımdan ödemek istiyorum',
        expect: { tool: 'card_debt' }
      },
      {
        say: "I'd like to pay my card from my checking",
        expect: { tool: 'card_debt' }
      }
    ],
    examples: [
      'kart borcumu ödemek istiyorum',
      'asgari tutarı hesabımdan ödeyin',
      'kredi kartı borcumu vadesizden yatırın',
      'dönem borcunu ödemek istiyorum',
      'pay my credit card bill',
      'pay the minimum from my checking account',
      'I want to pay off my card balance'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.overdue',
    label: t('Gecikmiş kart borcu', 'Overdue card balance'),
    capability: 'card_debt',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'ödeme tarihini kaçırdım faiz ne kadar işler',
        expect: { tool: 'card_debt' }
      },
      {
        say: 'I missed the due date on my card, what interest do I pay',
        expect: { tool: 'card_debt' }
      }
    ],
    examples: [
      'kart borcumu geciktirdim gecikme faizi ne kadar',
      'son ödeme tarihini kaçırdım',
      'gecikmiş borcum var mı',
      'I missed my credit card payment',
      'I paid my card late what interest will I be charged',
      'how much is the late interest on my card'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.limit',
    label: t('Kart limiti', 'Credit limit'),
    capability: 'card_limit',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'kredi kartımın limitini yükseltmek istiyorum',
        expect: { tool: 'card_limit' }
      },
      {
        say: 'could you raise the limit on my credit card',
        expect: { tool: 'card_limit' }
      }
    ],
    examples: [
      'kart limitimi artırmak istiyorum',
      'limit artışı istiyorum',
      'kredi kartı limitim ne kadar',
      'kullanılabilir limitim ne kadar',
      'limitimi düşürmek istiyorum',
      'can you increase my credit limit',
      'what is my credit limit',
      'I want a higher limit on my card',
      'lower my credit card limit'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.damaged',
    label: t('Hasarlı kart / yeni kart', 'Damaged card / replacement'),
    capability: 'card_replace',
    status: 'live',
    risk: 'medium',
    evals: [
      { say: 'kartım ikiye kırıldı yenisini istiyorum', expect: { tool: 'replace_card' } },
      {
        say: 'my card is worn out and the shop terminal will not read it',
        expect: { tool: 'replace_card' }
      }
    ],
    examples: [
      'kartımın çipi çalışmıyor',
      'kartım hasar gördü yenisi lazım',
      'kartım kırıldı',
      'kartım çizildi POS okumuyor',
      'kartım yıprandı yeni kart istiyorum',
      'ATM kartımı okumuyor',
      'my card is damaged',
      'the chip on my card stopped working',
      'my card is cracked I need a new one',
      'the card reader will not read my card'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.online_purchases',
    label: t('İnternet alışverişi / 3D Secure', 'Online purchases / 3D Secure'),
    capability: 'card_controls',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'kartımla internetten ödeme yapamıyorum izin kapalı galiba',
        expect: { tool: 'card_controls' }
      },
      {
        say: 'please open my card for online shopping',
        expect: { tool: 'card_controls' }
      }
    ],
    examples: [
      'kartımı internet alışverişine açmak istiyorum',
      'kartım internette çalışmıyor',
      '3D secure onayı gelmiyor',
      'sanal alışveriş iznini açın',
      'internet alışverişini kapatın',
      'turn on online purchases on my card',
      'enable my card for internet shopping',
      'block online payments on my card'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.abroad',
    label: t('Kartı yurt dışına açma', 'Use card abroad'),
    capability: 'card_controls',
    status: 'live',
    risk: 'medium',
    evals: [
      {
        say: 'yurt dışına gideceğim kartımı orada kullanabilir miyim',
        expect: { tool: 'card_controls' }
      },
      {
        say: 'can I use my card abroad on my trip next week',
        expect: { tool: 'card_controls' }
      }
    ],
    examples: [
      'kartımı yurt dışı kullanıma açmak istiyorum',
      'yurt dışına çıkıyorum kartımı açar mısınız',
      'yurt dışı harcama iznini kapatın',
      'enable my card for international use',
      'I am travelling abroad please open my card',
      'turn off international transactions'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.contactless',
    label: t('Temassız ödeme açma / kapama', 'Contactless on / off'),
    capability: 'card_controls',
    status: 'live',
    risk: 'low',
    evals: [
      {
        say: 'kartımdaki temassız özelliğini kaldırın',
        expect: { tool: 'card_controls' }
      },
      {
        say: 'can you switch off tap to pay on my debit card',
        expect: { tool: 'card_controls' }
      }
    ],
    examples: [
      'temassız ödemeyi kapatmak istiyorum',
      'kartımın temassız özelliğini açın',
      'NFC ödemeyi açar mısınız',
      'turn off contactless on my card',
      'turn off tap to pay',
      'enable contactless payments'
    ]
  },
  {
    domain: 'cards',
    id: 'cards.delivery',
    label: t('Kart teslimat takibi', 'Card delivery tracking'),
    capability: 'card_delivery',
    status: 'live',
    risk: 'low',
    evals: [
      {
        say: 'yenilenen kartım kargoya verildi mi ne zaman elime ulaşır',
        expect: { tool: 'card_delivery' }
      },
      {
        say: 'has my replacement card been shipped yet',
        expect: { tool: 'card_delivery' }
      }
    ],
    examples: [
      'kartım ne zaman gelecek',
      'yeni kartım kargoda mı',
      'kart teslimatı ne durumda',
      'kurye kartımı getirmedi',
      'yenilenen kartım daha gelmedi',
      'yeni kartım hâlâ elime ulaşmadı',
      'when will my new card arrive',
      'where is my card delivery',
      'track my new card',
      'my replacement card has not arrived yet'
    ]
  },
  {
    domain: 'accounts',
    id: 'accounts.iban',
    label: t('IBAN / hesap bilgisi', 'IBAN / account details'),
    capability: 'account_details',
    status: 'live',
    risk: 'low',
    evals: [
      {
        say: 'maaşım yatsın diye iban numaramı öğrenmem lazım',
        expect: { tool: 'get_account_details' }
      },
      {
        say: 'what are my account and routing numbers for direct deposit',
        expect: { tool: 'get_account_details' }
      }
    ],
    examples: [
      'iban numaramı öğrenmek istiyorum',
      'hesap numaram nedir',
      'ibanımı söyler misiniz',
      'what is my IBAN',
      'what is my account number',
      'I need my routing number'
    ]
  },
  {
    domain: 'rewards',
    id: 'rewards.points_balance',
    label: t('Puan bakiyesi ve kullanımı', 'Points balance and redemption'),
    capability: 'rewards_points',
    status: 'live',
    risk: 'low',
    evals: [
      {
        say: 'kartımda biriken puanlar ne kadar etti',
        expect: { tool: 'rewards_points' }
      },
      {
        say: 'how much cash back have I built up',
        expect: { tool: 'rewards_points' }
      }
    ],
    examples: [
      'worldpuanım ne kadar',
      'kaç puanım var',
      'kartımda ne kadar puan birikti',
      'biriken puanlarım kaç lira ediyor',
      'puanlarımı borcuma aktarmak istiyorum',
      'puanımı kullanmak istiyorum',
      'how many reward points do I have',
      'redeem my points for a statement credit',
      'what is my cash back balance'
    ]
  },
  {
    domain: 'service',
    id: 'service.human',
    label: t('Müşteri temsilcisi talebi', 'Ask for a human'),
    capability: 'human_handoff',
    status: 'live',
    risk: 'low',
    examples: [
      'müşteri temsilcisine bağlayın',
      'bir insanla görüşmek istiyorum',
      'yetkiliyle konuşmak istiyorum',
      'let me talk to a person',
      'agent please',
      'I want to speak to a representative'
    ]
  },
  {
    domain: 'complaints',
    id: 'complaints.legal',
    label: t('Hukuki işlem / resmi şikayet', 'Legal action or regulator complaint'),
    capability: 'human_handoff',
    status: 'live',
    risk: 'high',
    examples: [
      'avukatıma vereceğim',
      'bddkya şikayet edeceğim',
      'tüketici hakem heyetine gideceğim',
      'I will contact my lawyer',
      'I’m filing a complaint with the CFPB',
      'I am going to sue the bank'
    ]
  }
];

const DOMAINS: DomainDef[] = [
  {
    id: 'cards',
    label: t('Kartlar', 'Cards'),
    cap: 'faq',
    products: [
      t('kredi kartı', 'credit card'),
      t('banka kartı', 'debit card'),
      t('sanal kart', 'virtual card'),
      t('ticari kart', 'business card'),
      t('ek kart', 'supplementary card'),
      t('ön ödemeli kart', 'prepaid card')
    ],
    situations: [
      s('limit artırımı', 'limit increase', 'card_limit', 'medium'),
      s('ekstre sorusu', 'statement question', 'card_debt'),
      s('şifre belirleme', 'PIN setup', 'password_reset', 'medium'),
      s('temassız çalışmıyor', 'contactless not working'),
      s('yurt dışında kullanım', 'using abroad', 'card_controls', 'medium'),
      s('yıllık ücret', 'annual fee', 'fee_explain'),
      s('puan kullanımı', 'reward points', 'rewards_points'),
      s('kart teslimatı', 'card delivery', 'card_delivery'),
      s('kart iptali', 'closing the card', 'handoff', 'medium'),
      s('taksitlendirme', 'instalment plan'),
      s('internet alışverişine açma', 'enable online purchases', 'card_controls', 'medium'),
      s('son ödeme tarihi', 'payment due date', 'card_debt'),
      s('asgari ödeme', 'minimum payment', 'card_debt'),
      s('kart yenileme', 'card renewal'),
      s('harcama bildirimi', 'transaction alerts'),
      s('nakit avans', 'cash advance', 'fee_explain'),
      s('kart reddedildi', 'card declined', 'handoff'),
      s('borç transferi', 'balance transfer')
    ]
  },
  {
    id: 'accounts',
    label: t('Hesaplar', 'Accounts'),
    cap: 'faq',
    products: [
      t('vadesiz hesap', 'checking account'),
      t('vadeli mevduat', 'time deposit'),
      t('döviz hesabı', 'FX account'),
      t('altın hesabı', 'gold account'),
      t('yatırım hesabı', 'investment account'),
      t('çocuk hesabı', 'kids account'),
      t('birikim hesabı', 'savings account')
    ],
    situations: [
      s('açma', 'opening'),
      s('kapatma', 'closing', 'handoff', 'medium'),
      s('bakiye', 'balance', 'balance_spending'),
      s('hesap özeti', 'statement', 'balance_spending'),
      s('faiz oranı', 'interest rate'),
      s('IBAN öğrenme', 'finding the IBAN', 'account_details'),
      s('bloke tutar', 'blocked funds', 'handoff', 'medium'),
      s('işletim ücreti', 'maintenance fee', 'fee_explain'),
      s('ortak hesap', 'joint holder'),
      s('vekalet', 'power of attorney', 'handoff', 'high'),
      s('vade bitimi', 'maturity'),
      s('hesap türü değişikliği', 'changing account type'),
      s('eksi bakiye', 'overdrawn', 'balance_spending', 'medium'),
      s('hesap hareketleri', 'recent activity', 'balance_spending')
    ]
  },
  {
    id: 'transfers',
    label: t('Para transferleri', 'Transfers'),
    cap: 'faq',
    products: [
      t('EFT', 'EFT'),
      t('FAST', 'instant payment'),
      t('havale', 'internal transfer'),
      t('SWIFT', 'international wire'),
      t('düzenli ödeme', 'standing order'),
      t('QR ödeme', 'QR payment'),
      t('ACH', 'ACH')
    ],
    situations: [
      s('durumu', 'status', 'transfer_status'),
      s('iptali', 'cancellation', 'handoff', 'medium'),
      s('limiti', 'limit'),
      s('ücreti', 'fee', 'fee_explain'),
      s('yanlış alıcıya gönderim', 'sent to the wrong recipient', 'handoff', 'high'),
      s('iade', 'returned', 'transfer_status'),
      s('gecikme', 'delay', 'transfer_status'),
      s('dekont', 'receipt'),
      s('saatleri', 'cut-off times')
    ]
  },
  {
    id: 'loans',
    label: t('Krediler', 'Loans'),
    cap: 'faq',
    products: [
      t('ihtiyaç kredisi', 'personal loan'),
      t('konut kredisi', 'mortgage'),
      t('taşıt kredisi', 'auto loan'),
      t('KOBİ kredisi', 'business loan'),
      t('kredili mevduat hesabı', 'overdraft line'),
      t('eğitim kredisi', 'student loan')
    ],
    situations: [
      s('başvuru', 'application', 'handoff'),
      s('faiz oranı', 'interest rate'),
      s('erken kapama', 'early payoff'),
      s('taksit erteleme', 'payment deferral', 'handoff', 'medium'),
      s('ödeme planı', 'repayment schedule'),
      s('gecikmiş taksit', 'late payment', 'handoff', 'medium'),
      s('yapılandırma', 'restructuring', 'handoff', 'high'),
      s('kredi sigortası', 'loan insurance'),
      s('onay durumu', 'approval status'),
      s('ek belge', 'documents needed'),
      s('masrafları', 'fees', 'fee_explain')
    ]
  },
  {
    id: 'digital',
    label: t('Dijital bankacılık', 'Digital banking'),
    cap: 'faq',
    products: [
      t('mobil uygulama', 'mobile app'),
      t('internet şubesi', 'online banking'),
      t('SMS bildirimleri', 'SMS alerts'),
      t('e-posta ekstre', 'email statements'),
      t('biyometrik giriş', 'biometric login'),
      t('cihaz eşleştirme', 'device pairing'),
      t('tek kullanımlık şifre', 'one-time passcode')
    ],
    situations: [
      s('giriş sorunu', 'login problem'),
      s('şifre sıfırlama', 'password reset', 'password_reset', 'medium'),
      s('kilitlendi', 'locked out', 'password_reset', 'medium'),
      s('güncelleme', 'update'),
      s('hata mesajı', 'error message'),
      s('bildirim gelmiyor', 'not receiving notifications'),
      s('ayar değiştirme', 'changing settings'),
      s('ilk kayıt', 'first-time registration'),
      s('yavaş çalışıyor', 'running slow'),
      s('dil değiştirme', 'changing language'),
      s('limit ayarı', 'limit settings'),
      s('hesabı silme', 'deleting my profile', 'handoff')
    ]
  },
  {
    id: 'payments',
    label: t('Ödemeler', 'Payments'),
    cap: 'faq',
    products: [
      t('fatura', 'utility bill'),
      t('vergi', 'tax'),
      t('SGK primi', 'social security'),
      t('köprü otoyol', 'tolls'),
      t('okul ücreti', 'tuition'),
      t('kira', 'rent'),
      t('abonelik', 'subscription'),
      t('otomatik ödeme talimatı', 'autopay')
    ],
    situations: [
      s('ödeme', 'paying'),
      s('talimat verme', 'setting up'),
      s('iptal', 'cancelling'),
      s('ödendi mi', 'payment status', 'balance_spending'),
      s('dekont', 'receipt'),
      s('iade', 'refund', 'dispute_charge', 'medium'),
      s('başarısız oldu', 'failed payment'),
      s('gecikme cezası', 'late penalty', 'fee_explain'),
      s('tutar yanlış', 'wrong amount', 'dispute_charge', 'medium'),
      s('hatırlatma', 'reminders')
    ]
  },
  {
    id: 'fraud',
    label: t('Dolandırıcılık ve güvenlik', 'Fraud & security'),
    cap: 'handoff',
    risk: 'high',
    products: [
      t('şüpheli SMS', 'suspicious text'),
      t('sahte arama', 'scam call'),
      t('oltalama e-postası', 'phishing email'),
      t('hesabıma başkası girdi', 'account takeover'),
      t('kart kopyalama', 'card skimming'),
      t('tanımadığım cihaz', 'unknown device'),
      t('sahte kampanya', 'fake promotion')
    ],
    situations: [
      s('bildirmek', 'reporting'),
      s('ne yapmalıyım', 'what to do'),
      s('hesabı güvene almak', 'securing my account'),
      s('paramı geri almak', 'getting money back'),
      s('şifre değiştirmek', 'changing passwords')
    ]
  },
  {
    id: 'fees',
    label: t('Ücretler', 'Fees'),
    cap: 'fee_explain',
    products: [
      t('hesap işletim ücreti', 'account fee'),
      t('kart aidatı', 'card annual fee'),
      t('EFT ücreti', 'transfer fee'),
      t('ATM komisyonu', 'ATM fee'),
      t('kredi tahsis ücreti', 'loan origination fee'),
      t('ekstre ücreti', 'paper statement fee'),
      t('SMS ücreti', 'SMS fee'),
      t('döviz çevirme ücreti', 'currency conversion fee'),
      t('gecikme faizi', 'late fee')
    ],
    situations: [
      s('neden alındı', 'why it was charged'),
      s('iadesi', 'refund'),
      s('ne kadar', 'how much'),
      s('nasıl muaf olurum', 'how to avoid it')
    ]
  },
  {
    id: 'investments',
    label: t('Yatırım', 'Investments'),
    cap: 'handoff',
    risk: 'medium',
    products: [
      t('hisse senedi', 'stocks'),
      t('yatırım fonu', 'mutual funds'),
      t('döviz', 'foreign currency'),
      t('altın', 'gold'),
      t('eurobond', 'bonds'),
      t('bireysel emeklilik', 'retirement plan')
    ],
    situations: [
      s('alım', 'buying'),
      s('satım', 'selling'),
      s('getiri', 'returns'),
      s('risk profili', 'risk profile', 'faq'),
      s('hesap açma', 'opening an account', 'faq'),
      s('komisyon', 'commissions', 'fee_explain'),
      s('vergilendirme', 'taxation', 'faq')
    ]
  },
  {
    id: 'insurance',
    label: t('Sigorta', 'Insurance'),
    cap: 'faq',
    products: [
      t('kasko', 'car insurance'),
      t('konut sigortası', 'home insurance'),
      t('sağlık sigortası', 'health insurance'),
      t('hayat sigortası', 'life insurance'),
      t('seyahat sigortası', 'travel insurance'),
      t('deprem sigortası', 'earthquake insurance')
    ],
    situations: [
      s('teklif', 'quote', 'handoff'),
      s('poliçe', 'policy document'),
      s('hasar bildirimi', 'claim', 'handoff', 'medium'),
      s('iptal', 'cancellation', 'handoff'),
      s('yenileme', 'renewal'),
      s('prim ödemesi', 'premium payment')
    ]
  },
  {
    id: 'profile',
    label: t('Müşteri bilgileri', 'Profile'),
    cap: 'faq',
    products: [
      t('adres', 'address'),
      t('telefon numarası', 'phone number'),
      t('e-posta adresi', 'email address'),
      t('kimlik belgesi', 'ID document'),
      t('gelir bilgisi', 'income details'),
      t('imza', 'signature'),
      t('soyadı değişikliği', 'name change'),
      t('vergi mukimliği', 'tax residency')
    ],
    situations: [
      s('güncelleme', 'updating'),
      s('doğrulama', 'verification'),
      s('gerekli belgeler', 'documents needed'),
      s('nereden yapılır', 'where to do it')
    ]
  },
  {
    id: 'branches',
    label: t('Şube ve ATM', 'Branches & ATMs'),
    cap: 'faq',
    products: [
      t('şube', 'branch'),
      t('ATM', 'ATM'),
      t('para yatırma', 'cash deposit'),
      t('çek', 'cheque'),
      t('kiralık kasa', 'safe deposit box'),
      t('döviz bozdurma', 'currency exchange')
    ],
    situations: [
      s('en yakın nerede', 'nearest location'),
      s('çalışma saatleri', 'opening hours'),
      s('randevu', 'appointment'),
      s('arıza', 'out of order'),
      s('limit', 'limits')
    ]
  },
  {
    id: 'complaints',
    label: t('Şikayetler', 'Complaints'),
    cap: 'handoff',
    risk: 'medium',
    products: [
      t('hizmet kalitesi', 'service quality'),
      t('bekleme süresi', 'wait times'),
      t('personel', 'staff behaviour'),
      t('ücret', 'charges'),
      t('şube deneyimi', 'branch experience'),
      t('uygulama deneyimi', 'app experience'),
      t('sosyal medya', 'social media')
    ],
    situations: [
      s('şikayet etmek', 'filing a complaint'),
      s('şikayet durumu', 'complaint status', 'faq'),
      s('sonuçtan memnun değilim', 'unhappy with the outcome'),
      s('yöneticiyle görüşmek', 'talking to a manager')
    ]
  },
  {
    id: 'business',
    label: t('Ticari bankacılık', 'Business banking'),
    cap: 'faq',
    products: [
      t('POS cihazı', 'card terminal'),
      t('ticari hesap', 'business account'),
      t('maaş ödemesi', 'payroll'),
      t('tedarikçi ödemesi', 'supplier payments'),
      t('çek karnesi', 'chequebook'),
      t('e-fatura', 'e-invoicing'),
      t('ticari döviz', 'business FX'),
      t('nakit yönetimi', 'cash management')
    ],
    situations: [
      s('başvuru', 'applying', 'handoff'),
      s('sorun', 'problem'),
      s('ücretler', 'fees', 'fee_explain'),
      s('raporlama', 'reporting'),
      s('entegrasyon', 'integration', 'handoff'),
      s('limitler', 'limits')
    ]
  },
  {
    id: 'life',
    label: t('Hayat olayları', 'Life events'),
    cap: 'handoff',
    risk: 'high',
    products: [
      t('vefat', 'bereavement'),
      t('boşanma', 'divorce'),
      t('yurt dışına taşınma', 'moving abroad'),
      t('emeklilik', 'retirement'),
      t('üniversite öğrencisi', 'starting university'),
      t('ilk iş', 'first job'),
      t('engelli erişimi', 'accessibility needs')
    ],
    situations: [
      s('ne yapmalıyım', 'what to do'),
      s('gerekli belgeler', 'documents needed', 'faq'),
      s('hesap devri', 'account transfer'),
      s('randevu', 'appointment', 'faq')
    ]
  },
  {
    id: 'fx',
    label: t('Döviz ve nakit', 'FX & cash'),
    cap: 'faq',
    products: [
      t('döviz kuru', 'exchange rate'),
      t('altın fiyatı', 'gold price'),
      t('efektif döviz', 'foreign cash'),
      t('yurt dışına para gönderme', 'sending money abroad'),
      t('yurt dışından para alma', 'receiving money from abroad'),
      t('kripto', 'crypto')
    ],
    situations: [
      s('bilgi', 'information'),
      s('işlem yapma', 'making a transaction', 'handoff'),
      s('limit', 'limits'),
      s('ücret', 'fees', 'fee_explain')
    ]
  },
  {
    id: 'rewards',
    label: t('Kampanya ve ödüller', 'Rewards & offers'),
    cap: 'faq',
    products: [
      t('kampanya', 'promotion'),
      t('puan', 'points'),
      t('mil', 'miles'),
      t('nakit iade', 'cashback'),
      t('indirim', 'discount'),
      t('arkadaş davet', 'referral')
    ],
    situations: [
      s('katılım', 'joining'),
      s('bakiyesi', 'balance', 'rewards_points'),
      s('kullanma', 'redeeming', 'rewards_points'),
      s('şartları', 'terms'),
      s('yansımadı', 'not credited', 'handoff')
    ]
  },
  {
    id: 'pensions',
    label: t('Emeklilik', 'Pensions'),
    cap: 'faq',
    products: [
      t('emekli maaşı', 'pension payment'),
      t('promosyon', 'pension promotion'),
      t('BES katkı payı', 'retirement contribution'),
      t('devlet katkısı', 'government match'),
      t('maaş taşıma', 'moving my pension')
    ],
    situations: [
      s('yatma tarihi', 'payment date', 'balance_spending'),
      s('tutarı', 'amount', 'balance_spending'),
      s('başvuru', 'application', 'handoff'),
      s('şartları', 'eligibility'),
      s('yatmadı', 'not received', 'handoff', 'medium'),
      s('çekme', 'withdrawal')
    ]
  },
  {
    id: 'collections',
    label: t('Borç ve tahsilat', 'Collections'),
    cap: 'handoff',
    risk: 'medium',
    products: [
      t('kart borcu', 'card debt'),
      t('kredi borcu', 'loan arrears'),
      t('icra takibi', 'legal collection'),
      t('KKB notu', 'credit score'),
      t('yasal takip', 'debt recovery'),
      t('borç kapatma', 'debt settlement')
    ],
    situations: [
      s('ödeme planı', 'payment plan'),
      s('ne kadar borcum var', 'how much I owe', 'balance_spending', 'low'),
      s('itiraz', 'disputing it'),
      s('tahsilat araması', 'collection calls'),
      s('kapatma yazısı', 'closure letter', 'faq', 'low'),
      s('notumu düzeltme', 'repairing my score', 'faq', 'low')
    ]
  },
  {
    id: 'documents',
    label: t('Belgeler', 'Documents'),
    cap: 'faq',
    products: [
      t('hesap özeti', 'account statement'),
      t('kart ekstresi', 'card statement'),
      t('vergi belgesi', 'tax form'),
      t('borcu yoktur yazısı', 'no-debt letter'),
      t('referans mektubu', 'reference letter'),
      t('işlem dekontu', 'transaction receipt'),
      t('sözleşme kopyası', 'contract copy')
    ],
    situations: [
      s('talep etme', 'requesting'),
      s('gönderim', 'delivery'),
      s('düzeltme', 'correction', 'handoff'),
      s('format', 'format')
    ]
  }
];

/** Capabilities added with full evals (PRs 130-131): their generated situations ship live. */
const SHIPPED_TOOL_CAPS = new Set<Capability>([
  'password_reset',
  'card_debt',
  'card_limit',
  'card_replace',
  'card_controls',
  'card_delivery',
  'account_details',
  'dispute_status',
  'rewards_points'
]);

function hash(str: string) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619);
  return h >>> 0;
}
function slug(x: string) {
  return x
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

export function seedCatalog(bank: Pick<BankConfig, 'id' | 'name'>): IntentCatalog {
  const domains = new Map<string, { id: string; label: T; intents: Intent[] }>();
  const dom = (id: string, label: T) => {
    if (!domains.has(id)) domains.set(id, { id, label, intents: [] });
    return domains.get(id)!;
  };
  dom('service', t('Genel hizmet', 'General service'));
  dom('disputes', t('İtirazlar', 'Disputes'));
  dom('security', t('Şifre ve güvenlik', 'Passwords and security'));
  for (const d of DOMAINS) dom(d.id, d.label);

  for (const c of CORE) {
    const { domain, ...rest } = c;
    dom(domain, t(domain, domain)).intents.push({
      ...rest,
      source: 'shipped',
      policyRefs: []
    });
  }

  for (const d of DOMAINS) {
    for (const p of d.products) {
      for (const sit of d.situations) {
        const id = `${d.id}.${slug(p.en)}.${slug(sit.en)}`;
        const cap = sit.cap ?? d.cap;
        const risk = sit.risk ?? d.risk ?? 'low';
        const h = hash(bank.id + id) % 100;
        // Situations served by a shipped, evaluated servicing tool are live: a shadow copy would make
        // the router's go-live gate escalate the tool for a call reason it fully handles.
        const status: Intent['status'] = SHIPPED_TOOL_CAPS.has(cap)
          ? 'live'
          : risk === 'high'
            ? h < 40
              ? 'shadow'
              : 'off'
            : cap === 'faq'
              ? h < 45
                ? 'live'
                : h < 85
                  ? 'shadow'
                  : 'off'
              : h < 85
                ? 'live'
                : 'shadow';
        dom(d.id, d.label).intents.push({
          id,
          label: t(`${p.tr}: ${sit.tr}`, `${p.en}: ${sit.en}`),
          capability: cap,
          status,
          risk,
          examples: [
            `${p.tr} ${sit.tr}`,
            `${p.tr} ${sit.tr} hakkında bilgi almak istiyorum`,
            `${sit.tr} konusunda yardım lazım ${p.tr}`,
            `my ${p.en} ${sit.en}`,
            `I need help with ${sit.en} for my ${p.en}`,
            `${p.tr} için ${sit.tr} nasıl oluyor`
          ],
          answer:
            cap === 'faq'
              ? t(
                  `${bank.name} mobil uygulamasında ${d.label.tr} bölümünden ${p.tr} için ${sit.tr} işlemini yapabilirsiniz. İsterseniz sizi bir uzmana da aktarabilirim.`,
                  `You can handle ${sit.en} for your ${p.en} in the ${bank.name} app under ${d.label.en}. I can also connect you to a specialist.`
                )
              : undefined,
          policyRefs: [],
          source: 'seed'
        });
      }
    }
  }
  return { bankId: bank.id, version: 1, domains: [...domains.values()] };
}
