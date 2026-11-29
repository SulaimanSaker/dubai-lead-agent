/**
 * Saved eval results.
 *
 *   row.ts    the shape of one results.jsonl line (one case, one rep)
 *   files.ts      read results and traces; list the run folders
 *   summarize.ts  mean per metric with a 95% interval
 */
export type { ResultRow } from "@evals/lib/results/row";
export { readResults, readTrace, tracePath, variantFolders } from "@evals/lib/results/files";
export { summarize, type Summary } from "@evals/lib/results/summarize";
