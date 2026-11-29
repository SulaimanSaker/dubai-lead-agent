# 0010 — Code layout: small files, one job each, grouped by stage

- **Status:** accepted
- **Date:** 2026-11-29

## Context

The code grew feature by feature. Some files now hold several jobs: `src/agent/loop.ts` (397 lines) has the turn
types, the loop, tool running, the automatic handoff and the turn context; `evals/lib/runner.ts` (333) mixes the
job pool, resume, row building and grade combining; `evals/lib/grade.ts` has ten checks; each provider adapter mixes
request building, message mapping and response parsing. The tracing interface lives in `src/agent/observer.ts`,
apart from its Langfuse implementation in `src/agent/tracing/`. Five eval scripts each declare their own copy of the
results row type.

Big mixed files are slow to review and hard to explain.

## Decision

- **One job per file**, grouped in folders by stage: `chat/`, `loop/`, `guards/`, `tracing/`, `llm/<provider>/`,
  `leads/`, `store/`; in evals: `commands/`, `lib/run/`, `lib/grade/checks/`, `lib/judge/`, `lib/results/`.
- Every folder has an `index.ts` (except `src/agent/testing/`); other code usually imports the folder, not its
  files. Exceptions: small single-purpose modules imported directly (`@/agent/llm/pricing`, `…/llm/types`,
  `…/llm/config`, `…/llm/structured`), and imports that would otherwise make a cycle (the grade checks import
  `CaseRun` from `@evals/lib/run/run-case`; `results/metrics.ts` imports `@evals/lib/judge/criteria`).
- Every provider adapter has the same three files: `provider.ts`, `request.ts`, `response.ts`.
- All tracing code lives in `src/agent/tracing/`. The agent only knows `tracing/types.ts`; the Langfuse SDK is
  allowed only in `tracing/langfuse/` (ESLint).
- One shared type for a saved eval row (`evals/lib/results/row.ts`), and one place for the eval data paths
  (`evals/lib/paths.ts`).
- A second import alias, `@evals/*` → `evals/*` (tsconfig + Vitest), because `evals/lib/` now has subfolders and
  `../` imports stay banned. ESLint blocks `src/` from importing `@evals/`: evals test the app, never the reverse.
- The layer rules (`app → agent → tools → db`) do not change.

## Alternatives considered

- **Keep the files, reorder sections inside them.** Less churn, but a 400-line file is still a 400-line file.
- **Split by type (all types in one file, all helpers in another).** Puts each feature in many places; harder to
  follow one flow.

## Consequences

- Reading order is clear: `src/agent/index.ts` → `chat/` → `loop/run-turn.ts`; evals: `evals/README.md`.
- More files and folders; the `index.ts` files keep imports short.
- Paths in older ADRs and closed plans now point to old files. They stay as written (history); the table below
  maps old paths to new ones.
- Behaviour, saved eval data and the results row format do not change.

## Old path → new path

| Old                                                                                                     | New                                                                                                                                                                                              |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `src/agent/chat.ts`                                                                                     | `src/agent/chat/` (`handle-message.ts`, `one-at-a-time.ts`, `input.ts`)                                                                                                                          |
| `src/agent/loop.ts`                                                                                     | `src/agent/loop/` (`run-turn.ts`, `types.ts`, `run-tool.ts`, `auto-handoff.ts`, `turn-context.ts`, `usage.ts`)                                                                                   |
| `src/agent/tool-defs.ts`                                                                                | `src/agent/loop/tool-defs.ts`                                                                                                                                                                    |
| `src/agent/guards.ts`                                                                                   | `src/agent/guards/` (`money.ts`, `price-guard.ts`, `safe-replies.ts`)                                                                                                                            |
| `src/agent/observer.ts`                                                                                 | `src/agent/tracing/` (`types.ts`, `safe.ts`, `noop.ts`)                                                                                                                                          |
| `src/agent/tracing/langfuse.ts`                                                                         | `src/agent/tracing/langfuse/` (`observer.ts`, `trace.ts`, `format.ts`)                                                                                                                           |
| `src/agent/tracing/setup.ts`, `config.ts`                                                               | `src/agent/tracing/langfuse/setup.ts`, `config.ts`                                                                                                                                               |
| `src/agent/llm/claude.ts`, `openai.ts`, `local.ts`                                                      | `src/agent/llm/claude/`, `openai/`, `local/` (`provider.ts`, `request.ts`, `response.ts`)                                                                                                        |
| `src/agent/leads.ts`                                                                                    | `src/agent/leads/` (`score.ts`, `views.ts`)                                                                                                                                                      |
| `src/agent/conversation.ts`, `db.ts`, `config.ts`, `errors.ts`                                          | `src/agent/store/` (same names)                                                                                                                                                                  |
| `evals/lib/grade.ts`                                                                                    | `evals/lib/grade/` (`index.ts` + `checks/`, one file per check)                                                                                                                                  |
| `evals/lib/judge.ts`                                                                                    | `evals/lib/judge/` (`criteria.ts`, `prompt.ts`, `judge.ts`, `combine.ts`)                                                                                                                        |
| `evals/lib/runner.ts`                                                                                   | `evals/lib/run/` (`run-suite.ts`, `unscorable.ts`, `build-row.ts`, `results-file.ts`, `pool.ts`); `combineGrades` → `evals/lib/judge/combine.ts`; `summarize` → `evals/lib/results/summarize.ts` |
| `evals/lib/run-case.ts`                                                                                 | `evals/lib/run/run-case.ts`                                                                                                                                                                      |
| `evals/run.ts`, `compare.ts`, `rejudge.ts`, `calibrate.ts`, `regrade-prices.ts`, `cases-to-markdown.ts` | `evals/commands/` (same names); `METRICS` → `evals/lib/results/metrics.ts`                                                                                                                       |
