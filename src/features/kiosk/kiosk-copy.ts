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
export const KIOSK_JOBS: { label: string; say: Spoken }[] = [
  {
    label: 'See my card debt',
    say: {
      tr: 'Kredi kartı borcumu öğrenmek istiyorum.',
      en: 'I want to see my credit card debt.'
    }
  },
  {
    label: 'My card is lost: freeze it',
    say: {
      tr: 'Kartımı kaybettim, dondurmak istiyorum.',
      en: 'I lost my card and want to freeze it.'
    }
  },
  {
    label: 'Dispute a card charge',
    say: {
      tr: 'Kartımdaki bir harcamaya itiraz etmek istiyorum.',
      en: 'I want to dispute a charge on my card.'
    }
  },
  {
    label: 'Where is my transfer?',
    say: {
      tr: 'Gönderdiğim havalenin durumunu öğrenmek istiyorum.',
      en: 'I want to check the status of a transfer I sent.'
    }
  },
  {
    label: 'Change my card limit',
    say: {
      tr: 'Kart limitimi değiştirmek istiyorum.',
      en: 'I want to change my card limit.'
    }
  },
  {
    label: 'Replace a damaged card',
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
