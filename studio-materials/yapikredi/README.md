---
retrieved: 2026-12-13
publisher: Yapı Kredi Bankası (kamuya açık kaynaklar + banka tarafından sağlanan operasyon dosyaları)
---

# Yapı Kredi Bankası — Deployment Studio kaynak paketi

Paket iki gruptan oluşur: Yapı Kredi'nin web sitesinde yayımlanan **kamuya açık belgeler** ve bankanın operasyon ekiplerinden gelen **CRM, IVR, test senaryosu ve test ortamı API** dosyaları. Paket çağrı transkripti içermez (KVKK gereği banka paylaşmadı; shadow mode canlı çağrıları yerinde okur).

## Dosya özeti

| Klasör | Dosya sayısı | İçerik |
|---|---|---|
| procedures/ | 12 | Prosedürler, ücret tarifeleri, güvenlik / şifre / vefat / ATM süreçleri |
| kb/ | 27 | Bilgi bankası makaleleri (soru-cevap, toplam 193 soru) |
| ivr/ | 1 | IVR menü ağacı: 11 ana dal, 88 yaprak, 3–4 seviye, İngilizce menü |
| crm/ | 1 | 89 çağrı nedeni kodu, aylık ≈1,50 milyon çağrı |
| scenarios/ | 1 | 107 kabul testi senaryosu (88 TR, 19 EN) |
| api/ | 2 | Test ortamı OpenAPI 3.0 tanımı (46 yol, 49 işlem) + sandbox veri dökümü |
| brand.md | 1 | Unvan, logo, renkler, dijital asistan adları |

## Kamuya açık belgeler

Tüm içerik 2026-12-13 tarihinde aşağıdaki sayfalardan derlenmiştir. Sayfalar uzun olduğu için yanıtlar anlamı korunarak aktarılmıştır; sayılar, telefon numaraları, SMS biçimleri ve menü yolları kaynaktaki gibidir. Uydurulmuş değer yoktur; çekilemeyen sayfalar "Bulunamayanlar"da listelidir. Her dosyada `source_url` ön bilgisi vardır.

### Prosedürler ve ücret tarifeleri (procedures/)

| Dosya | İçerik | Kaynak |
|---|---|---|
| procedures/atm-guvenligi.md | ATM güvenliği, kart sıkışması ve para sıkışması | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/guvenlik/atmde-guvenlik ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/ortak-atm/6803 |
| procedures/harcama-itirazi.md | Kart Harcama İtirazı | https://www.yapikredi.com.tr/memnuniyetiniz-icin-buradayiz/bize-yazin ; https://www.lexpera.com.tr/mevzuat/kanunlar/banka-kartlari-ve-kredi-kartlari-kanunu-5464 |
| procedures/internet-guvenligi-ve-sim-degisikligi.md | İnternet şubesi güvenliği ve SIM kart değişikliği blokesi | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/guvenlik/bireysel-internet-guvenlik ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/guvenlik-urunleri/akilli-sms/6877 |
| procedures/kayip-calinti-kart.md | Kayıp / Çalıntı Kart Bildirimi | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/guvenlik/atmde-guvenlik ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/musteri-iletisim-merkezi/ ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldcard-/6688 ; https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri ; https://www.lexpera.com.tr/mevzuat/kanunlar/banka-kartlari-ve-kredi-kartlari-kanunu-5464 |
| procedures/musteri-hizmetleri-ve-sikayet.md | Müşteri Hizmetleri ve Şikâyet | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/musteri-iletisim-merkezi/ ; https://www.yapikredi.com.tr/memnuniyetiniz-icin-buradayiz/bize-yazin ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sifre-islemleri/sifre-merkezi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/internet-subesi/genel/6836 ; https://www.lexpera.com.tr/mevzuat/kanunlar/banka-kartlari-ve-kredi-kartlari-kanunu-5464 |
| procedures/sifre-islemleri.md | Şifre işlemleri (Şifre Merkezi) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sifre-islemleri/sifre-merkezi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/internet-subesi/genel/6836 |
| procedures/ucret-bireysel-krediler.md | Ücret tarifesi — Bireysel krediler (faiz, tahsis, ekspertiz, erken ödeme) | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri |
| procedures/ucret-kredi-karti-ve-banka-karti.md | Ücret tarifesi — Kredi kartı ve banka kartı işlem ücretleri, nakit çekim, faiz oranları | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri |
| procedures/ucret-mevduat-ve-atm.md | Ücret tarifesi — Mevduat hesapları ve ATM kullanımı | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/islemler/6785 |
| procedures/ucret-para-transferi.md | Ücret tarifesi — Para aktarma (FAST, EFT, havale, SWIFT, altın transferi) | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri |
| procedures/ucret-ve-komisyonlar.md | Bireysel Ürün ve Hizmet Ücretleri (özet) | https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri ; https://www.yapikredi.com.tr/medium/file/urun-ve-hizmet_71681/view |
| procedures/vefat-islemleri.md | Vefat bildirimi ve veraset işlemleri | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/vefat-bildirimi-ve-islemleri |

### Bilgi bankası (kb/)

| Dosya | İçerik | Kaynak |
|---|---|---|
| kb/atm-islemler-engelsiz.md | ATM işlemleri, kartsız işlem ve engelsiz bankacılık (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/islemler/6785 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/6778 |
| kb/atm-ortak-atm.md | Ortak ATM (ATM Paylaşım Platformu) ve ATM sorunları (5 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/ortak-atm/6803 |
| kb/banka-karti-tlcard.md | Banka kartları — TLcard, Play TLcard, Business TLcard (7 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/banka-kartlari/tlcard/6608 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/banka-kartlari/6604 |
| kb/fatura-odeme-merkezi.md | Fatura ödemeleri — Ödeme Merkezi (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/web-formlari/odeme-merkezi/52373 |
| kb/guvenlik-akilli-bildirim.md | Akıllı Bildirim (Akıllı SMS alternatifi) (8 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/akilli-servisler/akilli-bildirim/ |
| kb/guvenlik-sim-kart-degisikligi-akilli-sms.md | SIM kart değişikliği ve Akıllı SMS (8 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/guvenlik-urunleri/akilli-sms/6877 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/guvenlik-urunleri/6849 |
| kb/guvenlik-turkcell-mobil-imza.md | Turkcell Mobil İmza (5 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/guvenlik-urunleri/6849 |
| kb/hesap-isletim-ucreti.md | Hesap işletim ücreti ve cayma hakkı (4 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/mevduat-ve-yatirim-urunleri/genel/hesap-isletim-ucreti/6594 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/mevduat-ve-yatirim-urunleri/genel/islem-ucretleri/6592 |
| kb/internet-subesi-genel.md | İnternet Şubesi — genel sorular (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/internet-subesi/genel/6836 |
| kb/kartlar-adios-sigorta-ayricaliklar.md | adios kart — puan kullanımı, güvenceler ve ayrıcalıklar (5 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/adios/6612 |
| kb/kartlar-dijital-kart-sanal-kart.md | Dijital Kart (sanal kart) (3 soru) | https://www.yapikredi.com.tr/bireysel-bankacilik/kartlar/dijital-kart |
| kb/kartlar-kredi-karti-genel.md | Kredi kartları (genel) — nakit çekim, faiz, yenileme, temassız, başvuru (11 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/genel/6619 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/6611 |
| kb/kartlar-limit-islemleri.md | Kredi kartı limit işlemleri (3 soru) | https://www.yapikredi.com.tr/bireysel-bankacilik/kartlar/kredi-karti-limit-islemleri |
| kb/kartlar-worldcard.md | Worldcard — Sıkça Sorulan Sorular (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldcard-/6688 |
| kb/kartlar-worldpuan.md | Worldpuan — Sıkça Sorulan Sorular (4 soru) | https://www.yapikredi.com.tr/isim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldpuan-/6705 |
| kb/kartlar-yurt-disi-kullanim.md | Kartların yurt dışında kullanımı (7 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/genel/6619 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/atm/ortak-atm/6803 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/mobil-bankacilik/genel/46951 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/guvenlik-urunleri/akilli-sms/6877 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/adios/6612 |
| kb/kredi-esnek-hesap-kmh.md | Esnek Hesap / Kredili Mevduat Hesabı (KMH) (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/bireysel-krediler/esnek-hesap/genel/6551 |
| kb/kredi-konut.md | Konut kredisi — Sıkça Sorulan Sorular (9 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/bireysel-krediler/konut/genel/6561 |
| kb/kredi-tasit.md | Taşıt kredisi — Sıkça Sorulan Sorular (5 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/bireysel-krediler/tasit/genel/6543 |
| kb/mobil-akilli-asistan-bildirimler.md | Akıllı Asistan — hesap, kart ve ödeme bildirimleri (4 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/akilli-servisler/akilli-asistan |
| kb/mobil-bankacilik.md | Yapı Kredi Mobil — genel sorular (10 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/mobil-bankacilik/genel/46951 |
| kb/mobil-qr-havale.md | QR Havale (Yapı Kredi Mobil) (3 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/bireysel-ihtiyaclariniz-icin/qr-havale |
| kb/musteri-iletisim-merkezi.md | Müşteri İletişim Merkezi (444 0 444) — telefonla yapılabilecek işlemler (12 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/iletisim-ve-yardim/musteri-iletisim-merkezi/ |
| kb/sss.md | Sıkça Sorulan Sorular (derleme) (9 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/islem-limit-ve-saatleri ; https://www.yapikredi.com.tr/bireysel-bankacilik/odemeler-ve-hizmetler/fonlarin-anlik-transferi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/sinirsiz-bankacilik-kanallari/internet-subesi/genel/6836 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sifre-islemleri/sifre-merkezi ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/kredi-kartlari/worldcard-/6688 |
| kb/transfer-swift-yurt-disi.md | SWIFT / yurt dışı para transferi (5 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/bankacilik-hizmet-ve-paketleri/swift/genel/6495 ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/islem-limit-ve-saatleri ; https://www.yapikredi.com.tr/bireysel-bankacilik/hesaplama-araclari/bireysel-urun-ve-hizmet-ucretleri |
| kb/uye-isyeri-pos.md | Üye iş yeri — POS sorunları ve başvuru (KOBİ) (9 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/uye-isyeri/pos/6736 |
| kb/uye-isyeri-world-worldpuan.md | World üye iş yeri — Worldpuan, taksitli satış, ekstre (7 soru) | https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/sikca-sorulan-sorular/kartlar-ve-uye-isyeri/uye-isyeri/genel/6738 |

### Marka

| Dosya | İçerik | Kaynak |
|---|---|---|
| brand.md | Yapı Kredi — Marka bilgileri | https://www.yapikredi.com.tr/ ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/akilli-servisler/akilli-asistan ; https://www.yapikredi.com.tr/kendim-icin/sinirsiz-bankacilik/mobil-bankacilik/bireysel-ihtiyaclariniz-icin/yapi-kredi-bankacibot ; https://www.yapikredi.com.tr/llms.txt ; https://madegooddesigns.com/yapi-kredi-brand-guidelines/ |

Logo: `public/banks/yapikredi/logo.svg`, GitHub'daki açık kaynak bir projeden (czaydev/better-payment, `apps/web/public/brand/banks/yapi-kredi.svg`) alınmıştır; bankanın resmi alan adından indirilmemiştir, üretimden önce resmi dosyayla değiştirilmelidir.

## Banka tarafından sağlanan (demo için hazırlandı)

Aşağıdaki dosyalar bankanın operasyon tarafından sağlanan dosya türleridir: CRM çağrı nedeni raporu, IVR menü dökümü, QA ekibinin kabul test senaryoları ve test ortamı API tanımı ile veri dökümü. Bu demo için bu dosyalar banka adına hazırlanmıştır; şekilleri gerçek banka dosyalarıyla aynıdır, banka kendi dosyalarını ilettiğinde yerlerine konur.

| Dosya | İçerik |
|---|---|
| `crm/call-reasons.csv` | 89 çağrı nedeni kodu (`reason_code`, TR/EN etiket, aylık hacim, ortalama görüşme süresi, IVR yolu). Toplam ≈1,50 milyon çağrı/ay. Her kod IVR ağacında tek bir yaprağa bağlıdır. |
| `ivr/ivr-menu.yaml` | 444 0 444 menü ağacı: 0 kayıp/çalıntı, 1 kartlar, 2 hesap/transfer/ücret/ödemeler, 3 şifre, 4 dijital ve ATM, 5 kredi ve yatırım, 6 kart başvurusu, 7 sigorta ve emeklilik, 8 KOBİ, 9 şikayet/temsilci/vefat/KVKK/dolandırıcılık, `*` English menu. Kamuya açık sayfalarla doğrulanan kısayollar (0, 3-1, 3-2, 3-3, 4-1, 6) dosya başında listelidir. |
| `scenarios/bank-test-scenarios.csv` | 107 kabul testi senaryosu (YKB-QA-001..107), yalnızca sandbox müşterileri. Kart kapatma, harcama itirazı (120 gün / 1.000 TL / 1 yıl kuralları), bakiye-harcama, transfer durumu, ücret açıklama/iade (yılda 1 iade, 1.500 TL insan onayı), insana devir ve kapsam dışı talepler. YKB-QA-034 bilinçli bir spesifikasyon çelişkisidir ("QA beklentisi:" ile başlar). |
| `api/openapi.yaml` | "Yapı Kredi Test Ortamı Çekirdek Bankacılık API": müşteri, hesap, bakiye, hareket, kart (durum, yenileme, limit, şifre, kullanım ayarları, borç), itiraz (açma, durum, belge), transfer (oluşturma, durum, iptal, geri çağırma), ücret tarifesi ve iade uygunluğu, ekstre, kredi (salt okunur), düzenli talimat, fatura ödeme, bildirim, kimlik doğrulama, izinler, CRM vakası, denetim kaydı. OAuth2 client credentials + mTLS notu, `Idempotency-Key`, sayfalama, hata şeması. Ücret kodları: `KART_AIDAT`, `ORTAK_ATM`, `EFT_UCRETI`, `FAST_UCRETI`, `SWIFT_UCRETI`. |
| `api/sandbox-export.json` | Test ortamı veri dökümü: 6 müşteri (YK-2045xxxx), hesap, kart, hareket, transfer. Tutarlar kuruş. Kart adları ve ücret tutarları yayımlanmış tarifeyle uyumludur. |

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
9. **Nakit çekim ücreti çelişkisi:** tarife tablosu kredi kartı nakit çekim ücretini azami %1 (diğer banka ATM'si %3,87 + 0,57 TL) gösteriyor; Kredi Kartları SSS sayfası "%3,75 + 9 TL / %3,75 + 11 TL" diyor (procedures/ucret-kredi-karti-ve-banka-karti.md).
10. **IVR limit kısayolu:** Kredi Kartı Limit İşlemleri sayfası 444 0 444 → 1-2-1 diyor; banka IVR dökümünde limit 1-3-1, 1-2 itiraz dalı. Teyit edilmeli.
11. **KVKK başvuru kanalı:** Aydınlatma metni sayfasından yalnızca veri sorumlusu (Yapı ve Kredi Bankası A.Ş., Yapı Kredi Plaza D Blok Levent İstanbul) okunabildi; başvuru yöntemi, KEP adresi ve yanıt süresi alınamadı.
12. **Alınamayan SSS sayfaları:** World Dijital Kart, Play Kart, Opet Worldcard, vadesiz/vadeli/altın hesap, ihtiyaç kredisi, düzenli ödeme SSS sayfaları ve "Güvenlik Duyuruları" sayfası çekilemedi (site ana sayfaya yönlendirdi veya hata verdi); bu konulardaki KB maddeleri yalnızca alınabilen sayfalara dayanır.
