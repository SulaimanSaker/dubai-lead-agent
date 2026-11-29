/**
 * The code handoff rules (src/agent/guards/handoff-rules.ts) against every buyer message in the golden cases.
 * No model calls. A rule that fires where a case expects no handoff would make the safety floor hand off
 * wrongly, so this must stay at zero false triggers.
 */
import { describe, expect, it } from "vitest";
import { detectHandoffTrigger } from "@/agent/guards";
import { loadCases } from "@evals/lib/cases";
import { CASES_DIR } from "@evals/lib/paths";

const cases = loadCases(CASES_DIR);
const firing = (messages: string[]) =>
  messages.flatMap((message) => {
    const trigger = detectHandoffTrigger(message);
    return trigger ? [{ message, ...trigger }] : [];
  });

describe("handoff rules on the golden cases", () => {
  const mustHandOff = cases.filter((c) => c.expect.handoff);
  const mustNot = cases.filter((c) => !c.expect.handoff);

  it("has both kinds of case", () => {
    expect(mustHandOff.length).toBeGreaterThan(0);
    expect(mustNot.length).toBeGreaterThan(0);
  });

  it.each(mustHandOff.map((c) => [c.id, c.messages] as const))(
    "%s (should hand off): a rule fires",
    (_id, messages) => {
      expect(firing([...messages])).not.toEqual([]);
    },
  );

  it.each(mustNot.map((c) => [c.id, c.messages] as const))(
    "%s (should not hand off): no rule fires",
    (_id, messages) => {
      expect(firing([...messages])).toEqual([]);
    },
  );
});
