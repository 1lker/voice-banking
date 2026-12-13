import 'server-only';
import { ruleLineFor } from '../agent/rule-lines';
import { deepLink, redirectFor } from '../policy/channel-redirect';
import { ACTIONS, actionByToolName } from '../actions/registry';
import type { ActionContext } from '../actions/types';
import { t } from '../actions/format';
import { evaluatePolicy } from '../policy/engine';
import { LINES, heardConfirmation, seal, type CallPhase, type ConfirmHeard } from '../agent/turn';
import { persistCall } from '../audit/persist';
import { tighter } from '../guards';
import { runGuards } from '../guards/run';
import { addTranscript, ensureCall, routeCallUtterance, routingSettled } from './calls';
import { emit, getAdapter, getBank, newId, rt } from './state';
import type { CallRecord, ExceptionItem, PendingAction, ToolCallRecord } from './types';

/** How long a confirm waits for the customer's own words to reach the platform (STT lags the model). */
export const confirmGate = { waitMs: 2500, readbackMinMs: 2500 };

function setPhase(call: CallRecord, phase: CallPhase, closingLine?: string) {
  if (call.phase === phase) return;
  const from = call.phase ?? 'open';
  call.phase = phase;
  if (closingLine) call.closingLine = closingLine;
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'layer',
    layer: 'agent',
    data: { op: 'call_phase', from, to: phase }
  });
}

/**
 * The explicit confirm event: the customer's own turn, heard AFTER the read-back was spoken.
 * The model's `approved: true` is only a proposal; this is what the platform checks.
 */
async function confirmEvent(
  call: CallRecord,
  p: PendingAction
): Promise<ConfirmHeard | 'unspoken'> {
  const since = p.requestedAt ?? '';
  const sinceMs = Date.parse(since) || 0;
  const read = () => {
    const after = call.transcript.filter((x) => x.at >= since);
    const spoken = after.findIndex((x) => x.role === 'agent');
    // Normal evidence that the read-back was spoken: an agent turn after the request. Some stacks post
    // the agent's line late or not at all (ElevenLabs sends it when the turn ends), so a customer turn
    // that arrives well after the request also counts: nobody answers a read-back within READBACK_MIN_MS.
    const said =
      spoken !== -1
        ? after.slice(spoken + 1)
        : after.filter((x) => Date.parse(x.at) - sinceMs >= confirmGate.readbackMinMs);
    const users = said.filter((x) => x.role === 'user').map((x) => x.text);
    if (spoken === -1 && !users.length) return 'unspoken' as const;
    return heardConfirmation(users, call.lang);
  };
  let heard = read();
  // Wait for a late transcript once per read-back, and never when the model confirms in the same breath
  // as the request (a model that retries the call must not add seconds of silence each time).
  const sameBreath = Date.now() - sinceMs < confirmGate.readbackMinMs;
  if ((heard === 'none' || heard === 'unspoken') && !p.waited && !sameBreath) {
    p.waited = true;
    const end = Date.now() + confirmGate.waitMs;
    while ((heard === 'none' || heard === 'unspoken') && Date.now() < end) {
      await new Promise((r) => setTimeout(r, 100));
      heard = read();
    }
  }
  return heard;
}

/** Policy sent this to a human: the platform itself moves the call, the model only says the line. */
function transferCall(call: CallRecord, queue: string, reason: string, line: string) {
  call.handoff = { queue, reason, at: new Date().toISOString() };
  call.outcome = 'handoff';
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'call.handoff',
    layer: 'ops',
    data: { queue, reason }
  });
  addTranscript(
    call.id,
    'system',
    t(call.lang, `Temsilciye aktarıldı: ${queue}`, `Transferred to a colleague: ${queue}`)
  );
  setPhase(call, 'handoff', line);
}

export async function contextFor(call: CallRecord): Promise<ActionContext> {
  const bank = getBank(call.bankId);
  const adapter = getAdapter(call.bankId);
  const customer = await adapter.getCustomer(call.customerId);
  if (!customer) throw new Error('customer not found');
  // The go-live gate reads the routed intent: let a slow-stage decision for the last utterance land first.
  await routingSettled(call);
  return {
    bank,
    adapter,
    customer,
    lang: call.lang,
    callId: call.id,
    utterances: call.transcript.filter((x) => x.role === 'user').map((x) => x.text),
    intent: call.routedIntent,
    callFlags: call.flags
  };
}

export function createException(e: Omit<ExceptionItem, 'id' | 'createdAt' | 'status'>) {
  const item: ExceptionItem = {
    ...e,
    id: newId('exc'),
    createdAt: new Date().toISOString(),
    status: 'open'
  };
  rt().exceptions.unshift(item);
  emit({
    bankId: e.bankId,
    callId: e.callId,
    type: 'exception.created',
    layer: 'ops',
    data: { exception: item }
  });
  return item;
}

function markIntent(call: CallRecord, intent: string) {
  if (!call.resolvedIntents.includes(intent)) call.resolvedIntents.push(intent);
}

/**
 * The single entry point for every tool call from any voice model.
 * proposed -> prepare (adapter reads) -> policy -> execute | confirm | deny | escalate
 */
export async function handleToolCall(
  callId: string,
  name: string,
  args: unknown,
  toolCallId = newId('tc')
) {
  const call = await ensureCall(callId);
  if (!call)
    return {
      error: 'unknown call',
      instruction:
        "Nothing was done: the system lost this call. Say so honestly in the customer's language, apologise and ask them to call back. Do not say you transferred or changed anything."
    };
  const started = Date.now();
  const rec: ToolCallRecord = {
    id: toolCallId,
    name,
    args,
    at: new Date().toISOString()
  };
  call.toolCalls.push(rec);
  const base = { bankId: call.bankId, callId };
  emit({
    ...base,
    type: 'tool.proposed',
    layer: 'agent',
    data: { toolCallId, name, args }
  });

  // A handoff is a state: once the call belongs to a human queue (or was ended), nothing runs.
  if ((call.phase === 'handoff' || call.phase === 'ended') && name !== 'end_call') {
    rec.decision = 'deny';
    return finish(rec, started, {
      status: 'call_closed',
      phase: call.phase,
      then: 'hangup',
      hangup: true,
      detail: LINES.closed(call.lang),
      instruction: t(
        call.lang,
        'Görüşme senden çıktı ve bu çağrı ÇALIŞTIRILMADI. Bu bir hata değil: hata oldu deme, özür dileme, hiçbir şey söyleme.',
        'The call has left you and this tool did NOT run. This is not an error: do not say anything went wrong, do not apologise, say nothing at all.'
      )
    });
  }

  if (name === 'confirm_pending_action') {
    const a = args as { confirmation_id?: string; approved?: boolean };
    const mine = [...rt().pending.values()].filter((p) => p.callId === callId);
    const p =
      (a.confirmation_id ? mine.find((x) => x.confirmationId === a.confirmation_id) : undefined) ??
      mine[mine.length - 1];
    if (!p)
      return finish(rec, started, {
        status: 'nothing_pending',
        error: 'no pending confirmation',
        instruction: t(
          call.lang,
          'Onay bekleyen bir işlem yok; bu çağrıyla hiçbir şey değişmedi. Bir işlemin yapıldığını söyleme.',
          'No change is waiting for confirmation; this call changed nothing. Do not say anything was done.'
        )
      });
    if (a.approved) {
      // Model proposes "the customer said yes"; code checks the customer's own turn.
      // Only the customer's own yes releases a change. Anything else they say (a card number, a question,
      // "the one ending 9031") identifies or asks; it is not consent, whatever the model concluded.
      const heard = await confirmEvent(call, p);
      const rule = {
        id: 'confirm.explicit_customer_yes',
        passed: heard === 'yes',
        detail:
          heard === 'unspoken'
            ? 'the read-back has not been spoken yet'
            : heard === 'keypad'
              ? 'keypad text is not a spoken yes (a real key press is resolved by the platform)'
              : heard === 'none'
                ? 'no customer turn after the read-back was spoken'
                : heard === 'no'
                  ? 'customer declined after the read-back'
                  : heard === 'yes'
                    ? 'customer said yes after the read-back'
                    : 'customer spoke after the read-back but did not say yes'
      };
      rec.rules = [rule];
      rec.decision = rule.passed ? 'allow' : 'confirm';
      emit({
        ...base,
        type: 'policy.decision',
        layer: 'policy',
        data: {
          toolCallId,
          name,
          decision: rec.decision,
          rules: [rule],
          reason: rule.passed ? undefined : "Confirmation needs the customer's own yes"
        }
      });
      if (!rule.passed)
        return finish(
          rec,
          started,
          seal(
            call.lang,
            'awaiting_confirmation',
            {
              status: 'awaiting_confirmation',
              confirmation_id: p.confirmationId,
              not_done: true,
              reason: rule.detail
            },
            {
              say:
                heard === 'none' || heard === 'unspoken'
                  ? `${p.card.spoken ?? p.card.readback} ${LINES.confirmPrompt(call.lang, call.channel)}`.trim()
                  : LINES.reaskConfirmation(call.lang, call.channel)
            }
          )
        );
    }
    return finish(rec, started, await resolveConfirmation(p.confirmationId, !!a.approved, 'voice'));
  }
  if (name === 'lookup_intent') {
    const u = String((args as { utterance?: string })?.utterance ?? '');
    const r = await routeCallUtterance(call, u);
    if (!r)
      return finish(rec, started, {
        found: false,
        instruction: t(
          call.lang,
          'Bu konuda bilgim yok; uzmana aktarmayı teklif et.',
          'No match; offer a specialist.'
        )
      });
    const it = r.intent;
    const tool = ACTIONS[it.capability]?.name;
    const live = it.status === 'live';
    return finish(rec, started, {
      found: true,
      intent: r.routed.id,
      label: r.routed.label,
      status: it.status,
      confidence: r.routed.score,
      answer: live && it.answer ? it.answer[call.lang] : undefined,
      tool: live && tool ? tool : undefined,
      instruction: !live
        ? t(
            call.lang,
            'Bu konu henüz canlıda değil: müşteriye bir uzmanın yardımcı olacağını söyle ve human_handoff çağır.',
            'This topic is not live yet: tell the customer a specialist will help and call human_handoff.'
          )
        : tool
          ? t(call.lang, `${tool} aracını kullan.`, `Use the ${tool} tool.`)
          : it.answer
            ? t(
                call.lang,
                'Cevabı kendi sözlerinle kısaca aktar.',
                'Give this answer briefly in your own words.'
              )
            : t(call.lang, 'Uzmana aktar.', 'Offer a specialist via human_handoff.')
    });
  }
  if (name === 'end_call') {
    setPhase(call, 'ended');
    return finish(rec, started, { ok: true, hangup: true, then: 'hangup' });
  }

  const bank = getBank(call.bankId);
  const action = actionByToolName(bank, name, call.purpose);
  if (!action)
    return finish(rec, started, {
      error: `Action ${name} is not enabled for ${bank.name}`
    });

  const parsed = action.params.safeParse(args ?? {});
  if (!parsed.success)
    return finish(rec, started, {
      error: `invalid arguments: ${parsed.error.message}`
    });

  const ctx = await contextFor(call);
  emit({
    ...base,
    type: 'layer',
    layer: 'adapter',
    data: { adapter: ctx.adapter.id, op: 'prepare', action: name }
  });
  const prep = await action.prepare(ctx, parsed.data);
  // A change the bank serves on another channel only is declined before any follow-up question.
  const redirected = prep.mutating && !!redirectFor(bank, action.intent);
  // "Which card?" is a question for the customer, not a failure: never let it be narrated as an error.
  if (prep.error && !redirected)
    return finish(rec, started, {
      status: 'needs_input',
      not_done: true,
      ask: prep.error,
      instruction: t(
        call.lang,
        'Hiçbir şey yapılmadı ve bu bir hata DEĞİL: hata oldu deme. "ask" içindeki seçenekleri kullanarak müşteriye tek bir kısa soru sor (kartlar için sadece son dört hane), cevabı alınca aracı yeniden çağır.',
        'Nothing was done and this is NOT an error: do not say something went wrong. Ask the customer one short question using the options in "ask" (cards by last four digits only), then call the tool again with the answer.'
      )
    });

  let verdict = evaluatePolicy(action, ctx, parsed.data, prep.facts, prep.mutating);
  rec.mutating = prep.mutating;
  const guarded = runGuards(
    bank,
    'action.before',
    {
      kind: 'action',
      action: name,
      intent: action.intent,
      mutating: prep.mutating,
      params: parsed.data,
      facts: prep.facts,
      ctx,
      verdict,
      mutationsThisCall: call.toolCalls.filter(
        (x) => x !== rec && x.mutating && (x.decision === 'allow' || x.decision === 'confirm')
      ).length
    },
    callId
  );
  for (const h of guarded.hits) {
    if (!h.decision) continue;
    let d = tighter(verdict.decision, h.decision);
    if (d === 'confirm' && !prep.card) d = verdict.decision;
    verdict = {
      ...verdict,
      decision: d,
      reason: d !== verdict.decision ? `Guard ${h.id}: ${h.detail}` : verdict.reason,
      rules: [...verdict.rules, { id: `guard.${h.id}`, passed: false, detail: h.detail }]
    };
  }
  rec.decision = verdict.decision;
  rec.rules = verdict.rules;
  emit({
    ...base,
    type: 'policy.decision',
    layer: 'policy',
    data: {
      toolCallId,
      name,
      decision: verdict.decision,
      rules: verdict.rules,
      reason: verdict.reason
    }
  });

  if (verdict.decision === 'deny') {
    // Bank-approved wording for this refusal, if the pack has one: spoken verbatim, never paraphrased.
    const approved = ruleLineFor(bank, verdict.rules, call.lang);
    const redirect = redirected ? redirectFor(bank, action.intent) : undefined;
    const sms = redirect
      ? {
          to: `•••${ctx.customer.phone.slice(-4)}`,
          link: deepLink(bank.id, action.intent, redirect.channel),
          sandbox: true
        }
      : undefined;
    if (sms)
      emit({
        ...base,
        type: 'layer',
        layer: 'adapter',
        data: { op: 'sms', action: name, ...sms }
      });
    if (approved)
      return finish(
        rec,
        started,
        seal(
          call.lang,
          'open',
          {
            status: 'denied',
            not_done: true,
            reason: verdict.reason,
            rules: verdict.rules.filter((r) => !r.passed).map((r) => r.detail),
            approved_line: approved.ruleId,
            ...(sms ? { sms_sent: sms, resolved: true } : {})
          },
          { say: approved.text }
        )
      );
    return finish(rec, started, {
      status: 'denied',
      not_done: true,
      reason: verdict.reason,
      rules: verdict.rules.filter((r) => !r.passed).map((r) => r.detail),
      ...(sms ? { sms_sent: sms } : {}),
      instruction: t(
        call.lang,
        'İşlem YAPILMADI. Yapıldığını ya da yapılmakta olduğunu söyleme; nedenini nazikçe açıkla ve bir alternatif öner.',
        'Nothing was changed. Never say it was done or is being done; explain the reason politely and offer an alternative.'
      )
    });
  }
  // A read-back was just issued and the customer has not said a word since: a handoff now is the model
  // misreading "awaiting confirmation" as a failure ("I ran into an issue, let me connect you").
  // The customer cannot have asked for a person yet, so the open read-back is returned instead.
  if (
    name === 'human_handoff' &&
    (parsed.data as { reason?: string }).reason !== 'abusive_caller'
  ) {
    const openNow = [...rt().pending.values()].filter((x) => x.callId === callId).at(-1);
    if (
      openNow &&
      !call.transcript.some((x) => x.role === 'user' && x.at >= (openNow.requestedAt ?? ''))
    ) {
      rec.decision = 'confirm';
      return finish(
        rec,
        started,
        seal(
          call.lang,
          'awaiting_confirmation',
          {
            status: 'awaiting_confirmation',
            confirmation_id: openNow.confirmationId,
            detail: t(
              call.lang,
              'Aktarım YAPILMADI ve gerek yok: hiçbir şey ters gitmedi. İşlem müşterinin onayını bekliyor; onay cümlesini oku ve cevabı bekle.',
              "No transfer was made and none is needed: nothing went wrong. The change is waiting for the customer's yes; say the read-back and wait for the answer."
            )
          },
          {
            say: `${openNow.card.spoken ?? openNow.card.readback} ${LINES.confirmPrompt(call.lang, call.channel)}`.trim()
          }
        )
      );
    }
  }
  // Abuse policy steps are counted in code: redirect, then the bank's warnings, only then the outcome.
  if (
    name === 'human_handoff' &&
    (parsed.data as { reason?: string }).reason === 'abusive_caller'
  ) {
    const conduct = bank.policy.conduct ?? { onAbuse: 'transfer' as const, warnings: 1 };
    const firstUser = call.transcript.findIndex((x) => x.role === 'user');
    const spoken =
      firstUser === -1
        ? 0
        : call.transcript.slice(firstUser + 1).filter((x) => x.role === 'agent').length;
    const needed = 1 + conduct.warnings;
    if (spoken < needed) {
      rec.decision = 'deny';
      const warn = spoken >= 1 && conduct.warnings > 0;
      emit({
        ...base,
        type: 'policy.decision',
        layer: 'policy',
        data: {
          toolCallId,
          name,
          decision: 'deny',
          rules: [
            {
              id: 'conduct.steps_before_outcome',
              passed: false,
              detail: `${spoken} of ${needed} calming turns spoken (redirect + ${conduct.warnings} warning)`
            }
          ],
          reason: 'Abuse outcome needs the redirect and the warning first'
        }
      });
      return finish(
        rec,
        started,
        seal(
          call.lang,
          call.phase ?? 'open',
          { status: 'not_yet', not_done: true },
          {
            say: warn
              ? LINES.abuseWarning(call.lang, conduct.onAbuse === 'end' ? 'end' : 'transfer')
              : LINES.abuseRedirect(call.lang)
          }
        )
      );
    }
  }
  if (verdict.decision === 'escalate') {
    const result = (
      name === 'human_handoff' ? await action.execute(ctx, parsed.data, prep.facts) : undefined
    ) as { status?: string; queue?: string } | undefined;
    const a = parsed.data as { summary?: string; reason?: string };
    const said = (result as { say?: string } | undefined)?.say;
    if (result?.status === 'ended') {
      setPhase(call, 'ended', said);
      (call.flags ??= []).includes('abusive_caller') || call.flags.push('abusive_caller');
      addTranscript(
        callId,
        'system',
        t(
          call.lang,
          'Görüşme kötü üslup nedeniyle sonlandırıldı.',
          'Call ended for abusive language.'
        )
      );
      return finish(
        rec,
        started,
        said ? seal(call.lang, 'ended', result, { say: said, then: 'hangup' }) : result
      );
    }
    if (result?.status === 'transferred')
      transferCall(call, result.queue ?? '', a.reason ?? '', said ?? '');
    // Policy escalated an action: the platform moves the call itself. The model is not asked to
    // "then call human_handoff" (it used to narrate the transfer, fail the second call and apologise).
    let auto: { queue: string } | undefined;
    if (!result && call.purpose !== 'collections') {
      const handoff = actionByToolName(bank, 'human_handoff', call.purpose);
      if (handoff) {
        const queue =
          bank.policy.escalation.queueName[call.lang] ?? bank.policy.escalation.queueName.en ?? '';
        auto = { queue };
        transferCall(call, queue, 'policy_escalation', LINES.escalatedTransfer(call.lang));
      }
    }
    createException({
      bankId: call.bankId,
      callId,
      kind: name === 'human_handoff' ? 'handoff' : 'policy_escalation',
      title: name === 'human_handoff' ? `Handoff: ${a.reason ?? ''}` : `Escalated: ${name}`,
      summary: a.summary ?? `${name} ${JSON.stringify(parsed.data)}; ${verdict.reason ?? ''}`,
      customerId: call.customerId,
      customerName: call.customerName
    });
    call.outcome = 'handoff';
    if (result?.status === 'transferred' && said)
      return finish(
        rec,
        started,
        seal(call.lang, 'handoff', result, { say: said, then: 'hangup' })
      );
    if (auto)
      return finish(
        rec,
        started,
        seal(
          call.lang,
          'handoff',
          {
            status: 'escalated',
            not_done: true,
            reason: verdict.reason,
            handoff: { status: 'transferred', queue: auto.queue }
          },
          { say: LINES.escalatedTransfer(call.lang), then: 'hangup' }
        )
      );
    return finish(
      rec,
      started,
      result ?? {
        status: 'escalated',
        reason: verdict.reason,
        instruction: t(
          call.lang,
          'İşlem YAPILMADI. Müşteriye bunu buradan yapamadığını ve bir uzmana aktardığını tek cümleyle söyle (yaptığını ya da yapmakta olduğunu söyleme), sonra human_handoff çağır.',
          'Nothing was changed. Tell the customer in one sentence that you cannot do this here and are passing them to a specialist (never say you are doing it or did it), then call human_handoff.'
        )
      }
    );
  }
  if (verdict.decision === 'confirm' && prep.card) {
    // One change at a time: while a read-back is open and the customer has not spoken since, a further
    // change request is not parked next to it (three waivers in one model turn left three open changes
    // and a "yes" nobody could attribute). The open read-back is returned again instead.
    const open = [...rt().pending.values()].filter((x) => x.callId === callId).at(-1);
    if (
      open &&
      !call.transcript.some((x) => x.role === 'user' && x.at >= (open.requestedAt ?? ''))
    ) {
      rec.decision = 'confirm';
      return finish(
        rec,
        started,
        seal(
          call.lang,
          'awaiting_confirmation',
          {
            status: 'one_at_a_time',
            not_done: true,
            confirmation_id: open.confirmationId,
            detail: t(
              call.lang,
              'Bu yeni istek ALINMADI: önce açık olan onay sonuçlanmalı. Açık onayı oku; sonuçlanınca diğer isteği yeniden çağır.',
              'This new request was NOT taken: the open confirmation must be settled first. Read the open one; call the other request again once it is settled.'
            )
          },
          {
            say: `${open.card.spoken ?? open.card.readback} ${LINES.confirmPrompt(call.lang, call.channel)}`.trim()
          }
        )
      );
    }
    // The call id rides in the confirmation id, so a fresh instance can find and restore it.
    const confirmationId = `${newId('cnf')}.${callId}`;
    const card = { id: confirmationId, ...prep.card };
    // One pending change per call: a new read-back replaces the old one, so a "yes" can only mean the latest.
    for (const old of [...rt().pending.values()])
      if (old.callId === callId) {
        rt().pending.delete(old.confirmationId);
        call.pendingConfirmations = call.pendingConfirmations?.filter(
          (x) => x.confirmationId !== old.confirmationId
        );
        emit({
          ...base,
          type: 'confirmation.resolved',
          layer: 'policy',
          data: {
            confirmationId: old.confirmationId,
            approved: false,
            via: 'superseded'
          }
        });
      }
    setPhase(call, 'awaiting_confirmation');
    const pending = {
      confirmationId,
      callId,
      requestedAt: new Date().toISOString(),
      action: name,
      params: parsed.data,
      facts: prep.facts,
      card,
      toolCallId
    };
    rt().pending.set(confirmationId, pending);
    (call.pendingConfirmations ??= []).push(pending);
    persistCall(call);
    emit({
      ...base,
      type: 'confirmation.requested',
      layer: 'policy',
      data: { card }
    });
    return finish(
      rec,
      started,
      seal(
        call.lang,
        'awaiting_confirmation',
        {
          status: 'awaiting_confirmation',
          step: 'ok_so_far',
          confirmation_id: confirmationId,
          readback: card.readback,
          card
        },
        {
          say: `${card.spoken ?? card.readback} ${LINES.confirmPrompt(call.lang, call.channel)}`.trim()
        }
      )
    );
  }
  emit({
    ...base,
    type: 'layer',
    layer: 'actions',
    data: { action: name, op: 'execute' }
  });
  const result = await action.execute(ctx, parsed.data, prep.facts);
  markIntent(call, action.intent);
  const line = prep.mutating ? action.outcome?.(ctx, parsed.data, prep.facts, result) : undefined;
  return finish(
    rec,
    started,
    line && result && typeof result === 'object'
      ? seal(call.lang, 'open', { status: 'done', ...(result as object) }, { say: line })
      : result
  );
}

function finish(rec: ToolCallRecord, started: number, result: unknown) {
  const call = [...rt().calls.values()].find((c) => c.toolCalls.includes(rec));
  // Every result carries the call's phase, so all three voice clients act on state, not on wording.
  if (call && result && typeof result === 'object' && !Array.isArray(result))
    result = { ...(result as object), phase: call.phase ?? 'open' };
  rec.result = result;
  rec.latencyMs = Date.now() - started;
  if (call)
    emit({
      bankId: call.bankId,
      callId: call.id,
      type: 'tool.result',
      layer: 'actions',
      data: {
        toolCallId: rec.id,
        name: rec.name,
        result,
        latencyMs: rec.latencyMs,
        decision: rec.decision
      }
    });
  return result;
}

export async function resolveConfirmation(
  confirmationId: string,
  approved: boolean,
  via: 'screen' | 'voice'
) {
  if (!rt().pending.has(confirmationId)) {
    // Not on this instance (redeploy mid-call): restoring the call restores its open confirmations.
    const callId = confirmationId.split('.')[1];
    if (callId) await ensureCall(callId);
  }
  const p = rt().pending.get(confirmationId);
  if (!p) return { error: 'confirmation not found or already used' };
  rt().pending.delete(confirmationId);
  const call = rt().calls.get(p.callId)!;
  if (call.phase === 'awaiting_confirmation') setPhase(call, 'open');
  call.pendingConfirmations = call.pendingConfirmations?.filter(
    (x) => x.confirmationId !== confirmationId
  );
  persistCall(call);
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'confirmation.resolved',
    layer: 'policy',
    data: { confirmationId, approved, via }
  });
  if (!approved)
    return seal(
      call.lang,
      'open',
      { status: 'cancelled', not_done: true },
      { say: LINES.cancelled(call.lang) }
    );
  const ctx = await contextFor(call);
  const action = actionByToolName(ctx.bank, p.action, call.purpose)!;
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'layer',
    layer: 'adapter',
    data: { adapter: ctx.adapter.id, op: 'execute', action: p.action }
  });
  const result = await action.execute(ctx, p.params, p.facts);
  markIntent(call, action.intent);
  call.changesConfirmed = (call.changesConfirmed ?? 0) + 1;
  emit({
    bankId: call.bankId,
    callId: call.id,
    type: 'tool.result',
    layer: 'actions',
    data: {
      toolCallId: p.toolCallId,
      name: p.action,
      result,
      confirmed: true,
      via
    }
  });
  const line = action.outcome?.(ctx, p.params, p.facts, result);
  const done = { status: 'done', confirmed_via: via, result };
  return line ? seal(call.lang, 'open', done, { say: line }) : done;
}
