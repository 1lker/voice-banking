import type { CallLang } from './types';

export const COPY = {
  tr: {
    startCall: 'Aramayı başlat',
    tapToCall: 'Müşteri hizmetlerini aramak için dokunun',
    calling: 'Aranıyor…',
    connecting: 'Bağlanıyor…',
    onHold: 'Beklemede',
    ended: 'Arama sonlandı',
    failed: 'Arama başarısız',
    micDenied: 'Mikrofon izni gerekli. Tarayıcı ayarlarından izin verip tekrar deneyin.',
    networkFail: 'Bağlantı kurulamadı. İnternetinizi kontrol edip tekrar deneyin.',
    mute: 'sessiz',
    keypad: 'tuş takımı',
    speaker: 'hoparlör',
    hold: 'beklet',
    captions: 'altyazı',
    addCall: 'arama ekle',
    hide: 'Gizle',
    callAgain: 'Tekrar ara',
    done: 'Kapat',
    customerService: 'Müşteri Hizmetleri',
    mobile: 'mobil',
    confirmTitle: 'Onayınız gerekiyor',
    approve: 'Onayla',
    decline: 'Reddet',
    testerNote:
      'Bu bir test aramasıdır. Yapay zekâ asistanıyla gerçek zamanlı sesli görüşme yapacaksınız.',
    rateCall: 'Görüşmeyi nasıl buldunuz?',
    thanks: 'Teşekkürler!',
    language: 'Dil'
  },
  en: {
    startCall: 'Start call',
    tapToCall: 'Tap to call customer service',
    calling: 'calling…',
    connecting: 'connecting…',
    onHold: 'On hold',
    ended: 'Call ended',
    failed: 'Call failed',
    micDenied: 'Microphone access is needed. Allow it in your browser settings and try again.',
    networkFail: "Couldn't connect. Check your connection and try again.",
    mute: 'mute',
    keypad: 'keypad',
    speaker: 'speaker',
    hold: 'hold',
    captions: 'captions',
    addCall: 'add call',
    hide: 'Hide',
    callAgain: 'Call again',
    done: 'Done',
    customerService: 'Customer Service',
    mobile: 'mobile',
    confirmTitle: 'Your approval is needed',
    approve: 'Approve',
    decline: 'Decline',
    testerNote:
      "This is a test call. You'll have a real-time voice conversation with an AI assistant.",
    rateCall: 'How was the call?',
    thanks: 'Thank you!',
    language: 'Language'
  }
} satisfies Record<CallLang, Record<string, string>>;

export type CallCopy = (typeof COPY)['tr'];
