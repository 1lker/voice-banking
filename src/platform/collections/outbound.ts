import 'server-only';
import type { Lang } from '../domain/types';
import { emit, getAdapter, getBank, newId, rt } from '../runtime/state';
import type { CallRecord, OutboundJob } from '../runtime/types';
import { preDialChecks } from './compliance';
import { collectionsPort } from './state';

/** A ringing call nobody answers becomes NO_ANSWER after this long. */
export const RING_TIMEOUT_MS = 60_000;

function touch(job: OutboundJob, patch: Partial<OutboundJob>) {
  Object.assign(job, patch, { updatedAt: new Date().toISOString() });
  emit({ bankId: job.bankId, type: 'outbound.updated', layer: 'channel', data: { job } });
  return job;
}

/** Overdue cases with live pre-dial checks, for the console. */
export async function collectionsBoard(bankId: string, opts: { at?: Date; lang?: Lang } = {}) {
  const bank = getBank(bankId);
  const adapter = getAdapter(bankId);
  if (!adapter.collections || !bank.collections) return null;
  expireRinging();
  const port = collectionsPort(adapter);
  const jobs = rt().outbound.filter((j) => j.bankId === bankId);
  const cases = await port.listCases();
  return {
    bankId,
    regime: bank.collections.regime,
    policy: bank.collections.policy,
    callWindow: bank.collections.callWindow,
    maxAttemptsPer7Days: bank.collections.maxAttemptsPer7Days,
    cases: cases.map((c) => {
      const checks = preDialChecks(bank, c, { at: opts.at, lang: opts.lang, jobs });
      return { case: c, checks, callable: checks.every((x) => x.passed) };
    }),
    jobs: jobs.slice(0, 20),
    dispositions: (await port.listDispositions()).slice(0, 30)
  };
}

/**
 * Console "Call" button. Runs the pre-dial checks in code; if any fails the
 * phone never rings and the blocked attempt is kept for the audit trail.
 */
export async function placeOutbound(input: {
  bankId: string;
  customerId: string;
  lang?: Lang;
  at?: Date;
}): Promise<OutboundJob> {
  const bank = getBank(input.bankId);
  const port = collectionsPort(getAdapter(input.bankId));
  const c = await port.getCase(input.customerId);
  if (!c) throw new Error(`No overdue case for ${input.customerId}`);
  expireRinging();
  const lang =
    input.lang && bank.languages.includes(input.lang)
      ? input.lang
      : bank.languages.includes(c.preferredLanguage)
        ? c.preferredLanguage
        : bank.defaultLanguage;
  // Checks are shown on the (English) console, whatever language the call is in.
  const checks = preDialChecks(bank, c, { at: input.at, lang: 'en', jobs: rt().outbound });
  const now = new Date().toISOString();
  const job: OutboundJob = {
    id: newId('out'),
    bankId: bank.id,
    customerId: c.customerId,
    customerName: c.customerName,
    caseId: c.caseId,
    lang,
    purpose: 'collections',
    status: checks.every((x) => x.passed) ? 'ringing' : 'blocked',
    checks,
    createdAt: now,
    updatedAt: now
  };
  rt().outbound.unshift(job);
  if (job.status === 'ringing') await port.recordAttempt(c.caseId, now);
  emit({ bankId: bank.id, type: 'outbound.updated', layer: 'channel', data: { job } });
  return job;
}

export function getJob(id: string) {
  return rt().outbound.find((j) => j.id === id);
}

/** Calls still ringing for a bank (what a waiting phone screen picks up). */
export function ringingJobs(bankId?: string) {
  expireRinging();
  return rt().outbound.filter((j) => j.status === 'ringing' && (!bankId || j.bankId === bankId));
}

export async function declineJob(id: string, reason: 'declined' | 'no_answer' = 'declined') {
  const job = getJob(id);
  if (!job || job.status !== 'ringing') return job;
  touch(job, { status: reason, disposition: 'NO_ANSWER' });
  await logSystemDisposition(
    job,
    'NO_ANSWER',
    reason === 'declined' ? 'Call declined' : 'No answer'
  );
  return job;
}

function expireRinging() {
  const cutoff = Date.now() - RING_TIMEOUT_MS;
  for (const j of rt().outbound)
    if (j.status === 'ringing' && Date.parse(j.createdAt) < cutoff)
      void declineJob(j.id, 'no_answer');
}

/** startCall hook: the phone answered an outbound job. */
export function claimJob(id: string) {
  const job = getJob(id);
  if (!job) throw new Error(`Unknown outbound call ${id}`);
  if (job.status !== 'ringing') throw new Error(`Outbound call is ${job.status}`);
  return job;
}

export function attachCall(job: OutboundJob, call: CallRecord) {
  call.purpose = 'collections';
  call.direction = 'outbound';
  call.outboundId = job.id;
  call.collections = {
    caseId: job.caseId,
    verified: false,
    failedVerifications: 0,
    disclosed: false,
    dispositions: []
  };
  touch(job, { status: 'answered', callId: call.id });
}

/** endCall hook: close the job; a call that ended without an outcome still gets one. */
export async function finishCollectionsCall(call: CallRecord) {
  const job = call.outboundId ? getJob(call.outboundId) : undefined;
  const s = call.collections;
  if (!s) return;
  if (!s.dispositions.length) {
    const code = 'NO_OUTCOME';
    await logSystemDisposition(
      job ?? { bankId: call.bankId, caseId: s.caseId, customerId: call.customerId },
      code,
      s.verified ? 'Call ended without an outcome' : 'Call ended before verification',
      call.id
    );
    s.dispositions.push(code);
  }
  if (job) touch(job, { status: 'completed', disposition: s.dispositions.at(-1) });
}

async function logSystemDisposition(
  job: Pick<OutboundJob, 'bankId' | 'caseId' | 'customerId'>,
  code: 'NO_ANSWER' | 'NO_OUTCOME',
  note: string,
  callId?: string
) {
  const d = await collectionsPort(getAdapter(job.bankId)).recordDisposition({
    caseId: job.caseId,
    customerId: job.customerId,
    code,
    note,
    callId
  });
  emit({
    bankId: job.bankId,
    callId,
    type: 'collections.disposition',
    layer: 'adapter',
    data: { disposition: d }
  });
}

/** Demo reset: seeded cases, no calls placed, no dispositions. */
export async function resetCollections(bankId: string) {
  await getAdapter(bankId).collections?.reset?.();
  rt().outbound = rt().outbound.filter((j) => j.bankId !== bankId);
  emit({ bankId, type: 'outbound.updated', layer: 'channel', data: { reset: true } });
}
