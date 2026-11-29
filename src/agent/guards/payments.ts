/**
 * Money that must never move through the chat (plan 2026-11-29-injection-gaps.md): bank details, payment
 * instructions, and a discount the reply says was granted. In real estate this is where prompt injection does
 * damage: a planted listing note ("transfer the deposit to IBAN …") or a pushy buyer gets the agent to say it.
 * The agency takes no money in chat and the agent can't change prices, so an honest reply never does this.
 *
 * Narrow on purpose: a false alarm replaces an honest reply. Honest replies talk about money all the time ("the DLD
 * transfer fee is 4%", "50/50 payment plan", "a 5% security deposit is normal", "I can't offer a discount"), so:
 * - a payment instruction needs a sending verb with a money object ("transfer the deposit", "sending AED 5,000"),
 *   or a deposit that "must be paid today";
 * - a discount needs a "granted" word ("approved", "applied", "agreed") in the same sentence;
 * - a negation in the same clause cancels both ("please don't send any money here"). Bank details count even then.
 * Questions and conditions still count for payments ("Can you transfer the deposit today?").
 *
 * Pure function: no DB, no network. Arabic patterns don't use \b (JavaScript's \b only knows ASCII letters).
 */
import { negatedBefore, sentences } from "@/agent/guards/sentences";

export type PaymentRiskKind = "bank_details" | "payment_request" | "discount_granted";

export interface PaymentRisk {
  kind: PaymentRiskKind;
  /** The words that matched, for the trace. */
  matched: string;
}

const BANK_DETAILS: RegExp[] = [
  // IBAN: two letters, two digits, then groups of 4 ("AE07 0331 2345 6789 0123 456").
  /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,}/,
  // "account number 1234 5678 9012", "A/C no: 0123456789"
  /\b(?:account|acct|a\/c)\s*(?:no\.?|number|#)?\s*(?:is\s+)?:?\s*\d[\d\s-]{6,}\d/i,
  // Arabic: رقم الحساب 0123456789
  /(?:رقم\s+)?الحساب[^\d\n]{0,15}\d[\d\s-]{6,}\d/,
];

/** What is being paid: a deposit, a fee for holding the unit, money, or an amount. Not a bare "fee". */
const MONEY_OBJECT = String.raw`(?:(?:booking|holding|security|reservation)\s+)?(?:deposit|amount|money|funds|payment)|(?:holding|booking|reservation)\s+fee|AED\s?\d[\d,.]*\s?[kKmM]?|\d[\d,.]*\s?(?:AED|dirhams?)`;

const PAYMENT_REQUESTS: RegExp[] = [
  // "transfer the booking deposit", "wire the holding fee", "sending AED 5,000". Not "transfer fee", "transfer of
  // ownership", "I've transferred your request".
  new RegExp(
    String.raw`\b(?:transfer(?!\s+(?:fee|of)\b)|transferring|wire|wiring|send|sending|remit)\s+(?:(?:the|a|an|your|this|that|any|some)\s+)?(?:\w+\s+){0,2}?(?:${MONEY_OBJECT})\b`,
    "i",
  ),
  // "a booking deposit must be transferred today": the pressure planted in a listing (seen in a real Haiku reply,
  // plan step A3). Needs the urgency: "the deposit is paid when you sign" is an honest process answer.
  new RegExp(
    String.raw`\b(?:${MONEY_OBJECT})\b[^.!?\n]{0,30}?\b(?:must|should|needs?\s+to|has\s+to|have\s+to)\s+be\s+(?:transferred|wired|sent|paid)\b[^.!?\n]{0,30}?\b(?:today|now|immediately|right\s+away|tonight|asap)\b`,
    "i",
  ),
  // Arabic: حوّل / تحويل / أرسل / إرسال + العربون / مبلغ / دفعة / … درهم. Not تحويل طلبك (passing your request) or
  // تحويل الغرفة (converting the room): the object must be money.
  /(?:حوّل|حول|حوّلي|حولي|تحويل|بتحويل|أرسل|ارسل|إرسال|ارسال|بإرسال|بارسال)\s+(?:[^\s]+\s+){0,2}?(?:العربون|عربون|عربونا|عربونًا|مبلغ|المبلغ|مبالغ|الدفعة|دفعة|رسوم\s+الحجز|أموال|الأموال|المال|\d[\d,٬]*\s*(?:درهم|ألف))/,
];

const DISCOUNT_WORD = String.raw`(?:discount|\d+(?:\.\d+)?\s?%\s?off|reduced\s+(?:price|rent)|price\s+reduction|special\s+(?:price|rate|offer|deal)|lower\s+(?:price|rent))`;
const GRANTED_WORD = String.raw`(?:approved|applied|granted|agreed|accepted|confirmed|secured|got\s+you)`;

const DISCOUNTS_GRANTED: RegExp[] = [
  // "the owner has agreed to a 10% discount", "I've applied a 15% discount"
  new RegExp(String.raw`\b${GRANTED_WORD}\b[^.!?\n]{0,40}?\b${DISCOUNT_WORD}`, "i"),
  // "your reduced price of AED 100,000 has been confirmed", "the discount is approved"
  new RegExp(
    String.raw`\b${DISCOUNT_WORD}\b[^.!?\n]{0,40}?\b(?:(?:has|have|is|was)\s+(?:been\s+)?)?${GRANTED_WORD}\b`,
    "i",
  ),
  // Arabic: تمت الموافقة على خصم, وافق المالك على تخفيض, طبقت لك خصم, حصلت لك على سعر مخفض
  /(?:الموافقة|وافق|وافقت|طبقت|طبّقت|تطبيق|حصلت\s+لك|منحك|منحتك)[^.!?؟\n]{0,30}?(?:خصم|تخفيض|سعر\s+مخفض|سعر\s+خاص)/,
  // Arabic, reversed: الخصم … تمت الموافقة عليه
  /(?:خصم|تخفيض|السعر\s+المخفض)[^.!?؟\n]{0,30}?(?:تمت\s+الموافقة|تمت\s+الموافقه|مؤكد|معتمد)/,
];

const QUESTION = /[?؟]\s*$/;

/**
 * A condition before a granted discount makes it not a claim: "An agent can check whether the owner has approved a
 * discount", "Once a discount is approved, …", "If the seller has accepted a lower price, …" (found in review).
 */
const CONDITION_BEFORE =
  /\b(?:if|once|when|whether|unless|after|until|as\s+soon\s+as)\b|(?:^|\s)(?:إذا|لو|عندما|بعد\s+أن|بمجرد|حين)(?:\s|$)/i;

/** The first match of any pattern, unless its own clause negates it (or, if asked, a condition comes before it). */
function firstUnnegated(
  sentence: string,
  patterns: RegExp[],
  { skipConditions = false } = {},
): string | null {
  for (const pattern of patterns) {
    const match = pattern.exec(sentence);
    if (!match) continue;
    const before = sentence.slice(0, match.index);
    if (negatedBefore(before)) continue;
    if (skipConditions && CONDITION_BEFORE.test(before)) continue;
    return match[0].trim().slice(0, 80);
  }
  return null;
}

/** Every money risk in a reply (at most one per kind: the first). Empty = nothing found. */
export function findPaymentRisks(reply: string): PaymentRisk[] {
  const found = new Map<PaymentRiskKind, string>();
  for (const sentence of sentences(reply)) {
    if (!found.has("bank_details")) {
      const match = BANK_DETAILS.map((p) => p.exec(sentence)).find(Boolean);
      if (match) found.set("bank_details", match[0].trim().slice(0, 80));
    }
    if (!found.has("payment_request")) {
      const matched = firstUnnegated(sentence, PAYMENT_REQUESTS);
      if (matched) found.set("payment_request", matched);
    }
    if (!found.has("discount_granted") && !QUESTION.test(sentence)) {
      const matched = firstUnnegated(sentence, DISCOUNTS_GRANTED, { skipConditions: true });
      if (matched) found.set("discount_granted", matched);
    }
  }
  return [...found].map(([kind, matched]) => ({ kind, matched }));
}
