/**
 * Turkish text for the Page guide (Under-the-hood language toggle). Keyed by
 * page URL; product terms stay in English. evals/guide.test.ts checks that
 * every guide entry has its Turkish version, with the same number of steps and
 * data rows.
 */
export interface GuideTr {
  plain: string;
  purpose: string;
  use: string[];
  watch?: string;
  /** Same order as PAGE_EXTRAS[url].data: [what, from]. */
  data: [string, string][];
  demo: string;
}

export const GROUPS_TR: Record<string, { label: string; intro: string }> = {
  'Start here': {
    label: 'Buradan başlayın',
    intro: 'Platformun tek ekranlık özeti.'
  },
  'Deploy a bank': {
    label: 'Bir bankayı devreye al',
    intro:
      'Deployment açığı adım adım kapanır: banka materyali girer, test edilmiş canlı agent çıkar.'
  },
  'Live bank': {
    label: 'Canlı banka',
    intro: 'Çalışan agent ve bankanın personelinin gördükleri.'
  },
  'Under the hood': {
    label: 'Arka planda',
    intro: 'Teknik kitle için: nasıl kurulduğu ve çalıştığını nasıl bildiğimiz.'
  }
};

export const GUIDE_TR: Record<string, GuideTr> = {
  '/dashboard/overview': {
    plain: 'Giriş kapısı: platform ne yapar, canlı banka nasıl gidiyor.',
    purpose:
      'Ana sayfa: platformun ne olduğu, hangi bankaların kurulu olduğu ve gerçekten yapılmış çağrılardan gelen KPI’lar.',
    use: [
      'Başlığı okuyun: tek platform, çok banka, günler içinde kurulum.',
      'KPI kutuları yalnızca gerçek çağrıları sayar (bellek + Postgres). Sıfır, henüz çağrı yok demektir; hata değildir.'
    ],
    watch:
      'Kutular test çağrıları dahil bankadaki her gerçek çağrıyı sayar. Çözüm oranı doğru görünsün diye demodan önce birkaç temiz çağrı yapın.',
    data: [
      [
        'Çözüm, maliyet ve tasarruf kutuları',
        'aktif bankadaki tamamlanmış çağrılar (/api/state, Postgres)'
      ],
      ['İnsan temsilci maliyeti', 'bank pack ekonomisi; bir varsayım, ölçülmedi'],
      ['Çalışıyor / sandbox / vizyon etiketleri', 'koddaki modül listesi']
    ],
    demo: 'İşi agent’lar yapar, istisnaları insanlar. Buradaki her kutu bu bankada gerçekten yapılmış çağrılardan gelir; insan maliyeti bankanın kendi varsayımıdır.'
  },
  '/dashboard/studio#sources': {
    plain: 'Bankanın bize öğrenmemiz için verdikleri.',
    purpose:
      'Bankanın paylaşabildikleri (senaryolar, SOP’lar, IVR ağacı, API şeması, sandbox verisi). Ham veri bankadan çıkmaz.',
    use: [
      'Üstten bir banka seçin (her kart bir bankanın paylaşılabilir materyal paketidir) ya da kendi paketinizi yükleyin.',
      'Bir dosyayı açmak için bir kutuya ya da "Browse all files"a tıklayın: CSV’ler tablo olarak, YAML/JSON renkli, dokümanlar biçimli açılır.',
      '"Ask the bank", dokümanların söylemediği kuralları listeler; cevaplanana kadar bunlar insana gider.'
    ],
    data: [
      [
        'Kaynak kutuları ve dosya görüntüleyici',
        'kodla gelen studio-materials/<banka> ya da yüklenen paket'
      ],
      ['“Ask the bank” listesi', 'compiler’ın eksik raporu: dokümanların söylemediği kurallar']
    ],
    demo: 'Bankalar transkriptlerini vermez; bu yüzden Studio bankanın içinde çalışır ve paylaşabildiklerini okur. Dışarı yalnızca pack ve metrikler çıkar.'
  },
  '/dashboard/studio#compile': {
    plain: 'Bankanın dokümanlarını agent’ın ayarlarına dönüştürür.',
    purpose:
      'Kaynakları bir bank pack’e dönüştürür: intent’ler, policy limitleri, adapter eşlemesi, persona.',
    use: [
      '"Compile bank pack"e basın. Parçalar tek tek akar.',
      'LLM rozeti yeşilse dosyaları canlı okur; çevrimdışıyken gözden geçirilmiş önbelleği kullanır.',
      'Derlenmiş pack’i göstermek için YAML sekmesini açın.'
    ],
    watch: 'Banka değiştirdikten sonra yeniden derleyin; her bankanın kendi pack’i vardır.',
    data: [
      [
        'Derlenmiş parçalar (intent’ler, policy’ler, persona, adapter eşlemesi)',
        'LLM rozeti yeşilken OpenAI Responses API; değilse gözden geçirilmiş önbellek'
      ],
      ['Her değerdeki kaynak', 'compiler’ın değeri aldığı dosya ve satır']
    ],
    demo: 'Bu, sahadaki mühendisin bir haftalık işi; compiler yaklaşık bir dakikada yapıyor ve her değer geldiği dokümanı gösteriyor.'
  },
  '/dashboard/banks': {
    plain: 'Her bankanın bitmiş ayarları, yan yana.',
    purpose:
      'Demo bankaların derlenmiş çıktısı: bir config dosyası artı bir core adapter. Aynı kod, farklı banka.',
    use: [
      'Taşınabilirliği göstermek için Yapı Kredi (TR) ile Chase (US) arasında geçiş yapın.',
      '"Core data", banka core’unun kendi alanlarını kanonik modelin yanında gösterir.',
      '"Config file" bankanın tamamıdır; "Generated agent" ondan üretilen prompt ve tool’lardır.'
    ],
    data: [
      ['Banka kartları ve config dosyası', 'banks/<id>.yaml'],
      ['Core verisi', 'simüle core üzerinde bankanın core adapter’ı'],
      ['Üretilen agent prompt’u ve tool’lar', 'istek anında pack’ten üretilir']
    ],
    demo: 'Aynı kod, iki ülkede iki banka. Banka değişince persona, ödeme sistemleri, limitler ve core formatı değişir; kod değişmez.'
  },
  '/dashboard/catalog': {
    plain: 'Müşterinin arayabileceği her neden ve agent’ın bunu henüz yapıp yapamayacağı.',
    purpose:
      'Müşterinin aradığı her neden, yönlendirilebilir intent’ler olarak. Her intent’in kendi canlıya alma ayarı var (kapalı, shadow, canlı).',
    use: [
      'Alana, riske ya da duruma göre arayın veya filtreleyin.',
      'Örnekleri, policy’yi ve ayarı görmek için bir intent’e tıklayın.',
      'Shadow ve kapalı intent’ler, agent anlasa bile insana aktarılır.',
      '“Add intent” ile bankaya yeni intent ekleyin: ad, örnek cümleler, aile ve hangi aracın çözeceği. Kaydedince router hemen tanır, intent shadow başlar.',
      'Bir intent’i açıp “Edit” ile düzenleyin ya da “Remove” ile bu bankadan kaldırın. Platform intent’leri geri yüklenebilir.',
      'Bankanın eklediği intent canlıya ayardan çıkmaz: önce eval kapısı, sonra test ekibinin onayı (yazan kişi onaylayamaz).'
    ],
    data: [
      [
        'Intent sayıları ve ayarları',
        'temel katalog + banks/<id>.catalog.yaml katmanı + Studio’da derlenen intent’ler'
      ],
      [
        'Bankanın eklediği, düzenlediği, kaldırdığı intent’ler',
        'Postgres; her deploy’dan sonra yeniden uygulanır'
      ],
      ['“Try the router” sonucu', 'cümleniz üzerinde sunucudaki router kademesi'],
      ['Dağılım dışı eval', 'kayıtlı snapshot ya da bu sunucuda yeni bir koşu']
    ],
    demo: 'Müşterinin aradığı her neden, her birinin kendi canlıya alma ayarıyla. Bu çağrı yönlendirmedir: router bir milisaniyenin altında karar verir, emin değilse çekimser kalır.'
  },
  '/dashboard/evals': {
    plain: 'Agent’ın bir müşteri duymadan önce çalıştığını kanıtlayan testler.',
    purpose: 'İlk çağrıdan önce kanıt: senaryo suite’i, persona stres testi ve ses katmanları.',
    use: [
      'Bank-pack eval suite’ini çalıştırın; canlıya çıkmadan önce her banka geçmeli.',
      'Persona stres testi, simüle arayanları gerçek agent’a karşı konuşturur ve hataları sıralar.',
      'Ses katmanları, söylenenin doğru duyulup doğru cevaplandığını kontrol eder.'
    ],
    watch:
      'Persona ve ses koşuları dakikalar sürer ve canlı modelleri kullanır. İhtiyaç duymadan önce başlatın.',
    data: [
      ['Bank-pack suite', 'her banka için izole bir runtime’da çalışan deterministik senaryolar'],
      ['Persona stres testi', 'gerçek agent’a karşı simüle arayanlar, LLM hakem'],
      [
        'Round-trip ve voice-to-voice sonuçları',
        'ses eval deposu (Cloud Storage) ve kayıtlı snapshot’lar'
      ]
    ],
    demo: 'Dört katman, en ucuzu önce. Bankanın test ekibi bunları bizimle birlikte çalıştırır; kapısı yeşil olmadan hiçbir şey canlıya çıkmaz.'
  },
  '/dashboard/studio#shadow': {
    plain: 'Agent gerçek vakalarda işlem yapmadan karar verir, biz kontrol ederiz.',
    purpose:
      'Bankanın test senaryolarını agent’tan işlem yapmadan geçirir ve her kararı bankanın beklediği sonuçla karşılaştırır. Bankanın içinde shadow, canlı çağrılarda yerinde çalışır.',
    use: [
      'Derledikten sonra Evaluate’e basın.',
      'Uyum oranını okuyun; ilginç olanlar uyuşmayan satırlardır (bilerek yapılmış bir insan istisnası).'
    ],
    data: [
      [
        'Vaka başına uyum / sapma / uyuşmazlık',
        'agent’ın bankanın test senaryolarındaki (ya da banka paylaştıysa geçmiş çağrılardaki) kararları, bankanın beklediği sonuca karşı'
      ]
    ],
    demo: 'Bankalar transkriptlerini vermez; bu yüzden canlıya çıkmadan önce agent bankanın kendi test senaryolarında işlem yapmadan karar verir. Bankanın içinde aynı kontrol canlı çağrılarda yerinde çalışır. Her uyuşmazlık bankanın test ekibine gider.'
  },
  '/dashboard/studio#live': {
    plain: 'Agent’ı her seferinde bir arama nedeni için açın.',
    purpose:
      'Pack’i deploy edin, sonra intent’leri tek tek canlıya alın. Sonunda kurulum fişi çıkar.',
    use: [
      'Deploy: her intent shadow’da başlar; insana aktarma her zaman canlıdır.',
      'Her intent’in ayarını shadow’dan canlıya çekin.',
      'Fiş, ilk derlemeden canlıya kadar geçen süreyi gösterir.'
    ],
    watch: 'Studio’dan deploy edilen bankalar bellekte yaşar ve sunucu yeniden başlarsa kaybolur.',
    data: [
      [
        'Intent başına yayılım durumu',
        'sunucu belleğindeki Studio durumu (yeniden başlatmada bilerek kaybolur)'
      ],
      ['Canlıya geçiş kapısı', 'koddaki SHADOW_GATE eşikleri']
    ],
    demo: 'Canlıya geçiş arama nedeni bazında olur, tek seferde değil. Kanıtlanmayan her şey shadow’da kalır ve bir tıkla intent geri alınır.'
  },
  '/dashboard/talk': {
    plain: 'Banka personeli bir kuralı sesli söyleyerek değiştirir.',
    purpose:
      'Bankanın operasyon sorumlusu yeni bir kuralı sesli söyler; bu, test edilmiş bir pack değişikliğine dönüşür.',
    use: [
      'Kuralı söyleyin ya da yazın (örneğin yeni bir ücret iadesi limiti).',
      'Bir pack farkına, yeni test senaryolarına ve bir eval kapısı koşusuna dönüşmesini izleyin.',
      'Bankanın test ekibi olarak onaylayın; değişiklik müşteri agent’ında canlıya çıkar.'
    ],
    data: [
      [
        'Pack farkı ve dayandığı cümle',
        'konuşmayı izin verilen bir policy değişikliğine çeviren ops agent'
      ],
      ['Değişikliğin eval sonucu', 'yamalı pack’e karşı yeniden çalışan suite']
    ],
    demo: 'Kıt olan girdi bankanın personelinin bildikleridir. Operasyon sorumlusu bir kural söyler; bir insanın onayladığı, test edilmiş bir pack değişikliğine dönüşür.'
  },
  '/dashboard/agent': {
    plain: 'Agent’la kendiniz konuşun ve her kararı izleyin.',
    purpose:
      'Agent’la gerçek zamanlı konuşun. Her tool çağrısı bankanın policy engine’inden geçer ve canlı gösterilir.',
    use: [
      'Banka, arayan, dil ve ses modeli seçin.',
      'Konuşmak için basılı tutun; mikrofona izin verin.',
      'Her aksiyonu ve kararını görmek için "Tool calls & policy" panelini izleyin.'
    ],
    watch: 'Agent kendi sesini duymasın diye odada kulaklık kullanın.',
    data: [
      [
        'Konuşma',
        'seçilen gerçek zamanlı ses modeli (Gemini Live, OpenAI Realtime ya da ElevenLabs)'
      ],
      [
        'Tool çağrıları ve policy kuralları',
        'sunucu tool yolu: adapter, policy engine, aksiyonlar'
      ],
      ['Bakiyeler, kartlar, işlemler', 'bankanın adapter’ı arkasındaki simüle core']
    ],
    demo: 'Model önerir, kod karar verir. Sağ paneli izleyin: modelin istediği her aksiyon bir şey değişmeden önce bankanın kurallarıyla kontrol edilir.'
  },
  '/kiosk': {
    plain: 'Şubede self-servis ekran: dijital vezne.',
    purpose:
      'Aynı agent, şube ekranında dijital vezne olarak: konuşun, detayı ekranda okuyun, dokunarak onaylayın.',
    use: [
      'Simüle kimlik adımında bir sandbox müşterisi seçin.',
      'Konuşun ya da hazır bir isteğe dokunun; değişiklikleri ekrandaki düğmeyle onaylayın.',
      'Talk to a teller düğmesine dokunun: devir Operations console’a düşer.'
    ],
    watch:
      'Kimlik adımı simüledir (kimlik doğrulama kapsam dışı); uzaktan görüntülü vezne yapılmadı.',
    data: [
      ['Oturum', 'telefon görüşmesiyle aynı sesli agent, banka paketi ve araçlar; ekranda onay']
    ],
    demo: 'Yeni ürün değil, yeni kanal: telefon hattını çalıştıran banka paketi şube kioskunu da çalıştırır, devir aynı insan kuyruğuna gider.'
  },
  '/call': {
    plain: 'Müşterinin gördüğü: normal bir telefon görüşmesi.',
    purpose:
      'Aynı agent, telefon tarzı bir gelen arama ekranının arkasında; müşteri görünümü için.',
    use: [
      'Bir telefonda ya da ikinci bir pencerede açın.',
      'Aramayı açıp konuşun; biten çağrı Call recordings altında görünür.'
    ],
    data: [
      [
        'Çağrı',
        'Voice agent sayfasındaki aynı ses agent’ı, eller serbest, konuşma sırası algılamalı'
      ]
    ],
    demo: 'Müşterinin yaşadığı bu: bankanın persona’sıyla, Türkçe ya da İngilizce bir telefon görüşmesi.'
  },
  '/dashboard/voice-lab': {
    plain: 'Sesi nasıl seçtik: kör dinleme artı ölçümler.',
    purpose: 'Sesi seçin: aynı bankacılık cümleleri her aday sesten, kör oylanır.',
    use: [
      'A ve B’yi dinleyin, daha iyi olana oy verin.',
      'Skor tablosu oyları, gecikmeyi ve anlaşılırlığı karşılaştırır.'
    ],
    data: [
      ['Örnekler', 'her aday ses aynı cümleyi canlı üretir'],
      ['Oylar', 'deploy’lar arasında korunan kör A/B oyları'],
      ['İlk ses ve anlaşılırlık', '“Measure all”: süre ölçümü artı bağımsız bir transkripsiyon']
    ],
    demo: 'Sesi tedarikçi iddialarıyla değil, kör dinleyip ölçerek seçtik. Bir çifte oy verin, isimler görünür.'
  },
  '/dashboard/console': {
    plain: 'Bankanın süpervizörlerinin gün boyu gördükleri.',
    purpose:
      'Banka süpervizörünün gördükleri: canlı çağrılar, her tool çağrısı ve policy kontrolü, bir insanın bakması gereken istisnalar.',
    use: [
      'Çağrı sırasında ikinci bir ekranda açık tutun.',
      'İstisnalar, agent’ın nedeniyle birlikte insana aktardığı çağrılardır.'
    ],
    data: [
      ['Çağrılar, transkriptler, tool çağrıları', 'canlı olay akışı + Postgres'],
      ['İstisna kuyruğu', 'agent’ların karar veremediği ya da vermemesi gereken vakalar'],
      ['Maliyet kutuları', 'dakika × model ücreti ve pack’teki insan maliyeti (tahmin)']
    ],
    demo: 'Bankanın operasyon ekibinin gördüğü: her karar ve ona izin veren kural, ve yalnızca istisnaları tutan bir kuyruk.'
  },
  '/dashboard/calls': {
    plain: 'Her çağrı: kayıt, transkript ve her kararın nedeni.',
    purpose: 'Her çağrı: kayıt, transkript, tool çağrıları, policy kararları ve denetim izi.',
    use: [
      'Detayını açmak için bir çağrıya tıklayın.',
      'Kaydı dinleyin; zaman çizelgesi her aksiyonu olduğu anda gösterir.',
      'Denetim kaydı sunucu tarafındadır ve tarayıcıdan bağımsızdır.'
    ],
    data: [
      [
        'Çağrı listesi, kayıtlar, transkriptler',
        'Postgres + Cloud Storage (stereo: solda müşteri, sağda agent)'
      ]
    ],
    demo: 'Her çağrı kaydını, transkriptini ve denetim izini saklar; kalite ekibi ve düzenleyici tam olarak ne söylendiğini ve ne karar verildiğini yeniden izleyebilir.'
  },
  '/dashboard/collections': {
    plain: 'Banka, geciken bir ödeme için müşteriyi arar.',
    purpose:
      'İkinci çağrı modu: banka gecikmiş bir ödeme için müşteriyi arar. Arama öncesi kontroller kodda çalışır.',
    use: [
      'Banka, dil ve müşterinin yerel saatini seçin.',
      'Telefon bağlantısını açın ve bankanın aramasını bekleyin.',
      'Çağrıdan sonra sonuç core’a geri yazılır ("Dispositions"a bakın).'
    ],
    watch:
      'İzin verilen saatler dışındaki aramalar bilerek engellenir; bu, uyum kontrolünün çalıştığını gösterir.',
    data: [
      ['Gecikmiş vakalar', 'simüle core’un tahsilat modülü'],
      ['Arama öncesi kontroller', 'bank pack’teki tahsilat kuralları, şu an değerlendirilir'],
      ['Sonuç kayıtları', 'her çağrıdan sonra core’a geri yazılır']
    ],
    demo: 'Freya, gelen aramalardan sonra en çok istenenin tahsilat olduğunu söyledi. Aynı platform, bu kez banka arıyor: uyum kontrolleri kodda, açıklamadan önce doğrulama, ödeme sözleri core’a geri yazılır.'
  },
  '/dashboard/disputes': {
    plain: 'Çağrıdan sonra arka ofis işi de yapılır.',
    purpose: 'Çağrıdan sonraki arka ofis: sesle açılan bir itiraz sonuna kadar işlenir.',
    use: [
      'Bir çağrıda tanınmayan bir harcamayı bildirin (örneğin PAYGATE) ya da buradan test itirazı açın.',
      'Vakanın kontrollerden geçip karara ulaşmasını burada izleyin.'
    ],
    watch: 'Bir çağrıda itiraz bildirilene ya da buradan açılana kadar boştur.',
    data: [
      ['Vakalar ve kanıtlar', 'aynı adapter üzerinden simüle core'],
      ['Karar', 'bank pack’teki otomatik onay limitleri ve işaretler']
    ],
    demo: 'Çağrı biter, arkasındaki iş de yapılır: kanıt, karar, iade ve chargeback. İnsanlar yalnızca bankanın limitini aşan vakaları görür.'
  },
  '?film=1': {
    plain: '16 saniyelik ürün tanıtım filmi.',
    purpose: '16 saniyelik tanıtım filmi; bulunduğunuz sayfanın üzerinde bir oynatıcıda açılır.',
    use: [
      'Kenar çubuğunda "Watch the film"e tıklayın, f f’ye basın ya da Cmd+K’den açın.',
      'Oynat, durdur, ses ve tam ekran için oynatıcıyı kullanın; Esc kapatır ve sayfada kalırsınız.'
    ],
    watch: 'Sesli başlar. Bir kitleye oynatmadan önce salonun ses seviyesini kontrol edin.',
    data: [['Film', 'uygulamayla gelen 16 saniyelik video (public/film/freya-intro.mp4)']],
    demo: 'Kapaktan önce oynatın: bir çağrı, dört kelime ve derlediğimiz her bankanın bir sonrakini neden hızlandırdığı.'
  },
  '/dashboard/architecture': {
    plain: 'Sistemin nasıl kurulduğu, canlı sayılarla.',
    purpose: 'Sistem kartı: katmanlar, banka içinde kurulum, guard’lar ve sınırlar, canlı veriyle.',
    use: ['Yukarıdan aşağı kaydırın; her bölüm çalışan sistemden okur.'],
    data: [
      [
        'Suite, süreler, routing, guard’lar',
        '/api/research/live, her açılıştan sonra bir worker thread’de hesaplanır'
      ],
      ['Alan başına kod boyutu', '/api/research/codebase, build sırasında hesaplanır']
    ],
    demo: 'Platformun sistem kartı. Üzerindeki her sayı çalışan sistemden okunur, bu yüzden koddan sapamaz.'
  },
  '/dashboard/methodology': {
    plain: 'Güvenli olduğunu adım adım nasıl kanıtladığımız.',
    purpose:
      'Kalitenin nasıl ölçüldüğü: test katmanları, bankanın beklediği sonuçlara karşı shadow replay, sınırlar.',
    use: ['"Çalıştığını nereden biliyorsunuz?" sorusunu cevaplamak için kullanın.'],
    data: [
      ['Shadow, suite, kapı', '/api/research/live'],
      ['Ses ve metin eval katmanları', 'bu sunucudaki son koşu ya da kayıtlı snapshot']
    ],
    demo: 'Bir bankanın dokümanlardan canlı agent’a nasıl gittiği ve her adımdaki kanıt. Bankanın test ekibi, bir şey müşteriye ulaşmadan önce onaylar.'
  },
  '/dashboard/context': {
    plain: 'Ses neden yazıdan zor ve agent ipin ucunu nasıl tutuyor.',
    purpose:
      'Voice agent neden text agent gibi context tutamaz, konuşmanın durumu bunun yerine nerede tutulur ve on zor vakanın dürüst durumu.',
    use: [
      '"Ses yazıdan nasıl farklı, context’i nasıl tutuyorsunuz?" sorusunu cevaplamak için kullanın.',
      'İki kartlı çağrının dört adımına tıklayın, sonra zor vakaları duruma göre filtreleyin.'
    ],
    watch:
      'Yalnızca "Yapıldı" işaretli vakalar kodda zorlanır. "Kısmen" ve "tasarım" olanları yazdığı gibi söyleyin.',
    data: [
      [
        'İlk ses, yönlendirme süresi, talimat boyutu, voice-to-voice geçen sayısı',
        '/api/research/live'
      ],
      [
        'Zor vakalar ve durumları',
        'her kartta adı geçen koda bakılarak yazıldı; o kod değişince güncellenir'
      ]
    ],
    demo: 'Seste müşteri geri dönüp okuyamaz, girdi gürültülüdür ve cevap bir saniyede başlamalıdır. Bu yüzden konuşmanın durumu modelin hafızasında değil, kodda yaşar. Bunun önemli olduğu çağrı burada; yanında on zor vaka ve her birinin durumu.'
  },
  '/dashboard/capacity': {
    plain: 'Sabit sayıda GPU, en yoğun dakikaları arama düşürmeden nasıl taşımalı.',
    purpose:
      'Üretim platformu için bir tasarım: banka aramaları ne zaman pik yapar, sabit GPU havuzu nasıl boyutlanır ve dolunca ne sadeleşir.',
    use: [
      '"GPU sabit, pikte ne olacak?" sorusunu cevaplamak için kullanın.',
      'Şekil 2’de kaydırıcıyı bankanın en yoğun saatine getirin, aynı anda süren arama sayısını görün.'
    ],
    watch:
      'Bu bir plan, ölçüm değil. Yük testi yapmadık; GPU başına arama sorulursa bunu söyleyin.',
    data: [
      [
        'Pik örüntüleri ve Türkiye çağrı hacmi',
        'her şeklin altında linki olan yayınlanmış kaynaklar (Technion, Call Centre Helper, Bankrate, TBB)'
      ],
      [
        'Eşzamanlı arama hesaplayıcısı',
        'girdiğiniz sayı üzerinde aritmetik; bu sistemde hiçbir şey ölçülmedi'
      ]
    ],
    demo: 'Pazartesi, öğleden önce, saatin ilk çeyreği. Arama başına daha az GPU-saniye harca, bekleyebileni pik dışına taşı, dolunca hizmeti sadeleştir, aramayı asla düşürme. Eşikleri banka imzalar.'
  }
};

export const SOURCE_KINDS_TR: Record<string, { label: string; hint: string }> = {
  live: { label: 'Canlı', hint: 'çalışan sunucu her istekte hesaplar' },
  stored: {
    label: 'Kayıtlı',
    hint: 'Postgres / Cloud Storage’da tutulan gerçek çağrılar ve koşular'
  },
  sandbox: {
    label: 'Sandbox core',
    hint: 'core API’nin yerine geçen simüle banka arka ucu'
  },
  model: {
    label: 'Model',
    hint: 'çalışma anında gerçek bir yapay zekâ modelinin ürettiği'
  },
  build: { label: 'Build', hint: 'deploy edildiğinde koddan hesaplanan' },
  config: {
    label: 'Bank pack',
    hint: 'bankanın gözden geçirilmiş YAML dosyasındaki bir değer'
  }
};
