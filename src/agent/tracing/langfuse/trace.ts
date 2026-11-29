/**
 * One turn's trace in Langfuse: a `generation` per model call, a `tool` per tool call, a `guardrail` when the
 * price guard, a handoff rule or the claims guard fires, and the turn's summary on the root.
 */
import type { LangfuseAgent } from "@langfuse/tracing";
import type { LlmMessage } from "@/agent/llm";
import { toLangfuseMessages, usageDetails } from "@/agent/tracing/langfuse/format";
import type { GuardInfo, ModelCallEnd, TurnSummary, TurnTrace } from "@/agent/tracing/types";

const FAILED = new Set(["internal_error", "provider_error", "timeout"]);

export class LangfuseTurnTrace implements TurnTrace {
  constructor(private readonly root: LangfuseAgent) {}

  get traceId() {
    return this.root.traceId;
  }

  modelCall(info: { step: number; model: string; messages: LlmMessage[] }) {
    const generation = this.root.startObservation(
      `llm-call-${info.step}`,
      {
        model: info.model,
        input: toLangfuseMessages(info.messages),
        metadata: { step: info.step },
      },
      { asType: "generation" },
    );
    return {
      end: (outcome: ModelCallEnd) => {
        if ("error" in outcome) {
          generation.update({
            level: "ERROR",
            statusMessage:
              outcome.error instanceof Error ? outcome.error.message : String(outcome.error),
            metadata: { latencyMs: outcome.latencyMs },
          });
        } else {
          const { result } = outcome;
          generation.update({
            model: result.model,
            output: {
              text: result.text,
              ...(result.toolCalls.length > 0 && {
                tool_calls: result.toolCalls.map((call) => ({
                  name: call.name,
                  arguments: call.input,
                })),
              }),
            },
            usageDetails: usageDetails(result.usage),
            ...(outcome.costUsd !== null && { costDetails: { total: outcome.costUsd } }),
            metadata: { stop: result.stop, latencyMs: outcome.latencyMs },
            ...(result.stop === "refusal" || result.stop === "max_tokens"
              ? { level: "WARNING" as const, statusMessage: `stop: ${result.stop}` }
              : {}),
          });
        }
        generation.end();
      },
    };
  }

  toolCall(info: { callId: string; name: string; input: unknown }) {
    const tool = this.root.startObservation(
      info.name,
      { input: info.input, metadata: { callId: info.callId } },
      { asType: "tool" },
    );
    return {
      end: (outcome: { ok: boolean; output: unknown; error?: string }) => {
        tool.update({
          output: outcome.output,
          // Not every failure is a bug ("slot taken" is normal), so a failed tool is a warning, not an error.
          ...(!outcome.ok && {
            level: "WARNING" as const,
            statusMessage: outcome.error ?? "failed",
          }),
        });
        tool.end();
      },
    };
  }

  guard(info: GuardInfo) {
    const [name, input] =
      info.type === "invented_price"
        ? ["price-guard", { amounts: info.amounts }]
        : info.type === "handoff_rule"
          ? ["handoff-rule", { reason: info.reason, matched: info.matched }]
          : info.type === "false_claim"
            ? ["claim-guard", { claims: info.claims }]
            : info.type === "unstated_budget"
              ? ["budget-check", { amountAed: info.amountAed }]
              : info.type === "payment_claim"
                ? ["payment-check", { risks: info.risks }]
                : [
                    "injection-filter",
                    {
                      source: info.source,
                      listingId: info.listingId,
                      rules: info.rules,
                      removed: info.removed,
                      hiddenChars: info.hiddenChars,
                    },
                  ];
    this.root
      .startObservation(
        name,
        {
          input,
          output: { action: info.action },
          // A rule the model followed is normal; the server stepping in, or failing to, is worth a look.
          level:
            info.type === "handoff_rule" && info.action === "handed_off" ? "DEFAULT" : "WARNING",
          statusMessage: `${info.type}: ${info.action}`,
        },
        { asType: "guardrail" },
      )
      .end();
  }

  finish(summary: TurnSummary) {
    this.root.update({
      output: summary.reply,
      metadata: {
        outcome: summary.outcome,
        steps: summary.steps,
        costUsd: summary.costUsd,
        latencyMs: summary.latencyMs,
        answeredBy: summary.model,
        usage: summary.usage,
        ...(summary.guardEvents.length > 0 && { guardEvents: summary.guardEvents }),
      },
      ...(summary.outcome !== "replied" && {
        level: FAILED.has(summary.outcome) ? ("ERROR" as const) : ("WARNING" as const),
        statusMessage: summary.error ?? summary.outcome,
      }),
    });
  }
}
