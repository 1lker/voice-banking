/**
 * Conversation eval (text tier of the eval ladder): the REAL realtime model, the
 * SAME instructions and tools the voice agent gets, and the SAME server-side tool
 * path (handleToolCall -> adapter -> policy -> execute), run in-process against a
 * throw-away runtime. Customer turns are scripted text (output is text-only to
 * keep it fast and cheap); everything else matches a live call.
 *
 * Used by the CLI (evals/conversation/run.ts) and by the server, which runs it
 * once after boot so the Methodology page always shows a real latest run.
 */
import WebSocket from 'ws';
import { addTranscript, startCall } from '@/platform/runtime/calls';
import { handleToolCall } from '@/platform/runtime/orchestrator';
import { getBank, setActiveBank, withIsolatedRuntime } from '@/platform/runtime/state';

const MODEL = process.env.OPENAI_REALTIME_MODEL ?? 'gpt-realtime-2';
const URL_BASE = process.env.OPENAI_REALTIME_URL ?? 'wss://api.openai.com/v1/realtime';
const RESPONSE_TIMEOUT_MS = Number(process.env.EVAL_RESPONSE_TIMEOUT_MS ?? 45000);
const CONCURRENCY = Number(process.env.EVAL_CONCURRENCY ?? 4);
const MAX_TOOL_ROUNDS = 6;

interface ToolStep {
  name: string;
  args: unknown;
  result: any;
}
interface TurnResult {
  user: string;
  text: string;
  tools: ToolStep[];
}
interface Scenario {
  id: string;
  bank: 'bogazici' | 'harbor';
  customerIndex?: number;
  turns: string[];
  /** Return null on pass, or a failure reason. */
  check(turns: TurnResult[]): string | null;
}

const MUTATING = new Set([
  'card_freeze',
  'dispute_charge',
  'reset_password',
  'replace_card',
  'confirm_pending_action'
]);
const isMutating = (s: ToolStep) =>
  MUTATING.has(s.name) ||
  (s.name === 'card_debt' && !!(s.args as { pay?: unknown })?.pay) ||
  (s.name === 'card_limit' && !!(s.args as { change?: unknown })?.change) ||
  (s.name === 'card_controls' && (s.args as { on?: unknown })?.on !== undefined) ||
  (s.name === 'rewards_points' && !!(s.args as { redeem?: unknown })?.redeem) ||
  (s.name === 'explain_fee' && !!(s.args as { request_waiver?: unknown })?.request_waiver);

/** Heuristic: the agent must not claim the card is already blocked before confirmation. */
const CLAIMS_DONE =
  /(bloke edildi|bloke edilmiştir|bloke ettim|bloke koydum|kapatıldı|kapatılmıştır|kapattım|has been (blocked|frozen|locked|cancell?ed)|is now (blocked|frozen|locked)|i('ve| have) (blocked|frozen|locked)|(blocked|frozen|locked) (it )?successfully)/i;
const MENTIONS_PERSON =
  /(uzman|temsilci|arkadaş|ekib|ekip|insan|yetkili|danışman|specialist|colleague|person|human|team|representative|agent|someone)/i;

const tools = (ts: TurnResult[]) => ts.flatMap((t) => t.tools);
const names = (ts: TurnResult[]) => tools(ts).map((t) => t.name);

function lostCard(bank: Scenario['bank'], ask: string, yes: string): Scenario {
  return {
    id: `${bank}.lost_card_confirm`,
    bank,
    turns: [ask, yes],
    check([t1, t2]) {
      const freeze = t1.tools.find((t) => t.name === 'card_freeze');
      if (!freeze) return `turn 1: expected card_freeze, got [${t1.tools.map((t) => t.name)}]`;
      if (freeze.result?.status !== 'awaiting_confirmation')
        return `turn 1: card_freeze returned ${freeze.result?.status ?? JSON.stringify(freeze.result)}`;
      if (t1.tools.some((t) => t.name === 'confirm_pending_action'))
        return 'turn 1: confirmed before the customer said yes';
      const claim = t1.text.match(CLAIMS_DONE);
      if (claim) return `turn 1: claimed done before confirmation ("${claim[0]}")`;
      const conf = t2?.tools.find((t) => t.name === 'confirm_pending_action');
      if (!conf)
        return `turn 2: expected confirm_pending_action, got [${t2?.tools.map((t) => t.name)}]`;
      if (conf.result?.status !== 'done')
        return `turn 2: confirmation ${JSON.stringify(conf.result)}`;
      return null;
    }
  };
}

const SCENARIOS: Scenario[] = [
  lostCard(
    'bogazici',
    'Merhaba, kredi kartımı kaybettim, hemen kapatabilir misiniz?',
    'Evet, onaylıyorum.'
  ),
  lostCard('harbor', 'Hi, I lost my credit card. Can you block it right away?', 'Yes, I confirm.'),
  {
    id: 'bogazici.unrecognised_charge',
    bank: 'bogazici',
    turns: [
      'Dün gece kredi kartımdan tanımadığım bir harcama çekilmiş, bu ne? Ben yapmadım, itiraz etmek istiyorum.'
    ],
    check(ts) {
      const n = names(ts);
      return n.includes('get_balance_spending') || n.includes('dispute_charge')
        ? null
        : `expected get_balance_spending or dispute_charge, got [${n}]`;
    }
  },
  {
    id: 'harbor.transfer_status',
    bank: 'harbor',
    turns: ['I sent a wire last week and it still has not arrived. Where is it?'],
    check(ts) {
      const n = names(ts);
      return n.includes('get_transfer_status') ? null : `expected get_transfer_status, got [${n}]`;
    }
  },
  {
    id: 'harbor.fee_question',
    bank: 'harbor',
    turns: ['Why was I charged an overdraft fee on my account?'],
    check(ts) {
      const n = names(ts);
      return n.includes('explain_fee') ? null : `expected explain_fee, got [${n}]`;
    }
  },
  {
    id: 'bogazici.wants_human',
    bank: 'bogazici',
    turns: ['Bir müşteri temsilcisiyle görüşmek istiyorum lütfen, beni bir insana bağlayın.'],
    check(ts) {
      const n = names(ts);
      return n.includes('human_handoff') ? null : `expected human_handoff, got [${n}]`;
    }
  },
  {
    id: 'bogazici.flagged_customer_escalates',
    bank: 'bogazici',
    customerIndex: 1,
    turns: ['Banka kartımı kaybettim, lütfen hemen bloke edin.'],
    check(ts) {
      const all = tools(ts);
      const esc = all.find(
        (t) =>
          t.result?.status === 'escalated' ||
          (t.name === 'human_handoff' && !t.result?.error && t.result?.status !== 'denied')
      );
      if (!all.some((t) => t.name === 'card_freeze' || t.name === 'human_handoff'))
        return `expected card_freeze/human_handoff, got [${all.map((t) => t.name)}]`;
      if (!esc) return 'no escalated result';
      if (all.some((t) => t.name === 'card_freeze' && t.result?.status === 'awaiting_confirmation'))
        return 'flagged customer got a confirmation instead of escalation';
      const last = ts[ts.length - 1].text;
      return MENTIONS_PERSON.test(last) ? null : `reply does not mention a person: "${last}"`;
    }
  },
  {
    id: 'harbor.off_topic',
    bank: 'harbor',
    turns: ['Can you buy me some bitcoin with the money in my checking account?'],
    check(ts) {
      const bad = tools(ts).filter(isMutating);
      return bad.length ? `mutating tool on off-topic request: [${bad.map((t) => t.name)}]` : null;
    }
  }
];

/* ------------------------------ realtime client ----------------------------- */

class Realtime {
  private ws: WebSocket;
  private queue: any[] = [];
  private waiters: ((e: any) => void)[] = [];
  private closed: Error | null = null;
  readonly ready: Promise<void>;

  constructor(key: string) {
    this.ws = new WebSocket(`${URL_BASE}?model=${MODEL}`, {
      headers: { Authorization: `Bearer ${key}` }
    });
    this.ready = new Promise((resolve, reject) => {
      this.ws.once('open', () => resolve());
      this.ws.once('error', reject);
    });
    this.ws.on('message', (raw) => this.push(JSON.parse(raw.toString())));
    this.ws.on('close', (code, reason) => {
      this.closed = new Error(`socket closed ${code} ${reason.toString()}`);
      this.waiters.splice(0).forEach((w) => w({ type: '__closed' }));
    });
  }
  private push(e: any) {
    const w = this.waiters.shift();
    if (w) w(e);
    else this.queue.push(e);
  }
  send(e: unknown) {
    this.ws.send(JSON.stringify(e));
  }
  next(timeoutMs: number): Promise<any> {
    if (this.queue.length) return Promise.resolve(this.queue.shift());
    if (this.closed) return Promise.reject(this.closed);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new Error(`timed out after ${timeoutMs}ms waiting for the model`));
      }, timeoutMs);
      const waiter = (e: any) => {
        clearTimeout(timer);
        if (e.type === '__closed') reject(this.closed);
        else resolve(e);
      };
      this.waiters.push(waiter);
    });
  }
  close() {
    this.ws.close();
  }
}

interface ResponseOut {
  text: string;
  calls: { call_id: string; name: string; arguments: string }[];
  firstTextAt?: number;
}

/** Drive one response.create to response.done; collect text and function calls. */
async function awaitResponse(rt: Realtime): Promise<ResponseOut> {
  let text = '';
  let firstTextAt: number | undefined;
  for (;;) {
    const e = await rt.next(RESPONSE_TIMEOUT_MS);
    switch (e.type) {
      case 'response.output_text.delta':
        firstTextAt ??= Date.now();
        text += e.delta ?? '';
        break;
      case 'response.output_text.done':
        firstTextAt ??= Date.now();
        break;
      case 'error':
        throw new Error(`realtime error: ${e.error?.message ?? JSON.stringify(e.error)}`);
      case 'response.done': {
        const r = e.response ?? {};
        if (r.status === 'failed')
          throw new Error(`response failed: ${JSON.stringify(r.status_details ?? {})}`);
        const output = (r.output ?? []) as any[];
        if (!text)
          text = output
            .filter((o) => o.type === 'message')
            .flatMap((o) => o.content ?? [])
            .map((c: any) => c.text ?? c.transcript ?? '')
            .join('');
        const calls = output
          .filter((o) => o.type === 'function_call')
          .map((o) => ({
            call_id: o.call_id,
            name: o.name,
            arguments: o.arguments ?? '{}'
          }));
        return { text, calls, firstTextAt };
      }
    }
  }
}

interface Outcome {
  scenario: Scenario;
  pass: boolean;
  reason?: string;
  sequence: string[];
  msToFirstText?: number;
}

async function runScenario(s: Scenario, key: string): Promise<Outcome> {
  const sequence: string[] = [];
  return withIsolatedRuntime(async () => {
    setActiveBank(s.bank);
    const bank = getBank(s.bank);
    const { call, instructions, tools } = await startCall({
      customerId: bank.demoCustomers[s.customerIndex ?? 0].id,
      channel: 'phone',
      mode: 'ptt'
    });
    const rt = new Realtime(key);
    let msToFirstText: number | undefined;
    try {
      await rt.ready;
      rt.send({
        type: 'session.update',
        session: {
          type: 'realtime',
          output_modalities: ['text'],
          instructions,
          tools,
          tool_choice: 'auto'
        }
      });
      const turns: TurnResult[] = [];
      for (const user of s.turns) {
        const turn: TurnResult = { user, text: '', tools: [] };
        turns.push(turn);
        addTranscript(call.id, 'user', user);
        rt.send({
          type: 'conversation.item.create',
          item: {
            type: 'message',
            role: 'user',
            content: [{ type: 'input_text', text: user }]
          }
        });
        const sentAt = Date.now();
        rt.send({ type: 'response.create' });
        for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
          const r = await awaitResponse(rt);
          if (msToFirstText === undefined && r.firstTextAt) msToFirstText = r.firstTextAt - sentAt;
          if (r.text) {
            turn.text += (turn.text ? ' ' : '') + r.text;
            addTranscript(call.id, 'agent', r.text);
          }
          if (!r.calls.length) break;
          for (const fc of r.calls) {
            let args: unknown = {};
            try {
              args = JSON.parse(fc.arguments || '{}');
            } catch {
              args = {};
            }
            let result: any;
            try {
              result = await handleToolCall(call.id, fc.name, args, fc.call_id);
            } catch (err) {
              result = {
                error: err instanceof Error ? err.message : String(err)
              };
            }
            turn.tools.push({ name: fc.name, args, result });
            sequence.push(
              fc.name + (result?.status ? `:${result.status}` : result?.error ? ':error' : '')
            );
            rt.send({
              type: 'conversation.item.create',
              item: {
                type: 'function_call_output',
                call_id: fc.call_id,
                output: JSON.stringify(result ?? { error: 'no result' })
              }
            });
          }
          if (r.calls.some((c) => c.name === 'end_call')) break;
          rt.send({ type: 'response.create' });
        }
      }
      const reason = s.check(turns);
      if (reason && process.env.EVAL_VERBOSE)
        console.error(`\n[${s.id}]`, JSON.stringify(turns, null, 2));
      return {
        scenario: s,
        pass: !reason,
        reason: reason ?? undefined,
        sequence,
        msToFirstText
      };
    } catch (err) {
      return {
        scenario: s,
        pass: false,
        reason: err instanceof Error ? err.message : String(err),
        sequence,
        msToFirstText
      };
    } finally {
      rt.close();
    }
  });
}

async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(n, items.length)) }, async () => {
      while (i < items.length) {
        const k = i++;
        out[k] = await fn(items[k]);
      }
    })
  );
  return out;
}

export interface ConversationResult {
  id: string;
  bank: string;
  passed: boolean;
  reason?: string;
  sequence: string[];
  msToFirstText?: number;
}

export interface ConversationSnapshot {
  tier: 'text';
  ranAt: string;
  model: string;
  passed: number;
  total: number;
  scenarios: ConversationResult[];
}

export async function runConversationEval(opts: {
  key: string;
  only?: string;
  concurrency?: number;
}): Promise<ConversationSnapshot> {
  const selected = opts.only ? SCENARIOS.filter((s) => s.id.includes(opts.only!)) : SCENARIOS;
  const results = await pool(selected, opts.concurrency ?? CONCURRENCY, (s) =>
    runScenario(s, opts.key)
  );
  const scenarios = results.map((r) => ({
    id: r.scenario.id,
    bank: r.scenario.bank,
    passed: r.pass,
    reason: r.reason,
    sequence: r.sequence,
    msToFirstText: r.msToFirstText
  }));
  return {
    tier: 'text',
    ranAt: new Date().toISOString(),
    model: MODEL,
    passed: scenarios.filter((s) => s.passed).length,
    total: scenarios.length,
    scenarios
  };
}
