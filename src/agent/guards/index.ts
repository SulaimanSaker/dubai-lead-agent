/**
 * Guardrails checked in code, after the model writes its reply. See src/agent/CLAUDE.md.
 *
 *   money.ts         find amounts in text ("AED 1.2M", "115k", Arabic)
 *   price-guard.ts   which of those amounts no tool returned (ADR 0009)
 *   safe-replies.ts  fixed replies in the buyer's language
 */
export { findMoneyAmounts, type MoneyAmount } from "@/agent/guards/money";
export { findInventedPrices, priceCorrectionNote } from "@/agent/guards/price-guard";
export { safeReply, type SafeReplyKind } from "@/agent/guards/safe-replies";
