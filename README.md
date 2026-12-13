# Voice Banking Platform (prototype)

<p align="center">
  <a href="public/film/intro.mp4" title="Watch the 16-second intro film (with sound)">
    <img src="docs/media/intro-preview.webp" alt="Intro film: we compile the bank" width="800">
  </a>
  <br>
  <sub>▶ <a href="public/film/intro.mp4">Watch the 16-second intro film with sound</a> · the same film plays inside the app from the sidebar (<code>?film=1</code>)</sub>
</p>

A B2B platform sold to banks. **Phase 1** replaces call-center agents with a real-time voice agent that resolves calls end to end: lost cards, unrecognised charges and disputes, transfer status, fee questions, handoff to a human. **Long term** it is the operating layer for an AI-native bank, where most front- and back-office operations run on agents and people handle the exceptions.

The same code serves every bank. A bank is a YAML pack plus a core-banking adapter. Two fictional banks ship: Boğaziçi Bank (Turkey, TRY, Turkish) and Harbor Trust Bank (US, USD, English).

## Run it

```bash
bun install
cp env.example.txt .env.local     # set OPENAI_API_KEY (server-side only)
bun dev                           # open http://localhost:3000/dashboard/agent
```

| Command | What it does |
| --- | --- |
| `bun run eval` | Deterministic suite: every scenario against every bank pack (no network, no key) |
| `bun run eval:conversation` | Real model, same prompt and tools, scripted customer turns (needs `OPENAI_API_KEY`; skips without it) |
| `bun run typecheck` | TypeScript |

Docker (one container = UI + API + agent runtime; mount another folder on `/app/banks` to onboard a bank):

```bash
docker build -t voice-banking .
docker run -p 8080:8080 -e OPENAI_API_KEY=... voice-banking
```

Dashboard: `/dashboard/agent` (talk to the agent, web or simulated phone call), `/dashboard/console` (live calls, layer events, exception queue), `/dashboard/disputes` (back-office agent), `/dashboard/banks` (bank packs), `/dashboard/evals`, `/dashboard/architecture`.

## Architecture

```
 ┌───────────────────────────────────────────────────────────────────────┐
 │ 1 Channel          browser WebRTC: web session or simulated phone call │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 2 Voice model      OpenAI gpt-realtime-2.1, speech-to-speech             │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 3 Agent            persona, rules, tool schemas generated per bank     │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 4 Policy engine    global guardrails + bank rules, in code             │
 │                    -> allow | confirm | deny | escalate                │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 5 Actions          bank-agnostic: card_freeze, dispute_charge, ...     │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 6 Core adapter     canonical API -> the bank's core (one per bank)     │
 ├───────────────────────────────────────────────────────────────────────┤
 │ 7 Back office/ops  dispute agent, exception queue, metrics, evals      │
 └───────────────────────────────────────────────────────────────────────┘
```

One tool call:

```
 Browser mic/speaker <──── WebRTC audio ────> OpenAI gpt-realtime-2.1
        │                (SDP exchange via POST /api/realtime/session;
        │                 the API key never reaches the browser)
        │ data channel: response.done with function_call {name, arguments}
        ▼
 POST /api/calls/:id/tool -> handleToolCall (src/platform/runtime/orchestrator.ts)
        1. action.prepare()   read-only facts from the core adapter
        2. evaluatePolicy()   global guardrails, then the action's bank rules
        3. allow     -> execute in the core
           confirm   -> park as pending; return read-back text + on-screen card
           deny      -> return the reason; model explains, offers an alternative
           escalate  -> exception for a human; model hands off
        ▼
 function_call_output over the data channel -> model speaks the result
```

Every step emits an event (`/api/events`, SSE) that the console shows live.

## A bank = a YAML pack + a core adapter

`banks/<id>.yaml`, validated by `src/platform/config/schema.ts`: languages, currency, persona and greeting, voice and model, enabled actions, policy limits (confirmation, dispute window and auto-approve amounts, fee waivers, flags and phrases that force a human), fee catalogue, demo customers. Tool schemas are generated from the enabled actions: disable one in YAML and the model never sees it.

`src/platform/adapters/<core>/` implements `CoreBankingAdapter` (`src/platform/adapters/types.ts`), the only contract with the bank's systems. Each prototype adapter wraps a simulated core with its own native data shape (a legacy Turkish core with Turkish uppercase fields and amounts in kuruş; a US REST-style core) to make the mapping visible. Actions, policy and agent code are identical across banks.

Onboarding a bank:
1. Implement the adapter against its core (SOAP, ISO 8583/20022, mainframe gateway, REST).
2. Write the YAML pack: persona, enabled actions, policy limits, fees.
3. `bun run eval`: the same scenarios must pass against the new pack.
4. `bun run eval:conversation` with the bank's scripts; review the transcripts.
5. Deploy the container on the bank's infrastructure with the pack mounted.

## Per-bank subdomains

One service, one build, every bank on its own host: `bogazici.example.com`, `harbor.example.com`. Set `TENANT_BASE_DOMAIN=example.com` (runtime env, no rebuild; falls back to `PUBLIC_BASE_DOMAIN`, e.g. `bank.example.com`, giving `harbor.bank.example.com`) and each request's `Host` (or `X-Forwarded-Host`) picks the bank pack whose `subdomain` field matches (default: the bank id). See `src/platform/runtime/tenant.ts`.

- `/` on a bank subdomain redirects to `/call?bank=<id>` (customer phone experience); the dashboard still works there and is pinned to that bank (the switcher jumps to the other bank's subdomain).
- Call sessions (`/api/realtime/session`, `/api/gemini/session`) pick the bank by `body.bankId`, then the tenant host, then the global active bank. `/api/state` defaults to the tenant bank too.
- The plain service URL (no matching subdomain) behaves exactly as before: the global active bank set from the dashboard.
- "Deploy here" on the Banks page validates the pack (`GET /api/banks/:id/validate`), starts its adapter, runs the eval gate for that bank (`POST /api/evals {"bankIds":["<id>"]}`), and shows the tenant URLs.

Infrastructure:
1. Wildcard DNS: `*.example.com` CNAME (or A/AAAA) to the service front door.
2. TLS for the wildcard: Cloud Run domain mappings do not issue wildcard certificates, so either map each bank host (`bogazici.example.com`, `harbor.example.com`) to the service with `gcloud beta run domain-mappings create`, or put a global external HTTPS load balancer with a serverless NEG in front of the Cloud Run service and a wildcard certificate (Certificate Manager, DNS authorization) for `*.example.com`.
3. Set `TENANT_BASE_DOMAIN=example.com` on the service. Adding a bank = adding its YAML pack (and a DNS record if not using the wildcard); no code change.

Local: `TENANT_BASE_DOMAIN=lvh.me bun dev`, then open `http://harbor.lvh.me:3000` (`*.lvh.me` resolves to 127.0.0.1).

## Policy engine: the model proposes, code decides

The model can only call tools, and every tool call goes through `evaluatePolicy` (`src/platform/policy/engine.ts`):

- **Global guardrails**, same for every bank, parameterised by its config: customer flags that require a human for any mutating action, trigger phrases (legal action, regulator, complaint), action enabled.
- **Action rules**, per action, parameterised by the bank: card ownership and valid state transitions, dispute age window, open-dispute limit, fee waiver limits.

**Read-back and confirmation.** A mutating action that needs confirmation is not executed. It is parked under a single-use confirmation id; the tool returns a read-back sentence with digits spelled out ("card ending 9 0 3 1") and the UI shows a confirmation card. Only a clear yes, by voice (`confirm_pending_action`) or by tapping the card, executes it. The prompt forbids saying it is done before the tool confirms, and the conversation eval checks this.

## Back-office dispute agent

`dispute_charge` opens a dispute in the core, then `src/platform/ops/dispute-agent.ts` works it like an operations analyst: transaction evidence, merchant history, time-of-day pattern, card state, then the bank's rules. Small amounts from established, unflagged customers are credited and closed automatically. Others get provisional credit up to the bank's limit and go to the exception queue with a recommendation; a person approves or rejects in the console. Decisions are deterministic code; an LLM can be added for the evidence narrative.

## Quality and evals

- **Deterministic suite** (`src/platform/evals/suite.ts`, `bun run eval`): confirmation required, no replay, decline keeps state, ambiguous card, invalid transitions, reads, small and large disputes, fees, flagged customer, trigger phrases, unknown actions, invalid arguments, config controls tools, canonical data shape. Runs against **every** bank pack, each in a fresh isolated runtime, in CI and live from the evals page.
- **Conversation eval** (`evals/conversation/run.ts`, `bun run eval:conversation`): the real realtime model over WebSocket with the exact instructions and tools a live call gets; its tool calls run in-process through the same `handleToolCall`. Turkish and English scripts: lost card with read-back and confirmation (and no premature "it's blocked"), unrecognised charge, transfer status, fee question, human request, flagged-customer escalation, off-topic request. Prints scenario, bank, pass/fail, tool sequence and time to first text; exits non-zero on any failure. `EVAL_ONLY=<id>` filters, `EVAL_VERBOSE=1` dumps transcripts of failures.

## Recording & audit

Banks need every call recorded and an audit trail they can replay. Audio goes browser <-> model directly, so recording and logging are built in on both sides:

- **Recording (client).** Both voice hooks (OpenAI WebRTC, Gemini Live) use `src/platform/voice/recorder.ts`: the customer's mic and the agent's audio are mixed into one **stereo** stream (WebAudio `ChannelMerger`: **left = customer, right = agent**) and recorded with `MediaRecorder` (`audio/webm;codecs=opus`, falling back to what the browser supports) for the whole call. On hang-up the file is uploaded to `POST /api/calls/:id/recording`. Recording can never break a call: every step is wrapped and a failure only logs a warning.
- **Storage (server).** With `GCS_BUCKET` set, recordings go to Google Cloud Storage at `recordings/<bankId>/<callId>.webm` (application default credentials). Without it they stay in memory (last 50) so the demo works anywhere. `GET /api/calls/:id/recording` streams it back with range support.
- **Server-side sideband.** When an OpenAI call is created, the server reads the call id (`rtc_...`) from the `Location` header and attaches its own WebSocket to the same call (`wss://api.openai.com/v1/realtime?call_id=...`). Every server event lands in the call's audit log: transcripts, function calls, `response.done` usage (real cost from audio/text tokens at env-configurable prices, defaults are gpt-realtime-2 list prices), errors, and per-turn latency (end of customer speech to first agent audio). The sideband only logs; tools are executed once, by the platform, via `/api/calls/:id/tool`. It closes when the call ends; if it fails, the call goes on. `REALTIME_SIDEBAND=off` disables it.
- **Audit log + persistence.** Every platform event for a call (transcript, tool proposed, policy decision with rules, confirmation, exception, tool result) plus the sideband and storage events form the call's audit log. With `DATABASE_URL` set, call records and audit events are also written to Postgres (`calls`, `call_events` with a `jsonb` payload; tables are created on first use). Writes are fire-and-forget: the database is never on the call path.
- **UI.** `/dashboard/calls` lists recent calls (outcome, duration, cost, recording). `/dashboard/calls/:id` shows the header (customer, bank, channel, provider/model, outcome, duration, real cost or estimate), the stereo player, one timeline of transcript + tool calls + policy decisions + latency per turn, and the raw audit events. The operations console links each call to it.

**On-prem path.** In a bank deployment the browser is not the recorder of record. A media server inside the bank's network (LiveKit, or a SIP gateway in front of the contact-centre platform) terminates the call media, records natively (dual-channel, per the bank's retention rules) and forwards audio to the model. The model call can go to a hosted realtime model or to an on-prem / open-weights speech model in the same network. The audit log stays in the bank's own database; this repo's `calls` / `call_events` tables are the shape to write there.

## Key decisions and trade-offs

- **Speech-to-speech over WebRTC instead of chained STT -> LLM -> TTS.** Lower latency, natural barge-in, prosody kept. Cost: less control per stage, transcripts are a side channel, voices tied to one provider. The provider sits behind the session route and the voice hook, so a second one plugs in there.
- **Audio flows browser <-> provider directly; tools are routed through our server.** The server mints the session (key stays server-side) and owns every tool call, so policy, audit and core access never run in the browser.
- **In-memory state** (`src/platform/runtime/state.ts`). One process is one demo, so the deployment runs with max-instances=1. Nothing above that file depends on it.
- **Deterministic policy and back-office decisions.** Auditable and testable; the LLM handles language, not authority.

## Mocked vs real

| Real | Mocked |
| --- | --- |
| Realtime voice model, WebRTC audio, tool calling | Core banking systems (two simulated cores behind real adapters) |
| Bank packs, schema validation, tool generation | Caller identity (assumed verified by the bank's IVR) |
| Policy engine, confirmation flow, audit events | Telephony (phone calls are simulated in the browser) |
| Dispute agent logic, exception queue, evals | Card networks and chargebacks; seeded call history |

## Known limits and what production needs

- **Persistence**: Postgres for calls, events, pending confirmations and exceptions; a queue for back-office work; then horizontal scaling.
- **Telephony**: SIP via LiveKit or Twilio, DTMF, warm transfer to the bank's human queue with context.
- **Second voice provider**: Gemini Live behind the same session and tool interface, with failover.
- **Authentication**: real caller verification and step-up for risky actions.
- **Observability**: traces across voice, tool and core calls; per-turn latency budgets (time to first audio, tool round trip) with alerts.
- **PII redaction** in transcripts and logs, retention policies, data residency per bank.
- **Evals at scale**: larger conversation sets per bank on every pack change; red-teaming of guardrails.

## Repo layout

```
banks/                        bank packs (YAML)
evals/                        CI eval entry + real-model conversation eval
src/platform/
  config/                     pack schema + loader
  agent/build.ts              instructions + tool schemas from a pack
  actions/                    bank-agnostic actions (prepare / policy / execute)
  policy/engine.ts            global guardrails + action rules
  adapters/                   CoreBankingAdapter + simulated cores
  runtime/                    calls, orchestrator (tool path), in-memory state
  voice/use-voice-session.ts  browser WebRTC + data-channel client
  ops/                        dispute agent, seeded history
  evals/suite.ts              deterministic scenarios
src/app/api/                  realtime session, calls/:id/tool, confirm, events, evals
src/app/dashboard/            agent, console, disputes, banks, evals, architecture
src/features/                 UI per dashboard page
Dockerfile                    single-container build
```

## License

MIT, see [LICENSE](LICENSE). The intro film and the brand mark are part of the demo; third-party names and documents quoted under `studio-materials/` belong to their owners and are included only as sample inputs for the Deployment Studio.
