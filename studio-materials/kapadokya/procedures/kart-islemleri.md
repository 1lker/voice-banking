# Kart İşlemleri Prosedürü — Kayıp, Çalıntı ve Geçici Kapatma

| Doküman No | Versiyon | Yürürlük Tarihi | Sahibi | Gizlilik |
|---|---|---|---|---|
| KKB-PRS-KRT-004 | 3.2 | 01.09.2026 | Kart Operasyonları Müdürlüğü | Kurum İçi |

## 1. Amaç

Bu prosedür, müşterinin kayıp, çalıntı veya geçici olarak kullanıma kapatılmasını istediği banka kartı ve kredi kartı taleplerinin Çağrı Merkezi'nde tek ve tutarlı biçimde ele alınmasını düzenler.

## 2. Kapsam

Kapadokya Katılım Bankası tarafından ihraç edilen tüm TROY, Mastercard ve Visa markalı banka kartları ve kredi kartları. Ticari (KOBİ) kartlar da kapsamdadır; ancak risk kodu taşıyan müşteriler için Eskalasyon Politikası (KKB-PRS-ESK-001) önceliklidir.

## 3. Tanımlar

- **Kayıp (KAYIP):** Müşterinin kartın nerede olduğunu bilmediği durum. Kart kalıcı olarak kapatılır.
- **Çalıntı (CALINTI):** Kartın çalındığının beyan edildiği durum. Kart kalıcı olarak kapatılır, son 48 saatlik işlemler kontrol edilir.
- **Geçici Kapatma (GECICI_KAPALI):** Müşterinin kartı bulma ihtimali olduğunda kullanılan, müşteri talebiyle geri açılabilen kapatma.

## 4. Adımlar

1. **Kimlik doğrulama:** Müşteri, kayıtlı cep telefonundan arıyorsa doğum tarihi ve kartın son dört hanesi ile; farklı numaradan arıyorsa ek olarak TCKN'nin son üç hanesi ile doğrulanır. KVKK aydınlatma metni okunur.
2. **Kartın tespiti:** Müşterinin birden fazla kartı varsa, kapatılacak kart son dört hane ve marka ile müşteriye geri okunur.
3. **Talep türünün netleştirilmesi:** Temsilci "Kartınız kayıp mı, çalındı mı, yoksa bulma ihtimaliniz olduğu için geçici olarak mı kapatalım?" sorusunu sorar.
4. **Açık onay alınması (zorunlu):** Kapatma işlemi müşterinin sözlü onayı alınmadan yapılmaz. Temsilci işlemi özetler: "…ile biten kartınızı kalıcı olarak kapatıyorum, bu işlem geri alınamaz. Onaylıyor musunuz?" Onay sistem notuna yazılır.
5. **Kapatma:** Kart durumu ilgili koda çekilir (KAYIP / CALINTI / GECICI_KAPALI).
6. **Yenileme:** Kayıp ve çalıntı kartlarda yeni kart **otomatik olarak** basıma gönderilir; müşteriye ayrıca sorulmaz, yalnızca teslimat adresi teyit edilir. Teslim süresi 3–5 iş günüdür. Geçici kapatmada yenileme yapılmaz.
7. **Son işlem kontrolü:** Çalıntı beyanında son 48 saatin işlemleri müşteriye okunur; tanınmayan işlem varsa Harcama İtiraz Prosedürü (KKB-PRS-ITZ-002) başlatılır.
8. **Bilgilendirme:** Müşteriye SMS ile kapatma ve yenileme bilgisi gönderilir; dijital kart (mobil uygulama) bilgisi verilir.

## 5. Özet Tablo

| Durum | Sistem Kodu | Onay Gerekli | Geri Açılabilir | Otomatik Yenileme | Ek Kontrol |
|---|---|---|---|---|---|
| Kayıp | KAYIP | Evet | Hayır | Evet | — |
| Çalıntı | CALINTI | Evet | Hayır | Evet | Son 48 saat işlem kontrolü |
| Geçici kapatma | GECICI_KAPALI | Evet | Evet (müşteri talebiyle) | Hayır | — |

## 6. İstisnalar

- Müşteri risk kodu **DOLANDIRICILIK_IZLEME** veya **HASSAS_MUSTERI** taşıyorsa kart yine derhal kapatılabilir (müşteri koruma önceliği), ancak yenileme ve sonraki tüm adımlar insan temsilci tarafından Müşteri Deneyimi Operasyon kuyruğuna aktarılır.
- Müşteri onay vermiyor veya kararsızsa kart **kapatılmaz**; müşteriye mobil uygulamadan geçici kapatma imkânı hatırlatılır.
- Üçüncü kişi (eş, çocuk vb.) adına yapılan kapatma talepleri yalnızca geçici kapatma ile sınırlıdır; kalıcı kapatma için kart sahibi aranır.

## 7. İlgili Dokümanlar

KKB-PRS-ITZ-002 Harcama İtiraz Prosedürü · KKB-PRS-ESK-001 Eskalasyon Politikası · KKB-POL-KVKK-010 Kişisel Verilerin Korunması Politikası
