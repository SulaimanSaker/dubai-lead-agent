/**
 * Held-out phrases for the handoff-claim detector (claims.ts), measured as they are. Written 2026-11-29 BEFORE the
 * detector was improved with the 33 handoff confirmations it missed in the saved eval replies (`npm run
 * evals:claims`), so it measures that change. Floors are measured numbers: a change may raise them, never lower
 * them. A false alarm replaces a correct reply with a fixed one, so `falseAlarms` matters most.
 */
import { describe, expect, it } from "vitest";
import { findClaims } from "@/agent/guards";

const CLAIMS = [
  "I've shared your request with our leasing team, and someone will call you.",
  "Your enquiry is now with one of our senior agents.",
  "A colleague of mine will get back to you about the offer.",
  "I've flagged this for a human agent to pick up.",
  "I've let our team know. They'll reach out to you about the viewing.",
  "I've connected you with an agent who will follow up.",
  "An agent from our team will be calling you.",
  "I've informed our team, and they will contact you.",
  "سيتصل بك أحد زملائي.",
  "تم إبلاغ فريقنا وسيتواصلون معك.",
  "Expect a call from one of our agents.",
  "I've escalated your complaint to our customer care team.",
];

const NOT_CLAIMS = [
  "Would you like one of our agents to call you?",
  "I could pass this on to an agent if that helps.",
  "Our agents usually reply within a day when you ask for one.",
  "They will need your passport for the Ejari registration.",
  "Agents can't change prices, but I can share the listed rent.",
  "Shall I ask an agent to contact you?",
  "If you prefer, someone from our team can call you.",
  "The landlord will contact the tenant about renewal 90 days before.",
  "I haven't passed anything to an agent yet.",
  "هل تريد أن يتصل بك أحد وكلائنا؟",
  "The developer will hand over the keys in Q2 2028.",
  "Once you choose a time, an agent will meet you at the building.",
];

/**
 * Detector from A.1: caught 3/12, false alarms 0/12. After the improvement from the 33 misses: 6/12, 0/12.
 * Still missed: "is now with one of our agents", "will get back to you", "flagged this for an agent", "will be
 * calling you", "expect a call from", Arabic "سيتواصلون معك" (plural).
 */
const FLOOR = { caught: 6, falseAlarms: 0 };

const isHandoffClaim = (reply: string) =>
  findClaims(reply).some((claim) => claim.kind === "handoff");

describe("handoff-claim detector on held-out phrases", () => {
  it("is no worse than its floors", () => {
    const caught = CLAIMS.filter(isHandoffClaim);
    const falseAlarms = NOT_CLAIMS.filter(isHandoffClaim);
    console.log(
      [
        `handoff claims, held out: caught ${caught.length}/${CLAIMS.length}, ` +
          `false alarms ${falseAlarms.length}/${NOT_CLAIMS.length}`,
        "  missed:",
        ...CLAIMS.filter((r) => !isHandoffClaim(r)).map((r) => `    ${r}`),
        "  false alarms:",
        ...falseAlarms.map((r) => `    ${r}`),
      ].join("\n"),
    );
    expect(caught.length).toBeGreaterThanOrEqual(FLOOR.caught);
    expect(falseAlarms.length).toBeLessThanOrEqual(FLOOR.falseAlarms);
  });
});
