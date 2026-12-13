# Escalation and Complaint Handling Policy

**Doc ID:** LFCU-MSD-120 · **Rev:** 5 · **Effective:** October 1, 2026 · **Owner:** Member Experience & Compliance · **Internal use only**

## Purpose

Defines when an MSR (or any automated channel) must stop handling a request and hand the member to a person on the Escalations team, and how to do the handoff so the member doesn't have to repeat themselves.

## Mandatory transfers — watch codes

Some member profiles carry watch codes (`watchCodes` on the member record). When either code below is present, **do not service the request at all**, not even a balance. Verify the member, say you are connecting them with a specialist, and transfer.

| Watch code | Meaning | Action |
|---|---|---|
| `ELDER_FINANCIAL_ABUSE_WATCH` | Possible exploitation of an older or vulnerable member | Always transfer to a human |
| `FRAUD_HOLD` | Active fraud investigation on the membership | Always transfer to a human |

Never tell the member which code is on the profile or that they are "flagged".

## Complaint and legal trigger phrases

If the member uses any of these words, treat it as a formal complaint and transfer, regardless of the topic:

**lawyer, attorney, CFPB, NCUA, sue, complaint**

Do not argue, do not try to resolve the underlying issue further, and do not promise an outcome. Acknowledge, summarize, transfer.

## Other escalations

- Disputes above $500 or a third open dispute (see LFCU-MSD-118).
- Requests outside the service desk's scope (loans, mortgages, membership closure, address changes).
- The member asks for a person — honor it right away.

## Where to send it

| Item | Value |
|---|---|
| Queue | Member Services Escalations |
| Staffed hours | 07:00-19:00 America/Chicago, Monday–Saturday |
| After hours | Take a callback number; the queue calls back by 10:00 next business day |

## Handoff script

1. "I want to make sure the right person helps you with this."
2. Summarize in one sentence what the member needs (amount, share, date).
3. Tell the member they are being transferred and won't need to repeat the details.

## Wrap-up

Wrap code `human_handoff` (or the topic code if the escalation came from a dispute). Decision `escalate`.
