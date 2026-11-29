import { describe, expect, it } from "vitest";
import { formatGuardEvents } from "@/app/lib/format";

describe("formatGuardEvents", () => {
  it("labels the price guard and the handoff rules", () => {
    expect(
      formatGuardEvents([
        { type: "invented_price", amounts: ["AED 80,000"], action: "retried" },
        { type: "handoff_rule", reason: "negotiation", matched: "10% off", action: "forced" },
        {
          type: "handoff_rule",
          reason: "complaint",
          matched: "unacceptable",
          action: "handed_off",
        },
      ]),
    ).toEqual([
      "Price guard: retried (AED 80,000)",
      'Handoff rule (negotiation, "10% off"): server handed off',
      'Handoff rule (complaint, "unacceptable"): handed off in the turn',
    ]);
  });

  it("labels the claims guard", () => {
    expect(
      formatGuardEvents([
        {
          type: "false_claim",
          claims: [{ kind: "booking", matched: "is booked" }],
          action: "replaced",
        },
      ]),
    ).toEqual(['False claim replaced: booking ("is booked")']);
  });

  it("shows nothing for turns saved before guard events existed, or odd data", () => {
    expect(formatGuardEvents(undefined)).toEqual([]);
    expect(formatGuardEvents([null, 3, { type: "something_new" }])).toEqual([]);
  });
});
