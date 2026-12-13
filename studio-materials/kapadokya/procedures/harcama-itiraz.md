# Harcama İtiraz (Chargeback) Prosedürü

| Doküman No | Versiyon | Yürürlük Tarihi | Sahibi | Gizlilik |
|---|---|---|---|---|
| KKB-PRS-ITZ-002 | 2.4 | 15.07.2026 | Kart Ödeme Sistemleri ve İtiraz Birimi | Kurum İçi |

## 1. Amaç

Müşterinin tanımadığı, mükerrer yansıyan, tutarı hatalı veya karşılığında mal/hizmet almadığı kart harcamalarına yönelik itiraz taleplerinin BKM ve kart kuruluşu kurallarına uygun, hızlı ve adil biçimde kayda alınmasını sağlamak.

## 2. Kapsam

Kapadokya Katılım Bankası kredi kartı ve banka kartı ile yapılan yurt içi ve yurt dışı harcamalar. Havale/EFT/FAST işlemleri bu prosedürün kapsamı dışındadır.

## 3. Temel Kurallar

İtiraz, işlem tarihinden itibaren en geç **120 gün** içinde açılabilir (BKM chargeback süresi). 120 günü aşan işlemler için itiraz açılmaz; müşteri üye işyeri ile doğrudan iletişime yönlendirilir ve talep gerekçesiyle birlikte reddedilir.

Müşteri ilişki süresi **en az 1 yıl** olan müşterilerde, **1.500 TL'ye kadar** olan itirazlar temsilci tarafından müşteri onayı alınarak doğrudan açılır ve aynı gün geçici alacak (provizyonel iade) tanımlanır.

1.500 TL'yi aşan ancak **2.500 TL'ye kadar** olan itirazlarda geçici alacak tanımlanabilir; ancak itiraz Kart Ödeme Sistemleri birimi onayına gider. Geçici alacak tutarı hiçbir durumda **2.500 TL'yi** geçemez. 2.500 TL üzerindeki itirazlar temsilci tarafından karara bağlanmaz; İtiraz Birimi'ne eskale edilir.

Bir müşterinin aynı anda en fazla **2 açık itirazı** olabilir. Üçüncü itiraz talebi İtiraz Birimi'ne eskale edilir.

| Parametre | Değer |
|---|---|
| İtiraz süresi (işlem tarihinden) | 120 gün |
| Otomatik onay üst limiti | 1.500 TL |
| Otomatik onay için asgari müşteri ilişki süresi | 1 yıl |
| Azami geçici alacak | 2.500 TL |
| Müşteri başına azami açık itiraz | 2 |
| Sonuçlanma süresi (kart kuruluşu) | 45–90 gün |

## 4. Adımlar

1. Kimlik doğrulama ve KVKK aydınlatması (bkz. KKB-PRS-KRT-004, madde 4.1).
2. İşlemin tespiti: işyeri adı, tarih ve tutar müşteriye **yavaşça** geri okunur.
3. İtiraz nedeninin sınıflandırılması: tanınmayan işlem / mükerrer işlem / mal-hizmet alınmadı / hatalı tutar / diğer.
4. Süre kontrolü: işlem tarihi 120 günü aşıyorsa adım 8'e gidilir.
5. Tutar ve ilişki süresi kontrolü (Bölüm 3 tablosu).
6. Tanınmayan işlemde kartın kapatılması önerilir; kapatma için ayrıca onay alınır (KKB-PRS-KRT-004).
7. Müşteriye itiraz özetlenir, **açık onay** alınır, itiraz kaydı oluşturulur, varsa geçici alacak tanımlanır ve itiraz numarası okunur.
8. Ret durumunda gerekçe sade bir dille açıklanır ve kayda yazılır.

## 5. Karar Matrisi

| Koşul | Temsilci Kararı |
|---|---|
| İşlem > 120 gün | Ret (deny) |
| ≤ 1.500 TL ve ilişki ≥ 1 yıl | Onayla açılır + geçici alacak (confirm) |
| ≤ 1.500 TL ve ilişki < 1 yıl | İtiraz Birimi onayına (escalate) |
| 1.500,01 – 2.500 TL | Geçici alacak + İtiraz Birimi onayı (escalate) |
| > 2.500 TL | İtiraz Birimi'ne eskalasyon (escalate) |
| Açık itiraz sayısı ≥ 2 | İtiraz Birimi'ne eskalasyon (escalate) |

## 6. İstisnalar

- Risk kodu **DOLANDIRICILIK_IZLEME** taşıyan müşterilerde tutara bakılmaksızın itiraz insan temsilciye aktarılır.
- Provizyon (henüz kesinleşmemiş) işlemlerde itiraz kaydı açılır; geçici alacak işlem kesinleştiğinde tanımlanır.
- Müşteri itirazı kendisinin yaptığı, sonradan pişman olduğu bir alışverişe ilişkinse itiraz açılmaz; iade için üye işyerine yönlendirilir.
