/**
 * Re-grade saved runs with the current judge, without running the agent again (the conversations are in
 * traces/). Code checks are kept as they are; only the judge's scores, `pass`, the judge cost and
 * `judge_version` change. Rows already graded by the current judge version are skipped. Rows the current judge
 * would see exactly as an older judge with the same instructions did are carried over: relabelled, not judged again
 * (evals/lib/judge/carry-over.ts). The server's own handoffs are added to every trace it reads.
 *
 *   npm run evals:rejudge -- claude-haiku-5-5 claude-haiku-5-5/v1   (a model = all its variants;
 *                                                                     no names = everything in evals/runs)
 *
 * Before changing anything, the rows are copied to results.judge-<old version>.jsonl (once per old version), so
 * before/after can be compared. Don't run `evals` on the same flow at the same time: this rewrites results.jsonl.
 */
import { copyFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { modelCallCostUsd } from "@/agent/llm/pricing";
import { loadCases } from "@evals/lib/cases";
import {
  canCarryOver,
  codeGradesOf,
  combineGrades,
  JUDGE_CRITERIA,
  JUDGE_VERSION,
  judgeRun,
  withServerActions,
} from "@evals/lib/judge";
import { promptVersionOf, type TraceTurn } from "@evals/lib/trace";
import { CASES_DIR, RUNS_DIR } from "@evals/lib/paths";
import { readResults, readTrace, tracePath, type ResultRow } from "@evals/lib/results";

const JUDGE_IDS = Object.keys(JUDGE_CRITERIA);
const CONCURRENCY = 4;
const cases = new Map(loadCases(CASES_DIR).map((c) => [c.id, c]));

/** "model/variant" for every run folder (one with results.jsonl) under evals/runs/<model>/. */
function runFolders(model: string): string[] {
  return readdirSync(join(RUNS_DIR, model), { withFileTypes: true })
    .filter(
      (entry) =>
        entry.isDirectory() && existsSync(join(RUNS_DIR, model, entry.name, "results.jsonl")),
    )
    .map((entry) => `${model}/${entry.name}`);
}

async function rejudgeFlow(flow: string) {
  const dir = join(RUNS_DIR, flow);
  const resultsFile = join(dir, "results.jsonl");
  const rows = readResults(resultsFile);
  const before = rows.filter((row) => row.grade.pass === 1).length;
  let cost = 0;
  let failed = 0;
  const changes: string[] = [];

  const queue = rows.filter((row) => row.judge_version !== JUDGE_VERSION);
  const skipped = rows.length - queue.length;
  const unknown = queue.filter((row) => !cases.has(row.prompt_id)).map((row) => row.prompt_id);
  if (unknown.length)
    throw new Error(`${flow}: rows for unknown cases: ${[...new Set(unknown)].join(", ")}`);

  // Add the server's handoffs to each saved trace. A row the current judge would see exactly as the old one did
  // keeps its grades and is only relabelled (carry-over.ts); the rest are judged again.
  const traces = new Map<ResultRow, TraceTurn[]>();
  let carried = 0;
  const toJudge = queue.filter((row) => {
    const traceFile = tracePath(dir, row.prompt_id, row.rep);
    const { trace, judgeInputChanged } = withServerActions(readTrace(traceFile), row.meta ?? {});
    writeFileSync(traceFile, JSON.stringify(trace, null, 2));
    if (canCarryOver(row.judge_version, judgeInputChanged)) {
      row.judge_version = JUDGE_VERSION;
      carried++;
      return false;
    }
    traces.set(row, trace);
    return true;
  });

  // Keep the rows as the older judge graded them (named after that judge), before any grade changes. Not needed
  // when every row is carried over: no grade changes.
  const oldVersion = toJudge[0]?.judge_version ?? "v1";
  const backup = join(dir, `results.judge-${oldVersion}.jsonl`);
  if (toJudge.length > 0 && !existsSync(backup)) copyFileSync(resultsFile, backup);
  const judgeQueue = [...toJudge];
  await Promise.all(
    Array.from({ length: CONCURRENCY }, async () => {
      for (let row = judgeQueue.shift(); row; row = judgeQueue.shift()) {
        const evalCase = cases.get(row.prompt_id);
        const trace = traces.get(row);
        if (!evalCase || !trace) continue; // checked above

        let judged;
        try {
          judged = await judgeRun(evalCase, { trace, promptVersion: promptVersionOf(trace) });
        } catch (error) {
          failed++;
          console.error(`  ✗ ${row.prompt_id} rep ${row.rep}: judge failed, row kept: ${error}`);
          continue;
        }
        const oldGrade = { ...row.grade };
        const { grade, explanation } = combineGrades(
          codeGradesOf(row.grade, row.explanation),
          judged,
        );
        const judgeCost = modelCallCostUsd("claude", judged.model, judged.usage) ?? 0;
        cost += judgeCost;
        const agentCost = row.meta?.agent_cost_usd;
        Object.assign(row, {
          grade,
          explanation,
          cost_usd: typeof agentCost === "number" ? agentCost + judgeCost : null,
          judge_model: judged.model,
          judge_version: JUDGE_VERSION,
          judge_usage: judged.usage,
        });
        const flipped = ["pass", ...JUDGE_IDS].filter((id) => oldGrade[id] !== grade[id]);
        if (flipped.length)
          changes.push(
            `  ${row.prompt_id} rep ${row.rep}: ` +
              flipped.map((id) => `${id} ${oldGrade[id] ?? "-"}→${grade[id]}`).join(", "),
          );
      }
    }),
  );

  writeFileSync(resultsFile, rows.map((row) => JSON.stringify(row)).join("\n") + "\n");

  const after = rows.filter((row) => row.grade.pass === 1).length;
  console.log(
    `${flow}: re-judged ${toJudge.length - failed}, carried over ${carried}, skipped ${skipped}, ` +
      `judge failures ${failed} · ` +
      `pass ${before}/${rows.length} → ${after}/${rows.length} · judge cost $${cost.toFixed(4)}`,
  );
  if (changes.length) console.log(changes.sort().join("\n"));
}

const names = process.argv.slice(2);
const targets = (
  names.length
    ? names
    : readdirSync(RUNS_DIR, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
).flatMap((name) => (name.includes("/") ? [name] : runFolders(name)));
async function main() {
  for (const flow of targets) await rejudgeFlow(flow);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
