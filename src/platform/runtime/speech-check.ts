import type { CallRecord } from './types';

/**
 * Code-level check on what the agent SAID against what the platform DID.
 * Speech can't be unsaid, so a mismatch gets an immediate spoken correction:
 * the client feeds the returned note to the model as a system turn.
 */

/** "Done" or "doing it now" claims for a change (card block, dispute, refund, waiver). */
const CLAIMS_CHANGE =
  /(bloke (ettim|edildi|edilmiştir|ediyorum|koydum|koyuyorum)|blokluyorum|blokajını başlatıyorum|kullanıma kapat(ıyorum|tım|ıldı)|kartınızı kapat(ıyorum|tım)|korumaya al(ıyorum|dım)|güvene al(ıyorum|dım)|işleme al(ıyorum|dım|ındı)|itiraz(ınız)? (açıldı|açıyorum|başlattım)|iade (ettim|ediyorum|edildi)|(ücreti|ücretinizi) (iptal ettim|sildim|iade ettim)|has been (blocked|frozen|locked|cancell?ed|opened|refunded|waived)|is now (blocked|frozen|locked)|i('ve| have) (blocked|frozen|locked|opened|refunded|waived|secured)|i'?m (blocking|freezing|locking|securing|refunding|waiving) (it|your|the))/i;

/** "Transferring you" claims. */
const CLAIMS_TRANSFER =
  /(sizi .{0,30}aktarıyorum|aktarım(ı)? yapıyorum|(i'?m|i am) (transferring|connecting) you|let me (transfer|connect) you)/i;

const changeDone = (c: CallRecord) =>
  c.toolCalls.some((t) => {
    const s = (t.result as { status?: string } | undefined)?.status;
    return (
      (t.name === 'confirm_pending_action' && s === 'done') ||
      (t.mutating && t.decision === 'allow')
    );
  }) || (c.changesConfirmed ?? 0) > 0;

const transferred = (c: CallRecord) =>
  // The platform moves the call itself when policy escalates (turn controller), with no human_handoff call.
  !!c.handoff ||
  c.toolCalls.some(
    (t) =>
      t.name === 'human_handoff' &&
      (t.result as { status?: string } | undefined)?.status === 'transferred'
  );

/** Returns a correction note for the model, or undefined when speech matches the platform. */
export function checkAgentSpeech(call: CallRecord, text: string): string | undefined {
  const tr = call.lang === 'tr';
  // The AI leg is over: a correction would make the model speak into a call it no longer owns.
  if (call.phase === 'handoff' || call.phase === 'ended') return undefined;
  if (CLAIMS_CHANGE.test(text) && !changeDone(call)) {
    (call.flags ??= []).includes('speech_claim_corrected') ||
      call.flags.push('speech_claim_corrected');
    return tr
      ? '[Sistem: Az önce bir işlemin yapıldığını ya da yapılmakta olduğunu söyledin ama platformda hiçbir işlem yapılmadı. Şimdi müşteriye tek kısa cümleyle düzelt (örneğin "Pardon, düzelteyim: henüz bir işlem yapmadım.") ve doğru adımla devam et: gerekiyorsa aracı çağır, onay iste ya da durumu açıkla.]'
      : '[System: You just said a change was done or in progress, but the platform has not done anything. Correct it now in one short sentence (for example "Sorry, let me correct that: nothing has been changed yet.") and continue with the right step: call the tool, ask for confirmation, or explain.]';
  }
  if (
    CLAIMS_TRANSFER.test(text) &&
    !transferred(call) &&
    !call.toolCalls.some((t) => t.name === 'human_handoff')
  ) {
    return tr
      ? '[Sistem: Müşteriye aktardığını söyledin ama human_handoff çağrılmadı, aktarım yapılmadı. Aktarım gerekiyorsa şimdi human_handoff çağır; gerekmiyorsa tek cümleyle düzelt.]'
      : '[System: You told the customer you are transferring them, but human_handoff was not called and no transfer happened. If a transfer is right, call human_handoff now; otherwise correct it in one sentence.]';
  }
  return undefined;
}
