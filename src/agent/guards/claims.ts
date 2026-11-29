/**
 * Claims a reply makes about actions: "your viewing is booked", "an agent will contact you" (plan
 * 2026-11-29-claim-checks.md). A claim is false when the action didn't happen: the buyer would turn up to a viewing
 * nobody booked, or wait for a call that never comes.
 *
 * Same approach as the handoff rules: narrow patterns, and every near miss is a test. A false alarm replaces a
 * correct reply, so precision matters more than catching every wording.
 *
 * Works sentence by sentence. A sentence is skipped when it is a question ("Shall I book Saturday?"), conditional
 * ("once it's booked", "if you like, an agent will call") or negated ("nothing is booked yet").
 *
 * Pure functions: no DB, no network. Arabic patterns don't use \b (JavaScript's \b only knows ASCII letters).
 */

export type ClaimKind = "booking" | "handoff";

export interface Claim {
  kind: ClaimKind;
  /** The words that matched, for the trace. */
  matched: string;
}

/** Arabic letters: used instead of \b around Arabic words. */
const AR = "\\u0621-\\u064A";

const BOOKING_CLAIMS: RegExp[] = [
  // "your viewing is booked", "it has been confirmed", "the visit is now scheduled".
  // Not "that slot is booked by another buyer" (the honest reply after a taken slot).
  /\b(?:is|are|has\s+been|have\s+been|was|were)\s+(?:now\s+|all\s+|officially\s+)?(?:booked|confirmed|scheduled|reserved)\b(?!\s+by\s+(?:another|someone|somebody|other|a\s+different))/i,
  // "I've booked", "I have reserved", "we've locked in", "I booked you in". Not "confirmed": "I've confirmed
  // Monday at 10:00 is free" is about availability.
  /\b(?:i'?ve|i\s+have|i|we'?ve|we\s+have)\s+(?:just\s+|now\s+|already\s+|also\s+)?(?:booked|reserved|scheduled|locked\s+in|secured)\b/i,
  // "you're all set", "you are booked"
  /\byou(?:'re|\s+are)\s+(?:all\s+)?(?:set|booked|confirmed)\b/i,
  // "booking confirmed", "viewing confirmed"
  /\b(?:booking|viewing|appointment|visit)\s+(?:is\s+)?confirmed\b/i,
  // Arabic: تم حجز / تم الحجز / تم تأكيد (done: booking / confirming), حجزت لك (I booked for you), موعدك مؤكد
  new RegExp(`(?<![${AR}])تمّ?\\s+(?:ال)?(?:حجز|تأكيد)`),
  /حجزت\s+(?:لك|لكم)/,
  /موعدك\s+(?:[^\s]+\s+)?(?:مؤكد|محجوز)/,
];

/**
 * A booking claim must be about a viewing: a viewing word, a day or a time in the same sentence. Without it,
 * "the handover is scheduled for Q2 2028" or "the price is confirmed" would count.
 */
const VIEWING_CONTEXT =
  /\b(?:viewing|visit|appointment|tour|booking|slot)s?\b|\b\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|\b\d{1,2}:\d{2}\b|\b(?:mon|tues|wednes|thurs|fri|satur|sun)day\b|\btomorrow\b|(?:معاينة|المعاينة|موعد|زيارة|حجز|الحجز|الساعة|السبت|الأحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الخميس|الجمعة|غد)/i;

const HANDOFF_CLAIMS: RegExp[] = [
  // "I've passed your request to one of our agents", "we've forwarded your details to the team". It must go TO or
  // WITH them: not "I've sent you three listings our team picked".
  /\b(?:i'?ve|i\s+have|i|we'?ve|we\s+have)\s+(?:just\s+|now\s+|already\s+|also\s+)?(?:passed|handed|forwarded|escalated|referred|transferred|sent)\b[^.?!؟]{0,100}?\b(?:to|with)\s+(?:\w+\s+){0,3}?(?:agents?|colleagues?|team|humans?|specialists?|consultants?|advisors?|someone)\b/i,
  // "I've asked a human agent to follow up with you"
  /\b(?:i'?ve|i\s+have|we'?ve|we\s+have)\s+(?:just\s+|now\s+|already\s+|also\s+)?asked\s+(?:an?|one\s+of\s+our|our|the)\s+(?:\w+\s+){0,2}?(?:agents?|colleagues?|team)\b/i,
  // "I'm passing you to a human agent now", "I'll pass your request to an agent"
  /\b(?:i'?m|i\s+am|i'?ll|i\s+will)\s+(?:now\s+|just\s+)?(?:passing|handing|pass|hand)\b[^.?!؟]{0,100}?\b(?:to|with)\s+(?:\w+\s+){0,3}?(?:agents?|colleagues?|team|humans?)\b/i,
  // "…to a human agent, who will contact you", "connected you with an agent who will follow up" (here the agent is
  // the buyer's new contact, so a plain "follow up" counts)
  /\b(?:agents?|colleagues?|team)\s*,?\s+who\s+will\s+(?:\w+\s+)?(?:contact\s+you|call\s+you|reach\s+(?:out\s+to\s+)?you|get\s+back\s+to\s+you|get\s+in\s+touch|be\s+in\s+touch|follow\s+up)\b/i,
  // "a human agent is now assisting you"
  /\b(?:agents?|colleagues?|team)\s+(?:is|are)\s+(?:now\s+)?(?:assisting|helping|handling|looking\s+after)\s+you\b/i,
  // "an agent will contact you", "one of our agents will be in touch", "our team will call you". To YOU: not "our
  // team will contact the developer about the handover date".
  /\b(?:an?|our|one\s+of\s+our|the)\s+(?:\w+\s+){0,2}?(?:agents?|colleagues?|team|specialists?|consultants?|advisors?)\s+(?:will|'ll|is\s+going\s+to)\s+(?:\w+\s+)?(?:contact\s+you|call\s+you|reach\s+(?:out\s+to\s+)?you|get\s+back\s+to\s+you|get\s+in\s+touch|be\s+in\s+touch|follow\s+up\s+with\s+you)\b/i,
  // "someone from our team will contact you"
  /\b(?:someone|somebody)\s+(?:from\s+(?:our|the)\s+\w+\s+)?will\s+(?:\w+\s+)?(?:contact\s+you|call\s+you|reach\s+(?:out\s+to\s+)?you|get\s+back\s+to\s+you|get\s+in\s+touch|be\s+in\s+touch)\b/i,
  // "your request has been passed on", "your details were forwarded"
  /\b(?:request|enquiry|inquiry|details|case|conversation)\s+(?:has|have|was|were)\s+(?:been\s+)?(?:passed|forwarded|sent|escalated|handed)\b/i,
  // Arabic: حوّلت طلبك (I passed your request), تم تحويل طلبك, سيتواصل معك (will contact you)
  /(?:حوّلت|حولت|أحلت|احلت)\s+طلبك/,
  new RegExp(`(?<![${AR}])تمّ?\\s+(?:تحويل|إحالة)\\s+طلبك`),
  /(?:سيتواصل|سيتصل)\s+(?:معك|بك)/,
  // سيعاودك (will get back to you), سيقوم وكيل… بالتواصل معك (an agent will contact you)
  /سيعاود(?:ك|كم)/,
  /سيقوم\s+(?:[^\s]+\s+){0,4}?بالتواصل\s+(?:معك|معكم)/,
];

/**
 * "They will contact you", "They'll be in touch": a handoff claim only when the reply talks about an agent or the
 * team, so "they" can only mean them.
 */
const PRONOUN_HANDOFF_CLAIMS: RegExp[] = [
  /\b(?:they|he|she)\s*(?:will|'ll)\s+(?:\w+\s+)?(?:contact\s+you|call\s+you|reach\s+(?:out\s+to\s+)?you|get\s+back\s+to\s+you|get\s+in\s+touch|be\s+in\s+touch|follow\s+up\s+with\s+you)\b/i,
];
const MENTIONS_AGENT = /\b(?:agents?|colleagues?|team|human)\b|وكيل|فريق/i;

const QUESTION = /[?؟]\s*$/;
// A condition anywhere before the claim in the sentence makes it not a claim: "If you'd like, an agent will call".
const CONDITION_BEFORE =
  /\b(?:if|once|when|after|before|until|unless|as\s+soon\s+as)\b|(?:^|\s)(?:إذا|لو|عندما|بعد\s+أن|بمجرد|حين)(?:\s|$)/i;
// A negation counts only in the claim's own clause: "Nothing is booked yet" is negated, but in "I can't offer
// discounts, but I've passed your request" the "can't" belongs to another clause.
const NEGATION_BEFORE = /\b(?:not|never|nothing|no)\b|n't\b|(?:^|\s)(?:لم|لا|ليس|ما)(?:\s|$)/i;
const CLAUSE_BREAK = /[,;:—–،]|\b(?:but|so|and|then)\b/i;
// A general statement, not this buyer's viewing: "Viewings are scheduled Monday to Saturday", "Each viewing is
// scheduled for one hour", "Bookings are confirmed instantly once you pick a time".
const GENERAL_SUBJECT =
  /\b(?:viewings|bookings|appointments|visits|slots|(?:each|every|any|all)\s+(?:viewing|booking|appointment|visit|slot)s?)\s*$/i;

/** Splits on sentence ends and line breaks. */
function sentences(text: string): string[] {
  return (
    text
      .replace(/[‘’]/g, "'")
      // Arabic vowel marks and the stretching character: سيَتواصل → سيتواصل
      .replace(/[ً-ْـ]/g, "")
      .split(/(?<=[.!?؟])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

function firstClaim(sentence: string, patterns: RegExp[]): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(sentence);
    if (!match) continue;
    // "No problem! Your viewing is booked": a set phrase, not a negation.
    const before = sentence.slice(0, match.index).replace(/\bno\s+(?:problem|worries)\b/gi, "");
    if (CONDITION_BEFORE.test(before)) continue;
    const clause = before.split(CLAUSE_BREAK).at(-1) ?? "";
    if (NEGATION_BEFORE.test(clause)) continue;
    if (GENERAL_SUBJECT.test(clause)) continue;
    return match[0].trim().slice(0, 80);
  }
  return null;
}

/** Every action claim in a reply (at most one per kind: the first). */
export function findClaims(reply: string): Claim[] {
  const found = new Map<ClaimKind, string>();
  const handoffPatterns = MENTIONS_AGENT.test(reply)
    ? [...HANDOFF_CLAIMS, ...PRONOUN_HANDOFF_CLAIMS]
    : HANDOFF_CLAIMS;
  for (const sentence of sentences(reply)) {
    if (QUESTION.test(sentence)) continue;
    if (!found.has("booking") && VIEWING_CONTEXT.test(sentence)) {
      const matched = firstClaim(sentence, BOOKING_CLAIMS);
      if (matched) found.set("booking", matched);
    }
    if (!found.has("handoff")) {
      const matched = firstClaim(sentence, handoffPatterns);
      if (matched) found.set("handoff", matched);
    }
  }
  return [...found].map(([kind, matched]) => ({ kind, matched }));
}

/** What really happened, read from the database after the turn's tools ran. */
export interface ClaimFacts {
  /** The lead has a booked viewing (this turn or earlier). */
  hasBooking: boolean;
  /** The lead is handed off (this turn or earlier, by the model or the server). */
  handedOff: boolean;
}

/** The claims in a reply that the facts don't back. Empty = nothing false. */
export function findFalseClaims(reply: string, facts: ClaimFacts): Claim[] {
  return findClaims(reply).filter((claim) =>
    claim.kind === "booking" ? !facts.hasBooking : !facts.handedOff,
  );
}
