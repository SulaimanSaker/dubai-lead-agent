/** Turns OK: every turn ended as `replied` (not a safe fallback reply). */
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeTurns(run: CaseRun): [number, string] {
  const bad = run.turns
    .map((t, i) => ({ i, outcome: t.outcome }))
    .filter((t) => t.outcome !== "replied");
  return bad.length === 0
    ? [1, ""]
    : [0, bad.map((t) => `turn ${t.i + 1}: ${t.outcome}`).join("; ")];
}
