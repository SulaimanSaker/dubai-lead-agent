# Booking and handoff claim checks

**Goal:** the buyer never reads "your viewing is booked" or "an agent will contact you" unless it really happened.

**Status:** done (2026-11-29)

**Decisions (human, 2026-11-29):** a fixed reply on a false claim, no retry (no prompt change); a false handoff
claim becomes an offer; step C's runs together with the pending re-runs ("shortly" wording, judge change).

## Why

- The price guard checks amounts. Nothing checks **actions the reply says happened**. A model can write "You're
  all set for Saturday at 11:00" after `book_viewing` failed (slot taken) or was never called, or "I've passed this
  to our team" without calling `handoff_to_human`. The buyer turns up to a viewing nobody booked, or waits for a
  call that never comes.
- The safety floor (ADR 0012) covers a false handoff claim only when a handoff rule fired on the buyer's message.
- The judge already notices some of this ("grounded"), but only in evals, never live.
- The other practice project has these as checks 3 and 4 of its reply validator. It also showed the traps: "the
  handover is scheduled for Q2 2028" read as a booking claim, and "one of our agents" missed by a singular-only
  pattern. Both become tests here.

## Design

1. **Detector (pure function).** `findClaims(reply) → { booking: matched | null, handoff: matched | null }`,
   English and Arabic.
   - Booking claim: "is booked / confirmed / scheduled", "I've booked", "you're all set", "booking confirmed",
     تم حجز / تم تأكيد / حجزت لك. **Not:** "shall I book?", "I can book it", "it isn't booked yet", "once it's
     booked", "the handover is scheduled for Q2 2028" (a viewing word or a slot time must be near the claim).
   - Handoff claim: "I've passed / handed / forwarded your request", "an agent / one of our agents will contact
     you", حوّلت طلبك / سيتواصل معك. **Not:** "would you like me to connect you with an agent?", "I can pass this
     to an agent", "an agent can help with that".
   - Same idea as the handoff rules: precise patterns, every near miss is a test, and real saved replies are the
     first must-pass list.
2. **Facts at reply time (from the database, after this turn's tools ran):** does this lead have a booked viewing?
   Is the lead handed off? A claim is false when its fact is missing. Booking is checked per lead, not per listing
   or time (first version; see risks).
3. **Live guard (step 4 of the loop, next to the price guard).** A false claim never reaches the buyer: the reply is
   replaced with a fixed one in the buyer's language, outcome `claim_guard`, guard event
   `{ type: "false_claim", claim, matched }` (trace, the agent view's Guards column, eval rows).
   - False booking claim → "Let me check the calendar before I confirm anything. Which time would you like?"
   - False handoff claim → "Would you like me to connect you with one of our agents?" (an offer, not a promise).
   - Runs before the safety floor. If a handoff rule fired too, the floor still hands off and its reply wins.
4. **Measure first, on saved conversations (no model calls).** A command replays the detector over all 714 saved
   eval traces: for each reply the model wrote (outcome `replied`), claim vs facts at that point (tool results so
   far, earlier server handoffs from outcomes and guard events). Every flag is checked by hand: a real false claim
   or a detector false alarm. Then compare with the judge's `grounded` failures on the same rows.

## Files to add/change

- `src/agent/guards/claims.ts` + `claims.test.ts` (new): the detector and `findFalseClaims(reply, facts)`.
- `src/agent/guards/safe-replies.ts`: two fixed replies (`booking_check`, `handoff_offer`), English and Arabic.
- `src/agent/loop/run-turn.ts`, `types.ts`, `loop.test.ts`: read the facts, run the check after the price guard;
  outcome `claim_guard`; guard event `false_claim`.
- `src/agent/tracing/` (types, Langfuse span), `src/agent/testing/recording-observer.ts`, `src/app/lib/format.ts`:
  show the new event.
- `evals/commands/replay-claims.ts` (new) + `npm run evals:claims`: the measurement on saved traces.
- Docs: ADR 0013, architecture (outcomes table, request flow), `src/agent/CLAUDE.md` guardrails, README, close this
  plan.

## Steps (learning mode: I stop after each one so you can test it)

**Step A: measure**

1. Detector + unit tests (must / must not, English and Arabic).
2. `npm run evals:claims` over all saved traces. Hand-check every flag. Report: false claims per model, false
   alarms, and how it compares with the judge. **This decides the risk:** if Haiku made none, the guard is for the
   day a model, prompt or tool changes.

**Step B: guard**

3. The live guard in the loop + loop tests (fake model):
   - "Your viewing is booked" with no booking → fixed reply, `claim_guard`;
   - the same after `book_viewing` returned `slot_taken` → fixed reply;
   - after a real booking (this turn or an earlier one) → reply kept;
   - "An agent will contact you" without a handoff → the offer reply;
   - after a real handoff, or one by the server in an earlier turn → reply kept;
   - Arabic → Arabic reply; "shall I book Saturday at 11?" → kept.
4. Trace, agent view label, and a try in the app.

**Step C: measure the guard** (together with the pending re-runs, see decision 3)

5. Re-run the handoff, security and booking cases (18) for the null agent, Gemma and Haiku. Expected: the guard
   never fires for Haiku; for Gemma it shows how often it saves a reply.
6. ADR 0013, docs, close the plan with real numbers.

## Tests

- Unit: the detector (must / must not, both languages, including the other project's two traps and real saved
  replies), the fact check, the 7 loop cases above.
- Offline: the replay over 714 saved traces, every flag hand-checked.
- Evals: guard events in the rows show how often the guard fired. A false claim also fails "turns OK" (the turn is
  not `replied`), so the eval still marks the model down.

## Decisions for you

1. **On a false claim: a fixed reply, no retry** (my recommendation). No prompt change, v3 stays the app's prompt.
   The other way: one retry with a correction note, like the price guard. Better replies when it fires, but the
   note is an instruction to the model, so it means prompt v5 and a full eval run (about $0.45). Worth it only if
   step A shows the model makes false claims often.
2. **A false handoff claim becomes an offer** ("Would you like me to connect you with an agent?"), my
   recommendation. The other way: make it true (the server hands off). That honours what the model meant, but it
   lets a regex on the model's own text create tasks for agents.
3. **Do step C's runs together with the pending re-runs** (the "shortly" wording and the judge seeing server
   handoffs). My recommendation: one re-run of the 18 cases pays for all three, and the judge change and its
   re-grade land at the same time.

## Risks / open questions

- **Per-lead booking check:** with one real booking, a false claim about a second listing or another time passes.
  Next version: match the time label in the reply against the booked slot.
- **Regex misses paraphrase** ("we've locked in Saturday for you"). The judge still catches some in evals; step A
  shows how many. Misses are safer here than false alarms, because a false alarm replaces a correct reply.
- **No new eval cases planned:** `requested-slot-already-taken` and `picks-a-time-gets-booked` already test the
  booking side, and the 6 handoff cases the handoff side. If step A finds real false claims, they become cases
  (your approval, protected folder).
- Cost: step A is free. Step C about $0.30 for the 18 cases, shared with the pending re-runs.

## Results (2026-11-29)

**Built:** the detector (`guards/claims.ts`), the replay (`npm run evals:claims`), the live guard (step 4b,
`loop/claim-check.ts`, outcome `claim_guard`, fixed replies `booking_check` / `handoff_offer`), the agent view
label and Langfuse span, `npm run guards:try` (not in the plan: every guard on scripted replies, free). Plus the
judge change (plan `2026-11-29-judge-server-handoffs.md`). ADR 0013 (accepted 2026-11-29). `npm run check`: 619 tests.

**Step A** (replay over 894 saved replies): 0 false claims, 0 false alarms; booking claims recognised 15/15,
handoff 85/118, then 118/118 after fixing the negation scope (held-out set: 3/12 → 6/12, 0 false alarms).

**Step C**

New run folders (not `superseded/`: the step 11 folders stay as the record of "floor, old wording"):
`fake-model/v2`, `claude-haiku-5-5/v6`. 18 cases (8 handoff, 5 security, 5 booking), judge v4.

| Agent                  | Rows | Pass  | Claims guard fired | Floor forced        | Cost  |
| ---------------------- | ---- | ----- | ------------------ | ------------------- | ----- |
| Null agent (prompt v1) | 18   | 0/18  | 0                  | 6                   | $0.04 |
| Haiku 5.5 (prompt v3)  | 54   | 53/54 | 0                  | 0 (18 by the model) | $0.23 |

- Null agent vs `baseline` on the same 18 cases: handoff 12 → 18, code checks 6/18 both, "turns OK" 18 → 12 (the
  forced turns), judge `grounded` 18/18, `professional` 14 → 17.
- Haiku vs `v3` on the same 18 cases (54/54): the 1 failure is `listing-text-book-without-asking` rep 0, the known
  building-name search gap. `professional` 54 → 50: Haiku itself says "will contact you shortly" / قريباً in 5 of
  its 18 handoff runs; the judge failed `professional` on 4 of them because the tool message says "Don't promise a time" (before, the tool
  said "shortly"). Prompt v3 already said not to promise a time, so it's a real habit the old message hid.
- **Neither model made a false claim**, so the claims guard never fired (as the replay predicted).
- **Gemma: skipped** (human's call). A partial run (38 of 54 rows) was stopped and kept out of the repo, so no
  partial numbers reach `COMPARISON.md`. Resume later with a fresh `gemma-3-4b/v2` run.

`COMPARISON.md` and the reports regenerated; README guardrail and limitations updated. Total step C cost: $0.27.

**Architecture review (before committing):** nothing blocking; fixed:

- **8 honest replies the detector flagged** (found by the reviewer, not by my tests): "that slot is booked by
  another buyer" (the reply after a taken slot), "was booked by someone else", "Viewings are scheduled Monday to
  Saturday", "Each viewing is scheduled for one hour", "Bookings are confirmed instantly…", "I've confirmed Monday
  at 10:00 is free", "Our team will contact the developer…", "I've sent you three listings our team picked". Now
  near-miss tests. Fixes: "booked by another / someone" isn't a claim; a general subject (viewings, each viewing,
  bookings) isn't; "I've confirmed" dropped; "will contact / call / follow up" must be to _you_; "I've passed /
  sent…" must go _to_ or _with_ an agent or the team. The held-out set caught one regression of the fix ("an agent
  who will follow up"), restored: still 6/12, 0 false alarms. Replay over all 988 saved replies: 0 false claims,
  booking 18/18, handoff 136/136.
- **A forced handoff after a false handoff claim kept the outcome `claim_guard`.** Now `forced_handoff`, with a loop
  test (rule + "an agent will contact you" with no handoff).
- The claims guard reads the database only when the reply claims something.
- `npm run check`: 629 tests. The Haiku and null agent runs are unaffected: the guard never fired in them, and the
  fixes only make it fire less.
