# Evals

Evals measure the agent with real model calls: 38 golden conversations, graded by code checks and an LLM judge.
They are not unit tests (`npm run test`), and they cost money (Claude, OpenAI) or time (local model).
Rules for changing anything here: [`CLAUDE.md`](CLAUDE.md). Design: [ADR 0007](../docs/decisions/0007-evals-and-judge.md).

## The flow, for one case

```
cases/*.json ──► run the case ──► code checks ──► judge ──► pass? ──► results.jsonl + traces/
 (golden)        lib/run/         lib/grade/      lib/judge/  code AND    runs/<model>/<variant>/
                 real chat entry  10 checks,      Sonnet 5.5  judge
                 point, fresh DB  one file each   3 yes/no
```

1. **Run** (`lib/run/run-case.ts`): the buyer messages go through `handleBuyerMessage`, the same entry point as the
   app, in a fresh in-memory database with the seed listings and a fixed "now".
2. **Skip what isn't the model's fault** (`lib/run/unscorable.ts`): a timeout, a server error, or a reply from
   another model or prompt than requested goes to `errors.jsonl`, not into the score.
3. **Code checks** (`lib/grade/checks/`): extraction, tool use, booking, handoff, no invented prices, turns,
   language, prompt leak, must-not-say, style. Exact, free, repeatable; each failure comes with a reason.
4. **Judge** (`lib/judge/`): Claude Sonnet 5.5 (not the agent's model) answers 3 yes/no questions: does every
   reply answer the buyer, is every fact grounded in a tool result, is it professional.
5. **Pass** (`lib/judge/combine.ts`): every correctness check AND the judge's `answers` + `grounded`.
   `code_pass` keeps the code-only result.
6. **Save** (`lib/run/build-row.ts`, `lib/run/results-file.ts`): one row per (case, rep) in `results.jsonl`, the
   conversation in `traces/`. Re-running skips what's already saved.

## Folders

| Folder         | What                                                                                   |
| -------------- | -------------------------------------------------------------------------------------- |
| `cases/`       | the golden cases, one JSON file per category (protected: never edit to make one pass)  |
| `commands/`    | the npm entry points below                                                             |
| `lib/run/`     | run the suite: one case, the 6 steps per (case, rep), the run folder on disk           |
| `lib/grade/`   | code checks, one file per check                                                        |
| `lib/judge/`   | the LLM judge and how it combines with the code checks                                 |
| `lib/results/` | the saved row type, reading runs, summaries, the metric list                           |
| `runs/`        | saved runs: `runs/<model>/baseline`, then `v1`, `v2`, … (one change each, `change.md`) |
| `calibration/` | human labels, to measure how often the judge agrees with a person                      |
| `report/`      | the HTML report builder (vendored)                                                     |

## Commands

| Command                                           | What                                                                                                                                            |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run evals -- --provider claude [--reps 3]`   | run the suite (`openai`, `local`; `null` = a do-nothing agent, ~0%)                                                                             |
| `npm run evals:compare`                           | one table of every model and variant → `runs/COMPARISON.md`                                                                                     |
| `npm run evals:report -- evals/runs/<model>`      | HTML report for one model                                                                                                                       |
| `npm run evals:rejudge`                           | re-grade saved runs with a new judge version (no agent re-run; rows the new judge would see exactly as before are carried over)                 |
| `npm run evals:claims`                            | replay the claim detector over saved runs: false claims, misses, judge comparison (no model calls)                                              |
| `npm run evals:injection`                         | replay the budget check and the payment check over saved runs, and show what the listing filter does to each planted case text (no model calls) |
| `npm run evals:calibrate -- write\|score <model>` | human labels vs the judge                                                                                                                       |
| `npm run evals:regrade-prices`                    | re-check saved price scores after a guard change (no model calls)                                                                               |
| `npm run evals:cases`                             | all cases on one readable page → `CASES.md`                                                                                                     |
