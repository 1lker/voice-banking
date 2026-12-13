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
    .describe('One or two sentence summary so the human does not have to re-ask anything')
});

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
        {
          id: 'handoff.always_allowed',
          passed: true,
          detail: 'customer can always reach a human'
        }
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
      say: t(
        ctx.lang,
        'Sizi şimdi bir arkadaşıma aktarıyorum, her şeyi özetledim, tekrar anlatmanıza gerek yok.',
        "I'm connecting you to a colleague now; I've passed on everything so you won't need to repeat yourself."
      ),
      instruction: t(
        ctx.lang,
        'Aktarım yapıldı. "say" cümlesini bir kez aynen söyle, başka bir şey ekleme; ardından görüşme temsilciye geçer.',
        'The transfer is done. Say the "say" line once, word for word, and nothing else; the call then moves to the colleague.'
      )
    };
  }
};
