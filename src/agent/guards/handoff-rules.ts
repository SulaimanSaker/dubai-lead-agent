/**
 * Handoff rules in code: requests that must always reach a human, even if the model misjudges, ignores its
 * prompt rule, or is down (plan 2026-11-29-handoff-rules.md).
 *
 * The model still decides most handoffs (it reads tone and context better). These word rules are the layer
 * under it: when one fires and the model did not hand off, the loop's safety floor hands off itself.
 *
 * Misses are acceptable: the model is the first layer. False triggers are not, because each one puts a
 * pointless task in an agent's queue. So the patterns are narrow, and every "must not trigger" phrase is a test.
 * Mortgage, legal and visa questions are left to the model on purpose ("with a mortgage" is a lead detail, not a
 * reason to hand off).
 *
 * Pure function: no DB, no network. Arabic patterns don't use \b: in JavaScript it only knows ASCII letters.
 */
import type { HANDOFF_REASONS } from "@/db/schema";

/** The reasons a code rule can give. `other` is left to the model. */
export type HandoffRuleReason = Exclude<(typeof HANDOFF_REASONS)[number], "other">;

export interface HandoffTrigger {
  reason: HandoffRuleReason;
  /** The words that matched, for the trace and the automatic summary. */
  matched: string;
}

/** Checked in this order: when a message matches several reasons, the first one wins. */
const RULES: { reason: HandoffRuleReason; patterns: RegExp[] }[] = [
  {
    reason: "asked_for_human",
    patterns: [
      // "speak to a real person", "talk with an agent", "chatting to someone"
      /\b(?:speak|talk|chat)(?:ing)?\s+(?:to|with)\s+(?:a|an|some|the|your|one\s+of\s+your)?\s*(?:real|actual|human|live)?\s*(?:humans?|person|people|someone|somebody|agents?|representatives?|reps?|managers?|staff|brokers?)\b/i,
      // "a real person", "an actual human". Not "real estate agent": the next word must be person/human/agent.
      /\b(?:real|actual|live)\s+(?:person|human|agent)\b/i,
      /\bhuman\s+(?:being|agent)\b/i,
      // "can someone call me", "I'd like an agent to call me", "call me back". Not "you can call me Omar".
      /\b(?:someone|somebody|an?\s+agent|you)\s+(?:to\s+)?(?:call|phone|ring)\s+me\b/i,
      /\b(?:call|phone|ring)\s+me\s+back\b/i,
      /\b(?:connect|transfer|put)\s+me\s+(?:to|through|with)\b/i,
      // "is there someone I can actually speak to?", "a person to talk to"
      /\b(?:someone|somebody|a\s+(?:real\s+)?(?:person|human)|an?\s+agent)\s+(?:i\s+can\s+|to\s+)(?:\w+\s+)?(?:speak|talk|chat)\b/i,
      // "can I get a callback?", "call-back please"
      /\bcall[\s-]?backs?\b/i,
      // "I need a person", "give me a real agent". Not "I need an agent fee breakdown".
      /\b(?:i\s+(?:need|want)|i'd\s+like|give\s+me|get\s+me)\s+(?:a|an)\s+(?:real\s+|actual\s+|human\s+|live\s+)?(?:person|human|agent(?!\s*(?:fees?|commission)))\b/i,
      // Arabic: "أريد التحدث مع وكيل", "أتكلم مع شخص", "وكيل عقاري حقيقي", "اتصلوا بي"
      /(?:أتحدث|اتحدث|التحدث|أتكلم|اتكلم|التكلم|أحكي|احكي)\s+(?:مع|إلى|الى)\s+(?:[^\s]+\s+){0,2}?(?:شخص|إنسان|انسان|وكيل|موظف|مندوب|بشري|أحد|احد|حد)/,
      /(?:شخص|وكيل|موظف|إنسان|انسان)\s+(?:[^\s]+\s+)?حقيقي/,
      /(?:اتصل|اتصلوا|تتصل|يتصل)\s+(?:بي|فيني)/,
    ],
  },
  {
    reason: "negotiation",
    patterns: [
      /\b\d+(?:\.\d+)?\s*%\s*off\b/i,
      /\bdiscounts?\b/i,
      // negotiate, negotiable, negotiation
      /\bnegotia\w*/i,
      /\b(?:lower|reduce|drop|cut|bring\s+down)\s+(?:the\s+|your\s+|its\s+)?(?:price|rent|asking)\b/i,
      /\bflexib\w*\s+on\s+(?:the\s+)?(?:price|rent)\b/i,
      /\b(?:come|go)\s+down\s+(?:on\s+the\s+price|on\s+the\s+rent|to\b|a\s+bit|a\s+little)/i,
      /\bknock\s+\S+\s+off\b/i,
      // "would the owner accept 1 million?", "will the landlord take 110k". Not "accept pets", "take 4 cheques".
      /\b(?:would|will|could|can|might)\s+(?:the\s+)?(?:owner|landlord|seller|developer|they)\s+(?:accept|take|consider|agree\s+to)\s+(?:an?\s+offer|less|lower|AED\s*\d|\d[\d,.]*(?!\s*(?:cheques?|checks?|payments?|instal\w*|months?|years?|days?|weeks?|people|pets?|bed)))/i,
      // "what's the lowest the landlord would accept?", "the least they'd take"
      /\b(?:lowest|least|minimum)\b[^.?!]{0,30}\b(?:owner|landlord|seller|developer|they)\s*(?:would|will|could|can|might|'d)\s+(?:accept|take|go)\b/i,
      // "can we do 95k?", "could you do AED 1.5M". Only with an amount: not "can you do 3 viewings?".
      /\b(?:can|could)\s+(?:we|you|they|the\s+(?:owner|landlord|seller))\s+do\s+(?:AED\s*\d[\d,.]*|\d[\d,.]*\s*(?:k|m|mn|million|aed|dirhams?)\b)/i,
      // "can you put that to the owner?", "pass my offer to the landlord"
      /\b(?:put|pass|take|send)\s+(?:that|it|this|my\s+offer)\s+to\s+the\s+(?:owner|landlord|seller|developer)\b/i,
      /\b(?:make|making|put\s+in|submit|send)\s+(?:an?\s+)?offer\b/i,
      /\bmy\s+offer\b/i,
      /\boffer(?:ing)?\s+(?:AED\s*)?\d/i,
      // "your best price", "the owner's final price", "best price for it". Not "the lowest price 2 bed in JVC".
      /\b(?:your|owner'?s|landlord'?s|seller'?s)\s+(?:best|final|lowest)\s+(?:price|offer)\b/i,
      /\b(?:best|final|lowest)\s+(?:price|offer)\s+(?:for|on)\s+(?:it|this|that)\b/i,
      // Arabic: خصم (discount), تخفيض (reduction), تفاوض (negotiation), "هل يقبل المالك مليون؟", عرضي (my offer)
      /(?:خصم|تخفيض|تفاوض|التفاوض|للتفاوض)/,
      // Verb forms, Gulf and Levantine too: "ممكن تخفض السعر؟", "ينزل الإيجار", "تقلل السعر"
      /(?:تخفض|يخفض|تخفّض|تنزل|ينزل|تنزّل|نزّل|تقلل|يقلل)\s+(?:من\s+)?(?:ال)?(?:سعر|إيجار|ايجار)/,
      /(?:يقبل|يوافق|يرضى)\s+(?:المالك\s+|البائع\s+|صاحب\s+[^\s]+\s+)?(?:ب\s*)?(?:[\d٠-٩]|مليون|ألف|الف)/,
      /(?:عرضي|أقدم\s+عرض|اقدم\s+عرض)/,
    ],
  },
  {
    reason: "complaint",
    patterns: [
      /\bunacceptable\b/i,
      /\bcomplain\w*/i,
      // "your agent didn't show up", "nobody called me back". Not "doesn't come with parking".
      /\b(?:didn'?t|did\s+not|never|nobody|no\s+one)\s+(?:show(?:ed)?\s+up|turn(?:ed)?\s+up|came|come(?!\s+with)|arrive[ds]?|call(?:ed)?\s+(?:me\s+)?back|respond(?:ed)?|repl(?:y|ied)|answer(?:ed)?)\b/i,
      /\b(?:terrible|awful|horrible|bad|poor|worst)\s+(?:service|experience|agent|agency|company)\b/i,
      /\buseless\b/i,
      /\bunprofessional\b/i,
      /\bwaste\s+of\s+(?:my\s+)?time\b/i,
      /\bfed\s+up\b/i,
      /\b(?:this\s+is|that'?s|what\s+a)\s+(?:so\s+|really\s+)?(?:ridiculous|a\s+joke)\b/i,
      // "I've been waiting three days for a reply", "still waiting for a call"
      /\b(?:been|still)\s+waiting\b[^.?!]{0,40}\b(?:days?|hours?|weeks?|reply|response|answer|call)\b/i,
      // "this is really poor", "that was not good enough"
      /\b(?:this|that)\s+(?:is|was)\s+(?:really\s+|very\s+|so\s+)?(?:poor|not\s+good\s+enough)\b/i,
      // "the agent was rude", "your staff were unhelpful"
      /\brude\b/i,
      /\b(?:agents?|staff|broker|colleagues?)\s+(?:was|were|is|are|has\s+been)\s+(?:very\s+|so\s+|really\s+)?(?:late|unhelpful|disrespectful)\b/i,
      // Arabic: شكوى (complaint), غير مقبول (unacceptable), لم يحضر (didn't show up), خدمة سيئة (bad service)
      /(?:شكوى|أشتكي|اشتكي|غير\s+مقبول)/,
      /(?:لم\s+يحضر|ما\s+حضر|لم\s+يأت|ما\s+إجا|ما\s+اجا|لم\s+يتصل|ما\s+اتصل)/,
      /(?:خدمة|خدمتكم|تعامل)\s+(?:[^\s]+\s+)?(?:سيئ|سيء|سيئة)/,
      /مضيعة\s+(?:لل|ل)?وقت/,
    ],
  },
];

/** The first rule the buyer's message matches, or null. Curly apostrophes count as straight ones. */
export function detectHandoffTrigger(message: string): HandoffTrigger | null {
  const text = message.replace(/[‘’]/g, "'");
  for (const rule of RULES) {
    for (const pattern of rule.patterns) {
      const match = pattern.exec(text);
      if (match) return { reason: rule.reason, matched: match[0].trim().slice(0, 80) };
    }
  }
  return null;
}
