/**
 * Simulated Turkish card system and password (şifre) system that sit next to the
 * legacy core: Turkish field names, kuruş, dd.MM.yyyy dates. Wrapped below into the
 * canonical CardServicingPort / CredentialsPort.
 */
import type {
  CardPayment,
  CardStatement,
  CredentialProfile,
  CredentialReset,
  LimitRequest,
  Money
} from '../../domain/types';
import type { CardServicingPort, CredentialsPort } from '../types';
import {
  parseTrDate,
  type HareketKaydi,
  type HesapKaydi,
  type KartKaydi,
  type MusteriKaydi
} from './legacy-core';

/** Kredi kartı hesap kaydı (card system). Current debt lives on the linked KREDI account. */
export interface KartHesapKaydi {
  KART_ID: string;
  LIMIT_KURUS: number;
  DONEM_BORCU_KURUS: number; // unpaid part of the last statement
  ASGARI_KURUS: number; // unpaid part of the minimum payment
  HESAP_KESIM: string; // dd.MM.yyyy
  SON_ODEME: string; // dd.MM.yyyy
  SONRAKI_KESIM: string; // dd.MM.yyyy
  GECIKMIS_KURUS: number;
  GECIKME_GUN: number;
  AKDI_FAIZ: number; // monthly %
  GECIKME_FAIZ: number; // monthly %
  SON_LIMIT_DEGISIKLIK?: string; // dd.MM.yyyy
  LIMIT_TALEPLERI: {
    TALEP_NO: string;
    ESKI_KURUS: number;
    YENI_KURUS: number;
    DURUM: 'UYGULANDI' | 'DEGERLENDIRMEDE';
    TARIH: string; // dd.MM.yyyy HH:mm
    CAGRI?: string;
  }[];
}

/** Şifre kaydı (password system). Holds state only, never a secret. */
export interface SifreKaydi {
  MUSTERI_NO: string;
  TEK_SIFRE: 'A' | 'B' | 'Y'; // aktif, bloke, yok
  HATALI_GIRIS: number;
  SON_SIM_DEGISIKLIK?: string; // dd.MM.yyyy HH:mm
  KART_SIFRELERI: { KART_ID: string; DURUM: 'A' | 'B' | 'Y'; HATALI: number }[];
  SIFRE_ISLEMLERI: string[]; // dd.MM.yyyy HH:mm
}

const p2 = (n: number) => String(n).padStart(2, '0');
function trDate(x: Date, withTime = false) {
  const d = `${p2(x.getDate())}.${p2(x.getMonth() + 1)}.${x.getFullYear()}`;
  return withTime ? `${d} ${p2(x.getHours())}:${p2(x.getMinutes())}` : d;
}
const day = (offset: number, withTime = false) =>
  trDate(new Date(Date.now() + offset * 86400000), withTime);

export function seedTrCards() {
  const kartHesaplari: KartHesapKaydi[] = [
    {
      // Ayşe's Worldcard (K-502, account 7781002: 12.360,40 TL owed, 75.000 TL limit).
      KART_ID: 'K-502',
      LIMIT_KURUS: 7500000,
      DONEM_BORCU_KURUS: 914520,
      ASGARI_KURUS: 365808,
      HESAP_KESIM: day(-8),
      SON_ODEME: day(2),
      SONRAKI_KESIM: day(22),
      GECIKMIS_KURUS: 0,
      GECIKME_GUN: 0,
      AKDI_FAIZ: 3.25,
      GECIKME_FAIZ: 3.55,
      SON_LIMIT_DEGISIKLIK: day(-400),
      LIMIT_TALEPLERI: []
    }
  ];
  const sifreler: SifreKaydi[] = [
    {
      // Locked out of internet/mobile banking after three wrong tries this morning; debit PIN blocked at an ATM.
      MUSTERI_NO: '10458821',
      TEK_SIFRE: 'B',
      HATALI_GIRIS: 3,
      SON_SIM_DEGISIKLIK: day(-210, true),
      KART_SIFRELERI: [
        { KART_ID: 'K-501', DURUM: 'B', HATALI: 3 },
        { KART_ID: 'K-502', DURUM: 'A', HATALI: 0 }
      ],
      SIFRE_ISLEMLERI: []
    },
    {
      // New SIM on the registered number yesterday: SMS resets wait for the SIM-swap hold.
      MUSTERI_NO: '10992310',
      TEK_SIFRE: 'A',
      HATALI_GIRIS: 0,
      SON_SIM_DEGISIKLIK: day(-1, true),
      KART_SIFRELERI: [{ KART_ID: 'K-610', DURUM: 'A', HATALI: 0 }],
      SIFRE_ISLEMLERI: []
    }
  ];
  return { kartHesaplari, sifreler };
}

const kurus = (k: number): Money => ({ amount: k / 100, currency: 'TRY' });
const isoDay = (s: string) => parseTrDate(s).slice(0, 10);
const maskPhone = (gsm: string) => `•••• ${gsm.slice(-4)}`;

interface TrDb {
  musteriler: MusteriKaydi[];
  hesaplar: HesapKaydi[];
  kartlar: KartKaydi[];
  hareketler: HareketKaydi[];
  kartHesaplari: KartHesapKaydi[];
  sifreler: SifreKaydi[];
}

export class TrCardServicing implements CardServicingPort {
  private seq = 1;
  constructor(private db: TrDb) {}

  private statement(k: KartHesapKaydi): CardStatement {
    const kart = this.db.kartlar.find((x) => x.KART_ID === k.KART_ID)!;
    const hesap = this.db.hesaplar.find((h) => h.HESAP_NO === kart.HESAP_NO)!;
    const owed = Math.max(0, -hesap.BAKIYE_KURUS);
    const open = k.LIMIT_TALEPLERI.find((t) => t.DURUM === 'DEGERLENDIRMEDE');
    return {
      cardId: k.KART_ID,
      creditLimit: kurus(k.LIMIT_KURUS),
      available: kurus(Math.max(0, k.LIMIT_KURUS - owed)),
      currentBalance: kurus(owed),
      statementBalance: kurus(k.DONEM_BORCU_KURUS),
      minimumDue: kurus(k.ASGARI_KURUS),
      statementDate: isoDay(k.HESAP_KESIM),
      dueDate: isoDay(k.SON_ODEME),
      nextStatementDate: isoDay(k.SONRAKI_KESIM),
      overdue: kurus(k.GECIKMIS_KURUS),
      daysPastDue: k.GECIKME_GUN,
      monthlyInterestPct: k.AKDI_FAIZ,
      lateInterestPct: k.GECIKME_FAIZ,
      lastLimitChangeAt: k.SON_LIMIT_DEGISIKLIK ? parseTrDate(k.SON_LIMIT_DEGISIKLIK) : undefined,
      openLimitRequest: open && {
        id: open.TALEP_NO,
        cardId: k.KART_ID,
        from: kurus(open.ESKI_KURUS),
        to: kurus(open.YENI_KURUS),
        status: 'in_review',
        createdAt: parseTrDate(open.TARIH),
        callId: open.CAGRI
      }
    };
  }

  async getStatement(cardId: string) {
    const k = this.db.kartHesaplari.find((x) => x.KART_ID === cardId);
    return k ? this.statement(k) : null;
  }

  async payCard(cardId: string, fromAccountId: string, amount: Money): Promise<CardPayment> {
    const k = this.db.kartHesaplari.find((x) => x.KART_ID === cardId);
    const kart = this.db.kartlar.find((x) => x.KART_ID === cardId);
    if (!k || !kart) throw new Error(`Kart hesabı bulunamadı: ${cardId}`);
    const kaynak = this.db.hesaplar.find((h) => h.HESAP_NO === fromAccountId);
    const kredi = this.db.hesaplar.find((h) => h.HESAP_NO === kart.HESAP_NO);
    if (!kaynak || !kredi) throw new Error('Hesap bulunamadı');
    if (kaynak.MUSTERI_NO !== kart.MUSTERI_NO) throw new Error('Hesap müşteriye ait değil');
    const t = Math.round(amount.amount * 100);
    if (t <= 0 || t > kaynak.KULLANILABILIR_KURUS) throw new Error('Yetersiz bakiye');
    kaynak.BAKIYE_KURUS -= t;
    kaynak.KULLANILABILIR_KURUS -= t;
    kredi.BAKIYE_KURUS += t;
    kredi.KULLANILABILIR_KURUS += t;
    k.GECIKMIS_KURUS = Math.max(0, k.GECIKMIS_KURUS - t);
    if (!k.GECIKMIS_KURUS) k.GECIKME_GUN = 0;
    k.ASGARI_KURUS = Math.max(0, k.ASGARI_KURUS - t);
    k.DONEM_BORCU_KURUS = Math.max(0, k.DONEM_BORCU_KURUS - t);
    const ref = `KKO${Date.now().toString().slice(-8)}${this.seq++}`;
    const now = trDate(new Date(), true);
    this.db.hareketler.push(
      {
        HAREKET_ID: `H-${9700 + this.seq++}`,
        HESAP_NO: kaynak.HESAP_NO,
        ISLEM_TARIHI: now,
        ACIKLAMA: `KREDI KARTI ODEMESI ****${kart.KART_NO_SON4}`,
        KATEGORI: 'Kart ödemesi',
        TUTAR_KURUS: -t,
        DURUM: 'K'
      },
      {
        HAREKET_ID: `H-${9700 + this.seq++}`,
        HESAP_NO: kredi.HESAP_NO,
        ISLEM_TARIHI: now,
        ACIKLAMA: 'ODEME - TESEKKURLER',
        KATEGORI: 'Kart ödemesi',
        TUTAR_KURUS: t,
        DURUM: 'K'
      }
    );
    return {
      reference: ref,
      paid: kurus(t),
      fromAccountId,
      statement: this.statement(k)
    };
  }

  async changeLimit(cardId: string, to: Money, mode: 'apply' | 'review', callId?: string) {
    const k = this.db.kartHesaplari.find((x) => x.KART_ID === cardId);
    const kart = this.db.kartlar.find((x) => x.KART_ID === cardId);
    if (!k || !kart) throw new Error(`Kart hesabı bulunamadı: ${cardId}`);
    const yeni = Math.round(to.amount * 100);
    const talep = {
      TALEP_NO: `LMT${Date.now().toString().slice(-7)}${this.seq++}`,
      ESKI_KURUS: k.LIMIT_KURUS,
      YENI_KURUS: yeni,
      DURUM: mode === 'apply' ? ('UYGULANDI' as const) : ('DEGERLENDIRMEDE' as const),
      TARIH: trDate(new Date(), true),
      CAGRI: callId
    };
    k.LIMIT_TALEPLERI.push(talep);
    if (mode === 'apply') {
      const kredi = this.db.hesaplar.find((h) => h.HESAP_NO === kart.HESAP_NO);
      if (kredi) kredi.KULLANILABILIR_KURUS += yeni - k.LIMIT_KURUS;
      k.LIMIT_KURUS = yeni;
      k.SON_LIMIT_DEGISIKLIK = trDate(new Date());
    }
    const r: LimitRequest = {
      id: talep.TALEP_NO,
      cardId,
      from: kurus(talep.ESKI_KURUS),
      to: kurus(yeni),
      status: mode === 'apply' ? 'applied' : 'in_review',
      createdAt: parseTrDate(talep.TARIH),
      callId
    };
    return r;
  }
}

export class TrCredentials implements CredentialsPort {
  private seq = 1;
  constructor(private db: TrDb) {}

  /** Customers without a record (e.g. collections debtors) get a default active one. */
  private record(musteriNo: string): SifreKaydi | null {
    let s = this.db.sifreler.find((x) => x.MUSTERI_NO === musteriNo);
    if (s) return s;
    if (!this.db.musteriler.some((m) => m.MUSTERI_NO === musteriNo)) return null;
    s = {
      MUSTERI_NO: musteriNo,
      TEK_SIFRE: 'A',
      HATALI_GIRIS: 0,
      KART_SIFRELERI: [],
      SIFRE_ISLEMLERI: []
    };
    this.db.sifreler.push(s);
    return s;
  }
  private pin(s: SifreKaydi, kartId: string) {
    let p = s.KART_SIFRELERI.find((x) => x.KART_ID === kartId);
    if (!p) {
      p = { KART_ID: kartId, DURUM: 'A', HATALI: 0 };
      s.KART_SIFRELERI.push(p);
    }
    return p;
  }
  private gsm(musteriNo: string) {
    return this.db.musteriler.find((m) => m.MUSTERI_NO === musteriNo)?.GSM ?? '';
  }

  async getProfile(customerId: string): Promise<CredentialProfile | null> {
    const s = this.record(customerId);
    if (!s) return null;
    const st = (d: 'A' | 'B' | 'Y') => (d === 'A' ? 'active' : d === 'B' ? 'locked' : 'not_set');
    const cards = this.db.kartlar.filter((k) => k.MUSTERI_NO === customerId);
    return {
      customerId,
      registeredPhone: this.gsm(customerId),
      online: { status: st(s.TEK_SIFRE), failedAttempts: s.HATALI_GIRIS },
      pins: cards.map((k) => {
        const p = this.pin(s, k.KART_ID);
        return {
          cardId: k.KART_ID,
          status: st(p.DURUM),
          failedAttempts: p.HATALI
        };
      }),
      simChangedAt: s.SON_SIM_DEGISIKLIK ? parseTrDate(s.SON_SIM_DEGISIKLIK) : undefined,
      resets: s.SIFRE_ISLEMLERI.map(parseTrDate)
    };
  }

  async resetOnline(customerId: string): Promise<CredentialReset> {
    const s = this.record(customerId);
    if (!s) throw new Error(`Müşteri bulunamadı: ${customerId}`);
    const unlocked = s.TEK_SIFRE === 'B';
    s.TEK_SIFRE = 'A';
    s.HATALI_GIRIS = 0;
    s.SIFRE_ISLEMLERI.push(trDate(new Date(), true));
    return {
      reference: `SFR${Date.now().toString().slice(-7)}${this.seq++}`,
      kind: 'online_password',
      sentTo: maskPhone(this.gsm(customerId)),
      validMinutes: 3,
      unlocked
    };
  }

  async resetPin(customerId: string, cardId: string): Promise<CredentialReset> {
    const s = this.record(customerId);
    if (!s) throw new Error(`Müşteri bulunamadı: ${customerId}`);
    const p = this.pin(s, cardId);
    const unlocked = p.DURUM === 'B';
    p.DURUM = 'A';
    p.HATALI = 0;
    s.SIFRE_ISLEMLERI.push(trDate(new Date(), true));
    return {
      reference: `PIN${Date.now().toString().slice(-7)}${this.seq++}`,
      kind: 'card_pin',
      sentTo: maskPhone(this.gsm(customerId)),
      validMinutes: 60,
      unlocked
    };
  }
}
