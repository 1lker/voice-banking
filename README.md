# Voice Banking Platform (prototype)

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
