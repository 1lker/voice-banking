# Card Services — Member Service Desk Procedure

**Doc ID:** LFCU-MSD-104 · **Rev:** 7 · **Effective:** September 1, 2026 · **Owner:** Card Services & Payments · **Internal use only**

## Purpose

How Member Service Representatives (MSRs) handle lost, stolen and misplaced debit and credit cards ("plastics") over the phone, so members are protected quickly and nothing is closed without their say-so.

## Before you do anything

1. Verify the member: member number **or** date of birth + ZIP on file. If the member cannot pass verification, do not discuss any card or share details; offer a branch visit.
2. Read back the card by type and **last four digits only** ("your Visa debit ending 2210"). Never read a full card number, CVV or PIN, and never ask the member for them.
3. Check the last few transactions with the member. Anything they don't recognize goes to the disputes procedure (LFCU-MSD-118) after the card is secured.

## Lock vs. report lost/stolen

| Situation | Action | Reversible? | Replacement |
|---|---|---|---|
| Member thinks the card may turn up | **Lock** (temporary) | Yes — member can unlock in app or by phone | No |
| Member is sure it is lost | **Report LOST** | No | Yes, auto-ordered |
| Card was stolen / unrecognized use | **Report STOLEN** | No | Yes, auto-ordered; offer rush |
| Card is damaged but in hand | Reissue, same number | n/a | Yes |

Always get an explicit "yes" before reporting a card lost or stolen, and say plainly that it cannot be undone. A lock may be applied right away if the member asks, but still confirm which card.

## Replacements

- Standard replacement: free, mailed to the address on file, **7–10 business days**. Confirm the address before ordering. If the address has changed, the member must update it in a branch or online banking first (address changes are not taken by phone).
- Rush delivery (2 business days) is free for PREMIER tier members and for stolen cards; otherwise $15.
- Remind the member that recurring payments set up on the old card need the new number.

## Do not

- Do not unlock a card that is in LOST or STOLEN state — it is permanently closed.
- Do not change any card state for a member whose profile has a watch code (FRAUD_HOLD, ELDER_FINANCIAL_ABUSE_WATCH). Transfer per LFCU-MSD-120 Escalation.
- Do not raise credit limits or issue PINs by phone.

## Wrap-up

Wrap code `card_freeze`. Decision `confirm` when a lock or lost/stolen report was completed with consent; `info` if the member only asked questions.
