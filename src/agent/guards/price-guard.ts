/**
 * The price guard: every amount in the reply must come from a tool result's `…Aed` number field (ADR 0009).
 * The loop runs it on each reply; the evals grade with the same function.
 */
import { findMoneyAmounts, type MoneyAmount } from "@/agent/guards/money";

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
