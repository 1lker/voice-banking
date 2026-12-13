---
retrieved: 2026-12-13
publisher: Yapı Kredi Bankası (kamuya açık kaynaklar)
---

# Yapı Kredi Bankası — kamuya açık kaynaklardan derleme paketi

Tüm içerik 2026-12-13 tarihinde kamuya açık sayfalardan derlenmiştir. Sayfalar çok uzun olduğu için bazı bölümler birebir değil, anlamı korunarak aktarılmıştır; sayılar ve tarihler kaynaktaki gibidir. Uydurulmuş değer yoktur; bulunamayanlar aşağıda listelenmiştir.

## Dosyalar

| Dosya | İçerik | Kaynaklar |
|---|---|---|
| procedures/ucret-ve-komisyonlar.md | Kart aidatları, FAST/EFT/havale, ortak ATM, hesap işletim, ekstre, SWIFT ücretleri | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri ; https://www.yapikredi.com.tr/medium/file/urun-ve-hizmet_71681/view |
| procedures/kayip-calinti-kart.md | Kayıp/çalıntı hattı, ATM'de kalan kart, yeni kart, yenileme ücreti, yasal sorumluluk | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/guvenlik/atmde-guvenlik ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/musteri-iletisim-merkezi/ ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldcard-/6688 ; https://www.lexpera.com.tr/mevzuat/kanunlar/banka-kartlari-ve-kredi-kartlari-kanunu-5464 |
| procedures/harcama-itirazi.md | "Harcama İtirazım Var" formu, kanallar, yasal 10/20 gün süreleri | https://www.yapikredi.com.tr/memnuniyetiniz-icin-buradayiz/bize-yazin ; https://www.lexpera.com.tr/mevzuat/kanunlar/banka-kartlari-ve-kredi-kartlari-kanunu-5464 |
| procedures/musteri-hizmetleri-ve-sikayet.md | 444 0 444 / 0850 222 0 444, IVR kısayolları, şikâyet kanalları, KEP, TBB Hakem Heyeti | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/musteri-iletisim-merkezi/ ; https://www.yapikredi.com.tr/memnuniyetiniz-icin-buradayiz/bize-yazin ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sifre-islemleri/sifre-merkezi |
| kb/sss.md | EFT/FAST saat ve limitleri, şifre işlemleri, Worldcard SSS | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/islem-limit-ve-saatleri ; https://www.yapikredi.com.tr/bireysel-bankacilik/odemeler-ve-hizmetler/fonlarin-anlik-transferi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/internet-subesi/genel/6836 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sifre-islemleri/sifre-merkezi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldcard-/6688 |
| brand.md | Unvan, logo URL'leri, renkler (resmi değil), BankacıBot / Akıllı Asistan | https://www.yapikredi.com.tr/ ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/akilli-servisler/akilli-asistan ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/bireysel-ihtiyaclariniz-icin/yapi-kredi-bankacibot ; https://www.yapikredi.com.tr/llms.txt ; https://madegooddesigns.com/yapi-kredi-brand-guidelines/ |

## Sentetik/test ortamı dosyaları

Banka çağrı transkripti ve test ortamı erişimi paylaşmadığı için aşağıdaki dosyalar **sentetiktir** (demo amaçlı üretilmiştir, bankadan gelmemiştir). Şekilleri Kapadokya referans paketiyle birebir aynıdır; böylece aynı adaptör eşlemesi değişmeden çalışır. Paket **transkript içermez**.

| Dosya | Durum | Not |
|---|---|---|
| `api/sandbox-export.json` | Sentetik | 6 kurgusal müşteri (YK-2045xxxx), hesap, kart, hareket, transfer. Tutarlar kuruş. Kart adları (Worldcard, World Gold, World Platinum, Adios, Adios Premium, Play, World Business) ve ücret tutarları (aidat 1.107 / 1.258 / 2.150 TL, ortak ATM %1,15 + 1,04 TL, EFT/FAST 7,97 / 15,96 TL, SWIFT 1.238,09 TL) `procedures/ucret-ve-komisyonlar.md` içindeki yayımlanmış tarifeden alınmıştır; müşteriler, IBAN'lar ve işlemler kurgusaldır. |
| `api/openapi.yaml` | Sentetik | "Yapı Kredi Test Ortamı Çekirdek Bankacılık API (sentetik, demo)": bankanın gerçek API'si değildir, Kapadokya şemasıyla aynı yol ve alan adlarını kullanan yer tutucudur. Ücret kodları: `KART_AIDAT`, `ORTAK_ATM`, `EFT_UCRETI`, `FAST_UCRETI`, `SWIFT_UCRETI`. |
| `crm/call-reasons.csv` | Sentetik | 29 çağrı nedeni kodu. **Aylık hacimler ve ortalama görüşme süreleri uydurmadır** (büyük bir banka için makul büyüklükte, toplam ≈900 bin/ay); bankanın gerçek CRM verisi değildir. |
| `ivr/ivr-menu.yaml` | Kısmen gerçek | 444 0 444 kısayolları 0 (Kayıp/Çalıntı), 3-1, 3-2, 3-3 (şifre) ve 4-1 (internet şubesi teknik destek) kamuya açık sayfalardan alınmıştır; diğer tüm dallar ve istem metinleri uydurmadır (dosya başındaki yorumda listelidir). |
| `scenarios/bank-test-scenarios.csv` | Sentetik | 40 kabul testi senaryosu (YKB-QA-001..040; 34 TR, 6 EN), yalnızca sandbox müşterileri. YKB-QA-034 bilinçli bir spesifikasyon çelişkisidir ("QA beklentisi:" ile başlar). |

Gerçek kamuya açık belgeler (değiştirilmedi): `procedures/*.md`, `kb/sss.md`, `brand.md` (her birinde `source_url` ön bilgisi var).

Logo: `public/banks/yapikredi/logo.svg`, GitHub'daki açık kaynak bir projeden (czaydev/better-payment, `apps/web/public/brand/banks/yapi-kredi.svg`) alınmıştır; bankanın resmi alan adından indirilmemiştir, üretimden önce resmi dosyayla değiştirilmelidir.

## Bulunamayanlar

Platform bu kalemleri "bankaya sorulacak" olarak işaretlemelidir:

1. **Harcama itirazı iç kuralları:** otomatik onay / tutar eşiği, geçici iade (chargeback süresince askıya alma), istenen belge listesi, kart şemalarının gün cinsinden süreleri, sonuç bildirimi metinleri.
2. **Kayıp/çalıntı:** yeni kartın teslim süresi (yalnızca "en kısa sürede"), mobil uygulamada self-servis kart kapatma adımları, bildirim sonrası sorumluluk ifadesinin banka metni. 5464 md. 12'deki 150 TL sınırının güncelliği teyit edilmeli.
3. **Şifre blokajı:** kaç hatalı denemede bloke olduğu ve blokajın nasıl/ne zaman kalktığı.
4. **Müşteri hizmetleri:** canlı temsilci çalışma saatleri, Bize Yazın yanıt süresi taahhüdü, şikâyet eskalasyon basamakları ve iç SLA'lar; Tüketici Hakem Heyeti / BDDK yönlendirme metni (sitede yalnızca "TBB - Hakem Heyeti" ve "BDDK Duyuruları" bağlantıları var).
5. **Ücretler:** kart aidatı iadesi/muafiyet koşulları, kayıp/çalıntıya özel kart yenileme ücreti (yalnızca "bankaya maliyeti kadar"), FAST'ın şube/ATM kanal ücretleri. Hesap işletim ücreti yayımlanmamış ("-").
6. **Transfer:** günlük toplam limitler ve limit artırma yöntemi; EFT başlangıç saati iki sayfada farklı (08:30 vs 09:00).
7. **Marka:** resmi renk kodları (hex/Pantone) yayımlanmamış; demo renkleri resmi olmayan bir yorumdan alındı. Site geneli slogan doğrulanamadı.
8. **Gerçek çağrı verisi:** eski çağrı kayıtları/transkriptler, senaryo dağılımı, iç prosedür el kitapları kamuya açık değildir.
