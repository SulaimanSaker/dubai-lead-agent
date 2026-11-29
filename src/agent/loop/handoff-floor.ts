/**
 * The safety floor: a code handoff rule fired on the buyer's message (guards/handoff-rules.ts), and when the
 * turn is over nobody has handed off. Then the server hands off itself, whatever happened in the turn: the
 * model ignored its rule, replied "an agent will call you" without calling the tool, or was down.
 *
 * The buyer then gets a fixed reply in their language. The model's draft (if any) is dropped: it was never sent
 * or saved, so nothing already sent is edited (ADR 0006), and a draft that ignored a must-hand-off rule isn't one
 * to trust. The floor never throws: if its own handoff fails, it logs that and the turn ends as it would have.
 */
import { eq } from "drizzle-orm";
import { safeReply, type HandoffTrigger } from "@/agent/guards";
import { serverHandoff } from "@/agent/loop/auto-handoff";
import type { AgentTurnResult, HandoffRuleEvent } from "@/agent/loop/types";
import type { TurnTrace } from "@/agent/tracing";
import { leads, type Lead } from "@/db/schema";
import type { ToolContext } from "@/tools";

/** The lead's status, or null if it doesn't exist yet. */
export async function readLeadStatus(ctx: ToolContext): Promise<Lead["status"] | null> {
  const lead = await ctx.db.query.leads.findFirst({ where: eq(leads.id, ctx.leadId) });
  return lead?.status ?? null;
}

export async function applyHandoffFloor(args: {
  trigger: HandoffTrigger;
  ctx: ToolContext;
  trace: TurnTrace;
  userMessage: string;
  result: AgentTurnResult;
}): Promise<AgentTurnResult> {
  const { trigger, ctx, trace, userMessage } = args;
  let result = args.result;
  let action: HandoffRuleEvent["action"];

  try {
    const lead = await ctx.db.query.leads.findFirst({ where: eq(leads.id, ctx.leadId) });
    if (lead?.status === "handed_off") {
      action = "handed_off";
    } else {
      const ok = await serverHandoff(
        ctx,
        {
          callId: "handoff-floor",
          reason: trigger.reason,
          summary: floorSummary(trigger, lead, userMessage),
        },
        result.toolLog,
        trace,
      );
      action = ok ? "forced" : "failed";
      if (ok) result = withHandoffReply(result, userMessage);
      else console.error(`[agent] lead ${ctx.leadId}: safety-floor handoff returned ok: false`);
    }
  } catch (error) {
    console.error(`[agent] lead ${ctx.leadId}: safety-floor handoff failed:`, error);
    action = "failed";
  }

  const event: HandoffRuleEvent = {
    type: "handoff_rule",
    reason: trigger.reason,
    matched: trigger.matched,
    action,
  };
  try {
    trace.guard(event);
  } catch (error) {
    // handleBuyerMessage already wraps the trace (tracing/safe.ts); this covers direct callers.
    console.error(`[agent] lead ${ctx.leadId}: tracing the handoff rule failed:`, error);
  }
  return { ...result, guardEvents: [...result.guardEvents, event] };
}

/** Swap the reply for the fixed handoff reply, and save that instead of the model's last message. */
function withHandoffReply(result: AgentTurnResult, userMessage: string): AgentTurnResult {
  const reply = safeReply("handoff_rule", userMessage);
  // Every turn ends with an assistant message (run-turn.ts `finish`): replace it, so two never follow each other.
  const last = result.newMessages.at(-1);
  const kept = last?.role === "assistant" ? result.newMessages.slice(0, -1) : result.newMessages;
  return {
    ...result,
    reply,
    newMessages: [...kept, { role: "assistant", text: reply, toolCalls: [] }],
    // The model "finished" (a reply, or a reply a guard replaced: a false claim like "an agent will contact you"
    // with no handoff, or a payment instruction / granted discount): the server forced the handoff. A failed turn
    // keeps its outcome (provider_error, timeout…), so monitoring still sees the root cause. The guard's event stays.
    outcome:
      result.outcome === "replied" ||
      result.outcome === "claim_guard" ||
      result.outcome === "payment_guard"
        ? "forced_handoff"
        : result.outcome,
  };
}

/**
 * The summary the human agent reads. Built from saved facts only, so it's less useful than a model's summary;
 * the label tells the agent to read the transcript. Fits handoff_to_human's 500-character limit.
 */
export function floorSummary(trigger: HandoffTrigger, lead: Lead | undefined, message: string) {
  const wants = lead
    ? [
        lead.purpose,
        lead.beds !== null && (lead.beds === 0 ? "studio" : `${lead.beds} bed`),
        lead.areas?.length && lead.areas.join(" or "),
        lead.budgetAed !== null && `budget AED ${lead.budgetAed.toLocaleString("en-US")}`,
        lead.financing,
        lead.timeline && `timeline ${lead.timeline}`,
      ].filter((part): part is string => typeof part === "string" && part !== "")
    : [];
  const quoted = message.length > 200 ? `${message.slice(0, 200)}…` : message;
  return [
    `[Automatic handoff: code rule "${trigger.reason}" matched "${trigger.matched}"; the assistant did not hand off.]`,
    `Wants: ${wants.length > 0 ? wants.join(", ") : "not known yet"}.`,
    `Last message: "${quoted}"`,
  ]
    .join(" ")
    .slice(0, 500);
}
