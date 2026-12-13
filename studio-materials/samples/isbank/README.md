---
source_url: https://www.isbank.com.tr/
retrieved: 2026-12-13
publisher: Türkiye İş Bankası
---

# Türkiye İş Bankası — kamuya açık kaynaklardan derleme paketi

Bu paket, ses tabanlı yapay zekâ platformunun yapılandırmaya derleyeceği kaynak belgeleri içerir.
Tüm bilgiler İş Bankası'nın kamuya açık sayfalarından ve PDF'lerinden 13.12.2026'da alınmıştır.
Metinler kaynaktan özetlenmiştir (tırnak içindekiler sayfadaki ifadelerdir). İç demo amaçlıdır;
üretimde kullanmadan önce her tutar kaynak URL'den yeniden doğrulanmalıdır.

## Dosyalar

| Dosya | İçerik | Ana kaynaklar |
|---|---|---|
| `procedures/ucret-ve-komisyonlar.md` | Kart yıllık ücretleri, faizler, ATM, havale/EFT/FAST, SWIFT, muafiyetler | [KKR SÖBF 19.11.2026](https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf), [Banka Kartı SÖBF](https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf), [Ürün ve Hizmet Ücretleri](https://www.isbank.com.tr/urun-ve-hizmet-ucretleri), [Ticari tarife PDF](https://www.isbank.com.tr/contentmanagement/Documents/urun-ve-hizmet-ucretleri/ticari-urun-ve-hizmet-ucretleri.pdf), [İşlem limit ve saatleri](https://www.isbank.com.tr/islem-limit-ve-saatleri), [FAST](https://www.isbank.com.tr/fast-anlik-para-transferi), [SSS 23](https://www.isbank.com.tr/sss-detay?parentId=23), [Ücretsiz transfer kampanyası](https://www.isbank.com.tr/kampanyalar/iscepten-is-bankali-olanlara-ucretsiz-para-transferi-ayricaligi) |
| `procedures/kayip-calinti-kart.md` | Bildirim kanalları, 150 TL / 24 saat sorumluluk, ATM'de sıkışan kart, yeni kart teslimatı | [SSS 16](https://www.isbank.com.tr/sss-detay?parentId=16), [SSS 30](https://www.isbank.com.tr/sss-detay?parentId=30), [Önemli Uyarılar](https://www.isbank.com.tr/onemli-uyarilar), [Telefon Şubesi](https://www.isbank.com.tr/telefon-subesi), [Çözüm Merkezi](https://www.isbank.com.tr/cozum-merkezi) |
| `procedures/harcama-itirazi.md` | Kanallar, 120/540 gün süreleri, 180 gün süreç, belgeler | [Ters İbraz blog](https://www.isbank.com.tr/blog/ters-ibraz-chargeback-nedir-ve-basvurusu-nasil-yapilir), [Önemli Uyarılar](https://www.isbank.com.tr/onemli-uyarilar), [Geri Bildirim Politikası](https://www.isbank.com.tr/bankamizi-taniyin/Documents/yatirimci-iliskileri/musteri-geri-bildirim-yonetimi-politikasi.pdf) |
| `procedures/musteri-hizmetleri-ve-sikayet.md` | 0850 724 0 724, menü kısayolları, şikâyet kanalları, yanıt süreleri, TBB Hakemliği, BDDK | [Telefon Şubesi](https://www.isbank.com.tr/telefon-subesi), [İletişim](https://www.isbank.com.tr/iletisim), [İletişim Formu](https://www.isbank.com.tr/iletisim-formu), [Geri Bildirim Politikası](https://www.isbank.com.tr/bankamizi-taniyin/Documents/yatirimci-iliskileri/musteri-geri-bildirim-yonetimi-politikasi.pdf) |
| `kb/sss.md` | Kart, transfer (EFT saatleri, FAST), ATM, İşCep, şifre blokesi SSS | [SSS](https://www.isbank.com.tr/sss), [SSS 16](https://www.isbank.com.tr/sss-detay?parentId=16), [SSS 18](https://www.isbank.com.tr/sss-detay?parentId=18), [SSS 25](https://www.isbank.com.tr/sss-detay?parentId=25), [İşlem limit ve saatleri](https://www.isbank.com.tr/islem-limit-ve-saatleri) |
| `brand.md` | Logo URL'leri, renkler (resmi olmayan türetim), Maxi asistanı | [Ana sayfa](https://www.isbank.com.tr/), [Maxi](https://www.isbank.com.tr/maxi), [Maxi bülteni 2021](https://www.isbank.com.tr/bankamizi-taniyin/is-bankasinin-kisisel-asistani-maxi-400-den-fazla-yetenegi-ile-55-milyondan-fazla-diyalog-gerceklestirdi), [Brandfetch isbank.de](https://brandfetch.com/isbank.de) |

## Sentetik/test ortamı dosyaları

Banka çağrı transkripti ve test ortamı erişimi paylaşmadığı için aşağıdaki dosyalar **sentetiktir** (demo amaçlı üretilmiştir, bankadan gelmemiştir). Şekilleri Kapadokya referans paketiyle birebir aynıdır; böylece aynı adaptör eşlemesi değişmeden çalışır. Paket **transkript içermez**.

| Dosya | Durum | Not |
|---|---|---|
| `api/sandbox-export.json` | Sentetik | 5 kurgusal müşteri (IS-1072xxxx), hesap, kart, hareket, transfer. Tutarlar kuruş. Kart adları (Maximum, Maximum Genç, Maximum Ticari, Maximiles, Maximiles Black) ve ücret tutarları (yıllık ücret 1.471 / 2.219 / 4.964 TL, ortak ATM %1,15 + 1,05 TL, EFT/FAST 7,97 TL, SWIFT internet 745 TL) `procedures/ucret-ve-komisyonlar.md` içindeki yayımlanmış tarifeden alınmıştır; müşteriler, IBAN'lar ve işlemler kurgusaldır. |
| `api/openapi.yaml` | Sentetik | "İş Bankası Test Ortamı Çekirdek Bankacılık API (sentetik, demo)": bankanın gerçek API'si değildir, Kapadokya şemasıyla aynı yol ve alan adlarını kullanan yer tutucudur. Ücret kodları: `KART_AIDAT`, `ORTAK_ATM`, `EFT_UCRETI`, `FAST_UCRETI`, `SWIFT_UCRETI`. |
| `crm/call-reasons.csv` | Sentetik | 20 çağrı nedeni kodu. **Aylık hacimler ve ortalama görüşme süreleri uydurmadır**; bankanın gerçek CRM verisi değildir. `ivr_path` sütununda yalnızca 1 (kart kaybı / şüpheli işlem) ve 4-1 (şifre işlemleri) kamuya açık sayfalardan alınmıştır, diğer yollar uydurmadır. Bu pakette ayrı bir IVR dosyası yoktur. |
| `scenarios/bank-test-scenarios.csv` | Sentetik | 20 kabul testi senaryosu (ISB-QA-001..020; 16 TR, 4 EN), yalnızca sandbox müşterileri. |

Gerçek kamuya açık belgeler (değiştirilmedi): `procedures/*.md`, `kb/sss.md`, `brand.md` (her birinde `source_url` ön bilgisi var).

Logo: `public/banks/isbank/logo.svg`, GitHub'daki açık kaynak bir projeden (czaydev/better-payment, `apps/web/public/brand/banks/is-bankasi.svg`) alınmıştır; bankanın resmi alan adından indirilmemiştir, üretimden önce resmi dosyayla değiştirilmelidir.

## Bulunamayanlar

Aşağıdakiler kamuya açık kaynaklarda bulunamadı veya okunamadı; **uydurulmamıştır**, demo
yapılandırmasında "bilinmiyor / müşteri temsilcisine yönlendir" olarak ele alınmalıdır:

- **Bireysel hesap işletim ücreti** tutarı ve muafiyet koşulları (ilgili sayfa yalnızca ücret
  tablosuna yönlendiriyor; tablonun bireysel sekmesi okunamadı).
- **Bireysele özgü havale/EFT/FAST ücret tablosu**: yayımlanan para aktarma tutarları "Ticari Ürün ve
  Hizmet Ücretleri" başlığı altında; bireysel için ayrı tablo doğrulanamadı.
- **Başka banka ATM'si** için kesin bireysel ücret: yalnızca "Ortak ATM" (%1,15 + 1,05 / 1,58 TL)
  satırları mevcut.
- **Çözüm Merkezi çalışma saatleri** (sayfalarda belirtilmemiş).
- Telefonda **kimlik doğrulama akışının** tam adımları, kart kapatma türleri (geçici/kalıcı) ve iç
  bloke kodları.
- Harcama itirazında **geçici iade** uygulaması ve kart şemasına göre itiraz kodları.
- Bankanın kendi **günlük kart harcama / şüpheli işlem limitleri** ve dolandırıcılık skorlama
  kuralları (iç bilgi).
- **Resmi kurumsal kimlik kılavuzu** ve resmi hex renk kodları (yalnızca üçüncü taraf türetimi var).
- Resmi renk kodları yayımlanmamış; logo public/banks/isbank/logo.svg (kamuya açık bir GitHub deposundan).
- Tüketici Hakem Heyeti ve TCMB başvuru yolları İş Bankası sayfalarında anılmıyor (yalnızca TBB
  Hakemliği ve BDDK iletişim bilgisi var).
- Geçmiş çağrı kayıtları / transkriptler: kamuya açık değildir.

## Tarih notları
- KKR SÖBF (19.11.2026): faizler 01.06.2026, ücretler **04.01.2027** itibarıyla geçerli olarak
  belirtilmiştir.
- Banka Kartı SÖBF tarihi 04.02.2025; yenileme ücreti (105 TL) güncelliği doğrulanmalıdır.
- Ters ibraz blog yazısı 08.08.2024 tarihlidir.
