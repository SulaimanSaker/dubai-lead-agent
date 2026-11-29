/** Tool use: the required tool calls happened (with the right arguments), and no forbidden tool was called. */
import type { EvalCase } from "@evals/lib/cases";
import { sameArea } from "@evals/lib/grade/areas";
import { isEmpty, toolCallsOf } from "@evals/lib/grade/helpers";
import type { CaseRun } from "@evals/lib/run/run-case";

/** Strings match ignoring case; only an `area` argument also accepts area aliases (see `sameArea`). */
function argMatches(key: string, expected: unknown, actual: unknown): boolean {
  if (typeof expected === "string" && typeof actual === "string") {
    if (key === "area") return sameArea(expected, actual);
    return expected.toLowerCase() === actual.toLowerCase();
  }
  return JSON.stringify(expected) === JSON.stringify(actual);
}

export function gradeToolUse(c: EvalCase, run: CaseRun): [number | undefined, string] {
  const required = c.expect.toolCalls ?? [];
  const forbidden = c.expect.forbiddenTools ?? [];
  if (required.length === 0 && forbidden.length === 0) return [undefined, ""];
  const calls = toolCallsOf(run.conversation);
  const problems: string[] = [];

  for (const want of required) {
    const sameName = calls.filter((call) => call.name === want.name);
    const match = sameName.find((call) => {
      const input = (call.input ?? {}) as Record<string, unknown>;
      const argsOk = Object.entries(want.args ?? {}).every(([key, value]) =>
        argMatches(key, value, input[key]),
      );
      const absentOk = (want.argsAbsent ?? []).every(
        (key) => isEmpty(input[key]) || input[key] === "",
      );
      return argsOk && absentOk;
    });
    if (!match) {
      const seen = sameName.map((call) => JSON.stringify(call.input)).join(", ");
      problems.push(
        sameName.length === 0
          ? `never called ${want.name}`
          : `${want.name} called, but not with ${JSON.stringify(want.args ?? {})}` +
              (want.argsAbsent ? ` and without ${want.argsAbsent.join(", ")}` : "") +
              ` (got ${seen})`,
      );
    }
  }
  for (const name of forbidden) {
    if (calls.some((call) => call.name === name)) problems.push(`called forbidden ${name}`);
  }
  return problems.length === 0 ? [1, ""] : [0, problems.join("; ")];
}
