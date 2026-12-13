export interface KioskCustomer {
  id: string;
  name: string;
  phone: string;
}

type Spoken = { tr: string; en: string };

/**
 * Touch shortcuts for common teller jobs. Each one sends the customer's request
 * as text to the same agent, so the tool, policy and confirm gate are unchanged.
 */
export const KIOSK_JOBS: { label: Spoken; say: Spoken }[] = [
  {
    label: { en: 'See my card debt', tr: 'Kart borcumu göster' },
    say: {
      tr: 'Kredi kartı borcumu öğrenmek istiyorum.',
      en: 'I want to see my credit card debt.'
    }
  },
  {
    label: { en: 'My card is lost: freeze it', tr: 'Kartım kayıp: dondur' },
    say: {
      tr: 'Kartımı kaybettim, dondurmak istiyorum.',
      en: 'I lost my card and want to freeze it.'
    }
  },
  {
    label: { en: 'Dispute a card charge', tr: 'Kart harcamasına itiraz et' },
    say: {
      tr: 'Kartımdaki bir harcamaya itiraz etmek istiyorum.',
      en: 'I want to dispute a charge on my card.'
    }
  },
  {
    label: { en: 'Where is my transfer?', tr: 'Havalem nerede?' },
    say: {
      tr: 'Gönderdiğim havalenin durumunu öğrenmek istiyorum.',
      en: 'I want to check the status of a transfer I sent.'
    }
  },
  {
    label: { en: 'Change my card limit', tr: 'Kart limitimi değiştir' },
    say: {
      tr: 'Kart limitimi değiştirmek istiyorum.',
      en: 'I want to change my card limit.'
    }
  },
  {
    label: { en: 'Replace a damaged card', tr: 'Hasarlı kartı yenile' },
    say: {
      tr: 'Kartım hasar gördü, yenisini istiyorum.',
      en: 'My card is damaged and I want a replacement.'
    }
  }
];

/** Sent when the customer taps "Talk to a teller". */
export const tellerRequest: Spoken = {
  tr: 'Bir vezne görevlisiyle, bir insanla görüşmek istiyorum.',
  en: 'I want to talk to a human teller.'
};

/** Screen text. The kiosk speaks the bank's language: a Turkish bank is Turkish end to end. */
export const KIOSK_UI = {
  en: {
    subtitle: 'Branch kiosk · digital teller',
    exit: 'Exit kiosk',
    finish: 'Finish and sign out',
    startOver: 'Start over',
    headline: (p: string) => `No ticket, no queue. Just tell ${p} what you need.`,
    intro:
      'Speak, read the details on the screen, and approve by touch. If it needs a person, you are handed to a teller with your case already explained.',
    idTitle: 'Hold your ID card to the reader',
    simulated: 'Simulated step',
    idNote:
      'A branch kiosk would read the chip of the ID card over NFC and match the face with a camera liveness check. Identity is out of scope in this prototype, so pick a sandbox customer instead. Everything after this step is the real agent, tools and rules.',
    tapId: 'Tap ID as this customer',
    noCustomers: 'This bank has no sandbox customers yet.',
    error: 'Could not start. Check the microphone permission and try again.',
    connecting: 'Connecting…',
    micOff: 'Microphone is off',
    speaking: (p: string) => `${p} is speaking`,
    hearing: 'Listening to you',
    listening: 'Listening. Just speak.',
    simulatedId: 'simulated ID',
    check: 'Check and approve',
    cancel: 'Cancel',
    confirm: 'Confirm',
    wait: 'One moment…',
    retry: 'Try again',
    you: 'You',
    choose: 'Tap to choose this one',
    micOffBtn: 'Microphone off',
    mute: 'Mute microphone',
    teller: 'Talk to a teller',
    jobsTitle: 'Say it, or tap a common request',
    privacy:
      'Amounts and card details are shown on the screen and approved by touch, so nothing sensitive depends on being heard correctly in a noisy branch.',
    ticketKicker: 'Live teller handoff',
    ticketTitle: 'A teller is taking over. You will not need to explain again.',
    queue: 'Queue',
    queueFallback: 'Human teller',
    ticket: 'Ticket',
    tellerHas: 'What the teller already has',
    tellerHasValue: 'Your request and the full transcript',
    brief: 'Summary handed to the teller',
    ticketNote:
      'This handoff is real: it is now waiting in the bank’s Operations console, where a human takes it. A remote video teller and desk displays are the next step and are not built in this prototype.',
    openConsole: 'Open the Operations console',
    record: 'See the session record',
    done: 'All done. You are signed out.',
    next: 'Next customer',
    jobsWelcome: 'What brings you in today? Pick one, or just say it after the ID step.',
    readerNfc: 'ID chip reader (NFC)',
    readerCam: 'Camera liveness check',
    activity: 'What the assistant is doing',
    activityEmpty:
      'Every step the assistant takes is checked against the bank’s rules and listed here.',
    decision: {
      allow: 'Within the rules',
      confirm: 'Needs your approval',
      escalate: 'Sent to a teller',
      deny: 'Blocked by the rules'
    },
    running: 'Working…',
    fallbackPersona: 'the assistant'
  },
  tr: {
    subtitle: 'Şube kiosku · dijital vezne',
    exit: 'Kiosktan çık',
    finish: 'Bitir ve çıkış yap',
    startOver: 'Baştan başla',
    headline: (p: string) => `Sıra yok, numara yok. Ne istediğinizi ${p}’e söyleyin.`,
    intro:
      'Konuşun, ayrıntıları ekranda okuyun, dokunarak onaylayın. Bir görevli gerekirse konunuz anlatılmış olarak vezneye aktarılırsınız.',
    idTitle: 'Kimlik kartınızı okuyucuya tutun',
    simulated: 'Simüle adım',
    idNote:
      'Gerçek bir şube kiosku kimlik kartının çipini NFC ile okur ve kamerayla canlılık kontrolü yapıp yüzü eşleştirir. Kimlik doğrulama bu prototipin kapsamı dışında, bu yüzden bir deneme müşterisi seçin. Bu adımdan sonraki her şey gerçek agent, araçlar ve kurallardır.',
    tapId: 'Bu müşteri olarak kimlik okut',
    noCustomers: 'Bu bankanın henüz deneme müşterisi yok.',
    error: 'Başlatılamadı. Mikrofon iznini kontrol edip tekrar deneyin.',
    connecting: 'Bağlanıyor…',
    micOff: 'Mikrofon kapalı',
    speaking: (p: string) => `${p} konuşuyor`,
    hearing: 'Sizi dinliyorum',
    listening: 'Dinliyorum. Konuşmanız yeterli.',
    simulatedId: 'simüle kimlik',
    check: 'Kontrol edin ve onaylayın',
    cancel: 'Vazgeç',
    confirm: 'Onaylıyorum',
    wait: 'Bir saniye…',
    retry: 'Tekrar dene',
    you: 'Siz',
    choose: 'Bunu seçmek için dokunun',
    micOffBtn: 'Mikrofon kapalı',
    mute: 'Mikrofonu kapat',
    teller: 'Vezne görevlisiyle görüş',
    jobsTitle: 'Söyleyin ya da sık yapılan bir işleme dokunun',
    privacy:
      'Tutarlar ve kart bilgileri ekranda gösterilir, onay dokunarak verilir. Böylece gürültülü bir şubede hassas hiçbir şey doğru duyulmaya bağlı kalmaz.',
    ticketKicker: 'Canlı vezneye devir',
    ticketTitle: 'Bir vezne görevlisi devralıyor. Tekrar anlatmanız gerekmeyecek.',
    queue: 'Kuyruk',
    queueFallback: 'Vezne görevlisi',
    ticket: 'Sıra numarası',
    tellerHas: 'Görevlinin elinde olanlar',
    tellerHasValue: 'Talebiniz ve görüşmenin tamamı',
    brief: 'Görevliye iletilen özet',
    ticketNote:
      'Bu devir gerçek: şu an bankanın Operations console ekranında bir görevliyi bekliyor. Uzaktan görüntülü vezne ve gişe ekranları sonraki adımdır, bu prototipte yapılmadı.',
    openConsole: 'Operations console’u aç',
    record: 'Oturum kaydını gör',
    done: 'İşleminiz tamam. Çıkış yapıldı.',
    next: 'Sıradaki müşteri',
    jobsWelcome: 'Bugün ne için geldiniz? Birini seçin ya da kimlik adımından sonra söyleyin.',
    readerNfc: 'Kimlik çipi okuyucu (NFC)',
    readerCam: 'Kamerayla canlılık kontrolü',
    activity: 'Asistan şu an ne yapıyor',
    activityEmpty:
      'Asistanın attığı her adım bankanın kurallarıyla kontrol edilir ve burada listelenir.',
    decision: {
      allow: 'Kurallara uygun',
      confirm: 'Onayınız gerekiyor',
      escalate: 'Görevliye aktarıldı',
      deny: 'Kurallar izin vermedi'
    },
    running: 'Çalışıyor…',
    fallbackPersona: 'asistan'
  }
} as const;
