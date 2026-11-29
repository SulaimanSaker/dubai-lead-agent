/**
 * One turn's trace in Langfuse: a `generation` per model call, a `tool` per tool call, a `guardrail` when the
 * price guard fires, and the turn's summary on the root.
 */
import type { LangfuseAgent } from "@langfuse/tracing";
import type { LlmMessage } from "@/agent/llm";
import { toLangfuseMessages, usageDetails } from "@/agent/tracing/langfuse/format";
import type { ModelCallEnd, TurnSummary, TurnTrace } from "@/agent/tracing/types";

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

  guard(info: { type: string; amounts: string[]; action: string }) {
    this.root
      .startObservation(
        "price-guard",
        {
          input: { amounts: info.amounts },
          output: { action: info.action },
          level: "WARNING",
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
