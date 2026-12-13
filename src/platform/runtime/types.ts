import type { Lang } from '../domain/types';

export type Layer = 'channel' | 'voice' | 'agent' | 'policy' | 'actions' | 'adapter' | 'ops';

export type PolicyDecision = 'allow' | 'confirm' | 'deny' | 'escalate';

export interface PolicyRuleResult {
  id: string;
  passed: boolean;
  detail: string;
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
}

export type CallOutcome = 'in_progress' | 'resolved' | 'handoff' | 'abandoned';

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
  costUsd: number;
  seeded?: boolean;
}

export interface ConfirmationCard {
  id: string;
  title: string;
  lines: { label: string; value: string }[];
  readback: string;
}

export interface PendingAction {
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
    | 'dispute.updated';
  layer?: Layer;
  data: Record<string, unknown>;
}
