import type { Delinquency, Disposition, Money, PaymentArrangement } from '../../domain/types';
import type { CollectionsPort } from '../types';
import {
  seedTrCollections,
  type OdemeTaahhudu,
  type SonucKaydi,
  type TahsilatDosyasi
} from './collections-module';
import type { KartKaydi, MusteriKaydi } from './legacy-core';

const kurus = (k: number): Money => ({ amount: k / 100, currency: 'TRY' });
const toKurus = (m: Money) => Math.round(m.amount * 100);
const trDate = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}.${m}.${y}`;
};
const isoDate = (tr: string) => {
  const [d, m, y] = tr.split('.');
  return `${y}-${m}-${d}`;
};

/** Maps the TR core's tahsilat modülü to the canonical collections port. */
export class TrCollections implements CollectionsPort {
  private taahhutler: OdemeTaahhudu[] = [];
  private sonuclar: SonucKaydi[] = [];
  private seq = 1;
  constructor(
    private db: {
      dosyalar: TahsilatDosyasi[];
      musteriler: MusteriKaydi[];
      kartlar: KartKaydi[];
    }
  ) {}

  private map(f: TahsilatDosyasi): Delinquency {
    const m = this.db.musteriler.find((x) => x.MUSTERI_NO === f.MUSTERI_NO)!;
    const k = this.db.kartlar.find((x) => x.KART_ID === f.KART_ID);
    const t = [...this.taahhutler].reverse().find((x) => x.DOSYA_NO === f.DOSYA_NO);
    return {
      caseId: f.DOSYA_NO,
      customerId: f.MUSTERI_NO,
      customerName: m.AD_SOYAD,
      phone: m.GSM,
      timezone: f.SAAT_DILIMI,
      preferredLanguage: m.DIL_KODU === 'EN' ? 'en' : 'tr',
      accountId: f.HESAP_NO,
      product: f.URUN,
      cardLast4: k?.KART_NO_SON4,
      overdue: kurus(f.GECIKEN_TUTAR_KURUS),
      minimumDue: kurus(f.ASGARI_ODEME_KURUS),
      totalBalance: kurus(f.TOPLAM_BORC_KURUS),
      daysPastDue: f.GECIKME_GUN,
      dueDate: isoDate(f.SON_ODEME_TARIHI),
      verification: { yearOfBirth: f.DOGUM_YILI },
      doNotCall: f.ARANMAMA_TALEBI,
      doNotCallReason: f.ARANMAMA_NEDENI,
      attempts: [...f.ARAMA_DENEMELERI],
      openDispute: f.ITIRAZ_ACIK,
      arrangement: t ? this.mapArrangement(t) : undefined
    };
  }
  private mapArrangement(t: OdemeTaahhudu): PaymentArrangement {
    return {
      id: t.TAAHHUT_NO,
      caseId: t.DOSYA_NO,
      type: t.TIP === 'SOZ' ? 'promise_to_pay' : 'installment_plan',
      amount: kurus(t.TUTAR_KURUS),
      firstPaymentDate: isoDate(t.ILK_ODEME),
      installments: t.TAKSIT_SAYISI,
      installmentAmount: kurus(t.TAKSIT_TUTARI_KURUS),
      createdAt: t.OLUSTURMA,
      callId: t.CAGRI_ID
    };
  }
  private file(caseId: string) {
    const f = this.db.dosyalar.find((x) => x.DOSYA_NO === caseId);
    if (!f) throw new Error(`no collections file ${caseId}`);
    return f;
  }

  async listCases() {
    return this.db.dosyalar.map((f) => this.map(f));
  }
  async getCase(customerId: string) {
    const f = this.db.dosyalar.find((x) => x.MUSTERI_NO === customerId);
    return f ? this.map(f) : null;
  }
  async recordAttempt(caseId: string, at: string) {
    this.file(caseId).ARAMA_DENEMELERI.push(at);
  }
  async recordArrangement(input: Omit<PaymentArrangement, 'id' | 'createdAt'>) {
    const t: OdemeTaahhudu = {
      TAAHHUT_NO: `TAH-${String(this.seq++).padStart(5, '0')}`,
      DOSYA_NO: input.caseId,
      TIP: input.type === 'promise_to_pay' ? 'SOZ' : 'TAKSIT',
      TUTAR_KURUS: toKurus(input.amount),
      ILK_ODEME: trDate(input.firstPaymentDate),
      TAKSIT_SAYISI: input.installments,
      TAKSIT_TUTARI_KURUS: toKurus(input.installmentAmount),
      OLUSTURMA: new Date().toISOString(),
      CAGRI_ID: input.callId
    };
    this.taahhutler.push(t);
    return this.mapArrangement(t);
  }
  async recordDisposition(input: Omit<Disposition, 'id' | 'at'>) {
    const s: SonucKaydi = {
      KAYIT_NO: `SNC-${String(this.seq++).padStart(5, '0')}`,
      DOSYA_NO: input.caseId,
      MUSTERI_NO: input.customerId,
      SONUC_KODU: input.code,
      ACIKLAMA: input.note,
      ZAMAN: new Date().toISOString(),
      CAGRI_ID: input.callId,
      TAAHHUT_NO: input.arrangementId
    };
    this.sonuclar.unshift(s);
    if (input.code === 'CEASE_CONTACT') {
      const f = this.file(input.caseId);
      f.ARANMAMA_TALEBI = true;
      f.ARANMAMA_NEDENI = input.note || 'Görüşmede aranmama talebi';
    }
    if (input.code === 'DISPUTE') this.file(input.caseId).ITIRAZ_ACIK = true;
    return this.mapDisposition(s);
  }
  private mapDisposition(s: SonucKaydi): Disposition {
    return {
      id: s.KAYIT_NO,
      caseId: s.DOSYA_NO,
      customerId: s.MUSTERI_NO,
      code: s.SONUC_KODU as Disposition['code'],
      note: s.ACIKLAMA,
      at: s.ZAMAN,
      callId: s.CAGRI_ID,
      arrangementId: s.TAAHHUT_NO
    };
  }
  async listDispositions() {
    return this.sonuclar.map((s) => this.mapDisposition(s));
  }
  async reset() {
    this.db.dosyalar.splice(0, this.db.dosyalar.length, ...seedTrCollections().dosyalar);
    this.taahhutler = [];
    this.sonuclar = [];
  }
  async rawCase(customerId: string) {
    const f = this.db.dosyalar.find((x) => x.MUSTERI_NO === customerId);
    if (!f) return null;
    return {
      TAHSILAT_DOSYASI: f,
      TAAHHUTLER: this.taahhutler.filter((t) => t.DOSYA_NO === f.DOSYA_NO),
      SONUCLAR: this.sonuclar.filter((s) => s.DOSYA_NO === f.DOSYA_NO)
    };
  }
}
