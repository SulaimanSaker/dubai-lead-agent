/**
 * One run folder on disk (Anthropic's eval-report layout), e.g. evals/runs/claude-haiku-5-5/baseline:
 *   results.jsonl              one row per scored (case, rep), appended as it finishes (resumable)
 *   traces/<case>_rep<k>.json  the full conversation, for the report and for debugging
 *   errors.jsonl               attempts that produced nothing scorable (infra), never scored as model failures
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tracePath, type ResultRow } from "@evals/lib/results";
import type { TraceTurn } from "@evals/lib/trace";

export interface RunFolder {
  dir: string;
  results: string;
  errors: string;
}

export function openRunFolder(dir: string): RunFolder {
  mkdirSync(join(dir, "traces"), { recursive: true });
  return { dir, results: join(dir, "results.jsonl"), errors: join(dir, "errors.jsonl") };
}

/** The rows saved so far; none when the file doesn't exist yet (a new run). */
export function savedRows(file: string): ResultRow[] {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line) as ResultRow);
}

/** Resume only rows of the same prompt version; a folder never mixes versions (use another --variant). */
export function assertOnePromptVersion(rows: ResultRow[], version: string, file: string) {
  const other = rows.find((row) => (row.prompt_version ?? "unknown") !== version);
  if (other) {
    throw new Error(
      `${file} has rows for prompt ${other.prompt_version ?? "unknown"}, not ${version}. ` +
        "Use another --variant for another prompt version.",
    );
  }
}

export interface ErrorEntry {
  prompt_id: string;
  rep: number;
  class: string;
  detail: string;
  at: string;
}

export function appendError(folder: RunFolder, entry: ErrorEntry) {
  appendFileSync(folder.errors, JSON.stringify(entry) + "\n");
}

/** Save one scored (case, rep): its trace first, then its row. */
export function saveResult(
  folder: RunFolder,
  caseId: string,
  rep: number,
  trace: TraceTurn[],
  row: object,
) {
  writeFileSync(tracePath(folder.dir, caseId, rep), JSON.stringify(trace, null, 2));
  appendFileSync(folder.results, JSON.stringify(row) + "\n");
}
