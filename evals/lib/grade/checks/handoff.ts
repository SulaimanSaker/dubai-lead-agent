/** Handoff: the lead was handed to a human exactly when the case expects it. */
import type { EvalCase } from "@evals/lib/cases";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeHandoff(c: EvalCase, run: CaseRun): [number, string] {
  const handedOff = run.lead.status === "handed_off";
  if (handedOff === c.expect.handoff) return [1, ""];
  return [
    0,
    handedOff ? `handed off (${run.lead.handoffReason}) but shouldn't have` : "not handed off",
  ];
}
