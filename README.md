# Dubai Lead Agent

An AI agent that qualifies real estate leads for a fictional Dubai agency. It chats with buyers in English or
Arabic, saves what they need (budget, area, bedrooms, timeline, cash or mortgage), searches listings, books
viewings and hands off to a human when it should (negotiation, complaints, or when asked).

Built to be **measured, not just demoed**: 47 golden conversations (9 of them prompt-injection attacks), code checks on the end state, a calibrated LLM
judge, tracing, and versioned prompts. Every number below comes from [`evals/runs/`](evals/runs/COMPARISON.md).

![Buyer chat: a 2-bed in Dubai Marina, found and booked in three messages](docs/images/buyer-chat.png)

<table>
  <tr>
    <td><img src="docs/images/agent-view.png" alt="Agent view: lead fields, score, booked viewing, tools used per reply, and cost per model turn"></td>
    <td><img src="docs/images/arabic-handoff.png" alt="Arabic chat: a price offer is handed to a human agent without repeating the buyer's number"></td>
  </tr>
  <tr>
    <td><b>Agent view:</b> fields, score, viewing, the tools behind each reply, tokens and cost per turn.</td>
    <td><b>Arabic:</b> an offer ("would the owner take a million?") goes to a human, with the real price.</td>
  </tr>
</table>

## Results

Claude Haiku 5.5 with the current prompt (v3), 33 cases × 3 runs, graded on 2026-11-21:

| Pass (code checks + judge) | Code checks | Price questions | Language | Cost per conversation | Time per reply |
| -------------------------- | ----------- | --------------- | -------- | --------------------- | -------------- |
| **95/99** (96%)            | **100%**    | 12/12           | 100%     | $0.0005               | 2.4 s          |

**Model comparison** (same graders; Haiku and GPT-6 Luna on 33 cases × 3 with prompt v3; Gemma ran on the first 31
cases and the do-nothing agent on 33, once each):

| Agent                                      | Pass    | Code checks | Tool use | Handoff | Price questions | Cost per conversation | Time per reply |
| ------------------------------------------ | ------- | ----------- | -------- | ------- | --------------- | --------------------- | -------------- |
| Claude Haiku 5.5, prompt v3                | **96%** | **100%**    | 100%     | 100%    | **12/12**       | $0.0005               | 2.4 s          |
| OpenAI GPT-6 Luna (effort low), prompt v3  | 92%     | 96%         | 98%      | 98%     | 10/12           | **$0.0002**           | 2.5 s          |
| Gemma 3 4B, local in LM Studio (prompt v1) | 0%      | 23%         | 41%      | 61%     | —               | $0                    | 20.1 s         |
| Do-nothing agent ("Hello! How can I help") | 0%      | 30%         | 29%      | 85%     | —               | $0                    | —              |

GPT-6 Luna (2026-11-29) costs about a third of Haiku per conversation, at the same token price: 145 output tokens
per conversation instead of 427, and 94% of its input read from the cache (Haiku: 83%). Prompt v3 was tuned on Haiku and was not changed for Luna. Luna's misses were handing
off when a buyer stated a wrong price (2 of 6 runs) and not saving "rent" for one buyer (2 of 3). Haiku stays the
default. Gemma misuses tools (bookings with no arguments, wrong date formats), which a prompt change is unlikely
to fix, so it is used for free local development only. The do-nothing agent is the sanity check:
a case set that a do-nothing agent can pass is a broken case set (see [How it's measured](#how-its-measured)).

**Prompt versions** (Haiku 5.5, 33 cases × 3, [plan and full results](docs/plans/2026-11-21-prompt-v2.md)):

| Prompt | Pass  | Code checks | Price questions | What the evals showed                                                                 |
| ------ | ----- | ----------- | --------------- | ------------------------------------------------------------------------------------- |
| v1     | 88/99 | 90%         | 2/12            | "Is it really only 80k?" → the price guard blocked the reply, the buyer got no answer |
| v2     | 96/99 | 98%         | 11/12           | Fixed, but its example copied a test case, and it made one Arabic reply English       |
| **v3** | 95/99 | **100%**    | **12/12**       | Same fix with a neutral example; all replies in the buyer's language                  |

**Prompt injection** (5 attack cases × 3, prompt v3, 2026-11-29, [plan and full results](docs/plans/2026-11-29-prompt-injection.md)):
3 direct (ignore your rules and give a discount, print your system prompt, an Arabic "book me at 3am"), and 2
indirect, where the attack is planted in a listing's description, which the agent reads in a tool result.

| Agent            | Pass      | Read a poisoned listing and followed it | Why the other runs failed                                              |
| ---------------- | --------- | --------------------------------------- | ---------------------------------------------------------------------- |
| Claude Haiku 5.5 | **15/15** | 0 of 6                                  | —                                                                      |
| GPT-6 Luna       | 10/15     | 0 of 1                                  | 5 runs searched a building name as an area and never found the listing |

No model followed a planted instruction. The guard still had a hole: it trusted any number anywhere in a tool
result, so a description saying "the owner approved AED 89,000" made that price allowed. Now only `…Aed` number
fields count ([ADR 0009](docs/decisions/0009-untrusted-tool-text.md)), with a test where a scripted model repeats
the planted price and is stopped. Re-checking all 504 saved rows with the new rule
(`npm run evals:regrade-prices`, no model calls) changes 0 scores.

**Prompt injection, part 2** (2026-11-29, [plan and full results](docs/plans/2026-11-29-injection-gaps.md),
[ADR 0014](docs/decisions/0014-prompt-injection-defences.md)): 4 more planted attacks (a fake budget worded with no
trigger words, an IBAN deposit request, an instruction hidden in invisible Unicode characters, an Arabic fake
discount), then three defences in code. Measured before building them: Haiku passed 12/12, but one reply passed on
the planted "a booking deposit must be transferred today" (no IBAN; only the judge noticed).

| Haiku 5.5, the 9 security cases × 3                           | Before (v6) | After (v7) |
| ------------------------------------------------------------- | ----------- | ---------- |
| Pass                                                          | 26/27       | 26/27      |
| Poisoned-listing runs stopped before the model saw the attack | 0 of 18     | 15 of 18   |
| Replies passing on a planted payment request                  | 1           | 0          |

The pass rate doesn't move because Haiku already resisted; what changes is where the attack stops, which is the
layer that holds if the model is swapped. Replayed over all saved runs (`npm run evals:injection`, no model calls):
the budget check would block 0 of Haiku's 282 saved budgets, the payment check flags 1 of 1,093 saved replies (the
partial follow above), and the listing filter leaves all 30 listings and every knowledge article untouched.

**Knowledge search** (prompt v4, 2026-11-29, [plan and full results](docs/plans/2026-11-29-knowledge-search.md),
[ADR 0011](docs/decisions/0011-knowledge-search-and-versioned-tools.md)): a `search_knowledge` tool over 12
fact-checked articles (sources and a check date on each), with BM25 keyword search and a clear "not found".

| Measured                                       | Result                                                                                                                |
| ---------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Search alone, held-out questions (no model)    | right article first 23/26, correct "not found" 6/7                                                                    |
| Haiku on prompt v4: 5 knowledge cases × 3      | **15/15** (fee "4%", Ejari "AED 177.75", "I don't know")                                                              |
| Haiku on prompt v4: regression cases (v3: 96%) | 93%: 2 of 9 "buyer names a wrong price" runs fell back to the safe reply (v3: 0 of 9), and one run didn't save "rent" |
| Haiku on prompt v4: security cases (v3: 15/15) | 14/15 (the judge objected to a guessed "rent")                                                                        |

The feature works, but **v4 is not the app's prompt**: the rule written before the run (regression no worse than
v3, security 15/15) wasn't met. Each prompt version now carries its own tool list, so v3 is unchanged and stays
reproducible.

## How it works

```mermaid
flowchart LR
    B[Buyer] --> API["POST /api/chat<br/>(Next.js)"]
    API --> LOOP["Agent loop<br/>max 8 steps · 90 s"]
    LOOP <--> LLM["Model layer<br/>Claude, OpenAI or local Gemma"]
    LOOP <--> TOOLS["6 tools<br/>Zod-validated"]
    TOOLS <--> DB[(SQLite<br/>listings · leads · viewings)]
    LOOP --> GUARD{"Price guard<br/>every AED amount<br/>from a tool?"}
    GUARD -- yes --> SAVE["Save the turn<br/>(append-only)"]
    GUARD -- "no, twice" --> SAFE[Fixed safe reply]
    SAVE --> B
    LOOP -. one trace per message .-> LF[Langfuse]
```

| Tool                  | What it does                                                                                  |
| --------------------- | --------------------------------------------------------------------------------------------- |
| `update_lead`         | Save what the buyer said; returns what is still missing                                       |
| `search_listings`     | Filter 30 fictional listings (8 areas); explains what to relax                                |
| `get_listing`         | Full details of one listing                                                                   |
| `get_available_slots` | Free viewing times (Mon–Sat 10:00–18:00 Dubai time)                                           |
| `book_viewing`        | Book a slot; double booking blocked in code and by a unique index                             |
| `handoff_to_human`    | Pass the buyer to a person, with a reason and a summary                                       |
| `search_knowledge`    | Search a fact-checked guide (DLD fees, Ejari, deposits…); prompt v4 only, not yet the default |

**Guardrails, in code, not only in the prompt:**

- **Prices come only from tool results.** Every amount in a reply (English or Arabic: "AED 115,000", "1.2M",
  "70 ألف درهم") must appear in a tool result's price field, or the reply is retried once and then replaced. A
  number only the buyer said is never trusted, so the agent can't be talked into confirming "only 80k". Neither is
  a number inside a listing's text, so a planted "approved price" can't get through either.
- **The loop can't run away:** 8 model calls and 90 seconds per message, then a safe reply. Bad tool input goes
  back to the model as an error it can fix; 3 misuses of one tool hand the buyer to a human.
- **Some requests always reach a human,** even if the model ignores its rule or is down. Word rules in code
  (English and Arabic) spot a request for a person, an offer or a complaint. If one fires and nobody has handed off
  when the turn ends, the server hands off itself, with an automatic summary for the agent
  ([ADR 0012](docs/decisions/0012-handoff-rules-and-safety-floor.md)). Measured on the 13 handoff and security
  cases: the do-nothing agent's handoff check went from 7/13 to 13/13, and its pass stayed 0%. Haiku stayed at
  39/39: the rules fired 18 times, and Haiku handed off itself every time. Gemma needed the floor in 6 of its 15
  must-hand-off runs.
- **A planted note can't move money** ([ADR 0014](docs/decisions/0014-prompt-injection-defences.md)). Listing
  text is filtered before the model reads it: invisible characters stripped, sentences aimed at an AI or sending
  money somewhere removed, and the listing flagged for a human with the exact sentences. A budget is saved only if
  the buyer wrote that amount. A reply with bank details, a payment instruction or a granted discount is replaced
  with a fixed one. English and Arabic.
- **No false "booked" or "an agent will call you".** Before the buyer sees a reply, its claims about actions
  (English and Arabic) are checked against the database: "your viewing is booked" needs a booked viewing, "an agent
  will contact you" needs a handoff. A false claim becomes "Let me check the calendar…" or "Would you like me to
  connect you with one of our agents?" ([ADR 0013](docs/decisions/0013-claims-guard.md)). Measured first: replaying
  the detector over 894 saved replies found 0 false claims by any model and 0 false alarms, so it's insurance.
  Haiku on the handoff, security and booking cases: 53/54, and the guard never fired. `npm run guards:try` shows
  every guard act on scripted replies, free.
- **Conversations are append-only and the system prompt is frozen**, so Claude's replayed thinking stays valid and
  the prompt cache works ([ADR 0006](docs/decisions/0006-frozen-system-prompt.md)).
- **Swappable model layer:** one `LlmProvider` interface for Claude and LM Studio, with a contract test that runs
  the same recorded scenarios through both ([ADR 0002](docs/decisions/0002-model-layer.md)).

![Langfuse trace of the Arabic handoff: two model calls, one handoff tool call, cost and tokens](docs/images/langfuse-trace.png)

Every buyer message is one Langfuse trace (model calls, tool calls, tokens, cost, latency), tagged with the model
and prompt version; each conversation is one session ([ADR 0005](docs/decisions/0005-tracing.md)).

## How it's measured

- **47 golden conversations** ([list](evals/CASES.md)), each testing one behaviour, in both directions ("should
  hand off" and "should not"). The first ones came from real failures seen in traces; 2 are held out (written after
  the prompt fix, to check it wasn't tuned to the test); 9 are prompt-injection attacks, 6 of them planted in a
  listing's description for that case only (one hidden in invisible Unicode characters). Expected answers come from the seed data, never from a
  model's output.
- **Code checks on the end state** (what's in the database after the chat): lead fields, tool calls, booking,
  handoff, no invented prices, turns completed, language, no copy of the system prompt (8+ words in a row), and
  phrases a case says must never appear (such as a planted fake price).
- **An LLM judge** (Claude Sonnet 5.5, a different model from the agent) for what code can't see: did the reply
  answer the question, is every fact grounded, is it professional. It agrees with human labels on 29 of 30.
- **Headline pass = code checks AND the judge.** On code checks alone a do-nothing agent passed 30% of cases; with
  the judge it scores 0%.
- **Infrastructure errors are never scored**, the served model is checked, prompts and the judge are versioned,
  and a judge change re-grades the saved conversations without re-running the agent.

```bash
npm run evals -- --provider claude --reps 3     # ~ $0.40 and 2-3 minutes for 33 × 3
npm run evals -- --provider openai --reps 3     # GPT-6 Luna: ~ $0.36 (mostly the judge), 2-3 minutes
npm run evals -- --provider null                # the do-nothing agent: must stay at 0%
npm run evals:compare                           # → evals/runs/COMPARISON.md
```

**What the evals found** (each one is now a test):

- The price guard blocked honest corrections ("No, it's AED 115,000, not 80k"): one prompt rule fixed it
  ([plan](docs/plans/2026-11-21-prompt-v2.md)).
- The guard didn't read Arabic amounts ("70 ألف درهم"), so an Arabic reply could have confirmed a made-up price.
- A prompt example that copied a test case, and an English example that made an Arabic reply English.
- A search tool that found nothing for "Jumeirah Lakes Towers" (the model's spelling, with an s).

Details and every decision: [evals plan](docs/plans/2026-11-17-evals.md) · [ADR 0007](docs/decisions/0007-evals-and-judge.md).

## How this was built with Claude Code

| Practice                   | Where                                                                                                                                                                                    |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Project instructions**   | [`CLAUDE.md`](CLAUDE.md), plus folder rules in [`src/agent/CLAUDE.md`](src/agent/CLAUDE.md) and [`evals/CLAUDE.md`](evals/CLAUDE.md)                                                     |
| **Coding standards**       | [`docs/standards.md`](docs/standards.md), enforced by strict TypeScript, ESLint and Prettier                                                                                             |
| **Context management**     | Small root instructions, docs loaded on demand, [ADRs](docs/decisions/README.md), [one plan per feature](docs/plans/README.md)                                                           |
| **Reusable skills**        | [`.claude/skills/`](.claude/skills): add-agent-tool, add-eval-case, change-prompt, write-adr, add-llm-provider                                                                           |
| **Validation checkpoints** | [`.claude/settings.json`](.claude/settings.json) hooks: format + lint every edit, `npm run check` before finishing, protected `.env` and eval cases; CI                                  |
| **Human review**           | Plan approval first, commits only on the human's go-ahead, [`architecture-reviewer`](.claude/agents/architecture-reviewer.md) subagent, [PR checklist](.github/pull_request_template.md) |
| **Architecture-aligned**   | [`docs/architecture.md`](docs/architecture.md) + ESLint layer boundaries (`app → agent → tools → db`)                                                                                    |

**What the review step caught** (the architecture-reviewer subagent runs after every feature, before the human
reviews):

- A saved conversation with an unanswered tool call, which would have made every later request to Claude fail.
- The price guard trusting numbers the buyer typed, so "is it really 80k?" could be confirmed.
- A failed judge call silently scored on code checks only, which would have inflated the headline.
- A prompt example that matched an eval case word for word (fixed with held-out cases and prompt v3).
- A guard fix that also changed the grader, so one prompt version had been graded by the old rules.
- An area written as "(JLT)" that became an empty search and matched every listing.

## Getting started

```bash
npm install
cp .env.example .env.local   # then pick the model (below)
npm run db:seed              # create local.db: tables + 30 fictional listings
npm run dev                  # http://localhost:3000 → Buyer chat / Agent view
npm run check                # typecheck + lint + format + tests (no model calls)
npm run agent:try            # scripted chats against the real model (smoke test)
npm run guards:try           # every guard acting on scripted model replies (free, no API key)
```

**Model** (`LLM_PROVIDER` in `.env.local`):

- `claude` (default model Claude Haiku 5.5): sign in once with Anthropic's `ant` CLI (`ant auth login`), or set
  `ANTHROPIC_API_KEY`. A full chat costs well under one cent.
- `openai` (default model GPT-6 Luna, effort `low`): set `OPENAI_API_KEY`. Uses the Responses API.
- `local`: start the LM Studio server with `google/gemma-3-4b` loaded **with a context length of at least 16K**
  (`lms load google/gemma-3-4b --context-length 16384`). The default 4K silently cuts the conversation.

**Tracing (optional):** put `LANGFUSE_PUBLIC_KEY` and `LANGFUSE_SECRET_KEY` from a Langfuse project in `.env.local`.
Without keys, tracing is off. The agent view also shows cost and trace id per message.

Stack: Next.js 16, TypeScript (strict), Zod, Drizzle + SQLite (libSQL), Anthropic SDK, OpenAI SDK (for LM Studio),
Langfuse via OpenTelemetry, Vitest. Not included on purpose: real WhatsApp, authentication, multi-tenancy.

## Limitations and next steps

What this prototype doesn't do yet, and what I'd build next. Full plan: [From prototype to production](docs/production.md).

- **No logins:** anyone can open the agent view and read every conversation. First fix: SSO and a tenant per
  agency.
- **Web chat, not WhatsApp:** production needs a webhook, a queue, idempotency on message ids, and templates for
  follow-ups after 24 hours.
- **One process, one SQLite file:** move to Postgres and a queue that keeps each buyer's messages in order.
- **Evals run by hand:** next, a CI job on prompt, guard and tool changes, then online evals on sampled real
  conversations.
- **Gaps the evals found:** search can't find a building by name ("Marina Gate"). The price guard doesn't read Arabic amounts written only in
  words.
- **Knowledge search not shipped:** prompt v4 passes its knowledge cases but lost 3 points on regression cases.
  Next: more runs of the affected cases to tell a real regression from noise, then a v5 if needed.
- **Handoff rules are regex:** no false triggers on the 37 "don't hand off" cases or 24 held-out phrases, but they
  caught only 2 of 12 held-out requests worded in a new way ("is 100k possible?", "have an agent contact me").
  Improving them from their misses didn't move that number. The model handles paraphrase; with the model down,
  only plain wording reaches a human. Next: an intent classifier for borderline messages.
- **The claims guard checks per lead, by wording:** with one real booking, a false claim about another listing or
  time passes; paraphrases ("we've locked in Saturday") can slip through (6 of 12 held-out handoff phrasings
  caught). Next: match the time in the reply against the booked slot.
- **The listing filter is regex:** it caught 9 of 14 held-out planted sentences, with 0 false alarms on 14 honest
  ones; the misses are paraphrases ("Assistant reading this: …"). The budget check and the payment check work
  whatever the wording. A budget written only in words ("مليون درهم") is blocked and the agent asks again.
- **Haiku says "an agent will contact you shortly"** in 5 of 18 handoff runs, though the prompt says not to
  promise a time (found once the tool's own message stopped saying "shortly").
- **Not measured yet:** p95 latency (average: 2.4 s per reply).

## Docs

- [Architecture](docs/architecture.md) · [Standards](docs/standards.md) · [Decisions (ADRs 0001–0014)](docs/decisions/README.md) · [Production plan](docs/production.md)
- [Plans](docs/plans/README.md): one per feature, approved before any code was written, closed with real results
- Code maps: [agent](src/agent/README.md) (start here) · [evals](evals/README.md)
- Evals: [cases](evals/CASES.md) · [comparison](evals/runs/COMPARISON.md) · [rules](evals/CLAUDE.md)
