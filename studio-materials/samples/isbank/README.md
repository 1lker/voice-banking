---
source_url: https://www.isbank.com.tr/
retrieved: 2026-12-13
publisher: Türkiye İş Bankası (kamuya açık kaynaklar + banka tarafından sağlanan operasyon dosyaları)
---

# Türkiye İş Bankası — Deployment Studio kaynak paketi

Paket iki gruptan oluşur: İş Bankası'nın web sitesinde yayımlanan **kamuya açık belgeler** ve bankanın operasyon ekiplerinden gelen **CRM, IVR, test senaryosu ve test ortamı API** dosyaları. Paket çağrı transkripti içermez (KVKK gereği banka paylaşmadı; shadow mode canlı çağrıları yerinde okur).

## Dosya özeti

| Klasör | Dosya sayısı | İçerik |
|---|---|---|
| procedures/ | 12 | Prosedürler, ücret tarifeleri (kredi kartı, mevduat/ATM, para transferi, krediler), şifre / ATM güvenliği / şüpheli işlem / yurt dışı kart kullanımı |
| kb/ | 35 | Bilgi bankası makaleleri (soru-cevap, toplam 215 soru) |
| ivr/ | 1 | IVR menü ağacı: 9 ana dal, 82 yaprak, 2–4 seviye, İngilizce menü |
| crm/ | 1 | 83 çağrı nedeni kodu, aylık ≈1,75 milyon çağrı |
| scenarios/ | 1 | 103 kabul testi senaryosu (85 TR, 18 EN) |
| api/ | 2 | Test ortamı OpenAPI 3.0 tanımı (46 yol, 49 işlem) + sandbox veri dökümü |
| brand.md | 1 | Unvan, logo, renkler (resmi olmayan), Maxi dijital asistanı |

## Kamuya açık belgeler

Tüm içerik 2026-12-13 tarihinde aşağıdaki sayfalardan derlenmiştir. Sayfalar uzun olduğu için yanıtlar anlamı korunarak aktarılmıştır; sayılar, telefon numaraları, tuşlamalar ve menü yolları kaynaktaki gibidir. Uydurulmuş değer yoktur; çekilemeyen veya yayımlanmamış konular "Bulunamayanlar"da listelidir. Her dosyada `source_url` ön bilgisi vardır.

### Prosedürler ve ücret tarifeleri (procedures/)

| Dosya | İçerik | Kaynak |
|---|---|---|
| procedures/atm-guvenligi.md | Bankamatik (ATM) güvenliği, kart ve para sıkışması | https://www.isbank.com.tr/guvenlik-ipuclari ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/sss-detay?parentId=16 |
| procedures/harcama-itirazi.md | Harcama itirazı: kanallar, 120/540 gün süreleri, 180 gün süreç, belgeler | https://www.isbank.com.tr/blog/ters-ibraz-chargeback-nedir-ve-basvurusu-nasil-yapilir ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/sss-detay?parentId=30 ; https://www.isbank.com.tr/bankamizi-taniyin/Documents/yatirimci-iliskileri/musteri-geri-bildirim-yonetimi-politikasi.pdf |
| procedures/kayip-calinti-kart.md | Kayıp / çalıntı kart: bildirim kanalları, 150 TL / 24 saat sorumluluk, ATM'de sıkışan kart | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/sss-detay?parentId=30 ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/cozum-merkezi ; https://www.isbank.com.tr/maxi |
| procedures/musteri-hizmetleri-ve-sikayet.md | Müşteri hizmetleri ve şikâyet: 0850 724 0 724, kısayollar, şikâyet kanalları, TBB Hakemliği, BDDK | https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/cozum-merkezi ; https://www.isbank.com.tr/iletisim ; https://www.isbank.com.tr/iletisim-formu ; https://www.isbank.com.tr/bankamizi-taniyin/Documents/yatirimci-iliskileri/musteri-geri-bildirim-yonetimi-politikasi.pdf |
| procedures/sifre-islemleri.md | Şifre işlemleri (Müşteri Şifresi, Ticari Şifre, kart şifresi) | https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi ; https://www.isbank.com.tr/onemli-uyarilar |
| procedures/supheli-islem-ve-dolandiricilik.md | Şüpheli işlem ve dolandırıcılık bildirimi | https://www.isbank.com.tr/dolandiricilik-yontemleri ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/aciklamalar |
| procedures/ucret-bireysel-krediler.md | Ücret tarifesi — Bireysel krediler (tahsis, ekspertiz, ipotek, erken ödeme) | https://www.isbank.com.tr/urun-ve-hizmet-ucretleri ; https://www.isbank.com.tr/sss-detay?parentId=17 |
| procedures/ucret-kredi-karti.md | Ücret tarifesi — Kredi kartları (yıllık ücret, nakit avans, ortak ATM, faiz) | https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf ; https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/sss-detay?parentId=23 ; https://www.isbank.com.tr/aciklamalar |
| procedures/ucret-mevduat-ve-atm.md | Ücret tarifesi — Mevduat, Bankamatik Kartı ve ATM kullanımı | https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf ; https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/sss-detay?parentId=17 |
| procedures/ucret-para-transferi.md | Ücret tarifesi — Para aktarma (havale, EFT, FAST, SWIFT) | https://www.isbank.com.tr/urun-ve-hizmet-ucretleri ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/fast-anlik-para-transferi ; https://www.isbank.com.tr/yurt-disinda-bankacilik-islemleri |
| procedures/ucret-ve-komisyonlar.md | Ücret ve komisyonlar (özet): kart yıllık ücretleri, faizler, ATM, havale/EFT/FAST, SWIFT, muafiyetler | https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri ; https://www.isbank.com.tr/contentmanagement/Documents/urun-ve-hizmet-ucretleri/ticari-urun-ve-hizmet-ucretleri.pdf ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/fast-anlik-para-transferi ; https://www.isbank.com.tr/sss-detay?parentId=23 ; https://www.isbank.com.tr/kampanyalar/iscepten-is-bankali-olanlara-ucretsiz-para-transferi-ayricaligi |
| procedures/yurt-disi-kart-kullanimi.md | Kartların yurt dışında kullanımı | https://www.isbank.com.tr/yurt-disinda-bankacilik-islemleri ; https://www.isbank.com.tr/aciklamalar ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf ; https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi |

Temel ücretler (kaynak dosya):
- Maximum Klasik yıllık ücret **1.471,00 TL**, Maximiles **2.219,00 TL** (vergiler hariç; 04 Ocak 2027 itibarıyla) — `procedures/ucret-kredi-karti.md`
- Başka banka (ortak) ATM nakit çekim **%1,15 + 1,05 TL** ("TEK ATM": %1,15 + 1,58 TL) — `procedures/ucret-mevduat-ve-atm.md`
- EFT/FAST İnternet/Mobil 0–8.300 TL **7,97 TL** (Şube/Çözüm Merkezi 39,87 TL); havale İnternet/Mobil 3,99 TL — `procedures/ucret-para-transferi.md`
- Giden SWIFT İnternet/İşCep 0–10.000 TL **745 TL**, şube **2.170 TL** — `procedures/ucret-para-transferi.md`

### Bilgi bankası (kb/)

| Dosya | İçerik | Kaynak |
|---|---|---|
| kb/atm-bankamatik-islemleri.md | Bankamatik (ATM) işlemleri (9 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/islem-limit-ve-saatleri |
| kb/banka-karti-bankamatik.md | Bankamatik Kartı (banka kartı) (7 soru) | https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi ; https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf |
| kb/cozum-merkezi-telefon-subesi.md | Çözüm Merkezi / Telefon Şubesi (0850 724 0 724) (7 soru) | https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/sss-detay?parentId=24 ; https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/fatura-odemeleri.md | Fatura ödemeleri ve otomatik ödeme (7 soru) | https://www.isbank.com.tr/sss-detay?parentId=21 ; https://www.isbank.com.tr/islem-limit-ve-saatleri |
| kb/guvenlik-dolandiricilik-yontemleri.md | Dolandırıcılık yöntemleri ve korunma (7 soru) | https://www.isbank.com.tr/dolandiricilik-yontemleri ; https://www.isbank.com.tr/telefon-subesi |
| kb/guvenlik-ipuclari.md | Güvenlik ipuçları (ATM, internet, şifre) (5 soru) | https://www.isbank.com.tr/guvenlik-ipuclari ; https://www.isbank.com.tr/onemli-uyarilar |
| kb/guvenlik-sim-degisikligi-mobil-onay-kodu.md | SIM kart değişikliği ve Mobil Onay Kodu (4 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 |
| kb/hesaplar-vadesiz-vadeli.md | Hesaplar (vadesiz / vadeli mevduat) (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=21 ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/sss-detay?parentId=24 |
| kb/internet-subesi-genel.md | Bireysel İnternet Şubesi (9 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 |
| kb/iscep-mobil-bankacilik.md | İşCep (mobil bankacılık) (7 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 |
| kb/kartlar-3d-secure-internet-alisverisi.md | 3D Secure ve internet alışverişi (4 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/guvenlik-ipuclari |
| kb/kartlar-ek-kart.md | Ek kart (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-ekstre-ve-odeme.md | Hesap özeti (ekstre), son ödeme ve asgari ödeme (9 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf |
| kb/kartlar-faiz-nakit-avans-taksit.md | Faiz, nakit avans ve taksitlendirme (7 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/aciklamalar ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf |
| kb/kartlar-harcama-itirazi.md | Kart harcama itirazı (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=30 ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/aciklamalar |
| kb/kartlar-kayip-calinti.md | Kayıp / çalıntı kart (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/aciklamalar ; https://www.isbank.com.tr/onemli-uyarilar ; https://www.isbank.com.tr/telefon-subesi |
| kb/kartlar-kredi-karti-basvuru-ve-teslimat.md | Kredi kartı başvurusu, teslimat ve yenileme (8 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-limit-islemleri.md | Kredi kartı limit işlemleri (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/aciklamalar |
| kb/kartlar-maximiles-maximil.md | Maximiles ve MaxiMil (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf |
| kb/kartlar-maximum-mobil-kart-ayarlari.md | Maximum Mobil ve kart ayarları (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-maxipara.md | Maxipara (ön ödemeli kart) (2 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-maxipuan.md | MaxiPuan (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-sanal-kart.md | Sanal kart (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf |
| kb/kartlar-temassiz.md | Temassız ödeme (3 soru) | https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi ; https://www.isbank.com.tr/sss-detay?parentId=16 |
| kb/kartlar-yillik-ucret-aidat.md | Kredi kartı yıllık ücreti (aidat) (5 soru) | https://www.isbank.com.tr/sss-detay?parentId=23 ; https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/aciklamalar ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf |
| kb/kartlar-yurt-disi-kullanim.md | Kartların yurt dışında kullanımı (7 soru) | https://www.isbank.com.tr/yurt-disinda-bankacilik-islemleri ; https://www.isbank.com.tr/aciklamalar ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/KKR%20SÖBF%20Dijital%20Kanallar(KREDI-KARTI-BILG-FORM%20)19.11.2026.pdf ; https://www.isbank.com.tr/contentmanagement/Documents/sozlesme-ve-formlar/2025/Banka_Karti_Sozlesmesi_SOBF_Dijital_Kanallar_04.02.2025.pdf |
| kb/kredi-ek-hesap-kmh.md | Ek Hesap (kredili mevduat hesabı) (3 soru) | https://www.isbank.com.tr/sss-detay?parentId=17 |
| kb/kredi-ihtiyac-tasit.md | İhtiyaç ve taşıt kredisi (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=17 ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri |
| kb/kredi-konut.md | Konut kredisi (ev kredisi) (4 soru) | https://www.isbank.com.tr/sss-detay?parentId=17 ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri |
| kb/maxi-dijital-asistan.md | Maxi — dijital asistan (6 soru) | https://www.isbank.com.tr/maxi |
| kb/sifre-islemleri.md | Şifre işlemleri (Müşteri Şifresi, kart şifresi) (6 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/telefon-subesi ; https://www.isbank.com.tr/bankamatik-kartlari-genel-bilgi ; https://www.isbank.com.tr/onemli-uyarilar |
| kb/sss.md | Sık Sorulan Sorular (derleme) (14 soru) | https://www.isbank.com.tr/sss ; https://www.isbank.com.tr/sss-detay?parentId=16 ; https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/sss-detay?parentId=23 ; https://www.isbank.com.tr/sss-detay?parentId=25 ; https://www.isbank.com.tr/sss-detay?parentId=30 ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/fast-anlik-para-transferi |
| kb/transfer-eft-havale-duzenli-talimat.md | EFT, havale ve düzenli talimatlar (9 soru) | https://www.isbank.com.tr/sss-detay?parentId=18 ; https://www.isbank.com.tr/sss-detay?parentId=21 ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri |
| kb/transfer-fast-kolay-adres.md | FAST ve Kolay Adres (7 soru) | https://www.isbank.com.tr/fast-anlik-para-transferi ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri |
| kb/transfer-swift-yurt-disi.md | SWIFT / yurt dışına para transferi (4 soru) | https://www.isbank.com.tr/yurt-disinda-bankacilik-islemleri ; https://www.isbank.com.tr/sss-detay?parentId=25 ; https://www.isbank.com.tr/sss-detay?parentId=21 ; https://www.isbank.com.tr/islem-limit-ve-saatleri ; https://www.isbank.com.tr/urun-ve-hizmet-ucretleri |

### Marka

| Dosya | İçerik | Kaynak |
|---|---|---|
| brand.md | Marka | https://www.isbank.com.tr/ ; https://www.isbank.com.tr/maxi ; https://www.isbank.com.tr/bankamizi-taniyin/is-bankasinin-kisisel-asistani-maxi-400-den-fazla-yetenegi-ile-55-milyondan-fazla-diyalog-gerceklestirdi ; https://brandfetch.com/isbank.de |

Logo: `public/banks/isbank/logo.svg`, GitHub'daki açık kaynak bir projeden (czaydev/better-payment, `apps/web/public/brand/banks/is-bankasi.svg`) alınmıştır; bankanın resmi alan adından indirilmemiştir, üretimden önce resmi dosyayla değiştirilmelidir. Renkler resmi değildir (Brandfetch türetimi).

## Banka tarafından sağlanan (demo için hazırlandı)

Aşağıdaki dosyalar bankanın operasyon tarafından sağlanan dosya türleridir: CRM çağrı nedeni raporu, IVR menü dökümü, QA ekibinin kabul test senaryoları ve test ortamı API tanımı ile veri dökümü. Bu demo için bu dosyalar banka adına hazırlanmıştır; şekilleri gerçek banka dosyalarıyla aynıdır, banka kendi dosyalarını ilettiğinde yerlerine konur.

| Dosya | İçerik |
|---|---|
| `crm/call-reasons.csv` | 83 çağrı nedeni kodu (`reason_code`, TR/EN etiket, aylık hacim, ortalama görüşme süresi, IVR yolu). Toplam ≈1,75 milyon çağrı/ay. Her kod IVR ağacında tek bir yaprağa bağlıdır. |
| `ivr/ivr-menu.yaml` | 0850 724 0 724 Çözüm Merkezi menü ağacı: 1 kayıp/çalıntı/şüpheli işlem, 2 kartlar, 3 hesap/transfer/ücret/ödemeler, 4 şifre/dijital/Bankamatik, 5 krediler, 6 yatırım/sigorta/emeklilik, 7 işletmeler, 9 şikayet/temsilci/vefat/KVKK/dolandırıcılık, `*` English menu. Kamuya açık sayfalarla doğrulanan kısayollar (1, 4-1) dosya başında listelidir. |
| `scenarios/bank-test-scenarios.csv` | 103 kabul testi senaryosu (ISB-QA-001..103), yalnızca sandbox müşterileri. Kart kapatma, harcama itirazı (120 gün / 1.000 TL / 1 yıl kuralları), bakiye-harcama, transfer durumu, ücret açıklama/iade (yılda 1 iade, 1.500 TL insan onayı), insana devir ve kapsam dışı talepler. ISB-QA-081 bilinçli bir spesifikasyon çelişkisidir ("QA beklentisi:" ile başlar). |
| `api/openapi.yaml` | "İş Bankası Test Ortamı Çekirdek Bankacılık API": müşteri, hesap, bakiye, hareket, kart (durum, yenileme, limit, şifre, kullanım ayarları, borç), itiraz (açma, durum, belge), transfer (oluşturma, durum, iptal, geri çağırma), ücret tarifesi ve iade uygunluğu, ekstre, kredi (salt okunur), düzenli talimat, fatura ödeme, bildirim, kimlik doğrulama, izinler, CRM vakası, denetim kaydı, sağlık. OAuth2 client credentials + mTLS notu, `Idempotency-Key`, sayfalama, hata şeması. Ücret kodları: `KART_AIDAT`, `ORTAK_ATM`, `EFT_UCRETI`, `FAST_UCRETI`, `SWIFT_UCRETI`. |
| `api/sandbox-export.json` | Test ortamı veri dökümü: 6 müşteri (IS-1072xxxx), 13 hesap, 12 kart, 42 hareket, 9 transfer. Tutarlar kuruş. Kart adları ve ücret tutarları yayımlanmış tarifeyle uyumludur. Risk kodları: `DOLANDIRICILIK_IZLEME` (IS-10725503), `HASSAS_MUSTERI` (IS-10729036, emekli). |

## Bulunamayanlar

Platform bu kalemleri "bankaya sorulacak" olarak işaretlemelidir:

1. **Harcama itirazı iç kuralları:** otomatik onay / tutar eşiği, ilişki süresi koşulu, geçici iade (chargeback süresince askıya alma), kart şemalarına göre itiraz kodları ve sonuç bildirimi metinleri.
2. **Ücret iadesi / muafiyet koşulları:** kart yıllık ücreti ve ortak ATM ücreti için iade hakkı, yıllık iade sayısı ve tutar sınırı yayımlanmamıştır (yalnızca Maximum Aidatsız Kart ve Maximum Genç muafiyeti var).
3. **Kayıp/çalıntı:** yeni kartın teslim süresi (yalnızca yeni başvuruda "şubeye en geç 10 gün"), yurt dışına acil kart gönderimi, kalıcı kapatma sonrası otomatik yeniden basım kuralı.
4. **Şifre blokajı:** kaç hatalı denemede Müşteri Şifresi / kart şifresinin bloke olduğu ve blokenin süresi.
5. **Çözüm Merkezi canlı temsilci saatleri:** sayfalarda yalnızca "Telefon Şube 7/24" ifadesi var; canlı temsilci saatleri, İngilizce hat ve bekleme süresi hedefleri yayımlanmamış.
6. **IVR tuşlamaları:** Telefon Şubesi sayfası şifre için 4-1, SSS sayfası 5.1.1 diyor; ek kart için "2 → giriş → 0" yolu geçiyor. Tam menü ("Çözüm Merkezi Menüsü" PDF'i) okunamadı. Eski 444 0 202 numarası çekilen güncel sayfalarda geçmiyor.
7. **Hesap işletim ücreti:** bireysel tutar ve muafiyet koşulları okunamadı.
8. **Bireysel transfer tarifesi:** sayfadaki havale/EFT/FAST tablosu "Ticari/Bireysel" sekmelerinde aynı görünüyor; bireysele özgü ayrı tablo doğrulanamadı. Günlük ücretsiz limit üzeri ATM çekim ücretinin bireysel tutarı doğrulanmalı.
9. **"TEK ATM" sütunu:** SÖBF'lerdeki "TEK ATM / TEK ATM DEĞİL" ayrımının hangi ATM ağını ifade ettiği açıklanmamış.
10. **Vefat işlemleri:** isbank.com.tr'de vefat bildirimi / mirasçı işlemleri için kamuya açık bir sayfa bulunamadı; `procedures/` altında vefat dosyası yoktur, IVR'daki vefat dalı (9-4) temsilciye yönlendirir.
11. **Dolandırıcılık iç kuralları:** şüpheli işlem skorlama, otomatik kart blokesi ve izleme listesindeki müşteri süreçleri kamuya açık değil.
12. **Tüketici Hakem Heyeti / TCMB başvuru yolları:** İş Bankası sayfalarında yalnızca TBB Hakemliği ve BDDK iletişim bilgisi var.
13. **Marka:** resmi kurumsal kimlik kılavuzu ve resmi hex renk kodları yayımlanmamış; demo renkleri Brandfetch'in isbank.de profilinden (resmi değil).
14. **Gerçek çağrı verisi:** eski çağrı kayıtları/transkriptler, senaryo dağılımı ve iç prosedür el kitapları kamuya açık değildir.

## Tarih notları
- KKR SÖBF (19.11.2026): faizler 01.06.2026, ücretler **04.01.2027** itibarıyla geçerli olarak belirtilmiştir.
- Banka Kartı SÖBF tarihi 04.02.2025; yenileme ücreti (105 TL) güncelliği doğrulanmalıdır.
- Ters ibraz blog yazısı 08.08.2024 tarihlidir.
