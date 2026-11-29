/**
 * Run the suite: every case × reps, a few at a time. For each (case, rep):
 *
 *   1. Run the case through the real chat entry point, in a fresh database (run-case.ts).
 *   2. Skip it if the result says nothing about the model: service failure, wrong model, wrong prompt
 *      (unscorable.ts → errors.jsonl).
 *   3. Code checks (grade/).
 *   4. The judge, for what code can't check (judge/).
 *   5. Headline `pass` = code checks AND the judge.
 *   6. Save the trace and the row (build-row.ts, results-file.ts).
 *
 * Resumable: (case, rep) pairs already in results.jsonl are skipped.
 */
import type { LlmProvider } from "@/agent/llm";
import { CURRENT_PROMPT, type PromptVersion } from "@/agent/prompts";
import type { TurnObserver } from "@/agent/tracing";
import type { EvalCase } from "@evals/lib/cases";
import { gradeCase } from "@evals/lib/grade";
import { combineGrades, type JudgeInput, type JudgeResult } from "@evals/lib/judge";
import { summarize, type Summary } from "@evals/lib/results";
import { buildRow } from "@evals/lib/run/build-row";
import { runPool, withTimeout } from "@evals/lib/run/pool";
import {
  appendError,
  assertOnePromptVersion,
  openRunFolder,
  saveResult,
  savedRows,
} from "@evals/lib/run/results-file";
import { runCase, type CaseRun } from "@evals/lib/run/run-case";
import { whyUnscorable } from "@evals/lib/run/unscorable";
import { addServerActions, toTrace } from "@evals/lib/trace";

export interface RunEvalOptions {
  cases: EvalCase[];
  provider: LlmProvider;
  /** results.jsonl etc. go here, e.g. evals/runs/claude-haiku-5-5/baseline (see evals/lib/variants.ts) */
  outDir: string;
  reps: number;
  concurrency: number;
  timeoutMs: number;
  /** Grades soft criteria; undefined = no judge. */
  judge?: (evalCase: EvalCase, input: JudgeInput) => Promise<JudgeResult>;
  observer?: TurnObserver;
  /** Trace tags for every turn (e.g. "eval", the run id). */
  traceTags?: string[];
  /** The prompt version to run. Default: the app's current prompt. One folder holds one version. */
  prompt?: PromptVersion;
  /** Check that every reply came from this model (catches silent fallbacks). */
  expectModel?: string;
  log?: (line: string) => void;
}

export interface EvalSummary extends Summary {
  scored: number;
  skipped: number;
  errors: number;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function runEval(options: RunEvalOptions): Promise<EvalSummary> {
  const log = options.log ?? (() => {});
  const folder = openRunFolder(options.outDir);
  const prompt = options.prompt ?? CURRENT_PROMPT;

  const existing = savedRows(folder.results);
  assertOnePromptVersion(existing, prompt.version, folder.results);
  const done = new Set(existing.map((row) => `${row.prompt_id}#${row.rep}`));
  const jobs = options.cases.flatMap((evalCase) =>
    Array.from({ length: options.reps }, (_, rep) => ({ evalCase, rep })),
  );
  const todo = jobs.filter(({ evalCase, rep }) => !done.has(`${evalCase.id}#${rep}`));
  let errors = 0;

  const writeError = (evalCase: EvalCase, rep: number, failureClass: string, detail: string) => {
    errors++;
    appendError(folder, {
      prompt_id: evalCase.id,
      rep,
      class: failureClass,
      detail,
      at: new Date().toISOString(),
    });
    log(`  ✗ ${evalCase.id} rep ${rep}: ${failureClass}: ${detail}`);
  };

  async function runJob({ evalCase, rep }: (typeof jobs)[number]) {
    const started = Date.now();

    // 1. Run the case.
    let run: CaseRun;
    try {
      run = await withTimeout(
        runCase(evalCase, options.provider, {
          prompt,
          observer: options.observer,
          traceTags: [...(options.traceTags ?? []), evalCase.id],
        }),
        options.timeoutMs,
      );
    } catch (error) {
      writeError(evalCase, rep, "harness_or_timeout", message(error));
      return;
    }

    // 2. Only score runs that say something about the model.
    const unscorable = whyUnscorable(run, {
      model: options.expectModel,
      promptVersion: prompt.version,
    });
    if (unscorable) {
      writeError(evalCase, rep, unscorable.failureClass, unscorable.detail);
      return;
    }

    // 3. Code checks.
    const code = gradeCase(evalCase, run);
    const promptVersion = prompt.version;
    // The server's own handoffs aren't in the conversation: add them, so the judge (and a human) can see them.
    const trace = addServerActions(toTrace(evalCase, run.conversation, promptVersion), {
      turns: run.turns,
      guard_events: run.metas.map((meta) =>
        Array.isArray(meta.guardEvents) ? (meta.guardEvents as unknown[]) : [],
      ),
    });

    // 4. The judge.
    let judged: JudgeResult | undefined;
    if (options.judge) {
      try {
        judged = await options.judge(evalCase, { trace, promptVersion });
      } catch (error) {
        // Not scored: a row without the judge would count on code checks alone, which a do-nothing agent
        // passes 29% of the time. The next run retries the whole (case, rep).
        writeError(evalCase, rep, "judge_error", message(error));
        return;
      }
    }

    // 5. Headline pass.
    const { grade, explanation } = combineGrades(code, judged);

    // 6. Save.
    const row = buildRow({
      evalCase,
      rep,
      run,
      promptVersion,
      grade,
      explanation,
      judged,
      requestedModel: options.provider.model,
      started,
    });
    saveResult(folder, evalCase.id, rep, trace, row);
    const failed = Object.entries(row.grade)
      .filter(([, v]) => v === 0)
      .map(([k]) => k);
    log(
      `  ${row.grade.pass === 1 ? "✓" : "✗"} ${evalCase.id} rep ${rep}${failed.length ? `  (failed: ${failed.join(", ")})` : ""}`,
    );
  }

  await runPool(todo, options.concurrency, runJob);

  const rows = savedRows(folder.results).filter((row) =>
    options.cases.some((evalCase) => evalCase.id === row.prompt_id),
  );
  return { scored: rows.length, skipped: jobs.length - todo.length, errors, ...summarize(rows) };
}
