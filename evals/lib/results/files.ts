/** Reading saved runs: results.jsonl rows, their traces, and which run folders exist. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDir, RUNS_DIR } from "@evals/lib/paths";
import type { ResultRow } from "@evals/lib/results/row";
import { upgradeTrace, type TraceTurn } from "@evals/lib/trace";
import { VARIANT_NAME } from "@evals/lib/variants";

/** Every row of a results.jsonl file (throws if the file is missing). */
export function readResults(file: string): ResultRow[] {
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as ResultRow);
}

/** Where one (case, rep)'s conversation is saved, inside a run folder. */
export function tracePath(runDir: string, caseId: string, rep: number): string {
  return join(runDir, "traces", `${caseId}_rep${rep}.json`);
}

/** A saved conversation, upgraded to the current trace format. */
export function readTrace(path: string): TraceTurn[] {
  return upgradeTrace(JSON.parse(readFileSync(path, "utf8")) as TraceTurn[]);
}

/**
 * [model, variant] for every run folder in the report layout (runs/<model>/baseline, v1, v2, …) that has
 * results, the baseline first within each model.
 */
export function variantFolders(): (readonly [string, string])[] {
  return (existsSync(RUNS_DIR) ? readdirSync(RUNS_DIR) : [])
    .filter((model) => isDir(join(RUNS_DIR, model)))
    .flatMap((model) =>
      readdirSync(join(RUNS_DIR, model))
        .filter(
          (variant) =>
            VARIANT_NAME.test(variant) &&
            existsSync(join(RUNS_DIR, model, variant, "results.jsonl")),
        )
        .sort((a, b) =>
          a === "baseline" ? -1 : b === "baseline" ? 1 : Number(a.slice(1)) - Number(b.slice(1)),
        )
        .map((variant) => [model, variant] as const),
    );
}
