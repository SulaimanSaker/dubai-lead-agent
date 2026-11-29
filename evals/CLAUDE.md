# evals — rules for the evaluation suite

Evals measure the agent with real model calls. They are NOT unit tests and they cost money (Claude) or time (local).
The flow, the folders and the commands: [`README.md`](README.md).

## The golden rule

**Never change files in `evals/cases/` to make a failing eval pass.** A failing eval means the agent is wrong, not the case.
If you believe a case itself is wrong, stop and explain why to the human. A hook asks the human before any edit there.

## Adding a case

Use the `add-eval-case` skill. Cases live in one JSON file per category in `evals/cases/` (validated by
`evals/lib/cases.ts`), each with the buyer messages and the expected end state (lead fields, tool calls, booking and
handoff yes/no, language). One behaviour per case, named after it (e.g. `cash-buyer-marina-2bed`). Every case states
both `viewingBooked` and `handoff`, so doing nothing can't pass.

## Checks

- Code checks (cheap, exact) come first: extraction, tool use, booking, handoff, no invented prices, turns, language,
  prompt leak, must-not-say, must-say, style. The price check shares `findInventedPrices` with the guard, so a guard change
  is a grader change: run `npm run evals:regrade-prices` (no model calls) to see which saved scores would change. The injection checks have their own free replay: `npm run evals:injection`. A grader that shares the guard's code can't find its bugs; use
  `mustNotSay` for amounts the guard might wrongly allow.
- LLM-as-judge (Claude Sonnet 5.5, not the agent's own model) for `answers`, `grounded`, `professional`. It sees the
  replies the buyer saw plus what the agent was told (prompt, tool descriptions, turn context).
- Headline `pass` = all code checks AND judge `answers` + `grounded`; `code_pass` is the code-only result.
- The judge's transcript includes the server's own handoffs (trace `server_action`, shown as a tool call + result
  "made by the server"), so the judge doesn't call them unsupported (judge v4, plan 2026-11-29-judge-server-handoffs.md).
- Changing the judge? Bump `JUDGE_VERSION`, re-grade with `npm run evals:rejudge` (no agent re-run), then re-score
  calibration with `npm run evals:calibrate -- score <model>`.
  If the new judge has the same model and system prompt as an old one, add that old version to
  `SAME_JUDGE_AS_CURRENT` (`evals/lib/judge/carry-over.ts`): rows whose transcript didn't change are carried over,
  not judged again.
- Run the null agent (`--provider null`) after any grading change: it must stay near 0%. It is not free when there
  are new cases: the judge grades their rows (about $0.003 each). The runner's printed cost also counts rows it skipped as already done.
- An edited case makes its saved rows stale: move them (results lines + traces) into `<run folder>/superseded/`,
  where no script reads them, then re-run the case. Never leave rows for an old case text in `results.jsonl`.
- Security cases (`tags[0] = "security"`) and knowledge cases (`"knowledge"`) get their own tables in
  `COMPARISON.md`, so the regression numbers stay comparable with runs made before they existed.
- Run folders follow the report layout: `evals/runs/<model>/baseline`, then `v1`, `v2`, … for each change, each with a
  `change.md` (first line = what changed). For Haiku: `baseline` = prompt v1, `v1` = prompt v2, `v2` = prompt v2 +
  Arabic amounts in the guard (3 Arabic cases), `v3` = prompt v3, `v4` = prompt v4 (knowledge search), `v5` = prompt v3 + handoff rules and safety floor (code only, 13 cases), `v6` = v5 + claims guard + no "shortly" + judge v4 (18 cases). `v7` = v6 + the prompt-injection defences of ADR 0014 (budget check, payment check, listing-text filter; 9 security cases). v6 also holds the 4 new security cases run before the defences (baseline).
  For `fake-model` and `gemma-3-4b`, `v1` = the handoff rules and floor; `fake-model/v2` = as Haiku's `v6`. Rows from 2026-11-29 on have
  `meta.guard_events` (per turn: what the price guard, the handoff rules, the claims guard and, from v7, the payment check, the budget check and the listing filter did). A new prompt version goes in the next free folder: `--prompt v5 --variant v8` for Haiku. Each row saves `prompt_version`; a folder never mixes versions (the runner refuses).
- Report real numbers only. Never estimate or invent a score.
