import { z } from 'zod';
import type { CardShipment } from '../domain/types';
import { bankTimeZone, sayDigits, spokenDay, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  card_last4: z
    .string()
    .optional()
    .describe('Last 4 digits of the new card, if the customer knows them')
});

/** Card delivery tracking (KRT-TESLIMAT): where the new, replacement or renewal card is. Read-only. */
export const cardDelivery: ActionDef<z.infer<typeof P>, { shipments: CardShipment[] }> = {
  name: 'card_delivery',
  intent: 'card_delivery',
  description: {
    en: 'Track a card on its way (new, replacement or renewal card): status, courier, expected delivery day, tracking number.',
    tr: 'Yoldaki kartın (yeni, yenileme, kayıp sonrası yeni kart) takibi: durum, kurye, tahmini teslim günü, takip numarası.'
  },
  params: P,
  async prepare(ctx, p) {
    const all = (await ctx.adapter.cardServicing?.listShipments(ctx.customer.id)) ?? [];
    const shipments = all.filter((s) => !p.card_last4 || s.last4 === p.card_last4);
    return {
      facts: { shipments: shipments.length ? shipments : all },
      mutating: false
    };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [
        {
          id: 'read_only',
          passed: true,
          detail: 'shipment read, caller is the card holder'
        }
      ]
    };
  },
  async execute(ctx, _p, f) {
    const L = ctx.lang;
    const tz = bankTimeZone(ctx.bank.country);
    const ST = {
      preparing: t(
        L,
        'hazırlanıyor, henüz kuryeye verilmedi',
        'being prepared, not handed to the courier yet'
      ),
      shipped: t(L, 'kuryede, yolda', 'with the courier, on its way'),
      out_for_delivery: t(L, 'bugün dağıtımda', 'out for delivery today'),
      delivered: t(L, 'teslim edildi', 'delivered'),
      returned: t(
        L,
        'teslim edilemedi ve bankaya geri döndü',
        'could not be delivered and was returned to the bank'
      )
    };
    const WHY = {
      new: t(L, 'yeni', 'new'),
      renewal: t(L, 'süresi dolduğu için yenilenen', 'renewal'),
      replacement: t(L, 'kayıp/çalıntı sonrası yeni', 'replacement')
    };
    const items = f.shipments.slice(0, 3).map((s) => ({
      card: `${s.product} ****${s.last4}`,
      status: s.status,
      carrier: s.carrier,
      expected: spokenDay(s.etaDate, L, tz),
      delivered: spokenDay(s.deliveredAt, L, tz),
      area: s.area,
      trackingNumberSpoken: sayDigits(s.trackingNo.replace(/\D/g, '').slice(-6), L),
      summary: t(
        L,
        `Son dört hanesi ${sayDigits(s.last4, 'tr')} olan ${WHY[s.reason]} ${s.product} kartınız ${ST[s.status]}.${s.status === 'delivered' ? (s.deliveredAt ? ` Teslim tarihi ${spokenDay(s.deliveredAt, L, tz)}.` : '') : s.etaDate && s.status !== 'returned' ? ` ${s.carrier} ile ${s.area} adresinize tahmini teslim ${spokenDay(s.etaDate, L, tz)}.` : ''}`,
        `Your ${WHY[s.reason]} ${s.product} card ending ${sayDigits(s.last4, 'en')} is ${ST[s.status]}.${s.status === 'delivered' ? (s.deliveredAt ? ` It was delivered ${spokenDay(s.deliveredAt, L, tz)}.` : '') : s.etaDate && s.status !== 'returned' ? ` ${s.carrier} expects to deliver it to ${s.area} ${spokenDay(s.etaDate, L, tz)}.` : ''}`
      )
    }));
    if (!items.length)
      return {
        shipments: [],
        summary: t(
          L,
          'Adınıza yolda olan bir kart görünmüyor.',
          'I don’t see any card on its way to you.'
        ),
        instruction: t(
          L,
          'Yolda kart yok. Kart kaybolduysa card_freeze ile bloke + yeni kart önerebilirsin; yeni kart başvurusu için uzmana aktar.',
          'No card is on its way. If a card was lost, offer card_freeze (block + replacement); a new card application goes to a specialist.'
        )
      };
    return {
      shipments: items,
      instruction: t(
        L,
        'İlk kartın "summary" cümlesini söyle. Takip numarasını sadece sorarsa son altı hanesini "trackingNumberSpoken" ile söyle. İade olduysa uzmana aktar.',
        'Say the first card’s "summary". Give the tracking number only if asked, last six digits via "trackingNumberSpoken". If it was returned, offer a specialist.'
      )
    };
  }
};
