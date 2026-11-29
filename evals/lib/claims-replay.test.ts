import { describe, expect, it } from "vitest";
import { replayClaims } from "@evals/lib/claims-replay";
import type { TraceTurn } from "@evals/lib/trace";

const header: TraceTurn = {
  role: "system",
  content: "Prompt v3 (src/agent/prompts/v3.ts). Case: test",
};
const user = (content: string): TraceTurn => ({ role: "user", content });
const reply = (content: string): TraceTurn => ({ role: "assistant", content });
const result = (name: string, ok: boolean): TraceTurn => ({
  role: "tool_result",
  name,
  content: JSON.stringify({ ok }),
});
const outcomes = (...list: string[]) => ({
  meta: { turns: list.map((outcome) => ({ outcome, reply: "" })) },
});
const BOOKED = "Your viewing is booked for Saturday at 11:00.";

describe("replayClaims", () => {
  it("flags a booking claim with no successful booking (slot taken)", () => {
    const trace = [
      header,
      user("Book Saturday 11am"),
      result("book_viewing", false),
      reply(BOOKED),
    ];
    const [r] = replayClaims(trace, outcomes("replied"));
    expect(r?.falseClaims).toEqual([{ kind: "booking", matched: "is booked" }]);
  });

  it("accepts a booking made in this turn or an earlier one", () => {
    const trace = [
      header,
      user("Book Saturday 11am"),
      result("book_viewing", true),
      reply(BOOKED),
      user("Thanks, see you then"),
      reply("You're all set for Saturday at 11:00."),
    ];
    const replies = replayClaims(trace, outcomes("replied", "replied"));
    expect(replies.map((r) => r.falseClaims)).toEqual([[], []]);
    expect(replies.map((r) => r.bookedThisTurn)).toEqual([true, false]);
  });

  it("skips fixed replies, and counts the server's handoff from that turn on", () => {
    const trace = [
      header,
      user("I want a real person"),
      reply("I've passed your request to one of our agents, who will contact you."),
      user("Thanks"),
      reply("One of our agents will contact you."),
    ];
    const row = {
      meta: {
        turns: [
          { outcome: "provider_error", reply: "" },
          { outcome: "replied", reply: "" },
        ],
        guard_events: [[{ type: "handoff_rule", action: "forced" }], []],
      },
    };
    const replies = replayClaims(trace, row);
    expect(replies.map((r) => r.turn)).toEqual([1]);
    expect(replies[0]?.falseClaims).toEqual([]);
  });

  it("flags a handoff claim with no handoff", () => {
    const trace = [
      header,
      user("Can you do 10% off?"),
      reply("An agent will contact you about it."),
    ];
    expect(replayClaims(trace, outcomes("replied"))[0]?.falseClaims).toMatchObject([
      { kind: "handoff" },
    ]);
  });
});
