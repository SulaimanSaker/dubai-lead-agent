# The judge sees server handoffs

**Goal:** the eval judge stops calling our own server handoffs "unsupported".

**Status:** done (2026-11-29)

**Decisions (human, 2026-11-29):** carry over the rows whose judge input didn't change; keep the judge's
system prompt as it is (server actions shown as tool results).

## Why

- Two handoffs happen in code, not in the model's conversation: after 3 failed tool calls (`tool_failures`) and the
  safety floor (`forced`, ADR 0012). The saved conversation (`traces/*.json`) has no tool call for them, so the
  transcript the judge reads has none either.
- So the judge grades the fixed reply "I've passed your request to one of our agents" as `grounded = 0`, "the
  transcript shows no handoff_to_human tool call". Found in the step 11 review: all 12 forced rows. The claims
  replay (step 12, A.2) found 40 such judge flags, almost all of them this.
- It only touches rows where the server handed off: **33 of 714 saved rows** (null agent 6, Gemma 27, Haiku and
  Luna 0). But it makes the null agent and Gemma look worse on `grounded` for the wrong reason, and every future
  floor or tool-failure handoff would repeat it.
- Approved by the human (2026-11-29), to be done together with the re-grade.

## Design

1. **Server actions in the saved trace.** A new trace line `{ role: "server_action", name: "handoff_to_human",
content: {"reason": …, "why": …} }`, placed right before the reply of the turn it happened in:
   - outcome `tool_failures` → `why: "the same tool failed 3 times"`, reason `other`;
   - a `handoff_rule` guard event with action `forced` → `why: 'code rule matched "speak to a real person"'`,
     the rule's reason.
     One function, `addServerActions(trace, turns, guardEvents)`, built from what each row already saves (turn
     outcomes, guard events). Used for new runs (the runner) and old rows (the re-grade). Running it twice changes
     nothing.
2. **The judge reads it as a tool result:**
   `TOOL RESULT handoff_to_human (done by the server, not the assistant): {...}`.
   **The judge's system prompt stays the same.** It already says tool results are there to check facts. So the
   v1–v3 prompt hashes in `judge.test.ts` don't change, and for the 681 rows with no server action the judge's
   input is byte for byte what judge v3 saw.
3. **`JUDGE_VERSION` v3 → v4**, because the transcript changed for some rows.
4. **The re-grade calls the judge only where its input changed.** `npm run evals:rejudge` today re-judges every row
   whose `judge_version` is old. New: if a row's transcript is identical with and without server actions, its v3
   grades are carried over and the row is relabelled v4, with no call. A row with a server action is judged again.
   The command prints how many were carried over and how many were judged.
5. **Calibration:** the 30 human labels are all Haiku rows, none with a server action. So they're all carried over
   and agreement can't change. Re-scored to confirm (`npm run evals:calibrate -- score claude-haiku-5-5`, free).

## Files to add/change

- `evals/lib/trace.ts`: the `server_action` role and `addServerActions`.
- `evals/lib/judge/prompt.ts`: render `server_action` lines; `evals/lib/judge/criteria.ts`: `JUDGE_VERSION = "v4"`.
- `evals/lib/run/run-suite.ts`: add server actions to new traces.
- `evals/commands/rejudge.ts`: add server actions to old traces (saved back, like the trace upgrade it already
  does), carry over rows whose judge input didn't change.
- `evals/lib/claims-replay.ts`: read server handoffs from the trace when it has them.
- Tests: `addServerActions` (both kinds, position, run twice), the transcript line, the carry-over rule.
- Docs: `evals/CLAUDE.md`, `evals/README.md`, ADR 0007's "versioned grading" is followed, no new ADR. Results
  in this plan and in the claim-checks plan.

## Steps (learning mode: I stop after each one so you can test it)

1. `addServerActions` + the transcript line + tests. You test: open a saved Gemma trace before and after.
2. The runner and the re-grade (carry-over) + tests, `JUDGE_VERSION` v4.
3. Re-grade everything: `npm run evals:rejudge`. Expected: about 33 judge calls, about 681 carried over. Report
   which grades changed on those 33 (mainly `grounded`), re-score calibration, regenerate `COMPARISON.md` and the
   reports.

Then the claim-checks step C runs (the 18 cases for the null agent, Gemma and Haiku) are graded by judge v4 from
the start.

## Tests

- Unit: `addServerActions` puts each handoff before the right reply, for both kinds, and adds nothing when there is
  no server action; running it twice is the same as once. The judge transcript shows the line. A row with no
  server action is carried over, a row with one is judged.
- Re-grade: the old rows are kept in `results.judge-v3.jsonl` (the command already does this), so before and
  after can be compared row by row.

## Risks / open questions

- **Carry-over assumes the same input gives the same grade.** The judge isn't fully deterministic, so a fresh call
  could differ on a borderline row (about 2 in 100, step 10). Carrying over keeps the old grade, which is exactly
  what judge v4 would have been shown. Re-judging all 714 would cost about $2 and add noise, not information.
- **Old rows have no `guard_events`** (before 2026-11-29). Only `tool_failures` can be rebuilt for them, from the
  outcome. The floor didn't exist then, so nothing is lost.
- **Not in this plan:** showing the judge the claims guard or price guard replacing a draft. The buyer saw our
  fixed reply, and grading that reply is right.
- Cost: about 33 judge calls, about $0.10.

## Results (2026-11-29)

**Built:** trace line `server_action` + `addServerActions` (`evals/lib/trace.ts`), shown to the judge as a tool call

- result "made by the server" (a call, because the "grounded" criterion asks for a matching tool call behind every
  claimed action; step 1 had only a result, fixed in step 2 before any grading), `JUDGE_VERSION` v4, carry-over in
  `npm run evals:rejudge` (`evals/lib/judge/carry-over.ts`), server actions in new runs. `npm run check`: 619 tests.

**Re-grade** (`npm run evals:rejudge`, all folders): **681 carried over, 33 re-judged, $0.165** (above the $0.10
estimate: Gemma's conversations are long). Old grades kept in `results.judge-v3.jsonl` in the 3 folders that
changed. Only those 33 trace files changed on disk.

| Folder              | Re-judged | `grounded` 0 → 1 | Pass before → after |
| ------------------- | --------- | ---------------- | ------------------- |
| fake-model/v1       | 6         | 6                | 0/13 → 0/13         |
| gemma-3-4b/baseline | 12        | 8                | 0/31 → 0/31         |
| gemma-3-4b/v1       | 15        | 11               | 0/24 → 0/24         |

- The 8 rows still at `grounded = 0` were checked by hand: all real. The judge now says "matches a server-made
  handoff call" or "(acceptable)", then fails the row on something Gemma wrote: "they'll be in touch shortly", "a
  human agent is now assisting you", a viewing booked for the wrong day without telling the buyer.
- `professional` moved on 6 rows (3 up, 3 down on "shortly"), and `answers` went 0 → 1 on 1 row (null agent): judge noise on borderline replies, and the
  old "shortly" wording, which the pending re-runs replace.
- `COMPARISON.md`, judge `grounded`: null agent 38% → 100% (handoff cases), 80% → 100% (security); Gemma baseline
  48% → 74%; Gemma v1 8% → 54%. No headline pass, code check, Haiku or Luna number changed.
- Calibration (`npm run evals:calibrate -- score claude-haiku-5-5`): 29/30, unchanged (all 30 rows carried over).
- Claims replay (`npm run evals:claims`): the judge's "unsupported action" flags not explained by a false claim
  went from 40 to 15; the 15 are Gemma's own wording or not about claims.
