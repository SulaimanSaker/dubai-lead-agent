import { describe, expect, it } from "vitest";
import { canCarryOver, withServerActions } from "@evals/lib/judge/carry-over";
import type { TraceTurn } from "@evals/lib/trace";

const trace: TraceTurn[] = [
  { role: "system", content: "Prompt v3 (src/agent/prompts/v3.ts). Case: test" },
  { role: "user", content: "I want a real person" },
  { role: "assistant", content: "I've passed your request to one of our agents." },
];
const forced = {
  turns: [{ outcome: "forced_handoff" }],
  guard_events: [
    [{ type: "handoff_rule", reason: "asked_for_human", matched: "real person", action: "forced" }],
  ],
};

describe("withServerActions", () => {
  it("says the judge's input changed when the server handed off", () => {
    const result = withServerActions(trace, forced);
    expect(result.judgeInputChanged).toBe(true);
    expect(result.trace.map((t) => t.role)).toEqual([
      "system",
      "user",
      "server_action",
      "assistant",
    ]);
  });

  it("says it didn't when the server did nothing", () => {
    const result = withServerActions(trace, { turns: [{ outcome: "replied" }] });
    expect(result).toEqual({ trace, judgeInputChanged: false });
  });

  it("compares with the trace WITHOUT server actions, even if they were saved already", () => {
    const saved = withServerActions(trace, forced).trace;
    expect(withServerActions(saved, forced)).toEqual({ trace: saved, judgeInputChanged: true });
  });
});

describe("canCarryOver", () => {
  it.each([
    ["v3", false, true],
    ["v3", true, false],
    ["v2", false, false],
    [undefined, false, false],
  ] as const)("judge %s, input changed %s → %s", (version, changed, expected) => {
    expect(canCarryOver(version, changed)).toBe(expected);
  });
});
