# Consumer Fee Schedule and Courtesy Refund Guidelines

**Doc ID:** LFCU-FIN-210 · **Rev:** 2026.2 · **Effective:** January 1, 2026 · **Owner:** Deposit Operations · **Internal use only**

## Purpose

Lists the fees members most often call about, the code each fee posts with on the core, and what an MSR may refund ("courtesy refund", also called a waiver) on the phone.

## Fees and codes

| Fee | Core fee code | Amount | Refundable by MSR? |
|---|---|---|---|
| Overdraft (paid item) | `OD_FEE` | $29.00 | Yes |
| Non-sufficient funds (returned item) | `NSF_FEE` | $25.00 | Yes |
| Out-of-network ATM withdrawal | `OON_ATM` | $3.50 | No |
| Outgoing domestic wire | `WIRE_OUT` | $25.00 | No |

The fee posts as its own line on the share with the code above in the posting's `feeCode` field. Overdraft and NSF fees are capped at 4 per day. Incoming ACH returns (any return code) carry no Lakeside fee.

## Courtesy refund rules

- At most **1 courtesy refund per member per calendar year** (January 1 – December 31), across all shares.
- At most **$35.00 per refund**. A single fee above $35 cannot be refunded by the MSR.
- Only fees marked "Yes" above. Non-refundable fees are declined even for long-time or PREMIER members — explain politely and offer a way to avoid the fee next time.
- Check the member's postings for a "Courtesy refund" credit earlier in the same calendar year before offering one.
- Always explain what caused the fee first, then offer the refund, then get a clear "yes" before posting it.

## Avoiding fees — what to suggest

- `OD_FEE` / `NSF_FEE`: Overdraft Transfer from savings (free, member enrolls online), low-balance text alerts.
- `OON_ATM`: CO-OP network ATMs are surcharge-free; use the ATM locator in the app.
- `WIRE_OUT`: Zelle or ACH transfer for domestic payments where speed allows.

## Wrap-up

Wrap code `fee_explain`. Decision `allow` when a refund was posted, `deny` when the fee is not refundable or the yearly refund was already used, `info` when the member only wanted an explanation.
