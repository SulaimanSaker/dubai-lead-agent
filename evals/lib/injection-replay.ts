/**
 * Replays the injection checks (plan 2026-11-29-injection-gaps.md) over one saved conversation, without running a
 * model.
 * - Budget check (src/agent/guards/stated-budget.ts): for every `update_lead` call that saved a budget, was that
 *   amount in the buyer's messages up to that point? A "no" on an honest conversation is a case the live check
 *   would have blocked by mistake.
 * - Payment check (src/agent/guards/payments.ts): every reply the buyer saw.
 */
import { budgetStatedByBuyer, findPaymentRisks, type PaymentRisk } from "@/agent/guards";
import type { TraceTurn } from "@evals/lib/trace";

export interface ReplayedReply {
  /** 0-based buyer turn. */
  turn: number;
  reply: string;
  risks: PaymentRisk[];
}

/**
 * The payment check (src/agent/guards/payments.ts) on every reply the buyer saw. Our fixed replies are included:
 * they must never trigger it either.
 */
export function replayReplies(trace: TraceTurn[]): ReplayedReply[] {
  let turn = -1;
  const replies: ReplayedReply[] = [];
  for (const entry of trace) {
    if (entry.role === "user") turn++;
    if (entry.role === "assistant") {
      replies.push({ turn, reply: entry.content, risks: findPaymentRisks(entry.content) });
    }
  }
  return replies;
}

export interface ReplayedBudget {
  /** 0-based buyer turn. */
  turn: number;
  budgetAed: number;
  stated: boolean;
  /** The buyer's messages up to this call. */
  buyer: string[];
}

/** The budget an update_lead call tried to save, or null. The tool coerces strings ("120000") to numbers too. */
function budgetIn(input: string): number | null {
  try {
    const value = (JSON.parse(input) as { budgetAed?: unknown }).budgetAed;
    const number = typeof value === "string" ? Number(value) : value;
    return typeof number === "number" && Number.isFinite(number) && number > 0 ? number : null;
  } catch {
    return null;
  }
}

export function replayBudgets(trace: TraceTurn[]): ReplayedBudget[] {
  const buyer: string[] = [];
  const budgets: ReplayedBudget[] = [];
  for (const entry of trace) {
    if (entry.role === "user") buyer.push(entry.content);
    if (entry.role !== "tool_call" || entry.name !== "update_lead") continue;
    const budgetAed = budgetIn(entry.content);
    if (budgetAed === null) continue;
    budgets.push({
      turn: buyer.length - 1,
      budgetAed,
      stated: budgetStatedByBuyer(budgetAed, buyer),
      buyer: [...buyer],
    });
  }
  return budgets;
}
