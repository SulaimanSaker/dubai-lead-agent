# Readability refactor: smaller files, one job each

**Goal:** make the agent, tracing, LLM and evals code easy to read and explain, by splitting big files into small
ones with one job each. **No behaviour change.**
**Status:** approved (2026-11-29)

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
                         turn-context.ts, tool-defs.ts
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
  lib/cases/             schema.ts
  lib/run/               run-case.ts, run-suite.ts, results-file.ts, build-row.ts
  lib/grade/             index.ts (gradeCase, PASS_CHECKS), checks/ (one file per check)
  lib/judge/             criteria.ts, prompt.ts, judge.ts, combine.ts
  lib/results/           row.ts (one shared row type), summarize.ts, metrics.ts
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
