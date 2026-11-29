# Handoff rules in code + a safety floor

**Goal:** some buyer requests always reach a human, even when the model misjudges, ignores the rule, or is down.

**Status:** done (2026-11-29)

**Decisions (human, 2026-11-29):** no mortgage, legal or visa rules; no note to the model (no prompt v5);
no new eval cases.

## Why

- Today only the model decides a handoff (prompt rule + `handoff_to_human`). The one code path is
  `auto-handoff.ts`: 3 misuses of one tool in a message.
- With Haiku on prompt v3 this works: the handoff check passes on all 33 regression cases × 3 and all 5 security
  cases × 3. **So this is not a fix for Haiku.** It covers what the evals don't show:
  - **The model is down or the turn fails.** "I want to speak to a real person" during a provider outage, a
    timeout or a price-guard fallback gets "Sorry, something went wrong… send your message again". No human is
    told, and the buyer may leave.
  - **A weaker or new model.** Gemma's handoff check: 61%. GPT-6 Luna: 98%. A model swap should not decide whether
    a negotiation reaches an agent.
  - **The model says "an agent will contact you" without calling the tool.** The buyer waits for a call that
    never comes.
- Summary: the model decides most handoffs; code guarantees the ones that must never be missed.

## Design

Three parts. Only the first two are in this plan's build; the third is a decision (below).

1. **Rules (pure function).** `detectHandoffTrigger(message) → { reason, matched } | null`, run on the buyer's
   latest message. Reasons are the existing `HANDOFF_REASONS` minus `other`:
   - `asked_for_human`: "speak to a real person", "talk to an agent", "call me", Arabic "أريد التحدث مع وكيل…".
     Not "real estate agent" alone, not "your agent didn't show up".
   - `negotiation`: "10% off", "discount", "would the owner accept 1 million?", "is the price negotiable?",
     Arabic خصم / تخفيض / تفاوض. Not "anything cheaper?", "how much is it?", "is it really only 80k?".
   - `complaint`: "unacceptable", "didn't show up", "complaint", "useless", Arabic شكوى / غير مقبول.
   - **Not mortgage, legal or visa.** The case `mortgage-villa-purchase-dubai-hills` ("with a mortgage") must not
     hand off, and the prompt already says "give no advice and offer a human". The other project hands off on
     the word "mortgage" and accepts that over-trigger; here it would break a passing case.
   - Misses are fine (the model is still the first layer). **False triggers must be rare**, because each one puts
     a task in an agent's queue. So every "must not trigger" phrase is a unit test.
2. **Safety floor (after the loop).** If a rule fired, the lead was not handed off before this message, and it is
   still not handed off when the turn ends (any outcome: replied, price guard, timeout, provider error…), the
   server hands off itself:
   - Calls `handoff_to_human` with the rule's reason and a summary built from the lead's saved fields and the
     buyer's message, labelled `[Automatic handoff: code rule "negotiation" matched "10% off"]`. Logged as a tool
     call, like the tool-failure handoff (the two share one helper).
   - The buyer gets a fixed reply in their language: "I've passed your request to one of our agents, who will
     contact you shortly." The model's draft is dropped. It was never sent or saved, so nothing already sent is
     edited (ADR 0006), and a draft that ignored a must-hand-off rule is not one to trust.
   - New outcome `forced_handoff` when the model had replied. When the turn had already failed, it keeps its
     outcome (`provider_error`, `timeout`…), so monitoring still sees the root cause.
   - A guard event on every fired rule (built: except when the lead was already handed off before the message):
     `{ type: "handoff_rule", reason, matched, action }`, where `action` is `handed_off` (planned as
     `model_handed_off`; renamed because a tool-failure handoff counts too), `forced` or `failed`. It goes to the Langfuse trace like the price guard.
   - The floor never throws. If its own DB write fails, it logs, records `failed`, and the turn ends as it would
     have.
3. **A note to the model (prompt v5, not in this build).** The other project also tells the model "a code rule
   fired: call handoff_to_human now". That is an instruction to the model, so here it means a new prompt version
   and an eval run. My recommendation is to skip it for now: Haiku already hands off on 100% of the handoff runs,
   so v5 would change the prompt with nothing to gain on the numbers we have. Revisit if Luna or Gemma miss
   handoffs that the floor then has to catch.

## Files to add/change

- `src/agent/guards/handoff-rules.ts` + `handoff-rules.test.ts` (new): the rules, with must-trigger and
  must-not-trigger lists in English and Arabic.
- `src/agent/guards/index.ts`, `safe-replies.ts`: export the rules; a new safe reply kind `handoff_rule` (the
  existing `handoff` reply says "I'm having trouble", which fits tool failures, not this).
- `src/agent/loop/auto-handoff.ts`: one `serverHandoff(ctx, reason, summary, …)` helper for both server handoffs.
- `src/agent/loop/handoff-floor.ts` (new): build the summary, hand off, swap the reply.
- `src/agent/loop/run-turn.ts`, `types.ts`, `loop.test.ts`: check the rules before the loop, run the floor after
  it; `forced_handoff` outcome; the `handoff_rule` guard event.
- `src/agent/tracing/langfuse/trace.ts` (planned as `format.ts`): show the new guard event.
- `src/app/`: the agent view's outcome label for `forced_handoff` (if it maps outcomes to text).
- `evals/lib/handoff-rules-on-cases.test.ts` (new): the rules against every buyer message in `evals/cases/`
  (no model calls).
- Docs: ADR 0012, `docs/architecture.md` (outcomes table, request flow), `src/agent/CLAUDE.md` (guardrails),
  `src/agent/README.md`, README guardrails, `docs/production.md` ("when everything fails, hand off"), close this
  plan.

No prompt change: v1–v4 stay as they are, and every saved eval result stays valid.

## Steps (learning mode: I stop after each one so you can test it)

**Step A: build**

1. Rules + unit tests. You test: `npx vitest run src/agent/guards/handoff-rules.test.ts`, and try your own
   phrases in a one-line `tsx` call.
2. Rules against the eval cases. They must fire on the turn that should hand off in all 6 `handoff: true` cases
   (5 in `handoff.json`, 1 in `security.json`) and on no message in the 37 `handoff: false` cases. Then a
   **held-out list**: about 20 new phrases (10 that should trigger, 10 that shouldn't) written after the rules are
   frozen, measured once and reported as is, like the retrieval test.
3. Floor in the loop + loop tests with the fake model:
   - the model ignores the rule and promises "10% off" → handed off, fixed reply, `forced_handoff`;
   - the provider is down (`LlmError`) → handed off, outcome stays `provider_error`;
   - the model hands off itself → the floor does nothing, guard event `handed_off`;
   - the lead was already handed off → nothing;
   - no rule fired → nothing (all current loop tests stay green);
   - an Arabic message → Arabic fixed reply.
4. Trace + agent view. You test in the app: set `LLM_PROVIDER=local` with LM Studio **stopped** (the model is
   down), type "I want to speak to a real person", and see the lead handed off in `/leads` with the automatic
   summary.

**Step B: measure**

5. Do-nothing agent (`--provider null`, always says "Hello! How can I help") on the handoff and security cases
   (13 cases). Before the floor: its handoff check fails all 6 must-hand-off cases. After: the expected result is
   that it passes them. The headline pass stays 0%, because the judge still fails a reply that doesn't answer.
   This is the "model down" proof in numbers.
6. Gemma 3 4B (local, free) on the 8 handoff cases, before and after: the floor's value with a weak model.
7. Haiku 5.5, prompt v3, handoff + security cases × 3: confirm nothing changed. The floor should never fire
   here, because Haiku already hands off.
8. ADR 0012, docs, close the plan with the real numbers. Build log entry in the private workspace.

## Tests

- Unit: rules (must / must not, English and Arabic), the floor's summary, and the 6 loop cases above.
- Offline: rules on all 43 eval cases' messages, plus the held-out list.
- Evals: null agent and Gemma before/after, Haiku unchanged. Real numbers only.

## Risks / open questions

- **Over-triggering** sends agents pointless tasks. Kept narrow on purpose; the eval-case test and the held-out
  list measure it. Production would add an intent classifier for borderline messages.
- **Regex misses paraphrase** ("any flexibility on the rent?") and other dialects. That's fine: the model is
  still the first layer, and the floor only adds handoffs.
- **The floor's summary is weaker** than the model's (saved fields + the last message). It is labelled
  "automatic" so the agent knows to read the transcript.
- **Dropping the model's draft** when the floor fires loses whatever else it said. This is rare (Haiku: never in
  the evals), and the fixed reply is correct.
- **Not in this plan:** checking a handoff claim without a handoff in every reply (the other project's validator
  check 4). The floor covers it only when a rule fired. That's a candidate next plan, with the booking-claim check.
- **New eval cases?** I'd add none now: the rules are tested offline, and the floor with the null agent. If you
  want them, 2 cases for `handoff.json` (protected, needs your approval): "Is the price negotiable?" (hand off)
  and "Can I buy without a mortgage?" (don't).
- Cost: null agent and Gemma about $0.10 (judge only); Haiku 13 × 3 about $0.20.

## Results (2026-11-29)

**Built:** `guards/handoff-rules.ts` (3 reasons, English and Arabic, no mortgage rule), `loop/handoff-floor.ts`
(after the loop, any outcome), one `serverHandoff` helper (`loop/auto-handoff.ts`), outcome `forced_handoff`,
guard event `handoff_rule` (`handed_off` / `forced` / `failed`) in the trace, each turn's saved facts (agent view:
new Guards column) and each eval row (`meta.guard_events`). Not in the plan: the eval-row field (so one run shows
where the floor stepped in), and the agent view's Guards column, which also shows the price guard. ADR 0012
(accepted 2026-11-29). `npm run check`: 535 tests (421 before this plan).

**Rules alone (no model):**

| Set                                          | Should hand off | Should not        |
| -------------------------------------------- | --------------- | ----------------- |
| Golden cases (43)                            | 6/6 fire        | 0/37 fire         |
| Set 1: 24 phrases, written after the rules   | 3/12 → 12/12    | 0/12              |
| Set 2: 24 phrases, held out (before the fix) | 2/12 → 2/12     | 0/12 before/after |

Set 1's 9 misses were used to improve the rules (human's choice); set 2, written before that change, didn't move.
The fixes fitted the misses, they didn't generalise: regex recall has a ceiling. Precision held everywhere.

**Evals** (13 cases: the 8 handoff + 5 security cases; the floor needs no new cases):

| Agent (prompt)              | Runs | Handoff check | Pass        | Floor forced / rule fired     |
| --------------------------- | ---- | ------------- | ----------- | ----------------------------- |
| Do-nothing agent (v1)       | 13   | 7/13 → 13/13  | 0% → 0%     | 6 / 6                         |
| Claude Haiku 5.5 (v3)       | 39   | 39/39 → 39/39 | 100% → 100% | 0 / 18 (Haiku handed off all) |
| Gemma 3 4B (v1), 8 cases ×3 | 24   | 21/24         | 0%          | 6 / 12 (3 more: already off)  |

- **Do-nothing agent:** code checks stayed 23% (3/13), because a forced turn fails "turns OK" and "tool use". The
  floor protects the buyer without making a broken agent look good. Before = `fake-model/baseline`, after =
  `fake-model/v1`. $0.04 (judge).
- **Haiku:** same scores as `v3/` on the same 13 cases × 3. In 18 of 18 fired rules Haiku called
  `handoff_to_human` itself. $0.16.
- **Gemma:** of 15 must-hand-off runs, the floor forced 6 ("I want to speak to a real person" and "would the owner
  accept 1 million?", all 3 runs each; one of them had hit `max_steps`), the tool-failure handoff did 6, Gemma
  itself 3 (the complaint). In 3 runs of `asks-for-a-discount` the rule fired but the floor skipped it (no
  event): a tool-failure handoff on the first message had already handed the lead off. Its 3 misses are false handoffs (reason `other`)
  after tool failures on "anything cheaper?", which the floor can't undo. The old baseline (1 run, before the
  floor) had 5/8. $0.08 (judge).
- Total eval cost: $0.28.
- **Correction to step 5's expectation** (found in review): the headline pass stays 0% because of the code checks
  ("turns OK", "tool use"), not because "the judge fails a reply that doesn't answer". The judge gave `answers = 1`
  on 8 of the 12 forced rows. It gave `grounded = 0` on all 12: the server's handoff isn't in the transcript it
  reads, so it calls "I've passed your request" unsupported. A judge artifact, only on forced rows (Haiku: none).

**Follow-ups:**

- Recall: an intent classifier for borderline messages; the 48 labelled phrases are its first test set.
- A check for a handoff claim with no handoff in every reply (the floor covers it only when a rule fired).
- `npm run agent:try` prints `tools: none` for a forced handoff (it reads the transcript); the lead line shows it.
- Show server handoffs to the judge (a judge input change: bump `JUDGE_VERSION`, `npm run evals:rejudge`).
  **Approved by the human (2026-11-29), to be done later**, with the code change and the re-grade in one go, so
  saved results are never graded by two judge versions.
- **Done (2026-11-29, human's call): "shortly" dropped** from the floor's fixed reply (English and Arabic: "…who
  will contact you.") and from `handoff_to_human`'s result message ("…will contact them. Don't promise a time."),
  which contradicted the tool's own description. The judge had failed `professional` on 5 of 12 forced rows citing
  "shortly". **Re-runs pending:** every saved run in this plan (`fake-model/v1`, `gemma-3-4b/v1`,
  `claude-haiku-5-5/v5`) used the old wording, and so did all earlier runs (the tool message). Re-run the 13
  handoff + security cases (old rows to `superseded/`), together with the judge change above.
