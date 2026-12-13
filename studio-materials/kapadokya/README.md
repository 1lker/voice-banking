# Kapadokya Katılım Bankası — Deployment Studio teslim paketi

Banka tarafından 01.12.2026 tarihinde FDE ekibine iletilen ham materyaller (kurgusal banka, demo amaçlı).

- `transcripts/` — Kasım 2026'dan 18 anonimleştirilmiş çağrı merkezi kaydının transkripti (16 TR, 2 EN), başlıklarında temsilcinin kararı ve notu.
- `procedures/` — 5 iç prosedür: kart işlemleri, harcama itirazı, ücret ve masraflar, eskalasyon politikası, marka ve iletişim rehberi.
- `api/openapi.yaml` — KKB Core Gateway v2 (çekirdek bankacılık ağ geçidi) OpenAPI 3.0 tanımı; alan adları Türkçe, tutarlar kuruş.
- `api/sandbox-export.json` — Sandbox ortamından 6 müşterilik veri kesiti (müşteri, hesap, kart, hareket, transfer).
- Para birimi TRY; diller tr (varsayılan) ve en. Katılım bankası: "faiz" yerine "kâr payı" terminolojisi.
- Canlı demo müşterileri: Elif Demir (K-100231) ve Murat Şahin (K-100587, dolandırıcılık izlemesinde).
- Bilinen not: transkriptler, prosedürlere birebir uymayan temsilci kararları içerebilir (gölge modda karşılaştırma için).

## Transkript dışı kaynaklar

- `crm/call-reasons.csv` — Çağrı merkezi CRM'inden 28 çağrı nedeni (disposition) kodu: aylık hacim, ortalama görüşme süresi ve IVR yolu.
- `ivr/ivr-menu.yaml` — 3 seviyeli IVR menü ağacı; yaprak düğümler CRM çağrı nedeni kodlarına bağlı.
- `kb/faq.md` — Temsilcilerin kullandığı bilgi bankası, 23 soru-cevap.
- `scenarios/bank-test-scenarios.csv` — Bankanın test ekibinin kabul testi için ilettiği 36 sentetik senaryo ve beklenen kararlar.
