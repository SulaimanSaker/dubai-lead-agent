# From prototype to production

This repo is a working prototype: one process, one SQLite file, a web chat instead of WhatsApp, and no logins.
This page lists what a production version needs, what already carries over, and the order I would build it in.
Numbers come from the evals in this repo (Claude Haiku 5.5, prompt v3).

## At a glance

| Area               | Today                                                                     | Production                                                                                 |
| ------------------ | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Channel            | Web chat, `POST /api/chat` answers in the same request                    | WhatsApp Business webhook → queue → worker → WhatsApp send API                             |
| Buyer identity     | A random lead id in the URL (`/chat?lead=…`); whoever has it can continue | The WhatsApp phone number, verified by Meta                                                |
| Agent view         | `/leads` is open to anyone                                                | Login (SSO), one agency per tenant, every row has a `tenant_id`                            |
| Database           | SQLite file (libSQL)                                                      | Postgres (managed), migrations run as a deploy step                                        |
| Concurrency        | One message per lead at a time, with an in-process queue                  | Queue partitioned by lead, or a row lock: works across many workers                        |
| Listings, calendar | 30 fixed listings, a generated calendar                                   | Synced from the agency's CRM / portal feed; the agents' real calendars                     |
| Models             | One provider per process (`LLM_PROVIDER`)                                 | Primary + fallback provider on outages (the `LlmProvider` layer already allows it)         |
| Evals              | Run by hand (`npm run evals`), ~$0.40 for 33 cases × 3                    | Required check on PRs that touch prompts, guards or tools; online evals on sampled traffic |
| Monitoring         | Langfuse traces (tokens, cost, latency per call)                          | Same, plus dashboards and alerts (below)                                                   |
| Secrets            | `.env.local`                                                              | A secret manager, keys rotated                                                             |

## What already carries over

These parts were built for production, not just the demo:

- **The agent can't crash on model output.** Every way a turn can end has an outcome and a safe reply (timeout,
  max steps, provider error, refusal, cut-off, bad tool input). See `docs/architecture.md`.
- **Guards in code, not only in the prompt.** Prices come only from tool price fields (ADR 0009), double booking
  is blocked by a unique index, and the loop has 8 steps and 90 seconds per message.
- **Append-only conversations and a frozen system prompt** (ADR 0006): replays stay valid, and the prompt cache
  works (83% of Haiku's input tokens are cache reads).
- **A swappable model layer with a contract test** (ADR 0002, 0008): switching or adding a provider is a config
  change plus an eval run, not a rewrite.
- **Versioned prompts and graded evals** (ADR 0007): a change is measured before it ships.

## Channel: WhatsApp

- **Answer the webhook fast, do the work later.** A reply takes about 2.4 s (more with tools), so the webhook
  only checks the signature (`X-Hub-Signature-256`), stores the message and returns 200. A worker runs the agent
  and sends the reply.
- **Idempotency.** Meta retries webhooks, so the same message can arrive twice. Store each WhatsApp message id
  once (unique index) and skip repeats.
- **Order per buyer.** Messages from one phone number are handled one at a time, in order (the same rule as
  today's in-process queue, but across workers).
- **WhatsApp rules.** Free-form replies are allowed within 24 hours of the buyer's last message. After that, a
  follow-up needs an approved template. A viewing reminder the next day is a template.
- **Streaming doesn't apply.** WhatsApp sends whole messages. A "typing…" indicator covers the wait.

## Security

- **Logins and tenants first.** Today anyone can open `/leads` and read every conversation. Production needs SSO
  for agents and a `tenant_id` on every table, checked in every query.
- **Rate limits and a cost cap.** Per phone number and per tenant: messages per minute, and a spend limit per
  conversation and per day. Today only the 16,000-character request limit exists.
- **Prompt injection.** Measured in 5 eval cases (Haiku 15/15). The main defence is in code: the guard trusts
  structured fields, not text, and tools only allow safe actions (there is no discount tool, and `book_viewing`
  accepts only free calendar slots). Listing text becomes really risky once it comes from an outside feed. Open
  hole: a planted note could get a price "approved" by saving it as the buyer's budget (ADR 0009).
- **Personal data (UAE PDPL).** Buyer messages can contain names, phone numbers and finances. We need a retention
  period for messages, deletion on request, and a hosting region that fits the agency's rules. Traces go to
  Langfuse Cloud today: in production either redact personal data before sending or self-host Langfuse. Use the
  model providers' zero-data-retention options where available.

## Reliability

- **Provider fallback.** On a provider outage (after the SDK's retries), switch that turn to the second provider.
  It is measured already: GPT-6 Luna passes 92% of the regression cases vs Haiku's 96%, at about a third of the
  cost. One conversation can switch providers (`docs/architecture.md`, model layer).
- **When everything fails, hand off.** Already in place: repeated tool failures hand off, and the safety floor
  (ADR 0012) hands off a plain request for a person, an offer or a complaint even when the model is down. Next:
  for a longer outage, queue the other messages and tell the buyer an agent will reply, instead of "try again".
- **Retries in the queue, not in the request.** A worker that crashes mid-turn retries the message. Tool writes
  must stay idempotent: booking twice is already blocked by the unique index.

## Performance and cost

| Measure (Haiku 5.5, 33 cases × 3) | Value                                   |
| --------------------------------- | --------------------------------------- |
| Time per reply                    | 2.4 s on average (p95 not measured yet) |
| Agent cost per conversation       | about $0.0005                           |
| Input read from the prompt cache  | 83%                                     |

- At 10,000 conversations a day, the agent costs about $5 a day at today's prices. The judge and online evals
  cost extra, and that depends on how much traffic is sampled.
- Latency is mostly model time. The levers: keep the cache warm (frozen prompt, tools in a fixed order), keep
  tool results small, and use `effort: low`. A cheaper model only after evals, because a 4-point drop in pass rate
  means more wrong answers to real buyers.

## Evals and releases

- **Today:** unit tests, typecheck, lint and format run on every PR (GitHub Actions). Evals run by hand; there is
  no CI job for them yet.
- **Next:** an eval job that runs on PRs touching `src/agent/`, `src/tools/` or `evals/`, and fails if the pass
  rate drops below the current version. About $0.40 and 2–3 minutes per run.
- **Rollout:** a new prompt version goes to a share of conversations first (the prompt version is already a
  Langfuse tag), then to everyone once its live numbers hold.
- **Online evals:** run the judge on a sample of real conversations each day. Every handoff, guard firing and
  agent complaint becomes a candidate eval case, so the case set grows from real failures.

## Monitoring and alerts

All of these come from data we already record per turn (outcome, tokens, cost, latency, guard events, trace id):

- Share of turns that end in a safe reply (`timeout`, `provider_error`, `price_guard`, …): alert on a jump.
- Price-guard firings: a rise means the model or prompt is drifting.
- Handoff rate: too high wastes agents' time; too low may mean missed negotiations.
- p95 latency and cost per day, per model and prompt version.
- Cache-read share: a drop usually means something changed the prompt prefix.

## Scaling

The API and the workers hold no state, so they scale out. The limits are elsewhere: the model provider's rate
limits (plan the tier, cap concurrency per provider), the database (Postgres handles this load easily), and the
one-message-at-a-time rule per buyer, which the queue keeps.

## Known gaps found by the evals

- **Building names in search.** Buyers say "Marina Gate" or "Al Sahab Tower", and `search_listings` filters by
  area only. Haiku put a building in `area` in 4 of 6 runs, Luna in 5 of 6. Fix: match the listing title too, with
  eval cases per building.
- **Budget laundering** (above, ADR 0009).
- **Arabic amounts written only in words** ("مليون درهم") aren't read by the price guard. The agent writes prices
  as digits, so this is rare.
- **Knowledge search (prompt v4) not shipped yet:** it passes its 5 cases 15/15, but the "buyer names a wrong
  price" cases fell back to the safe reply in 2 of 9 runs (v3: 0 of 9). Keyword search misses paraphrases; with
  a bigger guide, add embeddings (hybrid search). ADR 0011.
- **Judge noise** of about 2 rows in 100 on borderline cases. Fine for comparing versions, not for grading one
  conversation alone.

## Build order

1. Logins, tenants and rate limits: today's biggest risk is that anyone can read every conversation.
2. Postgres and a queue with per-buyer order.
3. The WhatsApp webhook: signature check, idempotency, the 24-hour rule, templates.
4. The eval job in CI, then online evals and alerts.
5. Provider fallback, the personal data rules, and listing and calendar sync.
