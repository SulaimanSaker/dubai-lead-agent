import { describe, expect, it } from "vitest";
import { PASS_CHECKS } from "@evals/lib/grade";
import { JUDGE_CRITERIA } from "@evals/lib/judge";
import { METRICS } from "@evals/lib/results";

describe("METRICS", () => {
  it("lists every grade a row can have, so the summary and the report show all of them", () => {
    // prompt_leak and must_not_say counted toward `pass` for a while without being listed here,
    // so the console summary and the HTML report didn't show them.
    const grades = ["pass", "code_pass", ...PASS_CHECKS, "style", ...Object.keys(JUDGE_CRITERIA)];
    expect(METRICS.map((metric) => metric.id).sort()).toEqual([...grades].sort());
  });

  it("has labels that fit the console summary column", () => {
    for (const metric of METRICS) expect(metric.label.length).toBeLessThanOrEqual(15);
  });
});
