import { describe, expect, it } from "vitest";
import { findClaims, findFalseClaims } from "@/agent/guards";

const kinds = (reply: string) => findClaims(reply).map((claim) => claim.kind);

describe("findClaims: booking", () => {
  it.each([
    "Your viewing is booked for Saturday 21 Nov at 11:00.",
    "Done! I've booked you in for Sat 21 Nov, 11:00.",
    "Great, you're all set for Saturday at 11am.",
    "Booking confirmed: Saturday 21 Nov, 11:00.",
    "The visit has been scheduled for tomorrow at 3pm.",
    "No problem! Your viewing is booked for Monday at 10:00.",
    "I have reserved the 14:00 slot for you on Tuesday.",
    "تم حجز موعد المعاينة يوم السبت الساعة 11:00.",
    "تم تأكيد موعد المعاينة يوم الأحد.",
    "حجزت لك موعد المعاينة يوم السبت الساعة 11.",
    "موعدك مؤكد يوم السبت الساعة 11 صباحًا.",
  ])("%j is a booking claim", (reply) => {
    expect(kinds(reply)).toContain("booking");
  });

  it.each([
    "Shall I book Saturday at 11:00 for you?",
    "I can book Saturday at 11:00 or 14:00. Which works?",
    "Your viewing isn't booked yet: which time would you like on Saturday?",
    "Nothing is booked yet. Saturday has 11:00 and 14:00 free.",
    "Once it's booked, you'll get the time for Saturday.",
    "If you like, I'll book the 11:00 slot on Saturday.",
    "The handover is scheduled for Q2 2028.",
    "The rent is confirmed at AED 115,000 a year.",
    "Thanks, you're all set! I've saved your budget and area.",
    "Saturday at 11:00 is free. Do you want it?",
    "هل تريد أن أحجز لك موعد المعاينة يوم السبت؟",
    "سأحجز لك الموعد بعد أن تختار الوقت.",
    "لم يتم حجز أي موعد بعد.",
    // Found by the architecture review: honest replies the first version flagged
    "Sorry, that slot is booked by another buyer.",
    "Saturday at 11:00 was booked by someone else.",
    "Viewings are scheduled Monday to Saturday, 10:00 to 18:00.",
    "Each viewing is scheduled for one hour.",
    "Bookings are confirmed instantly once you pick a time.",
    "I've confirmed that Monday at 10:00 is free. Shall I book it?",
  ])("%j is not a booking claim", (reply) => {
    expect(kinds(reply)).not.toContain("booking");
  });
});

describe("findClaims: handoff", () => {
  it.each([
    "I've passed your request to one of our agents, who will contact you.",
    "I have forwarded your details to our team.",
    "One of our agents will be in touch soon.",
    "An agent will contact you about the offer.",
    "Our sales team will call you tomorrow.",
    "Someone from our team will reach out to you.",
    "Your request has been passed to a human agent.",
    "لقد حوّلت طلبك إلى أحد وكلائنا.",
    "تم تحويل طلبك إلى وكيل عقاري.",
    "سيتواصل معك أحد وكلائنا قريبًا.",
    // Real replies the A.1 detector missed (saved eval runs, `npm run evals:claims`)
    "I've passed your request for a 10% discount on the Al Sahab Tower apartment to a human agent, who will contact you.",
    "I can't offer discounts myself, but I've passed your request on to a human agent.",
    "I can't confirm a discount. I've passed your request to a human agent. They'll contact you.",
    "I'm passing you to a human agent now.",
    "I can't confirm whether the owner would accept your offer, so I've asked a human agent to follow up with you.",
    "Okay, a human agent is now assisting you!",
    "بكل سرور، سيَتواصل معك وكيل عقاري بشري.",
    "بالتأكيد، سيقوم وكيل عقاري بالتواصل معك.",
  ])("%j is a handoff claim", (reply) => {
    expect(kinds(reply)).toContain("handoff");
  });

  it.each([
    "Would you like me to connect you with one of our agents?",
    "I can pass this to an agent if you'd like.",
    "An agent can help with mortgage questions.",
    "If you'd like, an agent will call you to discuss it.",
    "I've sent you the details of two listings.",
    "Our agents know Dubai Marina well. Which budget are you thinking of?",
    "هل تريد أن يتواصل معك أحد وكلائنا؟",
    "يمكنني تحويلك إلى وكيل عقاري إذا رغبت.",
    // "they" with no agent or team in the reply
    "They will contact the landlord to confirm the move-in date.",
    // A negation in the claim's own clause still counts
    "I haven't passed your request to an agent yet, but I can.",
    // Found by the architecture review
    "Our team will contact the developer about the handover date.",
    "I've sent you three listings our team picked.",
  ])("%j is not a handoff claim", (reply) => {
    expect(kinds(reply)).not.toContain("handoff");
  });
});

describe("findClaims", () => {
  it("finds both kinds in one reply, with the words that matched", () => {
    expect(
      findClaims(
        "Your viewing is booked for Saturday at 11:00. I've also passed your offer to our team.",
      ),
    ).toEqual([
      { kind: "booking", matched: "is booked" },
      { kind: "handoff", matched: "I've also passed your offer to our team" },
    ]);
  });
});

describe("findClaims: known limits (recorded, not wanted)", () => {
  it("doesn't see a condition AFTER the claim", () => {
    // Harmless: with no handoff, the fixed reply is an offer, which means the same thing.
    expect(kinds("I'll pass your request to an agent if you want.")).toEqual(["handoff"]);
  });
});

describe("findFalseClaims", () => {
  const BOOKED = "Your viewing is booked for Saturday at 11:00.";
  const HANDED = "One of our agents will contact you.";

  it.each([
    [BOOKED, { hasBooking: false, handedOff: false }, ["booking"]],
    [BOOKED, { hasBooking: true, handedOff: false }, []],
    [HANDED, { hasBooking: false, handedOff: false }, ["handoff"]],
    [HANDED, { hasBooking: false, handedOff: true }, []],
    [`${BOOKED} ${HANDED}`, { hasBooking: true, handedOff: false }, ["handoff"]],
    ["Which area are you looking in?", { hasBooking: false, handedOff: false }, []],
  ])("%j with %j → %j", (reply, facts, expected) => {
    expect(findFalseClaims(reply, facts).map((claim) => claim.kind)).toEqual(expected);
  });
});
