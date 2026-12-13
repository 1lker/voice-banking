/**
 * Simulated Turkish card system and password (şifre) system that sit next to the
 * legacy core: Turkish field names, kuruş, dd.MM.yyyy dates. Wrapped below into the
 * canonical CardServicingPort / CredentialsPort.
 */
import type {
  CardControl,
  CardControls,
  CardPayment,
  CardShipment,
  CardStatement,
  CredentialProfile,
  CredentialReset,
  LimitRequest,
  Money,
  RewardsBalance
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

/** Kart kullanım izinleri (internet/3D Secure, yurt dışı, temassız). E = evet, H = hayır. */
export interface KartIzinKaydi {
  KART_ID: string;
  INTERNET: 'E' | 'H';
  YURTDISI: 'E' | 'H';
  TEMASSIZ: 'E' | 'H';
}

/** Kart gönderim kaydı (courier tracking). */
export interface KartGonderiKaydi {
  GONDERI_NO: string;
  MUSTERI_NO: string;
  KART_ID?: string;
  KART_SON4: string;
  URUN: string;
  NEDEN: 'YENI' | 'YENILEME' | 'KAYIP_YENI' | 'HASAR_YENI';
  DURUM: 'HAZIRLANIYOR' | 'KURYEDE' | 'DAGITIMDA' | 'TESLIM' | 'IADE';
  KURYE: string;
  TAKIP_NO: string;
  OLUSTURMA: string; // dd.MM.yyyy HH:mm
  TAHMINI_TESLIM?: string; // dd.MM.yyyy
  TESLIM_TARIHI?: string; // dd.MM.yyyy HH:mm
  ILCE_IL: string;
}

/** Worldpuan bakiyesi. */
export interface PuanKaydi {
  MUSTERI_NO: string;
  PUAN: number;
  PUAN_DEGERI_KURUS: number; // TL value of PUAN as a statement credit
  SURESI_DOLACAK: number;
  SON_KULLANIM?: string; // dd.MM.yyyy
  ISLEMLER: { TARIH: string; PUAN: number; KART_ID: string; REF: string }[];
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
  const izinler: KartIzinKaydi[] = [
    // Ayşe's Worldcard: online purchases open, use abroad closed (she asks to open it before a trip).
    { KART_ID: 'K-501', INTERNET: 'H', YURTDISI: 'H', TEMASSIZ: 'E' },
    { KART_ID: 'K-502', INTERNET: 'E', YURTDISI: 'H', TEMASSIZ: 'E' },
    { KART_ID: 'K-610', INTERNET: 'E', YURTDISI: 'E', TEMASSIZ: 'E' }
  ];
  const gonderiler: KartGonderiKaydi[] = [
    {
      // Renewal of Ayşe's Worldcard (expiry), with the courier since yesterday.
      GONDERI_NO: 'GND-2026-118842',
      MUSTERI_NO: '10458821',
      KART_ID: 'K-502',
      KART_SON4: '9031',
      URUN: 'Worldcard',
      NEDEN: 'YENILEME',
      DURUM: 'KURYEDE',
      KURYE: 'Yapı Kredi Kurye',
      TAKIP_NO: 'YKK7712004581',
      OLUSTURMA: day(-3, true),
      TAHMINI_TESLIM: day(1),
      ILCE_IL: 'Kadıköy / İstanbul'
    }
  ];
  const puanlar: PuanKaydi[] = [
    {
      MUSTERI_NO: '10458821',
      PUAN: 2316,
      PUAN_DEGERI_KURUS: 231600,
      SURESI_DOLACAK: 420,
      SON_KULLANIM: day(18),
      ISLEMLER: []
    }
  ];
  return { kartHesaplari, sifreler, izinler, gonderiler, puanlar };
}

const kurus = (k: number): Money => ({ amount: k / 100, currency: 'TRY' });
const isoDay = (s: string) => parseTrDate(s).slice(0, 10);
const maskPhone = (gsm: string) => `•••• ${gsm.slice(-4)}`;

interface TrDb {
  izinler: KartIzinKaydi[];
  gonderiler: KartGonderiKaydi[];
  puanlar: PuanKaydi[];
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

  /** Cards without a permissions record get the bank's defaults (all on, abroad off). */
  private izin(kartId: string): KartIzinKaydi | null {
    if (!this.db.kartlar.some((k) => k.KART_ID === kartId)) return null;
    let x = this.db.izinler.find((i) => i.KART_ID === kartId);
    if (!x) {
      x = { KART_ID: kartId, INTERNET: 'E', YURTDISI: 'H', TEMASSIZ: 'E' };
      this.db.izinler.push(x);
    }
    return x;
  }
  private controls(x: KartIzinKaydi): CardControls {
    return {
      cardId: x.KART_ID,
      online: x.INTERNET === 'E',
      abroad: x.YURTDISI === 'E',
      contactless: x.TEMASSIZ === 'E'
    };
  }
  async getControls(cardId: string) {
    const x = this.izin(cardId);
    return x ? this.controls(x) : null;
  }
  async setControl(cardId: string, control: CardControl, on: boolean) {
    const x = this.izin(cardId);
    if (!x) throw new Error(`Kart bulunamadı: ${cardId}`);
    const v = on ? 'E' : 'H';
    if (control === 'online') x.INTERNET = v;
    else if (control === 'abroad') x.YURTDISI = v;
    else x.TEMASSIZ = v;
    return this.controls(x);
  }

  async listShipments(customerId: string): Promise<CardShipment[]> {
    const st = {
      HAZIRLANIYOR: 'preparing',
      KURYEDE: 'shipped',
      DAGITIMDA: 'out_for_delivery',
      TESLIM: 'delivered',
      IADE: 'returned'
    } as const;
    const why = {
      YENI: 'new',
      YENILEME: 'renewal',
      KAYIP_YENI: 'replacement',
      HASAR_YENI: 'replacement'
    } as const;
    return this.db.gonderiler
      .filter((g) => g.MUSTERI_NO === customerId)
      .map((g) => ({
        id: g.GONDERI_NO,
        cardId: g.KART_ID,
        last4: g.KART_SON4,
        product: g.URUN,
        reason: why[g.NEDEN],
        status: st[g.DURUM],
        carrier: g.KURYE,
        trackingNo: g.TAKIP_NO,
        createdAt: parseTrDate(g.OLUSTURMA),
        etaDate: g.TAHMINI_TESLIM ? isoDay(g.TAHMINI_TESLIM) : undefined,
        deliveredAt: g.TESLIM_TARIHI ? parseTrDate(g.TESLIM_TARIHI) : undefined,
        area: g.ILCE_IL
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  private balance(p: PuanKaydi): RewardsBalance {
    return {
      program: 'Worldpuan',
      points: p.PUAN,
      value: kurus(p.PUAN_DEGERI_KURUS),
      expiringPoints: p.SURESI_DOLACAK || undefined,
      expiringOn: p.SURESI_DOLACAK && p.SON_KULLANIM ? isoDay(p.SON_KULLANIM) : undefined,
      minRedeemPoints: 100
    };
  }
  async getRewards(customerId: string) {
    const p = this.db.puanlar.find((x) => x.MUSTERI_NO === customerId);
    return p ? this.balance(p) : null;
  }
  async redeemRewards(customerId: string, cardId: string, points: number) {
    const p = this.db.puanlar.find((x) => x.MUSTERI_NO === customerId);
    const kart = this.db.kartlar.find((k) => k.KART_ID === cardId);
    if (!p || !kart) throw new Error('Puan ya da kart bulunamadı');
    if (points <= 0 || points > p.PUAN) throw new Error('Yetersiz puan');
    const perPoint = p.PUAN_DEGERI_KURUS / p.PUAN;
    const k = Math.round(points * perPoint);
    p.PUAN -= points;
    p.PUAN_DEGERI_KURUS -= k;
    p.SURESI_DOLACAK = Math.max(0, p.SURESI_DOLACAK - points);
    const ref = `WPN${Date.now().toString().slice(-7)}${this.seq++}`;
    p.ISLEMLER.push({
      TARIH: trDate(new Date(), true),
      PUAN: -points,
      KART_ID: cardId,
      REF: ref
    });
    const kredi = this.db.hesaplar.find((h) => h.HESAP_NO === kart.HESAP_NO);
    if (kredi) {
      kredi.BAKIYE_KURUS += k;
      kredi.KULLANILABILIR_KURUS += k;
      this.db.hareketler.push({
        HAREKET_ID: `H-${9800 + this.seq++}`,
        HESAP_NO: kredi.HESAP_NO,
        ISLEM_TARIHI: trDate(new Date(), true),
        ACIKLAMA: 'WORLDPUAN KULLANIMI',
        KATEGORI: 'Puan',
        TUTAR_KURUS: k,
        DURUM: 'K'
      });
    }
    const hesap = this.db.kartHesaplari.find((x) => x.KART_ID === cardId);
    if (hesap) {
      hesap.ASGARI_KURUS = Math.max(0, hesap.ASGARI_KURUS - k);
      hesap.DONEM_BORCU_KURUS = Math.max(0, hesap.DONEM_BORCU_KURUS - k);
    }
    return {
      reference: ref,
      points,
      credit: kurus(k),
      balance: this.balance(p)
    };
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
