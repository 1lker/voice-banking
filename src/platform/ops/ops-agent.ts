import 'server-only';
import { recordRequest } from './requests';
import type { ToolSpec } from '../agent/build';
import { getBank, newId } from '../runtime/state';
import {
  KNOBS,
  OpsError,
  evaluateChange,
  getChange,
  hydrateChanges,
  knobView,
  listChanges,
  proposeChange,
  shipChange,
  type PolicyChange
} from './policy-change';

/**
 * The ops agent: a second voice agent the bank's operations lead talks to.
 * It changes the bank pack, never a customer's account. Every edit goes
 * through policy-change.ts (whitelisted knobs, eval gate, test-team approval).
 * It cannot approve its own change: approval is a human click by the test team.
 */

export interface OpsSession {
  id: string;
  bankId: string;
  lang: 'tr' | 'en';
  speaker: string;
  role: string;
  startedAt: string;
  transcript: { role: 'user' | 'agent' | 'system'; text: string; at: string }[];
  ended?: boolean;
}

const g = globalThis as unknown as {
  __vbOpsSessions?: Map<string, OpsSession>;
};
const sessions = () => (g.__vbOpsSessions ??= new Map());

export function startOpsSession(i: {
  bankId: string;
  lang?: 'tr' | 'en';
  speaker?: string;
  role?: string;
}): OpsSession {
  const bank = getBank(i.bankId);
  const s: OpsSession = {
    id: newId('ops'),
    bankId: bank.id,
    lang: i.lang ?? (bank.defaultLanguage as 'tr' | 'en'),
    speaker: i.speaker?.trim() || 'Operasyon sorumlusu',
    role: i.role?.trim() || '',
    startedAt: new Date().toISOString(),
    transcript: []
  };
  sessions().set(s.id, s);
  if (sessions().size > 100) sessions().delete(sessions().keys().next().value!);
  return s;
}

export function getOpsSession(id: string): OpsSession {
  const s = sessions().get(id);
  if (!s) throw new OpsError(`Unknown ops session ${id}`, 404);
  return s;
}

export function opsInstructions(s: OpsSession): string {
  const bank = getBank(s.bankId);
  const knobs = knobView(bank, s.lang)
    .map(
      (k) =>
        `- ${k.path} (${k.type}${k.locked ? ', LOCKED' : ''}): ${k.label} = ${JSON.stringify(k.value)}`
    )
    .join('\n');
  const tr = s.lang === 'tr';
  return `You are "Pack", the operations agent of a voice-AI platform, speaking with ${s.speaker}${s.role ? ` (${s.role})` : ''} at ${bank.name}.
They are bank staff, not a customer. Their words change how the bank's customer voice agent behaves: you turn what they say into changes to the bank pack.

Current policy knobs you can change:
${knobs}

How you work:
1. When they state a rule, map it to a knob and call propose_policy_change right away with the exact path, the new value and their sentence as quote. Don't ask them to repeat numbers you already heard. If the rule is ambiguous, ask ONE short question first.
2. The tool returns the pack diff, the eval gate, the test scenarios written for that rule and the exact bank-approved sentence customers will hear. Tell them in two short sentences: what changes for customers, and that N of N evals and the M new scenarios passed (or what failed).
3. Then say the bank's test team must approve it on screen before it goes live. You cannot approve it yourself.
4. When they ask to ship / go live, call ship_change. If it says approval is pending, say so. When it is live, say it reached every channel at once (give the channel count).
5. LOCKED knobs are platform guardrails (customer confirmation, read-back): explain kindly that you can't turn them off.
6. "Customers can only do X in the mobile app / online banking / a branch": that IS a knob (policy.channelRedirects, value "capability:channel"). The customer agent will then decline X politely and text a link, so the call is resolved without a person.
7. Anything outside these knobs (new products, prices, tone): call note_platform_request with their sentence, then say it is not a policy knob and you added it to the platform backlog; don't pretend to change it.

Style: ${tr ? 'Turkish, warm, brief, like a capable colleague on the phone. Say numbers in words.' : 'English, warm, brief, like a capable colleague on the phone.'} One or two sentences per turn. Never read paths, ids or JSON aloud.
Greet first in one sentence: say you are ready to take their changes for ${bank.name}.`;
}

export function opsTools(): ToolSpec[] {
  return [
    {
      type: 'function',
      name: 'get_bank_policy',
      description: 'Current values of every policy knob and the latest pack changes.',
      parameters: { type: 'object', properties: {} }
    },
    {
      type: 'function',
      name: 'propose_policy_change',
      description:
        'Turn the ops lead’s rule into a pack change. Builds the diff with their sentence as provenance, writes boundary test scenarios for the rule and runs the full eval gate. Does NOT go live.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', enum: KNOBS.map((k) => k.path) },
          value: {
            type: 'string',
            description:
              'New value: a number for limits/counts, true/false for switches, ONE phrase to add for phrase lists, or "capability:channel" for policy.channelRedirects (e.g. card_limit:mobile_app when a request is served only in the app; channels mobile_app|internet_banking|branch|atm).'
          },
          quote: {
            type: 'string',
            description: 'The ops lead’s own words that state this rule, verbatim.'
          }
        },
        required: ['path', 'value', 'quote']
      }
    },
    {
      type: 'function',
      name: 'note_platform_request',
      description:
        'Record a request no knob covers (new capability or knob needed) in the platform backlog, with the ops lead’s words.',
      parameters: {
        type: 'object',
        properties: {
          quote: { type: 'string', description: 'The ops lead’s own words, verbatim.' }
        },
        required: ['quote']
      }
    },
    {
      type: 'function',
      name: 'ship_change',
      description:
        'Put an approved change live on the customer agent. Fails if the bank test team has not approved it yet.',
      parameters: {
        type: 'object',
        properties: {
          change_id: {
            type: 'string',
            description: 'Omit for the latest change.'
          }
        }
      }
    }
  ];
}

function brief(c: PolicyChange, lang: 'tr' | 'en') {
  return {
    change_id: c.id,
    status: c.status,
    summary: c.summary[lang],
    evals: c.gate
      ? {
          passed: c.gate.candidatePassed,
          total: c.gate.total,
          regressions: c.gate.regressions.map((r) => r.title),
          new_scenarios: c.gate.generated.map((g) => ({
            scenario: g.title[lang],
            passed: g.passed,
            changed_vs_today: g.changed
          })),
          customer_probe: c.gate.probe
        }
      : null,
    customer_will_hear: (c.lines ?? []).map((l) => l.text),
    propagation: c.propagation
      ? {
          pack_version: c.propagation.packVersion,
          channels: c.propagation.channels.length,
          all_ok: c.propagation.ok
        }
      : undefined,
    next:
      c.status === 'gated'
        ? 'Waiting for the bank test team to approve on screen.'
        : c.status === 'blocked'
          ? 'Blocked: evals failed. Do not ship.'
          : c.status === 'approved'
            ? 'Approved by the test team. Ready to ship.'
            : c.status === 'live'
              ? 'Live: the next customer call follows the new rule.'
              : undefined
  };
}

/** Latest user line(s) in the session: the provenance for a spoken change. */
async function spokenQuote(s: OpsSession, fallback: string): Promise<string> {
  // The browser logs the final transcript just before the tool call; give it a beat to land.
  await new Promise((r) => setTimeout(r, 250));
  const last = [...s.transcript].reverse().find((t) => t.role === 'user' && t.text.trim());
  return last?.text.trim() || fallback;
}

export async function handleOpsTool(sessionId: string, name: string, args: any) {
  const s = getOpsSession(sessionId);
  await hydrateChanges();
  const bank = getBank(s.bankId);
  try {
    if (name === 'get_bank_policy')
      return {
        knobs: knobView(bank, s.lang),
        recent: listChanges(bank.id)
          .slice(0, 5)
          .map((c) => brief(c, s.lang))
      };
    if (name === 'propose_policy_change') {
      const quote = String(args?.quote ?? '').trim();
      const change = proposeChange({
        bankId: bank.id,
        edits: [{ path: String(args?.path), value: args?.value }],
        provenance: {
          speaker: s.speaker,
          role: s.role,
          utterance: await spokenQuote(s, quote),
          at: new Date().toISOString(),
          channel: 'voice',
          sessionId: s.id
        },
        engine: 'gemini-live'
      });
      return brief(await evaluateChange(change.id), s.lang);
    }
    if (name === 'note_platform_request') {
      const r = recordRequest({
        bankId: bank.id,
        utterance: await spokenQuote(s, String(args?.quote ?? '')),
        speaker: s.speaker,
        channel: 'voice'
      });
      return { recorded: true, request_id: r.id, why: r.why[s.lang], next: r.need[s.lang] };
    }
    if (name === 'ship_change') {
      const id = args?.change_id
        ? String(args.change_id)
        : listChanges(bank.id).find((c) => ['approved', 'gated'].includes(c.status))?.id;
      if (!id) return { error: 'No change waiting to ship' };
      getChange(id);
      return brief(shipChange(id), s.lang);
    }
    return { error: `Unknown tool ${name}` };
  } catch (e) {
    return {
      error: e instanceof OpsError ? e.text(s.lang) : e instanceof Error ? e.message : String(e)
    };
  }
}
