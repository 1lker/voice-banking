import { z } from 'zod';
import { sayDigits, t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  account: z
    .string()
    .optional()
    .describe('Which account, in the customer’s words (e.g. "vadesiz", "savings"), if said')
});

/** IBAN / account number in digit groups the voice can read without swapping digits. */
function spokenIdentifier(id: string, lang: 'tr' | 'en') {
  const clean = id.replace(/\s/g, '');
  const head = clean.match(/^[A-Z]{2}/)?.[0] ?? '';
  const digits = clean.slice(head.length);
  const groups = digits.match(/.{1,4}/g) ?? [];
  return [head.split('').join(' '), ...groups.map((g) => sayDigits(g, lang))]
    .filter(Boolean)
    .join(' — ');
}

/** IBAN and account details (HSP-IBAN). Read-only: only the caller's own accounts. */
export const accountDetails: ActionDef<z.infer<typeof P>, null> = {
  name: 'get_account_details',
  intent: 'account_details',
  description: {
    en: 'The customer’s own account details: IBAN (TR) or masked account and routing number (US), account name and type. Use when they ask for their IBAN or account number.',
    tr: 'Müşterinin kendi hesap bilgileri: IBAN, hesap adı ve türü. IBAN ya da hesap numarası sorulduğunda.'
  },
  params: P,
  async prepare() {
    return { facts: null, mutating: false };
  },
  policy() {
    return {
      decision: 'allow',
      rules: [
        {
          id: 'read_only',
          passed: true,
          detail: 'own account details to the verified caller'
        }
      ]
    };
  },
  async execute(ctx, p) {
    const L = ctx.lang;
    const all = (await ctx.adapter.listAccounts(ctx.customer.id)).filter(
      (a) => a.type !== 'credit'
    );
    const q = p.account?.toLocaleLowerCase(L === 'tr' ? 'tr-TR' : 'en-US');
    const hit = q
      ? all.filter(
          (a) =>
            a.label.toLocaleLowerCase(L === 'tr' ? 'tr-TR' : 'en-US').includes(q) ||
            a.type.includes(q)
        )
      : [];
    const list = hit.length ? hit : all;
    return {
      accounts: list.map((a) => ({
        label: a.label,
        type: a.type,
        identifier: a.identifier,
        spoken: spokenIdentifier(a.identifier, L)
      })),
      instruction: t(
        L,
        'Birden fazla hesap varsa hangisi olduğunu sor. IBAN’ı "spoken" alanındaki gruplarla, gruplar arasında kısa duraklayarak yavaşça oku ve tekrar etmeyi teklif et.',
        'If there is more than one account, ask which. Read the identifier slowly from "spoken", pausing between groups, and offer to repeat it.'
      )
    };
  }
};
