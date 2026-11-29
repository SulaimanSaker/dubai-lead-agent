import { propagateAttributes, startActiveObservation } from "@langfuse/tracing";
import { context, ROOT_CONTEXT } from "@opentelemetry/api";
import { LangfuseTurnTrace } from "@/agent/tracing/langfuse/trace";
import { isTracingOn } from "@/agent/tracing/langfuse/setup";
import { NOOP_TRACE } from "@/agent/tracing/noop";
import type { TurnInfo, TurnObserver, TurnTrace } from "@/agent/tracing/types";

/**
 * Traces each buyer message as a Langfuse trace "agent-turn", in a session per lead.
 * When tracing isn't set up, turns run untraced.
 */
export const langfuseObserver: TurnObserver = {
  turn<T>(info: TurnInfo, work: (trace: TurnTrace) => Promise<T>): Promise<T> {
    if (!isTracingOn()) return work(NOOP_TRACE);
    // ROOT_CONTEXT: each turn is its own trace, even inside a Next.js request (whose own spans aren't sent
    // to Langfuse, so a parent there would leave the turn hanging under a missing span).
    // Everything created inside gets the session, tags and prompt version (Langfuse propagated attributes).
    return context.with(ROOT_CONTEXT, () =>
      propagateAttributes(
        {
          traceName: "agent-turn",
          sessionId: info.leadId,
          version: info.promptVersion,
          tags: [info.provider, info.model, `prompt-${info.promptVersion}`, ...(info.tags ?? [])],
        },
        () =>
          startActiveObservation(
            "agent-turn",
            async (root) => {
              root.update({
                input: info.userMessage,
                metadata: {
                  provider: info.provider,
                  model: info.model,
                  promptVersion: info.promptVersion,
                },
              });
              return work(new LangfuseTurnTrace(root));
            },
            { asType: "agent" },
          ),
      ),
    );
  },
};
