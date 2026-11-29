# Readability refactor: smaller files, one job each

**Goal:** make the agent, tracing, LLM and evals code easy to read and explain, by splitting big files into small
ones with one job each. **No behaviour change.**
**Status:** done (2026-11-29)

## Rule

Files move and split; behaviour stays the same. Test files keep their contents; only import paths change. New
folders get an `index.ts`, so most imports (`@/agent/loop`, `@/agent/guards`) keep their path.

## Why

| File                                     | Lines     | Problem                                                                     |
| ---------------------------------------- | --------- | --------------------------------------------------------------------------- |
| `src/agent/loop.ts`                      | 397       | types, loop, tool running, auto-handoff, turn context and usage in one file |
| `evals/lib/runner.ts`                    | 333       | job pool, resume, error rows, row building, grade combining and stats mixed |
| `evals/lib/grade.ts`                     | 298       | ten checks in one file                                                      |
| `src/agent/llm/{claude,openai,local}.ts` | 200–255   | request, message mapping, response parsing and errors in one file each      |
| `src/agent/observer.ts` + `tracing/`     | 150 + 199 | tracing split across two places                                             |
| `src/agent/guards.ts`, `leads.ts`        | 160, 209  | 2–3 jobs per file                                                           |
| evals scripts                            | —         | `interface Row`, `RUNS`, `isDir` copied in five scripts                     |

## Target layout

```
src/agent/
  README.md              map: start at index.ts → chat/ → loop/run-turn.ts
  index.ts               public API for the app (unchanged)
  chat/                  handle-message.ts, one-at-a-time.ts, input.ts
  loop/                  run-turn.ts (the loop only), types.ts, run-tool.ts, auto-handoff.ts,
                         turn-context.ts, tool-defs.ts, usage.ts
  guards/                money.ts, price-guard.ts, safe-replies.ts
  tracing/               types.ts (what the agent knows), safe.ts, noop.ts,
                         langfuse/ (observer.ts, trace.ts, format.ts, setup.ts, config.ts)
  llm/                   types.ts, pricing.ts, structured.ts, config.ts, index.ts,
                         claude/ openai/ local/ → provider.ts, request.ts, response.ts each
  leads/                 score.ts (pure), views.ts (agent pages)
  store/                 db.ts, config.ts, conversation.ts, errors.ts
  prompts/, testing/     unchanged

evals/
  README.md              case → run → code checks → judge → row → report
  commands/              npm entry points (run, compare, rejudge, calibrate, regrade-prices, cases-to-markdown)
  lib/cases.ts           unchanged (the case schema)
  lib/run/               run-case.ts, run-suite.ts, unscorable.ts, build-row.ts, results-file.ts, pool.ts
  lib/grade/             index.ts (gradeCase, PASS_CHECKS), checks/ (one file per check)
  lib/judge/             criteria.ts, prompt.ts, judge.ts, combine.ts
  lib/results/           row.ts (one shared row type), files.ts, summarize.ts, metrics.ts
  lib/                   trace.ts, variants.ts, paths.ts
  cases/ runs/ calibration/ report/   unchanged
```

**Not touched:** prompt text, `src/tools/`, `src/db/`, the UI, `evals/cases/`, saved runs, the results row format,
the vendored report script.

## Steps

Stop after each step for review.

0. Branch `readability-refactor`, this plan, ADR 0010 (proposed).
1. Guards → `guards/`.
2. Tracing → `tracing/` only; Langfuse SDK allowed only in `tracing/langfuse/` (ESLint).
3. Loop → `loop/`; `run-turn.ts` reads as a numbered story.
4. Chat, leads, store.
5. LLM adapters → one folder per provider, same three files.
6. Evals: shared row type and paths, one file per check, judge folder, runner split, `commands/`, `package.json`.
7. Docs: READMEs, `docs/architecture.md`, `src/agent/CLAUDE.md`, skills that name paths, the knowledge-search
   draft plan. ADR 0010 accepted. `architecture-reviewer`. Old ADRs and closed plans stay as written (history).

## Tests

After every step:

- `npm run check` green; test files changed only in imports.
- `npm run evals:regrade-prices` → 0 changed rows.
- `npm run evals -- --provider null` stays near 0%.
- At the end: `npm run agent:try` and a click through the UI.

## Risks / open questions

- The system prompt and tool list must stay byte-identical (prompt cache, ADR 0006). Covered by the prompt and
  contract tests.
- A real-model eval run after the refactor: decide at the end.

## Result

Done as planned, on branch `readability-refactor`. Every big file is now a folder of small files; the
largest new file is `loop/run-turn.ts` (205 lines). Old → new paths: ADR 0010 (accepted).

**Changes beyond the plan:**

- A second import alias, `@evals/*` → `evals/*` (tsconfig + Vitest), because `evals/lib/` got subfolders and `../`
  imports stay banned. ESLint now blocks `src/` from importing `@evals/` (ADR 0010).
- `lib/cases/schema.ts` was not done: `evals/lib/cases.ts` stays as it is (small, one job).
- Two test lines changed that aren't imports, because the test files moved: `openai.test.ts` fixtures
  (`./fixtures` → `../fixtures`) and `run-suite.test.ts` (one more `".."` to the cases folder).
- `evals:regrade-prices` now lists run folders through the shared `variantFolders()`: sorted (baseline, v1, v2, …,
  v10) instead of directory order, and 0 rows instead of a crash when `evals/runs/` doesn't exist. Rows read and
  counts are unchanged.
- **One behaviour fix, in its own commit:** `METRICS` lacked `prompt_leak` and `must_not_say`, so the
  `npm run evals` summary and the HTML reports didn't show them (they count toward `pass` since 2026-11-29). Added
  to `METRICS` and the four `_state.json` files, with a test that fails if a grade is missing from `METRICS`
  again (checked: it fails on the old list). The four `report.html` files were rebuilt; they were stale too
  (built for 31–33 cases, now 38; Gemma ran 31).

**Checks (real numbers):**

- `npm run check` after every step: 32 test files, 350 tests (352 with the `METRICS` test). `npm run build` green.
- `npm run evals:regrade-prices`: 504 saved rows, 0 would change.
- Null agent through the old runner (last commit, in a worktree) and the new one, 38 cases, no judge: identical
  rows (apart from timing) in the same field order, byte-identical traces, code-only pass 28.9% both.
- `npm run evals -- --provider null --prompt v1`: same output before and after the move to `evals/commands/`;
  headline pass 0%.
- `evals:compare` and `evals:cases` rewrote `COMPARISON.md` and `CASES.md` byte-identically; `evals:rejudge` skipped
  all rows (all on judge v3, $0); `evals:calibrate -- score` gave the same output (29/30).
- The built app: `/`, `/chat`, `/leads`, one lead's page → 200; `POST /api/chat` with an empty message → 400.
  `npm run agent:try` was not run (it calls a real model).
- `architecture-reviewer`: no behaviour change found (every moved file compared block by block with its old
  version), no boundary breach, no weakened check. Its two doc findings are fixed (this ADR's path table; "usually
  imports the folder").
- Not run: a real-model eval after the refactor (left for later; the checks above cover the code paths without
  model calls).
