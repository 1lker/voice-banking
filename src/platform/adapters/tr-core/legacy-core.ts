/**
 * Simulated Turkish core banking system ("legacy core", Turkish field names,
 * kuruş integers, dd.MM.yyyy dates). Deliberately NOT our canonical shape.
 */

export interface MusteriKaydi {
  MUSTERI_NO: string;
  AD_SOYAD: string;
  GSM: string;
  DIL_KODU: 'TR' | 'EN';
  SEGMENT_KODU: 'B' | 'P' | 'K'; // bireysel, premium, kobi
  MUSTERI_BASLANGIC: string; // dd.MM.yyyy
  UYARI_KODLARI: string[];
}

export interface HesapKaydi {
  HESAP_NO: string;
  MUSTERI_NO: string;
  IBAN: string;
  HESAP_TURU: 'VADESIZ' | 'VADELI' | 'KREDI';
  ACIKLAMA: string;
  BAKIYE_KURUS: number;
  KULLANILABILIR_KURUS: number;
  DOVIZ: 'TL' | 'USD' | 'EUR';
}

export interface KartKaydi {
  KART_ID: string;
  MUSTERI_NO: string;
  HESAP_NO: string;
  KART_NO_SON4: string;
  MARKA: 'VISA' | 'MC' | 'TROY';
  TIP: 'BANKA' | 'KREDI';
  DURUM: 'A' | 'G' | 'KY' | 'CL' | 'YN'; // aktif, geçici kapalı, kayıp, çalıntı, yenilendi
}

export interface HareketKaydi {
  HAREKET_ID: string;
  HESAP_NO: string;
  KART_ID?: string;
  ISLEM_TARIHI: string; // dd.MM.yyyy HH:mm
  ACIKLAMA: string;
  KATEGORI: string;
  TUTAR_KURUS: number;
  DURUM: 'K' | 'B' | 'I'; // kesinleşti, bekliyor, iade
  MASRAF_KODU?: string;
}

export interface TransferKaydi {
  ISLEM_REF: string;
  HESAP_NO: string;
  KANAL: 'EFT' | 'FAST' | 'HAVALE' | 'SWIFT';
  YON: 'G' | 'C'; // giden, gelen
  KARSI_TARAF: string;
  KARSI_IBAN: string;
  TUTAR_KURUS: number;
  DOVIZ: 'TL';
  OLUSTURMA: string;
  DURUM: 'TAMAM' | 'ISLEMDE' | 'INCELEMEDE' | 'IADE' | 'ILERI_TARIHLI';
  DURUM_ACIKLAMA?: string;
  TAHMINI?: string;
}

const now = new Date();
function d(daysAgo: number, hour = 12, min = 0) {
  const x = new Date(now.getTime() - daysAgo * 86400000);
  x.setHours(hour, min, 0, 0);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(x.getDate())}.${p(x.getMonth() + 1)}.${x.getFullYear()} ${p(x.getHours())}:${p(x.getMinutes())}`;
}

export function seedTrCore() {
  const musteriler: MusteriKaydi[] = [
    {
      MUSTERI_NO: '10458821',
      AD_SOYAD: 'Ayşe Yılmaz',
      GSM: '+905321112233',
      DIL_KODU: 'TR',
      SEGMENT_KODU: 'B',
      MUSTERI_BASLANGIC: '14.03.2017',
      UYARI_KODLARI: []
    },
    {
      MUSTERI_NO: '10992310',
      AD_SOYAD: 'Mehmet Kaya',
      GSM: '+905334445566',
      DIL_KODU: 'TR',
      SEGMENT_KODU: 'K',
      MUSTERI_BASLANGIC: '02.09.2021',
      UYARI_KODLARI: ['DOLANDIRICILIK_IZLEME']
    }
  ];
  const hesaplar: HesapKaydi[] = [
    {
      HESAP_NO: '7781001',
      MUSTERI_NO: '10458821',
      IBAN: 'TR320010009999901234567890',
      HESAP_TURU: 'VADESIZ',
      ACIKLAMA: 'Vadesiz TL',
      BAKIYE_KURUS: 4825075,
      KULLANILABILIR_KURUS: 4825075,
      DOVIZ: 'TL'
    },
    {
      HESAP_NO: '7781002',
      MUSTERI_NO: '10458821',
      IBAN: 'TR560010009999901234567891',
      HESAP_TURU: 'KREDI',
      ACIKLAMA: 'Kredi Kartı',
      BAKIYE_KURUS: -1236040,
      KULLANILABILIR_KURUS: 6263960,
      DOVIZ: 'TL'
    },
    {
      HESAP_NO: '7790551',
      MUSTERI_NO: '10992310',
      IBAN: 'TR110010009999907788990011',
      HESAP_TURU: 'VADESIZ',
      ACIKLAMA: 'Ticari Vadesiz',
      BAKIYE_KURUS: 21550000,
      KULLANILABILIR_KURUS: 21550000,
      DOVIZ: 'TL'
    }
  ];
  const kartlar: KartKaydi[] = [
    {
      KART_ID: 'K-501',
      MUSTERI_NO: '10458821',
      HESAP_NO: '7781001',
      KART_NO_SON4: '4417',
      MARKA: 'TROY',
      TIP: 'BANKA',
      DURUM: 'A'
    },
    {
      KART_ID: 'K-502',
      MUSTERI_NO: '10458821',
      HESAP_NO: '7781002',
      KART_NO_SON4: '9031',
      MARKA: 'VISA',
      TIP: 'KREDI',
      DURUM: 'A'
    },
    {
      KART_ID: 'K-610',
      MUSTERI_NO: '10992310',
      HESAP_NO: '7790551',
      KART_NO_SON4: '2280',
      MARKA: 'MC',
      TIP: 'BANKA',
      DURUM: 'A'
    }
  ];
  const hareketler: HareketKaydi[] = [
    {
      HAREKET_ID: 'H-9001',
      HESAP_NO: '7781002',
      KART_ID: 'K-502',
      ISLEM_TARIHI: d(1, 21, 14),
      ACIKLAMA: 'GLBL*DIGITALSRV IST',
      KATEGORI: 'Dijital',
      TUTAR_KURUS: -189900,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9002',
      HESAP_NO: '7781002',
      KART_ID: 'K-502',
      ISLEM_TARIHI: d(2, 13, 2),
      ACIKLAMA: 'MIGROS KADIKOY',
      KATEGORI: 'Market',
      TUTAR_KURUS: -84250,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9003',
      HESAP_NO: '7781002',
      KART_ID: 'K-502',
      ISLEM_TARIHI: d(3, 19, 40),
      ACIKLAMA: 'YEMEKSEPETI',
      KATEGORI: 'Yemek',
      TUTAR_KURUS: -42600,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9004',
      HESAP_NO: '7781002',
      ISLEM_TARIHI: d(4, 0, 5),
      ACIKLAMA: 'KART YILLIK UCRETI',
      KATEGORI: 'Ücret',
      TUTAR_KURUS: -75000,
      DURUM: 'K',
      MASRAF_KODU: 'KART_AIDAT'
    },
    {
      HAREKET_ID: 'H-9005',
      HESAP_NO: '7781002',
      KART_ID: 'K-502',
      ISLEM_TARIHI: d(6, 10, 22),
      ACIKLAMA: 'SHELL ATASEHIR',
      KATEGORI: 'Akaryakıt',
      TUTAR_KURUS: -215000,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9006',
      HESAP_NO: '7781002',
      KART_ID: 'K-502',
      ISLEM_TARIHI: d(9, 15, 0),
      ACIKLAMA: 'TRENDYOL',
      KATEGORI: 'Alışveriş',
      TUTAR_KURUS: -318990,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9007',
      HESAP_NO: '7781001',
      ISLEM_TARIHI: d(5, 9, 0),
      ACIKLAMA: 'MAAS ODEMESI',
      KATEGORI: 'Gelir',
      TUTAR_KURUS: 6500000,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9008',
      HESAP_NO: '7781001',
      ISLEM_TARIHI: d(5, 11, 30),
      ACIKLAMA: 'EFT UCRETI',
      KATEGORI: 'Ücret',
      TUTAR_KURUS: -1250,
      DURUM: 'K',
      MASRAF_KODU: 'EFT_MASRAF'
    },
    {
      HAREKET_ID: 'H-9009',
      HESAP_NO: '7781001',
      KART_ID: 'K-501',
      ISLEM_TARIHI: d(7, 18, 45),
      ACIKLAMA: 'ATM BASKA BANKA',
      KATEGORI: 'Nakit',
      TUTAR_KURUS: -100000,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9010',
      HESAP_NO: '7781001',
      ISLEM_TARIHI: d(7, 18, 46),
      ACIKLAMA: 'ATM KOMISYONU',
      KATEGORI: 'Ücret',
      TUTAR_KURUS: -1750,
      DURUM: 'K',
      MASRAF_KODU: 'ATM_DIGER'
    },
    {
      HAREKET_ID: 'H-9011',
      HESAP_NO: '7781001',
      ISLEM_TARIHI: d(12, 8, 0),
      ACIKLAMA: 'HESAP ISLETIM UCRETI',
      KATEGORI: 'Ücret',
      TUTAR_KURUS: -2500,
      DURUM: 'K',
      MASRAF_KODU: 'HESAP_ISLETIM'
    },
    {
      // Demo: Ayşe already had one fee refunded this year (bank policy allows 1/year).
      HAREKET_ID: 'H-8990',
      HESAP_NO: '7781001',
      ISLEM_TARIHI: d(104, 10, 15),
      ACIKLAMA: 'FEE REFUND ATM_DIGER',
      KATEGORI: 'Ücret',
      TUTAR_KURUS: 1750,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9101',
      HESAP_NO: '7790551',
      KART_ID: 'K-610',
      ISLEM_TARIHI: d(1, 3, 12),
      ACIKLAMA: 'AMZN MKTP LU',
      KATEGORI: 'Alışveriş',
      TUTAR_KURUS: -1245000,
      DURUM: 'K'
    },
    {
      HAREKET_ID: 'H-9102',
      HESAP_NO: '7790551',
      ISLEM_TARIHI: d(2, 10, 0),
      ACIKLAMA: 'TEDARIKCI ODEMESI',
      KATEGORI: 'Ticari',
      TUTAR_KURUS: -4500000,
      DURUM: 'K'
    }
  ];
  const transferler: TransferKaydi[] = [
    {
      ISLEM_REF: 'EFT2026121100457',
      HESAP_NO: '7781001',
      KANAL: 'EFT',
      YON: 'G',
      KARSI_TARAF: 'Can Demir',
      KARSI_IBAN: 'TR640006200011100006299999',
      TUTAR_KURUS: 1500000,
      DOVIZ: 'TL',
      OLUSTURMA: d(0, 17, 25),
      DURUM: 'INCELEMEDE',
      DURUM_ACIKLAMA: 'Mesai sonrası tutar limit kontrolü',
      TAHMINI: d(-1, 10, 0)
    },
    {
      ISLEM_REF: 'FAST2026121000913',
      HESAP_NO: '7781001',
      KANAL: 'FAST',
      YON: 'G',
      KARSI_TARAF: 'Ev Sahibi - Kira',
      KARSI_IBAN: 'TR120001000099998888777766',
      TUTAR_KURUS: 2200000,
      DOVIZ: 'TL',
      OLUSTURMA: d(3, 9, 5),
      DURUM: 'TAMAM'
    },
    {
      ISLEM_REF: 'EFT2026120900101',
      HESAP_NO: '7781001',
      KANAL: 'EFT',
      YON: 'C',
      KARSI_TARAF: 'ABC Teknoloji A.Ş.',
      KARSI_IBAN: 'TR330004600099999999999999',
      TUTAR_KURUS: 6500000,
      DOVIZ: 'TL',
      OLUSTURMA: d(5, 9, 0),
      DURUM: 'TAMAM'
    },
    {
      ISLEM_REF: 'EFT2026121100988',
      HESAP_NO: '7790551',
      KANAL: 'EFT',
      YON: 'G',
      KARSI_TARAF: 'Yıldız Lojistik Ltd.',
      KARSI_IBAN: 'TR990012300000000012345678',
      TUTAR_KURUS: 4500000,
      DOVIZ: 'TL',
      OLUSTURMA: d(1, 16, 50),
      DURUM: 'IADE',
      DURUM_ACIKLAMA: 'Alıcı IBAN-isim uyuşmazlığı'
    }
  ];
  return { musteriler, hesaplar, kartlar, hareketler, transferler };
}

export function parseTrDate(s: string): string {
  const [date, time = '00:00'] = s.split(' ');
  const [dd, mm, yyyy] = date.split('.').map(Number);
  const [hh, mi] = time.split(':').map(Number);
  return new Date(yyyy, mm - 1, dd, hh, mi).toISOString();
}
