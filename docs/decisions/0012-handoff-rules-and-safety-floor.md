# 0012 — Handoff rules in code, and a safety floor after the loop

- **Status:** accepted (2026-11-29)
- **Date:** 2026-11-29

## Context

A handoff to a human was decided only by the model: a prompt rule and the `handoff_to_human` tool. The one code
path was the automatic handoff after 3 misuses of one tool.

With Claude Haiku 5.5 on prompt v3 this works: the handoff check passes on every regression and security run. But
some requests must reach a person even when that isn't true:

- **The model is down or the turn fails** (timeout, provider error, price-guard fallback). "I want to speak to a
  real person" got "Sorry, something went wrong… send your message again", and no agent was told.
- **A weaker or new model.** Gemma 3 4B passed the handoff check on 61% of its cases, GPT-6 Luna on 98%.
- **The model says "an agent will contact you" without calling the tool.**

Plan: `docs/plans/2026-11-29-handoff-rules.md`. The idea came from a second version of this project.

## Decision

- **Word rules in code** (`src/agent/guards/handoff-rules.ts`) check the buyer's latest message before the loop, for
  three reasons: `asked_for_human`, `negotiation`, `complaint` (English and Arabic). They are tuned for precision,
  not recall: a miss falls back to the model, a false trigger wastes an agent's time. Every near miss is a test.
- **No mortgage, legal or visa rule.** "With a mortgage" is a lead detail (an eval case must not hand off on it);
  the prompt already says "give no advice and offer a human".
- **A safety floor after the loop** (`src/agent/loop/handoff-floor.ts`): if a rule fired, the lead wasn't handed
  off before this message, and it still isn't when the turn ends (any outcome), the server runs `handoff_to_human`
  itself, with a summary built from saved facts and labelled `[Automatic handoff…]`.
  - The buyer gets a fixed reply in their language; the model's unsent draft is dropped (ADR 0006: nothing already
    sent is edited).
  - The outcome becomes `forced_handoff` only when the model had replied. A failed turn keeps its outcome
    (`provider_error`…), so monitoring still sees the root cause.
  - The floor never throws. If its handoff fails, it logs, records `failed`, and the turn ends as it would have.
- **Every fired rule on a lead not already handed off is a guard event** (`handed_off` / `forced` / `failed`): in the Langfuse trace, in each turn's
  saved facts (the agent view's Guards column) and in each eval row (`meta.guard_events`).
- **No note to the model** ("a code rule fired: hand off now"). That is a prompt change (a new version and an eval
  run), and Haiku already hands off by itself.

## Alternatives considered

- **Keep it model-only.** Fine for Haiku today, but a provider outage or a model swap would silently drop the
  requests that matter most.
- **Rules plus a note to the model (prompt v5).** Better model summaries when a rule fires, but it changes the prompt
  for no measured gain on Haiku. Revisit if a cheaper model misses handoffs that the floor then has to catch.
- **An intent classifier (a small model or an LLM call per message)** instead of regex. Higher recall on paraphrase,
  but a model call (cost, latency) on every message, and it can be down at the same time as the main model. A
  candidate for borderline messages later; the phrase sets below become its tests.
- **Hand off on "mortgage" too** (as the other version did). Breaks the passing case
  `mortgage-villa-purchase-dubai-hills`.

## Consequences

- Measured (2026-11-29):
  - Rules alone: 6/6 must-hand-off golden cases fire, 0/37 others. On new phrases: set 1 (written after the first
    rules) 3/12 caught, then improved with its misses to 12/12; held-out set 2 (written before that change) 2/12
    before and after. **0 false triggers on every set.** Regex recall has a ceiling; the floor catches plain wording.
  - Do-nothing agent, 13 handoff + security cases: handoff check 7/13 → **13/13**; pass stays 0%, code checks stay
    23% (a forced turn fails "turns OK" and "tool use"), so the floor doesn't make a broken agent look good.
  - The judge can't see the server's handoff (it isn't in the transcript), so it scores `grounded = 0` on every
    forced row. Only forced rows are affected; a judge input change would fix it.
  - Haiku 5.5, prompt v3, the same 13 cases × 3: 39/39 before and after. The rules fired 18 times; Haiku handed off
    itself all 18 times, the floor forced 0.
  - Gemma 3 4B (local, prompt v1), the 8 handoff cases × 3: handoff check 21/24. Of the 15 must-hand-off runs,
    the floor forced 6 ("real person" and "lower price", every run), the tool-failure handoff did 6, Gemma itself 3. Without the floor those 6 would have failed. Its 3 misses were false handoffs after tool failures, which
    the floor can't undo.
- A buyer who asks plainly for a person, a discount or with a complaint reaches a human even with the model down.
- **Harder:** two places decide handoffs, so a new handoff reason needs a rule and its "must not" tests, and the
  golden-case test (`evals/lib/handoff-rules-on-cases.test.ts`) must stay at 0 false triggers.
- In evals the floor makes the handoff check pass, but a `forced_handoff` turn fails "turns OK": the eval still marks
  the model down for ignoring the rule.
- The floor's summary is weaker than the model's (saved fields + the last message); it says so in its label.
