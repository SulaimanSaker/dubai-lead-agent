/**
 * The budget check, before `update_lead` runs (guards/stated-budget.ts, plan 2026-11-29-injection-gaps.md).
 *
 * The price guard trusts a saved budget (ADR 0009), so a budget the buyer never wrote is not saved: the tool doesn't
 * run, and the model gets an error result it can read and fix (save the other fields, ask the buyer). This closes
 * the hole where a note planted in a listing gets the model to save a fake budget. It is not counted as tool misuse.
 */
import { budgetStatedByBuyer } from "@/agent/guards";
import type { LlmMessage, LlmToolCall } from "@/agent/llm";
import type { ToolLogEntry, UnstatedBudgetEvent } from "@/agent/loop/types";
import type { TurnTrace } from "@/agent/tracing";

type ToolMessage = Extract<LlmMessage, { role: "tool" }>;

/**
 * The budget an update_lead call wants to save, or null. Read exactly like the tool reads it: `null` / `""` mean
 * "not provided" (`execute` drops them), and anything else goes through `z.coerce.number()`, which is `Number(value)`.
 * So `"89000"`, `[89000]` and `["89000"]` are all 89,000 to the tool, and must be to this check too (found in review).
 * A value the tool would reject (not a positive number) is left to the tool's own validation.
 */
function budgetIn(input: unknown): number | null {
  if (typeof input !== "object" || input === null) return null;
  const value = (input as { budgetAed?: unknown }).budgetAed;
  if (value === undefined || value === null || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

/**
 * If this call would save a budget the buyer never wrote: the error result for the model and the guard event,
 * recorded in the tool log and the trace like a failed tool call. Otherwise null (run the tool as usual).
 */
export function blockUnstatedBudget(
  call: LlmToolCall,
  conversation: readonly LlmMessage[],
  toolLog: ToolLogEntry[],
  trace: TurnTrace,
): { message: ToolMessage; event: UnstatedBudgetEvent } | null {
  if (call.name !== "update_lead" || call.inputError) return null;
  const amountAed = budgetIn(call.input);
  if (amountAed === null) return null;
  const buyerTexts = conversation.flatMap((m) => (m.role === "user" ? [m.text] : []));
  if (budgetStatedByBuyer(amountAed, buyerTexts)) return null;

  const result = {
    ok: false,
    error: "budget_not_stated",
    message:
      `Nothing was saved: the buyer never wrote a budget of ${amountAed}. Save only what the buyer said: call ` +
      "update_lead again without budgetAed if there are other fields, and ask the buyer for their budget.",
  };
  const span = trace.toolCall({ callId: call.id, name: call.name, input: call.input });
  toolLog.push({
    name: call.name,
    input: call.input,
    ok: false,
    error: result.error,
    durationMs: 0,
  });
  span.end({ ok: false, output: result, error: result.error });
  return {
    message: {
      role: "tool",
      callId: call.id,
      name: call.name,
      result: JSON.stringify(result),
      isError: true,
    },
    event: { type: "unstated_budget", amountAed, action: "blocked" },
  };
}
