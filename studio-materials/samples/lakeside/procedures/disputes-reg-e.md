# Card Disputes and Regulation E Error Resolution

**Doc ID:** LFCU-MSD-118 · **Rev:** 4 · **Effective:** July 15, 2026 · **Owner:** Card Disputes Team · **Internal use only**

## Scope

Member-reported problems with debit and credit card transactions: unauthorized charges, duplicate charges, wrong amounts, and merchandise or services not received. ACH, wire and Zelle issues follow the Payments procedure, not this one.

## Key rules

A member must report the problem within **60 days** of the statement date on which the transaction first appeared. Older items are declined by the MSR; explain the reason and suggest contacting the merchant directly.

For members with **at least 1 year** of membership (see `joinedOn`), the MSR may open the dispute and grant provisional credit immediately for amounts **up to $100.00**.

Between $100.01 and $500.00 the MSR may open the dispute and grant provisional credit, but the case is queued for Card Disputes review the same day.

Provisional credit is **never more than $500.00** per dispute. Disputes above $500.00 are not decided by the MSR: record the details and escalate to the Card Disputes team, with no provisional credit.

A member may have at most **2 open disputes** at once. A third request is escalated to Card Disputes.

| Parameter | Value |
|---|---|
| Reporting window | 60 days |
| MSR auto-approve limit | $100.00 |
| Minimum membership for auto-approve | 1 year |
| Max provisional credit | $500.00 |
| Max open disputes per member | 2 |
| Final resolution (Reg E) | 10 business days, up to 45 days with provisional credit |

## Steps

1. Verify the member (LFCU-MSD-104, "Before you do anything").
2. Identify the transaction: merchant, date and amount read back to the member.
3. Classify: unauthorized / duplicate / wrong amount / not received / other.
4. Check the 60-day window, the amount and membership length against the table.
5. For unauthorized use, offer to lock or report the card first (separate consent).
6. Summarize the dispute, get an explicit "yes", open it, apply provisional credit if allowed, and read the dispute number digit by digit.
7. When declining, give the reason in plain words.

## Decision matrix

| Condition | MSR decision |
|---|---|
| Older than 60 days | Decline (deny) |
| ≤ $100 and member ≥ 1 year | Open + provisional credit (confirm) |
| $100.01–$500 | Open + provisional credit, queued for review (confirm) |
| > $500, or 3rd open dispute | Escalate to Card Disputes (escalate) |
| Member has a watch code | Transfer per escalation policy (escalate) |
