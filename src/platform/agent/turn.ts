/**
 * Turn controller: "the model proposes, code decides, code writes the commitment".
 *
 * A speech-to-speech model is free to say anything. What it may not do is own
 * the three things a bank is liable for: that a change happened, what the
 * numbers are, and where the call goes next. So every tool result that leaves
 * the platform is sealed here with:
 *
 *  - `phase`  the call's state after this step (a handoff is a state, not a sentence),
 *  - `say`    the line code wrote from the facts (read-back, outcome, transfer line),
 *  - `then`   what the voice client does after the line: listen, or hang up,
 *  - `instruction` one uniform sentence telling the model how to use `say`.
 *
 * It is provider-agnostic on purpose: OpenAI Realtime, Gemini Live and
 * ElevenLabs Agents all receive the same sealed object as their tool result,
 * and all three clients act on `then` / `hangup` in code.
 *
 * Pure module (no server imports): the browser hooks and the evals use it too.
 */

export type CallPhase =
  /** Normal conversation. */
  | 'open'
  /** A change was read back; nothing runs until an explicit confirm event. */
  | 'awaiting_confirmation'
  /** The AI leg is over: the call belongs to a human queue. No tool runs any more. */
  | 'handoff'
  /** The call was ended by the platform (abuse policy, end_call). */
  | 'ended';

export type Lang = 'tr' | 'en';

export interface Sealed {
  status?: string;
  phase: CallPhase;
  /** Code-written line. With `say_mode: 'verbatim'` the model says exactly this and nothing else. */
  say?: string;
  say_mode?: 'verbatim' | 'facts';
  then?: 'listen' | 'hangup';
  hangup?: boolean;
  instruction?: string;
  [k: string]: unknown;
}

const tr = (lang: Lang, a: string, b: string) => (lang === 'tr' ? a : b);

/** Lines the platform itself commits to. One place, so words and state can never disagree. */
export const LINES = {
  confirmPrompt: (lang: Lang, channel: 'phone' | 'web') =>
    channel === 'phone'
      ? tr(
          lang,
          "Onaylıyorsanız evet deyin ya da 1'e basın, iptal için 2'ye basın.",
          'Say yes or press 1 to confirm, press 2 to cancel.'
        )
      : '',
  escalatedTransfer: (lang: Lang) =>
    tr(
      lang,
      'Bu işlemi buradan yapamıyorum, o yüzden hiçbir değişiklik yapmadım. Sizi şimdi bir uzman arkadaşıma aktarıyorum, her şeyi özetledim, tekrar anlatmanıza gerek yok.',
      "I can't do that from here, so nothing has been changed. I'm connecting you to a specialist now; I've passed on everything so you won't need to repeat yourself."
    ),
  cancelled: (lang: Lang) =>
    tr(
      lang,
      'Tamam, işlemi iptal ettim, hiçbir değişiklik yapılmadı. Başka nasıl yardımcı olabilirim?',
      "Okay, I've cancelled that and nothing was changed. What else can I help you with?"
    ),
  reaskConfirmation: (lang: Lang, channel: 'phone' | 'web') =>
    tr(
      lang,
      `Onayınızı net alamadım, o yüzden henüz hiçbir şey yapmadım. ${channel === 'phone' ? "Onaylıyorsanız evet deyin ya da 1'e basın, iptal için 2'ye basın." : 'Onaylıyor musunuz, evet mi hayır mı?'}`,
      `I didn't catch a clear yes, so nothing has been done yet. ${channel === 'phone' ? 'Say yes or press 1 to confirm, press 2 to cancel.' : 'Do you confirm, yes or no?'}`
    ),
  abuseWarning: (lang: Lang, outcome: 'end' | 'transfer') =>
    tr(
      lang,
      `Size yardımcı olmak istiyorum, ama bu şekilde devam edersek ${outcome === 'end' ? 'görüşmeyi sonlandırmak zorunda kalacağımı' : 'sizi bir yetkiliye aktaracağımı'} bilmenizi isterim. Sorun nedir, nasıl yardımcı olabilirim?`,
      `I want to help, but if this continues ${outcome === 'end' ? 'I will have to end the call' : 'I will pass you to a supervisor'}. What's going on, and how can I help?`
    ),
  abuseRedirect: (lang: Lang) =>
    tr(
      lang,
      'Canınızı sıkan bir şey olduğu belli, hemen yardımcı olmak istiyorum. Sorun nedir?',
      "I can hear you're frustrated, and I want to sort this out. What's going on?"
    ),
  failed: (lang: Lang) =>
    tr(
      lang,
      'Bunu şu an tamamlayamadım, hiçbir değişiklik yapılmadı.',
      "I couldn't complete that just now, and nothing was changed."
    ),
  closed: (lang: Lang) =>
    tr(
      lang,
      'Görüşme temsilciye geçti; asistan artık konuşmuyor.',
      'The call now belongs to a colleague; the assistant no longer speaks.'
    )
};

const VERBATIM = (lang: Lang, then: 'listen' | 'hangup') =>
  tr(
    lang,
    `"say" alanındaki cümleyi bir kez, aynen söyle; önüne ya da arkasına hiçbir şey ekleme. ${then === 'hangup' ? 'Ardından sus: görüşme senden çıkıyor.' : 'Ardından sus ve müşteriyi bekle.'}`,
    `Say the "say" line once, word for word; add nothing before or after it. ${then === 'hangup' ? 'Then stop: the call is leaving you.' : 'Then stop and wait for the customer.'}`
  ) +
  // Some LLMs read a parked change as a failure and hand the call off. Say what it is.
  tr(
    lang,
    ' Bu normal bir adım; bir hata ya da sorun yok, hata oldu deme ve bu yüzden human_handoff çağırma.',
    ' This is the normal next step; nothing failed, so do not say there was an issue and do not call human_handoff because of it.'
  );

/** Put the code-written line first so the model reads it before any raw fact. */
export function seal(
  lang: Lang,
  phase: CallPhase,
  result: Record<string, unknown>,
  speak?: {
    say: string;
    then?: 'listen' | 'hangup';
    mode?: 'verbatim' | 'facts';
  }
): Sealed {
  if (!speak?.say) return { ...result, phase };
  const then = speak.then ?? 'listen';
  const mode = speak.mode ?? 'verbatim';
  const { status, instruction, say: _old, phase: _p, ...rest } = result as Sealed;
  return {
    ...(status ? { status } : {}),
    say: speak.say,
    say_mode: mode,
    then,
    ...(then === 'hangup' ? { hangup: true } : {}),
    instruction: mode === 'verbatim' ? VERBATIM(lang, then) : instruction,
    ...rest,
    phase
  };
}

/* ------------------------------------------------------------------ */
/* Explicit confirm event                                              */
/* ------------------------------------------------------------------ */

const YES: Record<Lang, RegExp> = {
  tr: /(^|[^\p{L}])(evet|eved|onayl[ıi]yorum|onay|onayla|tamam|olur|tabi+|tabii ki|aynen|do[ğg]ru|yap[ıi]n|l[üu]tfen|kabul|kapat[ıi]n|kapat|bloke edin|a[çc][ıi]n|he+|h[ıi] h[ıi]|yes|ok|okay)($|[^\p{L}])/iu,
  en: /(^|[^\p{L}])(yes|yeah|yep|yup|ya|correct|confirm|confirmed|i confirm|right|sure|ok|okay|go ahead|do it|please do|absolutely|that'?s (right|it|correct)|evet|tamam)($|[^\p{L}])/iu
};
const NO: Record<Lang, RegExp> = {
  tr: /(^|[^\p{L}])(hay[ıi]r|yok|istemiyorum|iptal|vazge[çc]tim|vazge[çc]|yanl[ıi][şs]|de[ğg]il|dur|durun|bekle|bekleyin|onaylam[ıi]yorum|no)($|[^\p{L}])/iu,
  en: /(^|[^\p{L}])(no|nope|nah|don'?t|do not|cancel|wrong|incorrect|stop|wait|hold on|not (that|right|correct|mine)|hay[ıi]r)($|[^\p{L}])/iu
};

export type ConfirmHeard = 'yes' | 'no' | 'unclear' | 'none' | 'keypad';

/**
 * What the customer's own words (or keypad) said after the read-back.
 * 'none' = no customer turn at all since the read-back: the model is confirming
 * on its own, which is the one thing it may never do.
 */
export function heardConfirmation(utterances: string[], lang: Lang): ConfirmHeard {
  const said = utterances.map((u) => u.trim()).filter(Boolean);
  if (!said.length) return 'none';
  // The last decisive thing they said wins: "evet ... teşekkürler" is a yes, "evet ... yok dur" is a no.
  let verdict: ConfirmHeard = 'unclear';
  for (const u of said) {
    const dtmf = u.match(/\[DTMF:\s*(\d)/i);
    // A real key press is resolved by the platform itself (it never reaches the model's confirm call).
    // "[DTMF: 1]" showing up as the customer's words is typed or spoken text: it confirms nothing.
    if (dtmf) {
      verdict = dtmf[1] === '2' ? 'no' : 'keypad';
      continue;
    }
    const text = u.toLocaleLowerCase(lang === 'tr' ? 'tr-TR' : 'en-US');
    const no = NO[lang].test(text);
    const yes = YES[lang].test(text);
    if (no) verdict = 'no';
    else if (yes) verdict = 'yes';
  }
  return verdict;
}
