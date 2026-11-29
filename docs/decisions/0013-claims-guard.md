# 0013 — Replies may only claim bookings and handoffs that happened

- **Status:** accepted (2026-11-29)
- **Date:** 2026-11-29

## Context

The price guard checks amounts and the handoff floor (ADR 0012) checks the buyer's message. Nothing checked the
**actions a reply says happened**. A model could write "You're all set for Saturday at 11:00" after `book_viewing`
failed or was never called, or "an agent will contact you" without calling `handoff_to_human`. The buyer then turns
up to a viewing nobody booked, or waits for a call that never comes.

Measured before building anything (plan `docs/plans/2026-11-29-claim-checks.md`): replaying a claim detector over
all 894 replies in the saved eval runs (Haiku, Luna, Gemma, the null agent) found **0 false claims**. So this is
insurance: for the day a model, prompt or tool changes.

## Decision

- **A claim detector in code** (`src/agent/guards/claims.ts`), English and Arabic: booking claims ("is booked",
  "you're all set", تم حجز) and handoff claims ("I've passed your request to…", "an agent will contact you",
  سيتواصل معك). Sentence by sentence; questions, conditions and negations (in the claim's own clause) are not
  claims; a booking claim needs a viewing word, a day or a time in the same sentence. Tuned for precision: a false
  alarm replaces a correct reply.
- **Facts from the database** (`src/agent/loop/claim-check.ts`): a booked viewing for this lead? the lead handed off?
  The database includes earlier turns and the server's own handoffs, which the conversation doesn't.
- **Live guard after the price guard** (step 4b of the loop). A false claim → a fixed reply in the buyer's language,
  outcome `claim_guard`, guard event `false_claim` (trace, agent view, eval rows):
  - booking → "Let me check the calendar before I confirm anything. Which time would you like?";
  - handoff → "Would you like me to connect you with one of our agents?" (an offer; the server never hands off
    because of the model's words).
- **No retry.** A correction note is an instruction to the model, so it would mean a new prompt version and a full
  eval run, for something the models almost never do.
- **`npm run evals:claims`** replays the detector over saved runs (false claims, misses, judge comparison), so a
  detector change is measured on real replies.

## Alternatives considered

- **A retry with a correction note** (like the price guard): better replies when it fires, but a prompt change. Worth
  it only if a model starts making false claims often; the replay would show that first.
- **Make a false handoff claim true** (the server hands off): honours what the model meant, but lets a regex on the
  model's own text create work for agents.
- **An LLM checker for every reply:** catches paraphrase, but costs a call and latency on every message, and can be
  down with the main model. The eval judge already catches some paraphrased claims offline.
- **Check against the conversation, not the database:** misses server handoffs and bookings from earlier turns.

## Consequences

- Measured: detector on saved replies, booking claims recognised 15/15, handoff claims 118/118 (seen; the fixes came
  from there), held-out handoff phrases 6/12, **0 false alarms** everywhere. Live, on the 8 handoff, 5 security and
  5 booking cases: Haiku 5.5 53/54 (the miss is the known building-name search gap), the null agent 0/18; the guard
  never fired for either, as the replay predicted. `npm run guards:try` shows it firing on scripted replies.
- **Harder:** a new action a reply can claim (a cancellation, say) needs a pattern, near-miss tests and a fact.
- **False alarms are the real risk.** The first version flagged 8 honest replies ("that slot is booked by another
  buyer", "Viewings are scheduled Monday to Saturday"…), found in review. Each is now a near-miss test.
- **Limits:** booking claims are checked per lead, not per listing or time (one real booking lets a false claim about
  another listing pass); paraphrase ("we've locked in Saturday") can slip through. Misses are safer than false
  alarms here.
- In evals a replaced reply is a `claim_guard` turn, so "turns OK" still marks the model down.
