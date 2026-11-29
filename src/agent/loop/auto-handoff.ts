/** When the model keeps misusing a tool, a human takes over. */
import type { ToolLogEntry } from "@/agent/loop/types";
import type { TurnTrace } from "@/agent/tracing";
import type { ToolContext } from "@/tools";
import { handoffToHuman } from "@/tools/handoff-to-human";

/** Hand off automatically, so a human picks the buyer up. Logged like any tool call. */
export async function handoffAfterFailures(
  ctx: ToolContext,
  toolName: string,
  toolLog: ToolLogEntry[],
  trace: TurnTrace,
) {
  const input = {
    reason: "other",
    summary: `Automatic handoff: the assistant could not use ${toolName} after several tries in one message.`,
  };
  const started = Date.now();
  const span = trace.toolCall({ callId: "automatic-handoff", name: handoffToHuman.name, input });
  const result = await handoffToHuman.execute(input, ctx);
  const error = !result.ok && "error" in result ? result.error : undefined;
  toolLog.push({
    name: handoffToHuman.name,
    input,
    ok: result.ok,
    ...(error && { error }),
    durationMs: Date.now() - started,
  });
  span.end({ ok: result.ok, output: result, ...(error && { error }) });
}
