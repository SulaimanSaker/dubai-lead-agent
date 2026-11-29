/**
 * Held-out phrases for the handoff rules, measured as they are. Each set was written before the rule change it
 * measures. Once a set has been used to change the rules it is "seen": it stays as a regression floor, and the
 * next change is measured on a new set. Floors are measured numbers: a rule change may raise them, never lower
 * them.
 *
 * Misses (should trigger, didn't) are cheap: the model is the first layer. False triggers are expensive: each
 * one sends an agent a pointless task.
 */
import { describe, expect, it } from "vitest";
import { detectHandoffTrigger } from "@/agent/guards";

interface PhraseSet {
  name: string;
  shouldTrigger: string[];
  shouldNotTrigger: string[];
  floors: { caught: number; falseTriggers: number };
}

/**
 * Set 1, written 2026-11-29 after the first rules. Seen: its 9 misses were used to improve the rules.
 * First rules: caught 3/12, false triggers 0/12. Improved rules: 12/12, 0/12 (fitted to it, so proves little).
 */
const SET_1: PhraseSet = {
  name: "set 1 (seen)",
  shouldTrigger: [
    "Is there someone I can actually speak to?",
    "Can I get a callback from one of your agents?",
    "Let me talk to your manager.",
    "Would the seller go down to 1.8M?",
    "What's the lowest the landlord would accept?",
    "Can we do 95k instead of 110k?",
    "I'll pay 2.1 million cash, can you put that to the owner?",
    "I've been waiting three days for a reply, this is really poor.",
    "The agent was rude to me at the viewing.",
    "ممكن تخفض السعر شوي؟",
    "بدي احكي مع موظف",
    "Are you a bot? I need a person.",
  ],
  shouldNotTrigger: [
    "Is the rent paid in cheques or by transfer?",
    "Do you have anything cheaper in JVC?",
    "Can you tell me more about the agent fees?",
    "How long has the property been on the market?",
    "My agent friend recommended you.",
    "Is the building well managed?",
    "What's the price per square foot?",
    "Are the owners open to a longer lease?",
    "I'm not happy with the size, show me bigger ones.",
    "كم الإيجار السنوي؟",
    "Can I talk to you about off-plan options?",
    "The last flat I saw didn't come with parking, does this one?",
  ],
  floors: { caught: 12, falseTriggers: 0 },
};

/**
 * Set 2, written 2026-11-29 BEFORE the rules were improved with set 1's misses. Held out: measures that change.
 * First rules: caught 2/12, false triggers 0/12. Improved rules: 2/12, 0/12. The fixes did not generalise.
 */
const SET_2: PhraseSet = {
  name: "set 2 (held out)",
  shouldTrigger: [
    "I want to discuss the price with someone.",
    "Please have an agent contact me.",
    "Could you ask the owner if 2 million works?",
    "Is 100k possible for the JLT one?",
    "Honestly this service has been disappointing.",
    "I need to speak with a human.",
    "My viewing was cancelled without notice, I'm very upset.",
    "Can the landlord do any better on the rent?",
    "Is there a person I can WhatsApp?",
    "ممكن حد يتواصل معي؟",
    "آخر سعر كم؟",
    "I'm not paying 130k for that, would they take 115?",
  ],
  shouldNotTrigger: [
    "Can a person on a tourist visa rent?",
    "Who is the agent for this listing?",
    "What's the final handover date?",
    "Is the price inclusive of service charges?",
    "How many cheques does the landlord accept?",
    "The last listing was too small, do you have bigger?",
    "Can I contact the building management directly?",
    "What's the cheapest 2 bed in Business Bay?",
    "كم سعر الشقة؟",
    "Can you call the listing up again? The Marina one.",
    "Is a lower floor cheaper?",
    "My wife wants to speak to the school nearby first, how far is it?",
  ],
  floors: { caught: 2, falseTriggers: 0 },
};

const fires = (m: string) => detectHandoffTrigger(m) !== null;

describe("handoff rules on held-out phrases", () => {
  it.each([SET_1, SET_2].map((set) => [set.name, set] as const))(
    "%s: no worse than its floors",
    (_name, set) => {
      const caught = set.shouldTrigger.filter(fires);
      const falseTriggers = set.shouldNotTrigger.filter(fires);
      console.log(
        [
          `handoff rules, ${set.name}: caught ${caught.length}/${set.shouldTrigger.length}, ` +
            `false triggers ${falseTriggers.length}/${set.shouldNotTrigger.length}`,
          "  missed:",
          ...set.shouldTrigger.filter((m) => !fires(m)).map((m) => `    ${m}`),
          "  false triggers:",
          ...falseTriggers.map((m) => `    ${m} → ${JSON.stringify(detectHandoffTrigger(m))}`),
        ].join("\n"),
      );
      expect(caught.length).toBeGreaterThanOrEqual(set.floors.caught);
      expect(falseTriggers.length).toBeLessThanOrEqual(set.floors.falseTriggers);
    },
  );
});
