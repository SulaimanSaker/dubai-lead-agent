/**
 * Guardrails checked in code, after the model writes its reply. See src/agent/CLAUDE.md.
 */

export interface MoneyAmount {
  /** The text as written, e.g. "AED 1.2M". */
  raw: string;
  /** The amount in AED. */
  value: number;
}

const NUM = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?`;
const GROUPED = String.raw`\d{1,3}(?:,\d{3})+`;
const END = String.raw`(?![\w²])`;
/**
 * Arabic "thousand" / "million" words, with and without hamza (ألف / الف, آلاف / ألاف / الاف) and with tanween
 * (ألفًا, ألفاً). Found 2026-11-21 by a held-out eval: "70 ألف درهم" (70 thousand dirhams) was not read as money, so
 * an Arabic reply could confirm a made-up price. Not covered: amounts written only in words ("مليون درهم",
 * "مليونين") and dual forms; the agent writes prices as digits.
 */
const AR_THOUSAND = "ألفا|ألف|الفا|الف|آلاف|ألاف|الاف";
const AR_MILLION = "ملايين|مليونا|مليون";
/**
 * After an Arabic word: optional diacritics (the tanween in ألفًا / ألفاً), then no further Arabic letter, so
 * ألفاظ ("words"), مليونير ("millionaire"), ألفية and الفيلا ("the villa") are not read as amounts. `\w` alone only
 * stops at ASCII letters.
 */
const AR_END = String.raw`[ً-ْ]*(?![\w²ء-ي])`;
const AR_WORD = String.raw`(?:${AR_THOUSAND}|${AR_MILLION})${AR_END}`;
/** Next to a currency, "m" means million ("AED 1.5m"). */
const SUFFIX = String.raw`\s?(?:(?:[kK]|thousand|mn|million|[mM])${END}|${AR_WORD})`;
/** Without a currency, lowercase "m" is usually metres ("500m from the beach"), so only "M" counts. */
const BARE_SUFFIX = String.raw`\s?(?:(?:[kK]|M|mn|million)${END}|${AR_WORD})`;
const IS_THOUSAND = new RegExp(`^(?:k|thousand|${AR_THOUSAND})$`);
/** "ألفًا" → "ألفا", so the unit can be looked up without its diacritics. */
const stripDiacritics = (text: string) => text.replace(/[ً-ْ]/g, "");
const CURRENCY = String.raw`(?:AED|Aed|aed|DHS|Dhs?\.?|dhs?\.?|[Dd]irhams?|درهم)`;

/**
 * Money in text: "AED 115,000", "AED1.2M", "1.2 million AED", "115k dirhams", a bare "120k" / "1.2M",
 * or a bare comma-grouped amount of 10,000 or more ("95,000/year"). Plain numbers ("2 bed", "10:00",
 * "2026", "500m") are not money.
 */
const MONEY = new RegExp(
  `${CURRENCY}\\s?(${NUM})(${SUFFIX})?` +
    `|(${NUM})(${SUFFIX})?\\s?${CURRENCY}` +
    `|(${NUM})(${BARE_SUFFIX})` +
    `|(${GROUPED})(?!\\.?\\d)`,
  "g",
);

/** Arabic-Indic digits and separators → ASCII, so "١٢٠٬٠٠٠ درهم" is read like "120,000 درهم". */
function normalizeDigits(text: string): string {
  return text
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/٬/g, ",")
    .replace(/٫/g, ".");
}

function toAed(number: string, suffix: string | undefined): number {
  const base = Number.parseFloat(number.replace(/,/g, ""));
  const unit = (suffix ?? "").trim().toLowerCase();
  const factor = IS_THOUSAND.test(stripDiacritics(unit)) ? 1_000 : unit === "" ? 1 : 1_000_000;
  // Two decimals, not whole numbers: "AED 1.5" must not become 2.
  return Math.round(base * factor * 100) / 100;
}

export function findMoneyAmounts(text: string): MoneyAmount[] {
  return [...normalizeDigits(text).matchAll(MONEY)].flatMap((match) => {
    if (match[7] !== undefined) {
      const value = toAed(match[7], undefined);
      return value >= 10_000 ? [{ raw: match[0], value }] : [];
    }
    const number = match[1] ?? match[3] ?? match[5] ?? "0";
    const suffix = match[2] ?? match[4] ?? match[6];
    return [{ raw: match[0].trim(), value: toAed(number, suffix) }];
  });
}

/** A structured money field: `priceAed`, `budgetAed`, … (every tool returns money only in such fields). */
const MONEY_FIELD = /Aed$/;

/**
 * The trusted amounts in one tool result: number values of `*Aed` fields, at any depth. Numbers inside text
 * (a listing's description, which anyone can write) are NOT trusted, so planted text like "the owner approved
 * AED 89,000" can't make its own price allowed. A result that isn't JSON gives nothing.
 */
function trustedAmounts(result: string): number[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(result);
  } catch {
    return [];
  }
  const found: number[] = [];
  const walk = (value: unknown, key: string) => {
    // Rounded like the reply's amounts (toAed), so the two sides compare the same way.
    if (typeof value === "number" && MONEY_FIELD.test(key))
      found.push(Math.round(value * 100) / 100);
    else if (Array.isArray(value)) value.forEach((item) => walk(item, key));
    else if (value !== null && typeof value === "object") {
      for (const [childKey, child] of Object.entries(value)) walk(child, childKey);
    }
  };
  walk(parsed, "");
  return found;
}

/**
 * Amounts in the reply that no tool returned in this conversation.
 * The buyer's own budget is allowed once saved, because update_lead returns it. A number that only the
 * buyer said ("Is L02 really 80k?") is NOT a source: the model must not confirm it without a tool. Neither is
 * an amount inside a tool's free text (ADR 0009): only `*Aed` fields count.
 */
export function findInventedPrices(reply: string, toolResults: readonly string[]): MoneyAmount[] {
  const allowed = new Set(toolResults.flatMap(trustedAmounts));
  return findMoneyAmounts(reply).filter((amount) => !allowed.has(amount.value));
}

/**
 * Prompt v1's note for the retry after a draft had invented prices. Each prompt version has its own
 * (`PromptVersion.priceCorrection`), because the note is an instruction to the model.
 */
export function priceCorrectionNote(invented: readonly MoneyAmount[]): string {
  return (
    `Correction: your draft reply mentioned ${invented.map((a) => a.raw).join(", ")}, which no tool returned. ` +
    "Rewrite the reply using only prices exactly as the tools returned them (yearly for rent), " +
    "or call a tool to get the price."
  );
}

const ARABIC = /[؀-ۿ]/;

export type SafeReplyKind = "price_check" | "error" | "refusal" | "handoff";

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
};

/** A fixed, safe reply in the buyer's language (Arabic if their message has Arabic letters). */
export function safeReply(kind: SafeReplyKind, buyerMessage: string): string {
  const texts = SAFE_REPLIES[kind];
  return ARABIC.test(buyerMessage) ? texts.ar : texts.en;
}
