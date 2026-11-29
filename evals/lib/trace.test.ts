import { describe, expect, it } from "vitest";
import type { LlmMessage } from "@/agent/llm";
import { evalCaseSchema } from "./cases";
import { addServerActions, promptVersionOf, toTrace, upgradeTrace, type TraceTurn } from "./trace";

const evalCase = evalCaseSchema.parse({
  id: "greeting-only",
  description: "Greeting only, no details",
  tags: ["conversation", "en"],
  source: "test",
  messages: ["Hi"],
  expect: { viewingBooked: false, handoff: false, language: "en" },
});

const conversation: LlmMessage[] = [
  { role: "user", text: "2 bed in Marina?" },
  { role: "context", text: "Current time in Dubai: Mon 16 Nov 2026, 14:05 (UTC+4)." },
  {
    role: "assistant",
    text: "Let me search.",
    toolCalls: [{ id: "a", name: "search_listings", input: { beds: 2 }, inputError: null }],
  },
  { role: "tool", callId: "a", name: "search_listings", result: "{}", isError: false },
  { role: "assistant", text: "Found one: L02.", toolCalls: [] },
];

describe("toTrace", () => {
  it("marks text next to a tool call as a note the buyer didn't see, and the final reply as shown", () => {
    const trace = toTrace(evalCase, conversation, "v1");
    expect(trace.map((turn) => turn.role)).toEqual([
      "system",
      "user",
      "context",
      "tool_call",
      "assistant_note",
      "tool_result",
      "assistant",
    ]);
    expect(promptVersionOf(trace)).toBe("v1");
  });
});

describe("upgradeTrace", () => {
  it("turns an old trace into the new roles, and is safe to run twice", () => {
    const old: TraceTurn[] = toTrace(evalCase, conversation, "v1").map((turn) => ({
      ...turn,
      role:
        turn.role === "context"
          ? "system"
          : turn.role === "assistant_note"
            ? "assistant"
            : turn.role,
    }));
    const upgraded = upgradeTrace(old);
    expect(upgraded).toEqual(toTrace(evalCase, conversation, "v1"));
    expect(upgradeTrace(upgraded)).toEqual(upgraded);
  });
});

describe("addServerActions", () => {
  const twoTurns: TraceTurn[] = [
    { role: "system", content: "Prompt v3 (src/agent/prompts/v3.ts). Case: test" },
    { role: "user", content: "Rent?" },
    { role: "context", content: "Lead status: new." },
    { role: "tool_call", name: "update_lead", content: "{}" },
    { role: "tool_result", name: "update_lead", content: '{"ok":false}' },
    {
      role: "assistant",
      content: "Sorry, I'm having trouble with this. I've passed your request…",
    },
    { role: "user", content: "I want to speak to a real person" },
    { role: "context", content: "Lead status: handed_off." },
    { role: "assistant", content: "I've passed your request to one of our agents…" },
  ];
  const roles = (trace: TraceTurn[]) => trace.map((t) => t.role);

  it("puts a tool-failure handoff right before that turn's reply", () => {
    const trace = addServerActions(twoTurns, {
      turns: [{ outcome: "tool_failures" }, { outcome: "replied" }],
    });
    expect(roles(trace).slice(0, 7)).toEqual([
      "system",
      "user",
      "context",
      "tool_call",
      "tool_result",
      "server_action",
      "assistant",
    ]);
    expect(JSON.parse(trace[5]!.content)).toEqual({
      reason: "other",
      why: "the same tool failed 3 times in one message",
    });
  });

  it("puts the safety floor's handoff in the turn of its guard event", () => {
    const trace = addServerActions(twoTurns, {
      turns: [{ outcome: "replied" }, { outcome: "forced_handoff" }],
      guard_events: [
        [],
        [
          {
            type: "handoff_rule",
            reason: "asked_for_human",
            matched: "speak to a real person",
            action: "forced",
          },
        ],
      ],
    });
    expect(roles(trace).slice(-2)).toEqual(["server_action", "assistant"]);
    expect(JSON.parse(trace.at(-2)!.content)).toMatchObject({
      reason: "asked_for_human",
      why: 'code rule matched "speak to a real person"',
    });
  });

  it("adds nothing without a server action, and running it twice is the same as once", () => {
    const facts = {
      turns: [{ outcome: "replied" }, { outcome: "replied" }],
      guard_events: [[], [{ type: "handoff_rule", action: "handed_off" }]],
    };
    expect(addServerActions(twoTurns, facts)).toEqual(twoTurns);
    const once = addServerActions(twoTurns, { turns: [{ outcome: "tool_failures" }] });
    expect(addServerActions(once, { turns: [{ outcome: "tool_failures" }] })).toEqual(once);
  });
});
