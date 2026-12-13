import 'server-only';
import { ACTIONS, actionByToolName } from '../actions/registry';
import type { ActionContext } from '../actions/types';
import { t } from '../actions/format';
import { evaluatePolicy } from '../policy/engine';
import { persistCall } from '../audit/persist';
import { tighter } from '../guards';
import { runGuards } from '../guards/run';
import { addTranscript, ensureCall, routeCallUtterance, routingSettled } from './calls';
import { emit, getAdapter, getBank, newId, rt } from './state';
import type { CallRecord, ExceptionItem, ToolCallRecord } from './types';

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
  const rec: ToolCallRecord = { id: toolCallId, name, args, at: new Date().toISOString() };
  call.toolCalls.push(rec);
  const base = { bankId: call.bankId, callId };
  emit({ ...base, type: 'tool.proposed', layer: 'agent', data: { toolCallId, name, args } });

  if (name === 'confirm_pending_action') {
    const a = args as { confirmation_id?: string; approved?: boolean };
    const id =
      a.confirmation_id ??
      [...rt().pending.values()].find((p) => p.callId === callId)?.confirmationId;
    return finish(
      rec,
      started,
      id
        ? await resolveConfirmation(id, !!a.approved, 'voice')
        : { error: 'no pending confirmation' }
    );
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
    return finish(rec, started, { ok: true, hangup: true });
  }

  const bank = getBank(call.bankId);
  const action = actionByToolName(bank, name, call.purpose);
  if (!action)
    return finish(rec, started, { error: `Action ${name} is not enabled for ${bank.name}` });

  const parsed = action.params.safeParse(args ?? {});
  if (!parsed.success)
    return finish(rec, started, { error: `invalid arguments: ${parsed.error.message}` });

  const ctx = await contextFor(call);
  emit({
    ...base,
    type: 'layer',
    layer: 'adapter',
    data: { adapter: ctx.adapter.id, op: 'prepare', action: name }
  });
  const prep = await action.prepare(ctx, parsed.data);
  if (prep.error) return finish(rec, started, { error: prep.error });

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
    return finish(rec, started, {
      status: 'denied',
      reason: verdict.reason,
      rules: verdict.rules.filter((r) => !r.passed).map((r) => r.detail),
      instruction: t(
        call.lang,
        'Müşteriye nazikçe nedenini açıkla ve alternatif öner.',
        'Explain the reason politely and offer an alternative.'
      )
    });
  }
  if (verdict.decision === 'escalate') {
    const result = (
      name === 'human_handoff' ? await action.execute(ctx, parsed.data, prep.facts) : undefined
    ) as { status?: string; queue?: string } | undefined;
    const a = parsed.data as { summary?: string; reason?: string };
    if (result?.status === 'ended') {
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
      return finish(rec, started, result);
    }
    if (result?.status === 'transferred') {
      call.handoff = {
        queue: result.queue ?? '',
        reason: a.reason ?? '',
        at: new Date().toISOString()
      };
      emit({
        ...base,
        type: 'call.handoff',
        layer: 'ops',
        data: { queue: result.queue, reason: a.reason }
      });
      addTranscript(
        callId,
        'system',
        t(
          call.lang,
          `Temsilciye aktarıldı: ${result.queue}`,
          `Transferred to a colleague: ${result.queue}`
        )
      );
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
    // The call id rides in the confirmation id, so a fresh instance can find and restore it.
    const confirmationId = `${newId('cnf')}.${callId}`;
    const card = { id: confirmationId, ...prep.card };
    const pending = {
      confirmationId,
      callId,
      action: name,
      params: parsed.data,
      facts: prep.facts,
      card,
      toolCallId
    };
    rt().pending.set(confirmationId, pending);
    (call.pendingConfirmations ??= []).push(pending);
    persistCall(call);
    emit({ ...base, type: 'confirmation.requested', layer: 'policy', data: { card } });
    return finish(rec, started, {
      status: 'awaiting_confirmation',
      confirmation_id: confirmationId,
      readback: card.readback,
      card,
      instruction: t(
        call.lang,
        'Bu metni müşteriye oku ve onay iste. Ekranda da onay kartı var. Müşteri sözlü onay verirse confirm_pending_action çağır. Onay gelmeden işlemin yapıldığını SÖYLEME.',
        'Read this back and ask for confirmation. A confirmation card is on screen too. If the customer confirms verbally call confirm_pending_action. Never say it is done before confirmation.'
      )
    });
  }
  emit({ ...base, type: 'layer', layer: 'actions', data: { action: name, op: 'execute' } });
  const result = await action.execute(ctx, parsed.data, prep.facts);
  markIntent(call, action.intent);
  return finish(rec, started, result);
}

function finish(rec: ToolCallRecord, started: number, result: unknown) {
  rec.result = result;
  rec.latencyMs = Date.now() - started;
  const call = [...rt().calls.values()].find((c) => c.toolCalls.includes(rec));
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
    return {
      status: 'cancelled',
      instruction: t(
        call.lang,
        'İşlem iptal edildi, başka bir isteği var mı sor.',
        'Cancelled. Ask if there is anything else.'
      )
    };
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
    data: { toolCallId: p.toolCallId, name: p.action, result, confirmed: true, via }
  });
  return { status: 'done', confirmed_via: via, result };
}
