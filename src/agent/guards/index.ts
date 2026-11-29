/**
 * Guardrails checked in code, after the model writes its reply. See src/agent/CLAUDE.md.
 *
 *   money.ts         find amounts in text ("AED 1.2M", "115k", Arabic)
 *   price-guard.ts   which of those amounts no tool returned (ADR 0009)
 *   safe-replies.ts  fixed replies in the buyer's language
 *   handoff-rules.ts buyer messages that must always reach a human (checked before the loop)
 *   claims.ts        "your viewing is booked" / "an agent will contact you": did it really happen?
 */
export {
  findClaims,
  findFalseClaims,
  type Claim,
  type ClaimFacts,
  type ClaimKind,
} from "@/agent/guards/claims";
export {
  detectHandoffTrigger,
  type HandoffRuleReason,
  type HandoffTrigger,
} from "@/agent/guards/handoff-rules";
export { findMoneyAmounts, type MoneyAmount } from "@/agent/guards/money";
export { findInventedPrices, priceCorrectionNote } from "@/agent/guards/price-guard";
export { safeReply, type SafeReplyKind } from "@/agent/guards/safe-replies";
