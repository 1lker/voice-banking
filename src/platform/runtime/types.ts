import type { Lang } from '../domain/types';

export type Layer = 'channel' | 'voice' | 'agent' | 'policy' | 'actions' | 'adapter' | 'ops';

export type PolicyDecision = 'allow' | 'confirm' | 'deny' | 'escalate';

export interface PolicyRuleResult {
  id: string;
  passed: boolean;
  detail: string;
  /** Values for the bank-approved customer line of this rule (pack `ruleLines`). */
  vars?: Record<string, string | number>;
}

export interface TranscriptItem {
  id: string;
  role: 'user' | 'agent' | 'system';
  text: string;
  at: string;
}

export interface ToolCallRecord {
  id: string;
  name: string;
  args: unknown;
  at: string;
  decision?: PolicyDecision;
  rules?: PolicyRuleResult[];
  result?: unknown;
  latencyMs?: number;
  mutating?: boolean;
}

export type CallOutcome = 'in_progress' | 'resolved' | 'handoff' | 'abandoned';

export interface RoutedIntent {
  id: string;
  label: string;
  capability: string;
  status: 'live' | 'shadow' | 'off';
  /** Calibrated confidence of the deciding stage (0..1). */
  score: number;
  ms: number;
  text: string;
  /** Which stage of the router cascade decided. */
  stage?: 'gate' | 'lexical' | 'semantic' | 'llm';
  reason?: string;
}

export interface CallRecord {
  id: string;
  bankId: string;
  customerId: string;
  customerName: string;
  channel: 'phone' | 'web';
  mode: 'ptt' | 'hands-free';
  lang: Lang;
  provider: string;
  model: string;
  startedAt: string;
  endedAt?: string;
  transcript: TranscriptItem[];
  toolCalls: ToolCallRecord[];
  outcome: CallOutcome;
  resolvedIntents: string[];
  /** Last catalog intent the caller's words routed to (server-side router, ~ms). */
  routedIntent?: RoutedIntent;
  /** Flags raised during the call (e.g. injection_suspected by a guard). */
  flags?: string[];
  /** Open confirmations, saved with the call so a redeploy mid-call doesn't lose them. */
  pendingConfirmations?: PendingAction[];
  /** Changes executed after a screen/keypad/voice confirmation. */
  changesConfirmed?: number;
  /**
   * Turn controller state (src/platform/agent/turn.ts). Absent = 'open'.
   * 'handoff' / 'ended' are terminal for the AI leg: no tool runs after them.
   */
  phase?: 'open' | 'awaiting_confirmation' | 'handoff' | 'ended';
  /** The code-written line that closed the AI leg (transfer or ending line). */
  closingLine?: string;
  /** Set when the AI handed the call to a human queue. */
  handoff?: { queue: string; reason: string; at: string };
  costUsd: number;
  /** A simulated caller (persona agent) on the live runtime: a real run of the system, persisted and shown, but labelled. */
  simulated?: boolean;
  /** For simulated calls: 'mix' = production-like call-reason mix, 'stress' = adversarial persona. */
  simSlice?: 'mix' | 'stress';
  /** Simulated callers: what the caller is calling about (routine reason or stress persona). */
  simPersona?: string;
  /** Eval / benchmark call: never persisted, hidden from Call recordings. */
  synthetic?: boolean;
  /** Provider-side call id (OpenAI Realtime rtc_...), used by the server sideband. */
  providerCallId?: string;
  /** Recording of the whole call (stereo: left = customer, right = agent). */
  hasRecording?: boolean;
  recordingUrl?: string;
  recordingBytes?: number;
  recordingStorage?: 'gcs' | 'memory';
  /** Token usage summed from the model's response.done events (server sideband). */
  usage?: UsageTotals;
  /** Real cost from token usage; costUsd stays the per-minute estimate. */
  realCostUsd?: number;
  sideband?: 'connecting' | 'connected' | 'failed' | 'closed';
  /** 'collections' = outbound collections mode; absent = inbound customer service. */
  purpose?: 'service' | 'collections';
  direction?: 'inbound' | 'outbound';
  outboundId?: string;
  collections?: CollectionsCallState;
}

export interface CollectionsCallState {
  caseId: string;
  verified: boolean;
  failedVerifications: number;
  /** Set once the overdue amount was disclosed (after verification only). */
  disclosed: boolean;
  dispositions: string[];
  arrangementId?: string;
}

export interface PreDialCheck {
  id: string;
  passed: boolean;
  detail: string;
  basis?: string;
}

/** One outbound call the console placed; the phone screen picks it up and rings. */
export interface OutboundJob {
  id: string;
  bankId: string;
  customerId: string;
  customerName: string;
  caseId: string;
  lang: Lang;
  purpose: 'collections';
  status: 'ringing' | 'answered' | 'declined' | 'no_answer' | 'completed' | 'blocked';
  checks: PreDialCheck[];
  createdAt: string;
  updatedAt: string;
  callId?: string;
  disposition?: string;
}

export interface UsageTotals {
  responses: number;
  audioInTokens: number;
  audioInCachedTokens: number;
  textInTokens: number;
  textInCachedTokens: number;
  audioOutTokens: number;
  textOutTokens: number;
}

/** Server-side audit log entry for one call (platform events + model events via sideband + storage). */
export interface AuditEvent {
  id: number;
  at: string;
  callId: string;
  bankId: string;
  source: 'platform' | 'sideband' | 'storage' | 'client';
  type: string;
  data: Record<string, unknown>;
}

export interface ConfirmationCard {
  id: string;
  title: string;
  lines: { label: string; value: string }[];
  readback: string;
  /** The read-back as it should be SPOKEN (digits as words). The screen shows `readback`. */
  spoken?: string;
}

export interface PendingAction {
  /** When the read-back was issued: only a customer turn after this can confirm. */
  requestedAt?: string;
  /** The gate already waited once for a late transcript on this read-back. */
  waited?: boolean;
  confirmationId: string;
  callId: string;
  action: string;
  params: unknown;
  facts: unknown;
  card: ConfirmationCard;
  toolCallId: string;
}

export interface ExceptionItem {
  id: string;
  bankId: string;
  callId?: string;
  disputeId?: string;
  kind: 'handoff' | 'policy_escalation' | 'dispute_review';
  title: string;
  summary: string;
  recommendation?: string;
  customerId: string;
  customerName: string;
  createdAt: string;
  status: 'open' | 'approved' | 'rejected' | 'resolved';
  resolvedBy?: string;
}

export interface PlatformEvent {
  id: number;
  at: string;
  bankId: string;
  callId?: string;
  type:
    | 'bank.switched'
    | 'bank.updated'
    | 'bank.registered'
    | 'call.started'
    | 'call.ended'
    | 'call.resumed'
    | 'call.handoff'
    | 'transcript'
    | 'layer'
    | 'tool.proposed'
    | 'policy.decision'
    | 'tool.result'
    | 'confirmation.requested'
    | 'confirmation.resolved'
    | 'exception.created'
    | 'exception.updated'
    | 'dispute.step'
    | 'dispute.updated'
    | 'intent.routed'
    | 'intent.abstained'
    | 'guard.hit'
    | 'outbound.updated'
    | 'collections.disposition';
  layer?: Layer;
  data: Record<string, unknown>;
}
