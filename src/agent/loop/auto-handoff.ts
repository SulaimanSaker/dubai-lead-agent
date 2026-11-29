/**
 * Handoffs the server makes itself, without the model: after repeated tool misuse, and the safety floor
 * (handoff-floor.ts). Both run the real handoff_to_human tool, logged and traced like a model's tool call.
 */
import type { ToolLogEntry } from "@/agent/loop/types";
import type { TurnTrace } from "@/agent/tracing";
import type { HANDOFF_REASONS } from "@/db/schema";
import type { ToolContext } from "@/tools";
import { handoffToHuman } from "@/tools/handoff-to-human";

export interface ServerHandoff {
  /** Shown in the trace as the tool call's id: who handed off. */
  callId: string;
  reason: (typeof HANDOFF_REASONS)[number];
  summary: string;
}

/** Run handoff_to_human for the server. Returns whether it worked. Throws only if the tool itself throws. */
export async function serverHandoff(
  ctx: ToolContext,
  { callId, reason, summary }: ServerHandoff,
  toolLog: ToolLogEntry[],
  trace: TurnTrace,
): Promise<boolean> {
  const input = { reason, summary };
  const started = Date.now();
  const span = trace.toolCall({ callId, name: handoffToHuman.name, input });
  let result: Awaited<ReturnType<typeof handoffToHuman.execute>>;
  try {
    result = await handoffToHuman.execute(input, ctx);
  } catch (error) {
    // End the span before passing the error on, so the trace never has an open tool call.
    span.end({
      ok: false,
      output: null,
      error: error instanceof Error ? error.message : String(error),
    });
    throw error;
  }
  const error = !result.ok && "error" in result ? result.error : undefined;
  toolLog.push({
    name: handoffToHuman.name,
    input,
    ok: result.ok,
    ...(error && { error }),
    durationMs: Date.now() - started,
  });
  span.end({ ok: result.ok, output: result, ...(error && { error }) });
  return result.ok;
}

/** When the model keeps misusing a tool, a human takes over. */
export async function handoffAfterFailures(
  ctx: ToolContext,
  toolName: string,
  toolLog: ToolLogEntry[],
  trace: TurnTrace,
) {
  await serverHandoff(
    ctx,
    {
      callId: "automatic-handoff",
      reason: "other",
      summary: `Automatic handoff: the assistant could not use ${toolName} after several tries in one message.`,
    },
    toolLog,
    trace,
  );
}
