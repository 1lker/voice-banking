import type {
  Account,
  Card,
  CardStatus,
  Customer,
  Dispute,
  Money,
  Transaction,
  Transfer
} from '../../domain/types';
import type { CoreBankingAdapter } from '../types';
import {
  parseTrDate,
  seedTrCore,
  type HareketKaydi,
  type HesapKaydi,
  type KartKaydi,
  type MusteriKaydi,
  type TransferKaydi
} from './legacy-core';
import { seedTrCollections } from './collections-module';
import { TrCollections } from './collections-adapter';
import { seedTrCards, TrCardServicing, TrCredentials } from './card-module';

const kurus = (k: number): Money => ({ amount: k / 100, currency: 'TRY' });

const STATUS_FROM: Record<KartKaydi['DURUM'], CardStatus> = {
  A: 'active',
  G: 'frozen',
  KY: 'blocked_lost',
  CL: 'blocked_stolen',
  YN: 'replaced'
};
const STATUS_TO: Record<CardStatus, KartKaydi['DURUM']> = {
  active: 'A',
  frozen: 'G',
  blocked_lost: 'KY',
  blocked_stolen: 'CL',
  replaced: 'YN'
};
const TRANSFER_STATUS: Record<TransferKaydi['DURUM'], Transfer['status']> = {
  TAMAM: 'completed',
  ISLEMDE: 'processing',
  INCELEMEDE: 'held_for_review',
  IADE: 'returned',
  ILERI_TARIHLI: 'scheduled'
};

/** Adapter: Turkish legacy core (Turkish fields, kuruş, dd.MM.yyyy) -> canonical domain. */
export class TrCoreAdapter implements CoreBankingAdapter {
  readonly id = 'tr-legacy-core';
  readonly description =
    'Simulated Turkish legacy core: Turkish field names, amounts in kuruş, EFT/FAST/Havale rails';
  private db = withCollections(seedTrCore());
  readonly collections = new TrCollections(this.db);
  readonly cardServicing = new TrCardServicing(this.db);
  readonly credentials = new TrCredentials(this.db);
  private disputes: Dispute[] = [];
  private seq = 1;

  private customer(m: MusteriKaydi): Customer {
    const [dd, mm, yyyy] = m.MUSTERI_BASLANGIC.split('.').map(Number);
    return {
      id: m.MUSTERI_NO,
      fullName: m.AD_SOYAD,
      phone: m.GSM,
      preferredLanguage: m.DIL_KODU === 'EN' ? 'en' : 'tr',
      segment: m.SEGMENT_KODU === 'P' ? 'premium' : m.SEGMENT_KODU === 'K' ? 'sme' : 'retail',
      tenureYears: Math.floor((Date.now() - new Date(yyyy, mm - 1, dd).getTime()) / 31557600000),
      flags: m.UYARI_KODLARI.map((f) =>
        f === 'DOLANDIRICILIK_IZLEME' ? 'fraud_watch' : f.toLowerCase()
      )
    };
  }
  private account(h: HesapKaydi): Account {
    return {
      id: h.HESAP_NO,
      customerId: h.MUSTERI_NO,
      label: h.ACIKLAMA,
      type:
        h.HESAP_TURU === 'KREDI' ? 'credit' : h.HESAP_TURU === 'VADELI' ? 'savings' : 'checking',
      identifier: h.IBAN,
      balance: kurus(h.BAKIYE_KURUS),
      available: kurus(h.KULLANILABILIR_KURUS)
    };
  }
  private card(k: KartKaydi): Card {
    return {
      id: k.KART_ID,
      customerId: k.MUSTERI_NO,
      accountId: k.HESAP_NO,
      last4: k.KART_NO_SON4,
      brand: k.MARKA === 'MC' ? 'mastercard' : (k.MARKA.toLowerCase() as Card['brand']),
      kind: k.TIP === 'KREDI' ? 'credit' : 'debit',
      status: STATUS_FROM[k.DURUM]
    };
  }
  private tx(h: HareketKaydi): Transaction {
    return {
      id: h.HAREKET_ID,
      accountId: h.HESAP_NO,
      cardId: h.KART_ID,
      postedAt: parseTrDate(h.ISLEM_TARIHI),
      merchant: h.ACIKLAMA,
      category: h.KATEGORI,
      amount: kurus(h.TUTAR_KURUS),
      status: h.DURUM === 'K' ? 'posted' : h.DURUM === 'B' ? 'pending' : 'reversed',
      feeCode: h.MASRAF_KODU
    };
  }
  private transfer(t: TransferKaydi): Transfer {
    return {
      id: t.ISLEM_REF,
      accountId: t.HESAP_NO,
      rail: t.KANAL,
      direction: t.YON === 'G' ? 'outgoing' : 'incoming',
      counterparty: t.KARSI_TARAF,
      counterpartyIdentifier: t.KARSI_IBAN,
      amount: kurus(t.TUTAR_KURUS),
      createdAt: parseTrDate(t.OLUSTURMA),
      status: TRANSFER_STATUS[t.DURUM],
      statusDetail: t.DURUM_ACIKLAMA,
      expectedAt: t.TAHMINI ? parseTrDate(t.TAHMINI) : undefined,
      reference: t.ISLEM_REF
    };
  }

  async findCustomerByPhone(phone: string) {
    const m = this.db.musteriler.find((x) => x.GSM === phone);
    return m ? this.customer(m) : null;
  }
  async getCustomer(id: string) {
    const m = this.db.musteriler.find((x) => x.MUSTERI_NO === id);
    return m ? this.customer(m) : null;
  }
  async listCustomers() {
    return this.db.musteriler.map((m) => this.customer(m));
  }
  async listAccounts(customerId: string) {
    return this.db.hesaplar.filter((h) => h.MUSTERI_NO === customerId).map((h) => this.account(h));
  }
  async listCards(customerId: string) {
    return this.db.kartlar.filter((k) => k.MUSTERI_NO === customerId).map((k) => this.card(k));
  }
  async setCardStatus(cardId: string, status: CardStatus) {
    const k = this.db.kartlar.find((x) => x.KART_ID === cardId);
    if (!k) throw new Error(`Kart bulunamadı: ${cardId}`);
    k.DURUM = STATUS_TO[status];
    return this.card(k);
  }
  async orderReplacementCard(cardId: string, reason?: 'lost' | 'stolen' | 'damaged') {
    const k = this.db.kartlar.find((x) => x.KART_ID === cardId);
    if (!k) throw new Error(`Kart bulunamadı: ${cardId}`);
    const last4 = String(Math.floor(1000 + Math.random() * 9000));
    const kartId = `K-${700 + this.seq++}`;
    this.db.kartlar.push({
      ...k,
      KART_ID: kartId,
      KART_NO_SON4: last4,
      DURUM: 'A'
    });
    // The card system ships it: the customer can track it (card_delivery).
    const p2 = (n: number) => String(n).padStart(2, '0');
    const fmt = (x: Date, time: boolean) =>
      `${p2(x.getDate())}.${p2(x.getMonth() + 1)}.${x.getFullYear()}` +
      (time ? ` ${p2(x.getHours())}:${p2(x.getMinutes())}` : '');
    const eta = new Date(Date.now() + 3 * 86400000);
    this.db.gonderiler.push({
      GONDERI_NO: `GND-${Date.now().toString().slice(-8)}`,
      MUSTERI_NO: k.MUSTERI_NO,
      KART_ID: kartId,
      KART_SON4: last4,
      URUN: k.TIP === 'KREDI' ? 'Worldcard' : 'TLcard',
      NEDEN: reason === 'damaged' ? 'HASAR_YENI' : 'KAYIP_YENI',
      DURUM: 'HAZIRLANIYOR',
      KURYE: 'Yapı Kredi Kurye',
      TAKIP_NO: `YKK${Date.now().toString().slice(-10)}`,
      OLUSTURMA: fmt(new Date(), true),
      TAHMINI_TESLIM: fmt(eta, false),
      ILCE_IL: 'Kayıtlı adres'
    });
    return { newCardLast4: last4, etaBusinessDays: 3 };
  }
  async listTransactions(accountId: string, opts?: { days?: number }) {
    const since = Date.now() - (opts?.days ?? 30) * 86400000;
    return this.db.hareketler
      .filter((h) => h.HESAP_NO === accountId)
      .map((h) => this.tx(h))
      .filter((t) => new Date(t.postedAt).getTime() >= since)
      .sort((a, b) => b.postedAt.localeCompare(a.postedAt));
  }
  async getTransaction(id: string) {
    const h = this.db.hareketler.find((x) => x.HAREKET_ID === id);
    return h ? this.tx(h) : null;
  }
  async listTransfers(customerId: string) {
    const accounts = new Set(
      this.db.hesaplar.filter((h) => h.MUSTERI_NO === customerId).map((h) => h.HESAP_NO)
    );
    return this.db.transferler.filter((t) => accounts.has(t.HESAP_NO)).map((t) => this.transfer(t));
  }
  async createDispute(input: Omit<Dispute, 'id' | 'createdAt' | 'status' | 'notes'>) {
    const dispute: Dispute = {
      ...input,
      id: `ITZ-${String(this.seq++).padStart(5, '0')}`,
      createdAt: new Date().toISOString(),
      status: 'open',
      notes: []
    };
    this.disputes.unshift(dispute);
    return dispute;
  }
  async updateDispute(id: string, patch: Partial<Pick<Dispute, 'status'>> & { note?: string }) {
    const x = this.disputes.find((d) => d.id === id);
    if (!x) throw new Error(`İtiraz bulunamadı: ${id}`);
    if (patch.status) x.status = patch.status;
    if (patch.note) x.notes.push(patch.note);
    return x;
  }
  async listDisputes() {
    return this.disputes;
  }
  async postCredit(accountId: string, amount: Money, memo: string) {
    const h = this.db.hesaplar.find((x) => x.HESAP_NO === accountId);
    if (!h) throw new Error('Hesap yok');
    const k = Math.round(amount.amount * 100);
    h.BAKIYE_KURUS += k;
    h.KULLANILABILIR_KURUS += k;
    const p = (n: number) => String(n).padStart(2, '0');
    const n = new Date();
    this.db.hareketler.push({
      HAREKET_ID: `H-${9500 + this.seq++}`,
      HESAP_NO: accountId,
      ISLEM_TARIHI: `${p(n.getDate())}.${p(n.getMonth() + 1)}.${n.getFullYear()} ${p(n.getHours())}:${p(n.getMinutes())}`,
      ACIKLAMA: memo,
      KATEGORI: 'İade',
      TUTAR_KURUS: k,
      DURUM: 'K'
    });
  }
  async rawCustomerRecord(customerId: string) {
    return {
      musteri: this.db.musteriler.find((m) => m.MUSTERI_NO === customerId),
      hesaplar: this.db.hesaplar.filter((h) => h.MUSTERI_NO === customerId),
      kartlar: this.db.kartlar.filter((k) => k.MUSTERI_NO === customerId),
      kartHesaplari: this.db.kartHesaplari.filter((h) =>
        this.db.kartlar.some((k) => k.KART_ID === h.KART_ID && k.MUSTERI_NO === customerId)
      ),
      sifre: this.db.sifreler.find((x) => x.MUSTERI_NO === customerId),
      gonderiler: this.db.gonderiler.filter((g) => g.MUSTERI_NO === customerId),
      puan: this.db.puanlar.find((x) => x.MUSTERI_NO === customerId)
    };
  }
}

/** Core seed plus the collections module's customers, credit lines and overdue files. */
function withCollections(db: ReturnType<typeof seedTrCore>) {
  const c = seedTrCollections();
  db.musteriler.push(...c.musteriler);
  db.hesaplar.push(...c.hesaplar);
  db.kartlar.push(...c.kartlar);
  return { ...db, dosyalar: c.dosyalar, ...seedTrCards() };
}
