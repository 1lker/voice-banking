---
retrieved: 2026-12-13
publisher: JPMorgan Chase Bank, N.A. (public chase.com pages + operations files prepared for this demo)
---

# JPMorgan Chase — Deployment Studio source bundle

"Foreign bank" compile demo. The bundle has two groups: **public documents** compiled from chase.com, and **CRM, IVR, test scenario and test-environment API files** that a bank's operations team would normally hand over (prepared here for the demo, in the same shapes). No call transcripts are included. Everything is in English. Currency is USD; the scenario column `amount_try` holds **US dollars** (legacy column name from the shared template).

## File summary

| Folder | Files | Contents |
|---|---|---|
| procedures/ | 11 | Fee schedules (Total Checking, additional services), overdraft, disputes (Reg E / Reg Z), lost/stolen & lock, fraud, Zelle, wires & ACH, phone numbers, complaints, accessibility & language |
| kb/ | 27 | Knowledge-base articles (Q&A, 104 questions in total) |
| ivr/ | 1 | IVR tree for 1-800-935-9935: 10 top-level branches (incl. 9 "para español"), 72 leaves, every leaf has reason_codes |
| crm/ | 1 | 76 call-reason codes, ≈5.71 million calls/month; every ivr_path resolves to exactly one IVR leaf |
| scenarios/ | 1 | 95 acceptance scenarios (CHS-QA-001..095), all `en` |
| api/ | 2 | `openapi.json` (OpenAPI 3.0.3, 38 paths / 45 operations) + `sandbox.json` (6 customers) |
| brand.md | 1 | Legal name, logo path, unofficial colours, Chase Digital Assistant |

## Public documents

All public content was retrieved on 2026-12-13 from the pages below. Amounts, phone numbers, hours and timelines are taken as published. Nothing is attributed to a page it did not come from; pages that could not be read are listed under "Not found". Each file's `source_url` front matter lists the pages actually fetched.

### Procedures (procedures/)

| File | Contents | Source |
|---|---|---|
| procedures/accessibility-language-services.md | Accessibility and language services | https://www.chase.com/digital/resources/accessibility ; https://www.chase.com/digital/customer-service/digital-assistant ; https://www.chase.com/content/dam/chaseonline/en/legacy/content/secure/sso/document/Chase_By_Phone_Menu_Guide.pdf ; https://www.chase.com/es/personal/personal-banking-contact |
| procedures/complaints.md | Complaints and feedback | https://www.chase.com/digital/resources/complaints-feedback ; https://www.chase.com/digital/customer-service ; https://www.chase.com/personal/credit-cards/dispute/instructions |
| procedures/customer-service-phone-numbers.md | Customer service phone numbers and hours | https://www.chase.com/digital/customer-service ; https://www.chase.com/digital/resources/privacy-security/security/report-fraud ; https://www.chase.com/content/dam/chaseonline/en/legacy/content/secure/sso/document/Chase_By_Phone_Menu_Guide.pdf ; https://www.chase.com/personal/personal-account/faqs/debit-atm-card ; https://www.chase.com/digital/resources/accessibility |
| procedures/disputes-card-transactions.md | Disputing card transactions (credit card — Reg Z; debit card / EFT — Reg E) | https://www.chase.com/personal/credit-cards/dispute ; https://www.chase.com/personal/credit-cards/dispute/instructions ; https://www.chase.com/digital/customer-service/helpful-tips/credit-cards/desktop/report-transaction ; https://www.chase.com/personal/personal-account/faqs/unauthorized-transactions ; https://www.chase.com/content/dam/chase-ux/documents/personal/checking/deposit-account-agreement.pdf |
| procedures/fees-additional-banking-services.md | Additional banking services and fees (personal accounts) and card foreign transaction fees | https://www.chase.com/content/dam/chase-ux/documents/personal/checking/ABSF-en.pdf ; https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred ; https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited |
| procedures/fees-chase-total-checking.md | Chase Total Checking — fee schedule | https://www.chase.com/personal/fees/total-checking ; https://www.chase.com/content/dam/chase-ux/documents/personal/checking/ABSF-en.pdf |
| procedures/fraud-and-suspicious-activity.md | Fraud and suspicious activity | https://www.chase.com/digital/resources/privacy-security/security/report-fraud ; https://www.chase.com/digital/resources/privacy-security/security/use-zelle-safely ; https://www.chase.com/digital/resources/privacy-security/security/how-we-protect-you |
| procedures/lost-stolen-card-lock-unlock.md | Lost or stolen card, lock and unlock, replacement | https://www.chase.com/digital/replace-card ; https://www.chase.com/digital/customer-service/helpful-tips/credit-cards/mobile/lock-unlock-card ; https://www.chase.com/personal/personal-account/faqs/debit-atm-card ; https://www.chase.com/personal/checking/debit-card-help ; https://www.chase.com/content/dam/chase-ux/documents/personal/checking/deposit-account-agreement.pdf ; https://www.chase.com/digital/digital-payments/apple-pay/faqs/lost-or-stolen |
| procedures/overdraft-policy.md | Overdraft policy and Chase Overdraft Assist | https://www.chase.com/personal/checking/overdraft-services/faqs ; https://www.chase.com/content/dam/chase-ux/documents/personal/checking/ABSF-en.pdf ; https://www.chase.com/personal/checking/overdraft-services/how-transactions-post ; https://www.chase.com/personal/fees/total-checking |
| procedures/wires-and-ach-timing.md | Wire transfers and ACH — timing, cancellation, stop payment | https://www.chase.com/digital/wire-transfer/faqs ; https://www.chase.com/personal/banking/education/basics/how-to-wire-money ; https://www.chase.com/content/dam/chase-ux/documents/personal/checking/deposit-account-agreement.pdf ; https://www.chase.com/personal/checking/overdraft-services/how-transactions-post ; https://www.chase.com/personal/fees/total-checking |
| procedures/zelle-and-transfers.md | Zelle and person-to-person transfers | https://www.chase.com/personal/zelle ; https://www.chase.com/personal/banking/education/basics/zelle-transfer-limits ; https://www.chase.com/personal/personal-account/faqs/send-and-receive-money ; https://www.chase.com/digital/resources/privacy-security/security/use-zelle-safely |

### Knowledge base (kb/)

| File | Contents | Source |
|---|---|---|
| kb/accessibility-services.md | Accessibility services (4 questions) | https://www.chase.com/digital/resources/accessibility |
| kb/apple-pay-lost-stolen.md | Apple Pay — lost or stolen card or device (3 questions) | https://www.chase.com/digital/digital-payments/apple-pay/faqs/lost-or-stolen |
| kb/card-replacement.md | Card replacement (4 questions) | https://www.chase.com/digital/replace-card |
| kb/chase-by-phone-menu.md | Chase By Phone — Internet Service Center menu (3 questions) | https://www.chase.com/content/dam/chaseonline/en/legacy/content/secure/sso/document/Chase_By_Phone_Menu_Guide.pdf |
| kb/chase-digital-assistant.md | Chase Digital Assistant (3 questions) | https://www.chase.com/digital/customer-service/digital-assistant |
| kb/chase-savings.md | Chase Savings (4 questions) | https://www.chase.com/personal/savings/savings-account |
| kb/complaints-feedback.md | Complaints and feedback (1 questions) | https://www.chase.com/digital/resources/complaints-feedback |
| kb/contact-phone-numbers.md | Which number do I call? (5 questions) | https://www.chase.com/digital/customer-service ; https://www.chase.com/digital/resources/privacy-security/security/report-fraud |
| kb/debit-atm-card-faq.md | Chase debit/ATM card — FAQ (3 questions) | https://www.chase.com/personal/personal-account/faqs/debit-atm-card |
| kb/debit-card-help.md | Debit card help center (4 questions) | https://www.chase.com/personal/checking/debit-card-help |
| kb/dispute-a-charge.md | Disputing a charge (7 questions) | https://www.chase.com/personal/credit-cards/dispute |
| kb/freedom-unlimited.md | Chase Freedom Unlimited (4 questions) | https://creditcards.chase.com/cash-back-credit-cards/freedom/unlimited |
| kb/how-to-wire-money.md | How to wire money (3 questions) | https://www.chase.com/personal/banking/education/basics/how-to-wire-money |
| kb/how-transactions-post.md | How transactions post (3 questions) | https://www.chase.com/personal/checking/overdraft-services/how-transactions-post |
| kb/how-we-protect-you.md | How Chase protects you (3 questions) | https://www.chase.com/digital/resources/privacy-security/security/how-we-protect-you |
| kb/lock-unlock-credit-card.md | Lock and unlock your credit card (2 questions) | https://www.chase.com/digital/customer-service/helpful-tips/credit-cards/mobile/lock-unlock-card |
| kb/lost-credit-card-guide.md | What to do if you can't find your credit card (Chase education article) (4 questions) | https://www.chase.com/personal/credit-cards/education/basics/what-to-do-if-you-cant-find-credit-card |
| kb/overdraft-assist-faq.md | Overdraft and Chase Overdraft Assist — FAQ (7 questions) | https://www.chase.com/personal/checking/overdraft-services/faqs |
| kb/report-a-problem-with-a-transaction.md | Report a problem with a transaction (online) (4 questions) | https://www.chase.com/digital/customer-service/helpful-tips/credit-cards/desktop/report-transaction ; https://www.chase.com/personal/credit-cards/dispute/instructions |
| kb/sapphire-preferred.md | Chase Sapphire Preferred (4 questions) | https://creditcards.chase.com/rewards-credit-cards/sapphire/preferred |
| kb/send-and-receive-money.md | Send and receive money — FAQ (2 questions) | https://www.chase.com/personal/personal-account/faqs/send-and-receive-money |
| kb/total-checking-monthly-service-fee.md | Chase Total Checking — monthly service fee (4 questions) | https://www.chase.com/personal/fees/total-checking |
| kb/unauthorized-transactions-faq.md | Unauthorized transactions — FAQ (3 questions) | https://www.chase.com/personal/personal-account/faqs/unauthorized-transactions |
| kb/wire-transfer-faq.md | Wire transfers — FAQ (7 questions) | https://www.chase.com/digital/wire-transfer/faqs |
| kb/zelle-faq.md | Zelle at Chase — FAQ (7 questions) | https://www.chase.com/personal/zelle |
| kb/zelle-limits.md | Zelle sending limits (2 questions) | https://www.chase.com/personal/banking/education/basics/zelle-transfer-limits |
| kb/zelle-scam-safety.md | Payment choices matter — scam safety (4 questions) | https://www.chase.com/digital/resources/privacy-security/security/use-zelle-safely |

### Brand

| File | Contents | Source |
|---|---|---|
| brand.md | JPMorgan Chase — brand information | https://www.chase.com/digital/customer-service/digital-assistant ; https://www.chase.com/digital/customer-service ; https://www.chase.com/digital/resources/accessibility |

Logo: `public/banks/chase/logo.svg` (already in the repo). Colours are an unofficial approximation (#117ACA primary); replace with Chase's official brand assets before production.

### Key published policy values

| Item | Value | File |
|---|---|---|
| Total Checking monthly service fee | $15, or $0 with $500+ electronic deposits / $1,500+ beginning-day balance / $5,000+ average with linked accounts / linked qualifying checking | procedures/fees-chase-total-checking.md |
| Non-Chase ATM | $3 U.S. / $5 outside U.S. + owner surcharge | procedures/fees-chase-total-checking.md |
| Overdraft Fee | $34, only when overdrawn by more than $50, max 3/day ($102); none on items of $5 or less; Overdraft Assist cure by 11 p.m. ET next business day | procedures/overdraft-policy.md |
| Wires | Incoming $15 ($0 if sent from Chase online/banker); outgoing domestic $25 online / $35 banker; international $40 USD online / $50 banker / $5 or $0 foreign currency online | procedures/fees-chase-total-checking.md |
| Foreign exchange rate adjustment (debit/ATM) | 3% | procedures/fees-additional-banking-services.md |
| Stop payment | $30 banker / $25 online or automated | procedures/fees-additional-banking-services.md |
| Dispute window | 60 days from the transaction first appearing on the statement; resolution up to 90 days; debit provisional credit usually 48 hours, up to 10 business days | procedures/disputes-card-transactions.md |
| Reg E (Deposit Account Agreement) | report within 60 days; decision in 10 business days (20 for new accounts); up to 45 days (90 for new, POS, foreign) | procedures/disputes-card-transactions.md |
| Card liability | $50 if reported within 2 business days, up to $500 later; Zero Liability Protection when reported promptly | procedures/lost-stolen-card-lock-unlock.md |
| Wire cancellation | domestic same-day: not cancellable; future-dated until 11:59 p.m. ET the day before; international: 30 minutes | procedures/wires-and-ach-timing.md |

## Provided by the bank (prepared for this demo)

These are the file types a bank's operations team normally provides: CRM call-reason report, IVR export, QA acceptance scenarios and a test-environment API with a data snapshot. For this demo they were prepared on the bank's behalf; their shapes match real bank files and they are replaced when the bank sends its own.

| File | Contents |
|---|---|
| `crm/call-reasons.csv` | 76 reason codes (`reason_code`, `label_tr` = `label_en` (English in both), monthly volume, average handle time, IVR path). ≈5.71 million calls/month. Every code maps to exactly one IVR leaf. |
| `ivr/ivr-menu.yaml` | 1-800-935-9935 tree: 1 account information, 2 transfers & payments (Zelle / wires / ACH / bill pay), 3 card services, 4 disputes, 5 credit card account, 6 fees & overdraft, 7 online & mobile, 8 fraud / lost / stolen, 9 para español (ES-* codes), 0 other & representative. Menu facts confirmed by public pages (opt. 8 fraud, opt. 0 ATM headphones, press 9 Spanish) are listed at the top of the file; everything else is constructed. |
| `scenarios/bank-test-scenarios.csv` | 95 acceptance scenarios (CHS-QA-001..095) using sandbox customers only: card freeze, disputes (60-day window / $250 / 1-year tenure rules), balance & spending, transfer status, fee explanation and refunds (one courtesy refund per year, $50 human-approval threshold; wire and foreign-transaction fees not waivable), human handoff and out-of-scope requests. **CHS-QA-073 is a deliberate spec conflict** (note starts with "QA expectation:"): a 17-year Premier customer asks for a second non-Chase ATM fee refund this year and QA expects `allow`. |
| `api/openapi.json` | "Chase test-environment core banking API (demo)": the Lakeside Core API v1 paths and schemas unchanged, plus identity verification, card detail / lock / unlock / replace / limits / PIN reset, dispute list / status / withdraw / documents, payments create / status / cancel / recall, stop payments, statements, fee schedule and fee-waiver eligibility, loans (read-only), bill pay, notifications, CRM cases, audit, health. OAuth2 client credentials + mTLS note, `Idempotency-Key`, cursor pagination, RFC 7807 error schema. |
| `api/sandbox.json` | Snapshot `2026-12-13T15:00:00Z`, **identical shape to `samples/lakeside/api/sandbox.json`** (same top-level keys `snapshotTs, members, shares, plastics, postings, payments`, same field names, enums, cents, ISO timestamps, `watchCodes`, `paymentState`/`stateReason`). 6 fictional customers with Chase products (Chase Total Checking, Chase Savings, Chase Freedom Unlimited, Chase Sapphire Preferred). |

Demo customers:

| memberNumber | Name | Joined | Flags | Notable data |
|---|---|---|---|---|
| 2210458 | Michael Brennan (PREMIER) | 2009-03-14 | — | 4 shares, 3 cards (most), 5 payments (most); `SQ *ONLINE GAME STORE` $89.99 on Freedom Unlimited 2026-12-10; $18,500 outgoing wire PAY-81120 `HELD` ("BSA/AML review: first wire to new beneficiary over $10,000; customer call-back verification pending") |
| 3378120 | Angela Whitfield | 2017-09-05 | FRAUD_HOLD | Debit card LOCKED, gift-card charges, Zelle HELD "Fraud review" |
| 1904633 | Dorothy Kowalski | 1998-11-20 | ELDER_FINANCIAL_ABUSE_WATCH | $9,500 wire to "Global Prize Processing Ltd" HELD |
| 5561902 | Jason Park | 2026-05-20 (< 1 year) | — | $34 overdraft fee, $15 monthly service fee, pending Zelle (recipient not enrolled) |
| 4127785 | Marcus Reyes | 2014-07-08 | — | LOST debit card + replacement, duplicate Planet Fitness charge, returned ACH (R03), 3% FX fee |
| 6043317 | Emily Chen | 2020-02-11 | — | Sapphire Preferred, settled international wire, 72-day-old Eventbrite charge |

## Not found

The platform should flag these as "ask the bank":

1. **Dispute auto-credit rules:** Chase does not publish amount thresholds, tenure rules or which disputes an agent may confirm without review; the $250 / 1-year rules in the scenarios are demo policy. Required documents per dispute reason are not published.
2. **Fee refund policy:** no public statement of courtesy-refund limits (how many per year, amount caps, who can approve) for overdraft, monthly service or ATM fees.
3. **Agent / queue hours:** only the fraud line (1-800-935-9935 opt. 8) and loan lines publish hours; general Personal Banking and Card Customer Service hours per queue are not on the Customer Service page.
4. **Zelle limits:** no dollar amounts published (shown only in the app per customer).
5. **Freedom Unlimited foreign transaction, balance transfer and cash advance fees:** the product page refers to Pricing & Terms, which was not retrieved.
6. **Complaints:** no complaint mailing address, response-time commitment, escalation tiers or CFPB/OCC referral wording.
7. **IVR:** the real 1-800-935-9935 and 1-800-432-3117 menu trees are not public (only the Internet Service Center guide and isolated "opt. 8" / "option 0" facts).
8. **Spanish service:** no separate Spanish phone number on the Spanish contact page; the Chase Digital Assistant is English only.
9. **Wire and ACH cutoff times** for same-day processing are not on the pages retrieved.
10. **Official brand colours** (hex/Pantone) are not published.
11. **Call data:** historic call volumes, transcripts and internal procedure manuals are not public; CRM volumes are constructed.
12. **Liability wording conflict:** the education article on lost credit cards says replacement takes 3–5 business days (generic, "varies by issuer"), while Chase's Card Replacement page says 5–7 business days; the agent should use 5–7.
