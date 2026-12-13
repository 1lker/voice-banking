import type { HesapKaydi, KartKaydi, MusteriKaydi } from './legacy-core';

/**
 * Simulated "tahsilat modülü" of the Turkish legacy core: overdue card files
 * with Turkish field names, kuruş and dd.MM.yyyy dates. The adapter maps it to
 * the canonical Delinquency shape, like every other core record.
 */
export interface TahsilatDosyasi {
  DOSYA_NO: string;
  MUSTERI_NO: string;
  HESAP_NO: string;
  KART_ID: string;
  URUN: string;
  GECIKEN_TUTAR_KURUS: number;
  ASGARI_ODEME_KURUS: number;
  TOPLAM_BORC_KURUS: number;
  SON_ODEME_TARIHI: string; // dd.MM.yyyy
  GECIKME_GUN: number;
  DOGUM_YILI: string;
  /** Aranmama talebi (company do-not-call list / İYS-style consent withdrawal). */
  ARANMAMA_TALEBI: boolean;
  ARANMAMA_NEDENI?: string;
  ARAMA_DENEMELERI: string[]; // ISO
  ITIRAZ_ACIK: boolean;
  SAAT_DILIMI: string;
}

export interface OdemeTaahhudu {
  TAAHHUT_NO: string;
  DOSYA_NO: string;
  TIP: 'SOZ' | 'TAKSIT';
  TUTAR_KURUS: number;
  ILK_ODEME: string; // dd.MM.yyyy
  TAKSIT_SAYISI: number;
  TAKSIT_TUTARI_KURUS: number;
  OLUSTURMA: string; // ISO
  CAGRI_ID?: string;
}

export interface SonucKaydi {
  KAYIT_NO: string;
  DOSYA_NO: string;
  MUSTERI_NO: string;
  SONUC_KODU: string;
  ACIKLAMA: string;
  ZAMAN: string;
  CAGRI_ID?: string;
  TAAHHUT_NO?: string;
}

const day = (daysAgo: number) => {
  const x = new Date(Date.now() - daysAgo * 86400000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(x.getDate())}.${p(x.getMonth() + 1)}.${x.getFullYear()}`;
};

export function seedTrCollections() {
  const musteriler: MusteriKaydi[] = [
    {
      MUSTERI_NO: '10773405',
      AD_SOYAD: 'Emre Arslan',
      GSM: '+905357778899',
      DIL_KODU: 'TR',
      SEGMENT_KODU: 'B',
      MUSTERI_BASLANGIC: '21.06.2019',
      UYARI_KODLARI: []
    },
    {
      MUSTERI_NO: '10811220',
      AD_SOYAD: 'Selin Koç',
      GSM: '+905362223344',
      DIL_KODU: 'TR',
      SEGMENT_KODU: 'B',
      MUSTERI_BASLANGIC: '05.11.2020',
      UYARI_KODLARI: []
    },
    {
      // Lives in Germany: his registered address is in Berlin, so the call window
      // is checked against Berlin time (two hours behind Istanbul in winter).
      MUSTERI_NO: '10835517',
      AD_SOYAD: 'Kemal Öztürk',
      GSM: '+4915112345678',
      DIL_KODU: 'TR',
      SEGMENT_KODU: 'B',
      MUSTERI_BASLANGIC: '17.08.2016',
      UYARI_KODLARI: []
    }
  ];
  const hesaplar: HesapKaydi[] = [
    {
      HESAP_NO: '7795010',
      MUSTERI_NO: '10773405',
      IBAN: 'TR740010009999905566778811',
      HESAP_TURU: 'KREDI',
      ACIKLAMA: 'Kredi Kartı',
      BAKIYE_KURUS: -3248000,
      KULLANILABILIR_KURUS: 0,
      DOVIZ: 'TL'
    },
    {
      HESAP_NO: '7796120',
      MUSTERI_NO: '10811220',
      IBAN: 'TR980010009999906677889922',
      HESAP_TURU: 'KREDI',
      ACIKLAMA: 'Kredi Kartı',
      BAKIYE_KURUS: -1874500,
      KULLANILABILIR_KURUS: 0,
      DOVIZ: 'TL'
    },
    {
      HESAP_NO: '7797340',
      MUSTERI_NO: '10835517',
      IBAN: 'TR210010009999907788001133',
      HESAP_TURU: 'KREDI',
      ACIKLAMA: 'Kredi Kartı',
      BAKIYE_KURUS: -2196000,
      KULLANILABILIR_KURUS: 0,
      DOVIZ: 'TL'
    }
  ];
  const kartlar: KartKaydi[] = [
    {
      KART_ID: 'K-733',
      MUSTERI_NO: '10773405',
      HESAP_NO: '7795010',
      KART_NO_SON4: '6604',
      MARKA: 'VISA',
      TIP: 'KREDI',
      DURUM: 'G'
    },
    {
      KART_ID: 'K-781',
      MUSTERI_NO: '10811220',
      HESAP_NO: '7796120',
      KART_NO_SON4: '1185',
      MARKA: 'MC',
      TIP: 'KREDI',
      DURUM: 'G'
    },
    {
      KART_ID: 'K-794',
      MUSTERI_NO: '10835517',
      HESAP_NO: '7797340',
      KART_NO_SON4: '3352',
      MARKA: 'TROY',
      TIP: 'KREDI',
      DURUM: 'G'
    }
  ];
  const dosyalar: TahsilatDosyasi[] = [
    {
      DOSYA_NO: 'THS-24017',
      MUSTERI_NO: '10773405',
      HESAP_NO: '7795010',
      KART_ID: 'K-733',
      URUN: 'Kredi Kartı',
      GECIKEN_TUTAR_KURUS: 845000,
      ASGARI_ODEME_KURUS: 845000,
      TOPLAM_BORC_KURUS: 3248000,
      SON_ODEME_TARIHI: day(34),
      GECIKME_GUN: 34,
      DOGUM_YILI: '1988',
      ARANMAMA_TALEBI: false,
      ARAMA_DENEMELERI: [new Date(Date.now() - 4 * 86400000).toISOString()],
      ITIRAZ_ACIK: false,
      SAAT_DILIMI: 'Europe/Istanbul'
    },
    {
      DOSYA_NO: 'THS-24031',
      MUSTERI_NO: '10811220',
      HESAP_NO: '7796120',
      KART_ID: 'K-781',
      URUN: 'Kredi Kartı',
      GECIKEN_TUTAR_KURUS: 412000,
      ASGARI_ODEME_KURUS: 412000,
      TOPLAM_BORC_KURUS: 1874500,
      SON_ODEME_TARIHI: day(19),
      GECIKME_GUN: 19,
      DOGUM_YILI: '1993',
      ARANMAMA_TALEBI: true,
      ARANMAMA_NEDENI:
        'Müşteri telefonla aranmak istemediğini bildirdi; yazılı bildirim tercih ediyor.',
      ARAMA_DENEMELERI: [],
      ITIRAZ_ACIK: false,
      SAAT_DILIMI: 'Europe/Istanbul'
    },
    {
      DOSYA_NO: 'THS-24046',
      MUSTERI_NO: '10835517',
      HESAP_NO: '7797340',
      KART_ID: 'K-794',
      URUN: 'Kredi Kartı',
      GECIKEN_TUTAR_KURUS: 520000,
      ASGARI_ODEME_KURUS: 520000,
      TOPLAM_BORC_KURUS: 2196000,
      SON_ODEME_TARIHI: day(22),
      GECIKME_GUN: 22,
      DOGUM_YILI: '1979',
      ARANMAMA_TALEBI: false,
      ARAMA_DENEMELERI: [],
      ITIRAZ_ACIK: false,
      SAAT_DILIMI: 'Europe/Berlin'
    }
  ];
  return { musteriler, hesaplar, kartlar, dosyalar };
}
