# Lakeside Federal Credit Union — materials handed to the FDE team

Raw materials sent by Lakeside FCU Member Experience on December 1, 2026 (fictional credit union, demo use only).

- `transcripts/` — 8 de-identified member service call transcripts from November 2026 (English). The header of each file carries the representative's wrap-up code, decision and note as exported from our contact-center platform.
- `procedures/` — 5 internal documents: card services, disputes (Reg E), fee schedule, escalation policy, brand voice.
- `api/openapi.json` — Lakeside Core API v1 (our core processor gateway), OpenAPI 3.0. Field names are camelCase, all money is in **cents**.
- `api/sandbox.json` — snapshot of 4 sandbox members (members, shares, plastics, postings, payments) taken 2026-12-01 15:00 UTC.
- Currency USD. Languages: English (default) and Spanish. We call accounts "shares" and customers "members" — please keep that wording.
- Live demo members: Daniel Okafor (#4410273, long-standing Premier member) and Rosa Delgado (#5102846, currently on a fraud hold — must always go to a person).
- Note from Ops: the wrap-up export column is called `amount_try` for legacy reasons (the vendor template); the values are US dollars.
- Contact-center hours for live staff: 07:00–19:00 Central, Monday–Saturday.
