import { z } from 'zod';
import { t } from './format';
import type { ActionDef } from './types';

const P = z.object({
  reason: z.enum([
    'customer_request',
    'complaint',
    'fraud_suspected',
    'vulnerable_customer',
    'out_of_scope',
    'policy_escalation',
    'abusive_caller'
  ]),
  summary: z
    .string()
    .describe('One or two sentence summary so the human does not have to re-ask anything'),
  topic: z
    .string()
    .max(60)
    .optional()
    .describe(
      'For out_of_scope: the request in 2-5 words in the call language, as a noun phrase (e.g. "konut kredisi başvurusu", "a mortgage application")'
    )
});

/** One sentence telling the caller WHY they are being transferred (written by code, never improvised). */
function whyLine(lang: 'tr' | 'en', reason: z.infer<typeof P>['reason'], topic?: string) {
  const raw = topic?.trim().replace(/[.!?]+$/, '');
  const tp = raw && lang === 'tr' ? raw[0].toLocaleUpperCase('tr-TR') + raw.slice(1) : raw;
  switch (reason) {
    case 'customer_request':
      return t(lang, 'İsteğiniz üzerine', 'As you asked,');
    case 'complaint':
      return t(
        lang,
        'Şikayetinizle bir yetkilinin ilgilenmesi için',
        'So that a supervisor can take up your complaint,'
      );
    case 'fraud_suspected':
      return t(
        lang,
        'Güvenliğiniz için bu konuya dolandırıcılık ekibimizin bakması gerekiyor;',
        'For your security our fraud team needs to look at this, so'
      );
    case 'vulnerable_customer':
      return t(
        lang,
        'Size en iyi şekilde yardımcı olabilmesi için',
        'So that you get the best help with this,'
      );
    case 'policy_escalation':
      return t(
        lang,
        'Bu işlem için bir uzmanın onayı gerekiyor;',
        'This needs a specialist’s approval, so'
      );
    case 'out_of_scope':
      return tp
        ? t(
            lang,
            `${tp} konusunda buradan işlem yapamıyorum;`,
            `I can't handle ${tp} from here, so`
          )
        : t(lang, 'Bu konuda buradan işlem yapamıyorum;', "I can't handle this from here, so");
    default:
      return '';
  }
}

export const humanHandoff: ActionDef<z.infer<typeof P>, null> = {
  name: 'human_handoff',
  intent: 'human_handoff',
  description: {
    en: 'Transfer to a human colleague with a full summary. Use when the customer asks for a person, is upset, mentions legal action, or the request is out of scope.',
    tr: 'Özetle birlikte insan temsilciye aktarır.'
  },
  params: P,
  async prepare() {
    return { facts: null, mutating: false };
  },
  policy() {
    return {
      decision: 'escalate',
      rules: [
        { id: 'handoff.always_allowed', passed: true, detail: 'customer can always reach a human' }
      ]
    };
  },
  async execute(ctx, p) {
    const queue =
      ctx.bank.policy.escalation.queueName[ctx.lang] ?? ctx.bank.policy.escalation.queueName.en;
    // Abuse and the bank ends such calls: one honest closing line, no transfer.
    if (p.reason === 'abusive_caller' && ctx.bank.policy.conduct?.onAbuse === 'end')
      return {
        status: 'ended',
        hangup: true,
        say: t(
          ctx.lang,
          'Bu şekilde devam edemiyorum, görüşmeyi şimdi sonlandırıyorum. Dilediğiniz zaman tekrar arayabilirsiniz.',
          "I can't continue the call like this, so I'm ending it now. You're welcome to call us back any time."
        ),
        instruction: t(
          ctx.lang,
          'Görüşme sonlanıyor, aktarım YOK. "say" cümlesini bir kez aynen söyle, başka bir şey ekleme.',
          'The call is ending; there is NO transfer. Say the "say" line once, word for word, and nothing else.'
        )
      };
    return {
      status: 'transferred',
      queue,
      hangup: true,
      say: `${whyLine(ctx.lang, p.reason, p.topic)} ${t(
        ctx.lang,
        'sizi şimdi bir arkadaşıma aktarıyorum, her şeyi özetledim, tekrar anlatmanıza gerek yok.',
        "I'm connecting you to a colleague now; I've passed on everything so you won't need to repeat yourself."
      )}`
        .trim()
        .replace(/^s/, (c) => (whyLine(ctx.lang, p.reason, p.topic) ? c : c.toUpperCase())),
      instruction: t(
        ctx.lang,
        'Aktarım yapıldı. "say" cümlesini bir kez aynen söyle, başka bir şey ekleme; ardından görüşme temsilciye geçer.',
        'The transfer is done. Say the "say" line once, word for word, and nothing else; the call then moves to the colleague.'
      )
    };
  }
};
