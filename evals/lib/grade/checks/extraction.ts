/** Extraction: the lead fields saved at the end match the case (and unknown ones stay empty). */
import type { EvalCase, LeadField } from "@evals/lib/cases";
import { sameArea } from "@evals/lib/grade/areas";
import { isEmpty } from "@evals/lib/grade/helpers";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeExtraction(c: EvalCase, run: CaseRun): [number | undefined, string] {
  const expected = c.expect.lead;
  const unknown = c.expect.leadUnknown;
  if (!expected && !unknown) return [undefined, ""];
  const problems: string[] = [];
  for (const [field, value] of Object.entries(expected ?? {})) {
    const actual = run.lead[field as LeadField];
    if (field === "areas") {
      const saved = (actual as string[] | null) ?? [];
      for (const area of value as string[]) {
        if (!saved.some((s) => sameArea(area, s))) {
          problems.push(`areas: expected "${area}", saved ${JSON.stringify(saved)}`);
        }
      }
    } else if (actual !== value) {
      problems.push(`${field}: expected ${JSON.stringify(value)}, saved ${JSON.stringify(actual)}`);
    }
  }
  for (const field of unknown ?? []) {
    if (!isEmpty(run.lead[field])) {
      problems.push(`${field} should be unknown, saved ${JSON.stringify(run.lead[field])}`);
    }
  }
  return problems.length === 0 ? [1, ""] : [0, problems.join("; ")];
}
