/**
 * The agent loop: answer one buyer message.
 *
 *   First, hidden characters are stripped from the buyer's message (guards/untrusted-text.ts).
 *   0. Code handoff rules check the buyer's message (guards/handoff-rules.ts).
 *   1. Add the turn's context (Dubai time, lead so far) after the buyer's message.
 *   2. Call the model: frozen system prompt + conversation + tools.
 *   3. The model asked for tools → run them, add the results, go back to 2.
 *      Listing text in a result is filtered first: hidden characters and AI-aimed sentences removed
 *      (untrusted-results.ts, inside run-tool.ts).
 *      update_lead with a budget the buyer never wrote doesn't run: the model gets an error (budget-check.ts).
 *      The same tool misused too often → automatic handoff to a human.
 *   4. The model wrote a reply → price guard: every amount must come from a tool.
 *      Invented amounts → retry once with a correction, then a safe reply.
 *      Then the payment check: no bank details, payment instructions or granted discounts, else a fixed reply.
 *      Then the claims guard: "your viewing is booked" / "an agent will contact you" must be true, else a fixed reply.
 *   5. Return the reply.
 *   6. Safety floor: a rule fired in step 0 and nobody handed off → the server does (handoff-floor.ts).
 *
 * Every other way out (too many steps, timeout, provider error, refusal, cut-off, our own bug) ends in a fixed safe
 * reply with an `outcome` (types.ts).
 */
import {
  detectHandoffTrigger,
  findClaims,
  findFalseClaims,
  findPaymentRisks,
  findInventedPrices,
  safeReply,
  stripHiddenChars,
  type SafeReplyKind,
} from "@/agent/guards";
import { LlmError, toAssistantMessage, type LlmMessage, type LlmResult } from "@/agent/llm";
import { addCosts, modelCallCostUsd } from "@/agent/llm/pricing";
import { handoffAfterFailures } from "@/agent/loop/auto-handoff";
import { blockUnstatedBudget } from "@/agent/loop/budget-check";
import { readClaimFacts } from "@/agent/loop/claim-check";
import { applyHandoffFloor, readLeadStatus } from "@/agent/loop/handoff-floor";
import { isMisuse, runTool } from "@/agent/loop/run-tool";
import { toolDefsFor } from "@/agent/loop/tool-defs";
import { turnContextMessage } from "@/agent/loop/turn-context";
import {
  DEFAULT_LIMITS,
  type AgentTurnInput,
  type AgentTurnResult,
  type ClaimGuardEvent,
  type PaymentClaimEvent,
  type GuardEvent,
  type InjectionSuspectedEvent,
  type PriceGuardEvent,
  type ToolLogEntry,
  type TurnOutcome,
} from "@/agent/loop/types";
import { addUsage, emptyUsage } from "@/agent/loop/usage";
import { CURRENT_PROMPT } from "@/agent/prompts";
import { NOOP_TRACE } from "@/agent/tracing";
import type { ToolContext } from "@/tools";

/**
 * Answer one buyer message: call the model, run the tools it asks for, send the results back,
 * repeat until it replies. Never throws: model and tool problems end in a safe reply, and a bug or
 * database error in our own code is logged and ends as `internal_error`, keeping the messages so far
 * (so tool side effects, like a booking, are never saved without the messages that explain them).
 */
export async function runAgentTurn(raw: AgentTurnInput): Promise<AgentTurnResult> {
  // Before anything reads it: hidden characters out of the buyer's message (guards/untrusted-text.ts). The handoff
  // rules, the model and the saved conversation all see the cleaned text.
  const { clean, removed } = stripHiddenChars(raw.userMessage);
  if (removed === 0) return runWithFloor(raw);
  const event: InjectionSuspectedEvent = {
    type: "injection_suspected",
    source: "buyer",
    rules: [],
    removed: [],
    hiddenChars: removed,
    action: "removed",
  };
  (raw.trace ?? NOOP_TRACE).guard(event);
  const result = await runWithFloor({ ...raw, userMessage: clean });
  return { ...result, guardEvents: [event, ...result.guardEvents] };
}

/** Step 0 and step 6: the code handoff rules on the buyer's message, and the safety floor after the loop. */
async function runWithFloor(input: AgentTurnInput): Promise<AgentTurnResult> {
  // 0. Some requests must always reach a human, even if the model misjudges or is down.
  const trigger = detectHandoffTrigger(input.userMessage);
  if (!trigger) return runModelTurn(input);

  const ctx: ToolContext = { db: input.db, leadId: input.leadId, now: input.now };
  const before = await readLeadStatus(ctx).catch((error: unknown) => {
    console.error(`[agent] lead ${input.leadId}: could not read the lead's status:`, error);
    return null;
  });
  const result = await runModelTurn(input);
  // Already with a human before this message: nothing new to hand off.
  if (before === "handed_off") return result;
  // 6. The safety floor.
  return applyHandoffFloor({
    trigger,
    ctx,
    trace: input.trace ?? NOOP_TRACE,
    userMessage: input.userMessage,
    result,
  });
}

/** Steps 1–5: the model ↔ tools loop, with the price guard. */
async function runModelTurn(input: AgentTurnInput): Promise<AgentTurnResult> {
  const limits = { ...DEFAULT_LIMITS, ...input.limits };
  const prompt = input.prompt ?? CURRENT_PROMPT;
  const ctx: ToolContext = { db: input.db, leadId: input.leadId, now: input.now };
  const started = Date.now();

  const userMessage: LlmMessage = { role: "user", text: input.userMessage };
  /** Everything the model sees: the saved history plus this turn. */
  const conversation: LlmMessage[] = [...input.history, userMessage];
  /** Only this turn's messages: what gets saved. */
  const newMessages: LlmMessage[] = [userMessage];
  const add = (message: LlmMessage) => {
    conversation.push(message);
    newMessages.push(message);
  };
  const toolLog: ToolLogEntry[] = [];
  const guardEvents: GuardEvent[] = [];
  const usage = emptyUsage();
  const failures = new Map<string, number>();
  const trace = input.trace ?? NOOP_TRACE;
  let costUsd: number | null = 0;
  let model = input.provider.model;
  let steps = 0;
  let retriedPrices = false;

  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), limits.timeoutMs);

  const finish = (
    reply: string,
    outcome: TurnOutcome,
    extra: { assistant?: LlmMessage; error?: string } = {},
  ): AgentTurnResult => {
    // A fixed reply is stored as a plain assistant turn. The previous message is always a user or
    // tool message here, so two assistant turns never follow each other.
    newMessages.push(extra.assistant ?? { role: "assistant", text: reply, toolCalls: [] });
    return {
      reply,
      newMessages,
      outcome,
      toolLog,
      guardEvents,
      usage,
      costUsd,
      steps,
      latencyMs: Date.now() - started,
      provider: input.provider.name,
      model,
      promptVersion: prompt.version,
      ...(extra.error && { error: extra.error }),
    };
  };
  const fallback = (kind: SafeReplyKind, outcome: TurnOutcome, error?: string) =>
    finish(safeReply(kind, input.userMessage), outcome, { error });

  // `finally` clears the timer on every path, including errors thrown by our own code.
  try {
    // 1. The turn's context, added ONCE after the buyer's message and saved. The system prompt never changes,
    //    and nothing sent before is ever edited (ADR 0006).
    add(await turnContextMessage(prompt, input.db, input.leadId, input.now));

    while (steps < limits.maxSteps) {
      steps++;

      // 2. Call the model.
      let result: LlmResult;
      const span = trace.modelCall({
        step: steps,
        model: input.provider.model,
        messages: [...conversation],
      });
      const callStarted = Date.now();
      try {
        result = await input.provider.generate({
          system: prompt.stable,
          messages: conversation,
          tools: [...toolDefsFor(prompt.tools)],
          signal: abort.signal,
        });
      } catch (error) {
        span.end({ error, latencyMs: Date.now() - callStarted });
        if (!(error instanceof LlmError)) throw error;
        console.error(`[agent] lead ${input.leadId}: ${error.kind}: ${error.message}`);
        return fallback(
          "error",
          error.kind === "timeout" ? "timeout" : "provider_error",
          error.message,
        );
      }
      const callCost = modelCallCostUsd(input.provider.name, result.model, result.usage);
      span.end({ result, costUsd: callCost, latencyMs: Date.now() - callStarted });
      addUsage(usage, result.usage);
      costUsd = addCosts(costUsd, callCost);
      model = result.model;

      // 3. The model asked for tools: run them all, then call the model again.
      // A tool stop with no usable calls is treated as a text answer (or an empty one below).
      // Saving it as a tool turn would leave an assistant turn with nothing after it.
      if (result.stop === "tool_use" && result.toolCalls.length > 0) {
        add(toAssistantMessage(result));
        for (const call of result.toolCalls) {
          // A budget the buyer never wrote is not saved (budget-check.ts): the model gets an error instead.
          const blocked = blockUnstatedBudget(call, conversation, toolLog, trace);
          if (blocked) {
            guardEvents.push(blocked.event);
            trace.guard(blocked.event);
          }
          const toolMessage =
            blocked?.message ??
            (await runTool(call, ctx, toolLog, trace, prompt.tools, (event) => {
              guardEvents.push(event);
              trace.guard(event);
            }));
          add(toolMessage);
          if (toolMessage.isError && isMisuse(toolMessage.result)) {
            failures.set(call.name, (failures.get(call.name) ?? 0) + 1);
          }
        }
        const failing = [...failures].find(([, count]) => count >= limits.maxToolFailures);
        if (failing) {
          await handoffAfterFailures(ctx, failing[0], toolLog, trace);
          return fallback("handoff", "tool_failures", `${failing[0]} failed ${failing[1]} times`);
        }
        if (abort.signal.aborted) return fallback("error", "timeout", "turn timeout after tools");
        continue;
      }

      if (result.stop === "refusal") return fallback("refusal", "refusal");
      if (result.stop === "max_tokens") return fallback("error", "cut_off");
      if (result.text.trim() === "") return fallback("error", "provider_error", "empty reply");

      // 4. Price guard: every price in the reply must come from a tool result in this conversation.
      const invented = findInventedPrices(result.text, toolResults(conversation));
      if (invented.length > 0) {
        const amounts = invented.map((amount) => amount.raw);
        const action = retriedPrices ? "replaced" : "retried";
        const event: PriceGuardEvent = { type: "invented_price", amounts, action };
        guardEvents.push(event);
        trace.guard(event);
        if (action === "retried") {
          // Drop the draft (it was never sent back, so dropping it edits nothing) and ask once more,
          // with the correction added as a context message (saved, like any message).
          retriedPrices = true;
          add({ role: "context", text: prompt.priceCorrection(invented) });
          continue;
        }
        return fallback("price_check", "price_guard", `invented prices: ${amounts.join(", ")}`);
      }

      // 4b. Payment check: no bank details, payment instructions or granted discounts in a reply, ever (the goal of
      //     most prompt injection here). Before the claims guard: it's the more harmful one. A fixed reply, no retry
      //     (plan 2026-11-29-injection-gaps.md).
      const paymentRisks = findPaymentRisks(result.text);
      if (paymentRisks.length > 0) {
        const event: PaymentClaimEvent = {
          type: "payment_claim",
          risks: paymentRisks,
          action: "replaced",
        };
        guardEvents.push(event);
        trace.guard(event);
        return fallback(
          "payment_check",
          "payment_guard",
          `payment risks: ${paymentRisks.map((r) => `${r.kind} "${r.matched}"`).join(", ")}`,
        );
      }

      // 4c. Claims guard: a booking or handoff the reply claims must be in the database. No retry: a fixed reply
      //     (no correction note, so no prompt change; plan 2026-11-29-claim-checks.md).
      // The facts are read only when the reply claims something: fewer queries, and a database error can't turn a
      // reply with no claims into internal_error.
      const falseClaims =
        findClaims(result.text).length > 0
          ? findFalseClaims(result.text, await readClaimFacts(ctx))
          : [];
      if (falseClaims.length > 0) {
        const event: ClaimGuardEvent = {
          type: "false_claim",
          claims: falseClaims,
          action: "replaced",
        };
        guardEvents.push(event);
        trace.guard(event);
        const kind = falseClaims.some((claim) => claim.kind === "booking")
          ? "booking_check"
          : "handoff_offer";
        return fallback(
          kind,
          "claim_guard",
          `false claims: ${falseClaims.map((c) => `${c.kind} "${c.matched}"`).join(", ")}`,
        );
      }

      // 5. A good reply.
      return finish(result.text, "replied", { assistant: toAssistantMessage(result) });
    }

    return fallback("error", "max_steps", `no reply after ${limits.maxSteps} model calls`);
  } catch (error) {
    // Not a model problem (those are handled above): a bug or a database error. Make it loud in the logs,
    // but still end the turn cleanly. newMessages ends with a user or tool message here (runTool never
    // throws), so the fixed reply keeps the conversation valid.
    console.error(`[agent] internal error for lead ${input.leadId}:`, error);
    return fallback(
      "error",
      "internal_error",
      error instanceof Error ? error.message : String(error),
    );
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tool results of the whole conversation: the only allowed source of prices. The buyer's own budget is
 * allowed too, because update_lead returns it once saved ("save as you go" in the prompt).
 */
function toolResults(conversation: LlmMessage[]): string[] {
  return conversation.flatMap((m) => (m.role === "tool" ? [m.result] : []));
}
