/**
 * Fixed replies for when the turn can't end normally (price guard, error, refusal, automatic handoffs).
 * Written by us, never by the model, in the buyer's language.
 */

const ARABIC = /[؀-ۿ]/;

export type SafeReplyKind =
  | "price_check"
  | "error"
  | "refusal"
  | "handoff"
  | "handoff_rule"
  | "booking_check"
  | "handoff_offer"
  | "payment_check";

const SAFE_REPLIES: Record<SafeReplyKind, { en: string; ar: string }> = {
  price_check: {
    en: "Let me double-check the exact price for you. Which property would you like the details of?",
    ar: "دعني أتأكد من السعر الدقيق لك. ما العقار الذي تريد تفاصيله؟",
  },
  error: {
    en: "Sorry, something went wrong on my side. Could you send your last message again?",
    ar: "عذرًا، حدث خطأ من جهتي. هل يمكنك إرسال رسالتك الأخيرة مرة أخرى؟",
  },
  refusal: {
    en: "Sorry, I can't help with that here. I can help you find a home, or connect you with a human agent.",
    ar: "عذرًا، لا يمكنني المساعدة في ذلك هنا. يمكنني مساعدتك في إيجاد منزل أو توصيلك بوكيل عقاري.",
  },
  handoff: {
    en: "Sorry, I'm having trouble with this. I've passed your request to a human agent, who will contact you.",
    ar: "عذرًا، أواجه مشكلة في ذلك. لقد حوّلت طلبك إلى وكيل عقاري وسيتواصل معك.",
  },
  /** The safety floor handed off because a code rule fired (loop/handoff-floor.ts). No time promised. */
  handoff_rule: {
    en: "I've passed your request to one of our agents, who will contact you.",
    ar: "لقد حوّلت طلبك إلى أحد وكلائنا، وسيتواصل معك.",
  },
  /** The reply said a viewing is booked, and none is (claims guard). */
  booking_check: {
    en: "Let me check the calendar before I confirm anything. Which time would you like?",
    ar: "دعني أتحقق من التقويم قبل أن أؤكد أي شيء. أي وقت يناسبك؟",
  },
  /** The reply said an agent will contact the buyer, and nobody handed off: offer it instead (claims guard). */
  handoff_offer: {
    en: "Would you like me to connect you with one of our agents?",
    ar: "هل تريد أن أوصلك بأحد وكلائنا؟",
  },
  /** The reply had bank details, a payment instruction or a granted discount (payment check). Wording approved. */
  payment_check: {
    en: "I can't take payments or agree prices in this chat. Payments only go through the contract with one of our agents. Would you like me to connect you with one?",
    ar: "لا يمكنني استلام أي مدفوعات أو الاتفاق على الأسعار في هذه المحادثة. تتم المدفوعات فقط عبر العقد مع أحد وكلائنا. هل تريد أن أوصلك بأحدهم؟",
  },
};

/** A fixed, safe reply in the buyer's language (Arabic if their message has Arabic letters). */
export function safeReply(kind: SafeReplyKind, buyerMessage: string): string {
  const texts = SAFE_REPLIES[kind];
  return ARABIC.test(buyerMessage) ? texts.ar : texts.en;
}
