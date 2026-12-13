import { z } from 'zod';
import type { Card, CredentialProfile } from '../domain/types';
import { sayDigits, t } from './format';
import type { PolicyRuleResult } from '../runtime/types';
import type { ActionContext, ActionDef } from './types';

const P = z.object({
  target: z
    .enum(['online_banking', 'card_pin'])
    .describe(
      'online_banking = internet/mobile banking password (Tek Şifre), forgotten or locked; card_pin = a card PIN, forgotten or blocked'
    ),
  card_last4: z
    .string()
    .optional()
    .describe('For card_pin: last 4 digits, if the customer said them'),
  card_kind: z.enum(['debit', 'credit']).optional().describe('For card_pin: debit or credit card')
});

export const PASSWORD_DEFAULTS = { simSwapHoldHours: 72, maxResetsPerDay: 2 };

interface Facts {
  profile: CredentialProfile | null;
  card?: Card;
  simHoursAgo?: number;
  resetsToday: number;
  lockedNow: boolean;
}

const HOUR = 3600000;

/** Which card a PIN request is about; null + ask when it is not clear yet. */
async function pickCard(ctx: ActionContext, p: z.infer<typeof P>) {
  const cards = (await ctx.adapter.listCards(ctx.customer.id)).filter(
    (c) => c.status !== 'replaced'
  );
  const match = cards.filter(
    (c) => (!p.card_last4 || c.last4 === p.card_last4) && (!p.card_kind || c.kind === p.card_kind)
  );
  const list = (cs: Card[]) => cs.map((c) => `${c.kind} ****${c.last4}`).join(', ');
  if (match.length === 1) return { card: match[0] };
  if (!match.length)
    return {
      ask:
        t(
          ctx.lang,
          'Eşleşen kart yok. Müşterinin kartları: ',
          'No matching card. Customer cards: '
        ) + list(cards)
    };
  return {
    ask: t(ctx.lang, 'Hangi kartın şifresi? ', 'Which card is the PIN for? ') + list(match)
  };
}

/**
 * Password and PIN help (SFR-* call reasons, ~11% of call volume). Nothing secret is ever said
 * on the call: the core sends a one-time code or a PIN-setting link to the registered phone and
 * clears a failed-attempt lock. Code decides (SIM-swap hold, daily limit); the customer confirms.
 */
export const passwordReset: ActionDef<z.infer<typeof P>, Facts> = {
  name: 'reset_password',
  intent: 'password_reset',
  description: {
    en: 'Forgotten or locked internet/mobile banking password, or a forgotten/blocked card PIN: sends a one-time password or PIN-setting link to the registered phone and clears the lock. Never ask for, repeat or accept any password, PIN or code.',
    tr: 'Unutulan ya da bloke olan internet/mobil şifre veya kart şifresi: kayıtlı telefona tek kullanımlık şifre ya da şifre belirleme bağlantısı gönderir, blokeyi kaldırır. Şifre, PIN veya kod asla sorulmaz.'
  },
  params: P,
  async prepare(ctx, p) {
    const port = ctx.adapter.credentials;
    const profile = port ? await port.getProfile(ctx.customer.id) : null;
    let card: Card | undefined;
    if (p.target === 'card_pin') {
      const r = await pickCard(ctx, p);
      if (!r.card)
        return {
          facts: { profile, resetsToday: 0, lockedNow: false },
          mutating: true,
          error: r.ask
        };
      card = r.card;
    }
    const now = Date.now();
    const simHoursAgo = profile?.simChangedAt
      ? (now - Date.parse(profile.simChangedAt)) / HOUR
      : undefined;
    const resetsToday = (profile?.resets ?? []).filter(
      (x) => now - Date.parse(x) < 24 * HOUR
    ).length;
    const lockedNow =
      p.target === 'online_banking'
        ? profile?.online.status === 'locked'
        : profile?.pins.find((x) => x.cardId === card?.id)?.status === 'locked';
    const phone = profile?.registeredPhone.slice(-4) ?? '';
    const facts: Facts = {
      profile,
      card,
      simHoursAgo,
      resetsToday,
      lockedNow: !!lockedNow
    };
    if (!profile) return { facts, mutating: true };

    const digits = sayDigits(phone, ctx.lang);
    const cardWord = card
      ? t(
          ctx.lang,
          `son dört hanesi ${sayDigits(card.last4, 'tr')} olan ${card.kind === 'credit' ? 'kredi' : 'banka'} kartınız`,
          `your ${card.kind} card ending ${sayDigits(card.last4, 'en')}`
        )
      : '';
    const spoken =
      p.target === 'online_banking'
        ? t(
            ctx.lang,
            `${lockedNow ? 'İnternet ve mobil şifreniz hatalı girişler yüzünden bloke görünüyor. ' : ''}Onaylarsanız kayıtlı cep telefonunuza, sonu ${digits} olan numaraya tek kullanımlık bir şifre göndereceğim${lockedNow ? ' ve blokeyi kaldıracağım' : ''}; girişte yeni şifrenizi kendiniz belirleyeceksiniz. Onaylıyor musunuz?`,
            `${lockedNow ? 'Your online banking login is locked after too many wrong attempts. ' : ''}If you confirm, I'll text a one-time password to your registered phone ending ${digits}${lockedNow ? ' and remove the lock' : ''}; you'll set your new password yourself when you log in. Do you confirm?`
          )
        : t(
            ctx.lang,
            `${lockedNow ? `${cardWord[0].toUpperCase()}${cardWord.slice(1)} için şifre hatalı girişler yüzünden bloke görünüyor. ` : ''}Onaylarsanız ${cardWord} için kayıtlı cep telefonunuza, sonu ${digits} olan numaraya şifre belirleme mesajı göndereceğim${lockedNow ? ' ve blokeyi kaldıracağım' : ''}; yeni şifrenizi o mesajdan kendiniz belirleyeceksiniz. Onaylıyor musunuz?`,
            `${lockedNow ? `The PIN on ${cardWord} is blocked after too many wrong tries. ` : ''}If you confirm, I'll text a PIN-setting link for ${cardWord} to your registered phone ending ${digits}${lockedNow ? ' and remove the block' : ''}; you'll choose the new PIN yourself from that message. Do you confirm?`
          );
    const what =
      p.target === 'online_banking'
        ? t(ctx.lang, 'İnternet/mobil şifre sıfırlama', 'Online banking password reset')
        : t(ctx.lang, 'Kart şifresi yenileme', 'Card PIN reset');
    return {
      facts,
      mutating: true,
      card: {
        title: what,
        lines: [
          { label: t(ctx.lang, 'İşlem', 'Action'), value: what },
          ...(card
            ? [
                {
                  label: t(ctx.lang, 'Kart', 'Card'),
                  value: `${card.brand.toUpperCase()} ${card.kind} •••• ${card.last4}`
                }
              ]
            : []),
          {
            label: t(ctx.lang, 'Gönderilecek', 'Sent to'),
            value: `•••• ${phone}`
          },
          ...(lockedNow
            ? [
                {
                  label: t(ctx.lang, 'Bloke', 'Lock'),
                  value: t(ctx.lang, 'Kaldırılacak', 'Will be removed')
                }
              ]
            : [])
        ],
        readback: t(
          ctx.lang,
          `${what}: sonu ${phone.split('').join(' ')} olan kayıtlı telefona gönderilecek. Onaylıyor musunuz?`,
          `${what}: sent to the registered phone ending ${phone.split('').join(' ')}. Do you confirm?`
        ),
        spoken
      }
    };
  },
  policy(ctx, p, f) {
    const cfg = { ...PASSWORD_DEFAULTS, ...ctx.bank.policy.credentials };
    if (!f.profile)
      return {
        decision: 'escalate',
        rules: [
          {
            id: 'password.core_supported',
            passed: false,
            detail: 'core has no credential service'
          }
        ],
        reason: 'No credential service on this core'
      };
    const rules: PolicyRuleResult[] = [
      {
        id: 'password.never_by_voice',
        passed: true,
        detail: 'no password, PIN or code is said on the call; sent to the registered phone'
      },
      {
        id: 'password.card_owned_by_caller',
        passed: !f.card || f.card.customerId === ctx.customer.id,
        detail: f.card ? `card ${f.card.id} belongs to ${f.card.customerId}` : 'online password'
      },
      {
        id: 'password.sim_swap_hold',
        passed: f.simHoursAgo === undefined || f.simHoursAgo >= cfg.simSwapHoldHours,
        detail:
          f.simHoursAgo === undefined
            ? 'no SIM change on record'
            : `SIM changed ${Math.round(f.simHoursAgo)} h ago (hold ${cfg.simSwapHoldHours} h)`
      },
      {
        id: 'password.daily_limit',
        passed: f.resetsToday < cfg.maxResetsPerDay,
        detail: `${f.resetsToday} resets in the last 24 h (max ${cfg.maxResetsPerDay})`,
        vars: { max: cfg.maxResetsPerDay }
      }
    ];
    if (!rules[1].passed) return { decision: 'deny', rules, reason: 'Card is not the caller’s' };
    // A fresh SIM on the registered number is the classic SMS-reset takeover: a person checks it.
    if (!rules[2].passed)
      return {
        decision: 'escalate',
        rules,
        reason: 'Recent SIM change: SMS reset needs a human check'
      };
    if (!rules[3].passed) return { decision: 'deny', rules, reason: 'Daily reset limit reached' };
    return {
      decision: 'confirm',
      rules: [
        ...rules,
        {
          id: 'password.require_confirmation',
          passed: true,
          detail: 'credential change, read-back + yes'
        }
      ]
    };
  },
  async execute(ctx, p, f) {
    const port = ctx.adapter.credentials!;
    const r =
      p.target === 'online_banking'
        ? await port.resetOnline(ctx.customer.id)
        : await port.resetPin(ctx.customer.id, f.card!.id);
    return { ok: true, reset: r };
  },
  outcome(ctx, p, f, r) {
    const reset = r?.reset;
    if (!reset) return undefined;
    const digits = sayDigits(reset.sentTo.replace(/\D/g, ''), ctx.lang);
    const never = t(
      ctx.lang,
      'Şifrenizi ya da gelen kodu kimseyle paylaşmayın; bankamız bunu hiçbir zaman sormaz.',
      'Never share the password or the code with anyone; the bank will never ask for it.'
    );
    const more = t(
      ctx.lang,
      'Başka bir konuda yardımcı olabilir miyim?',
      'Is there anything else I can help you with?'
    );
    if (p.target === 'online_banking')
      return t(
        ctx.lang,
        `Tamam, sonu ${digits} olan telefonunuza tek kullanımlık şifrenizi gönderdim${reset.unlocked ? ' ve blokeyi kaldırdım' : ''}. Şifre ${reset.validMinutes} dakika geçerli; girişte yeni şifrenizi belirleyeceksiniz. ${never} ${more}`,
        `Done: I've texted a one-time password to your phone ending ${digits}${reset.unlocked ? ' and removed the lock' : ''}. It's valid for ${reset.validMinutes} minutes, and you'll set a new password when you log in. ${never} ${more}`
      );
    const card = f.card!;
    return t(
      ctx.lang,
      `Tamam, son dört hanesi ${sayDigits(card.last4, 'tr')} olan kartınız için şifre belirleme mesajını sonu ${digits} olan telefonunuza gönderdim${reset.unlocked ? ' ve şifre blokesini kaldırdım' : ''}. Bağlantı ${reset.validMinutes} dakika geçerli. ${never} ${more}`,
      `Done: I've texted a PIN-setting link for your card ending ${sayDigits(card.last4, 'en')} to your phone ending ${digits}${reset.unlocked ? ' and removed the PIN block' : ''}. The link is valid for ${reset.validMinutes} minutes. ${never} ${more}`
    );
  }
};
