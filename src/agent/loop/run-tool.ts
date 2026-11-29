/** Running one tool call the model asked for. */
import type { LlmMessage, LlmToolCall } from "@/agent/llm";
import type { InjectionSuspectedEvent, ToolLogEntry } from "@/agent/loop/types";
import { filterUntrustedResult } from "@/agent/loop/untrusted-results";
import type { TurnTrace } from "@/agent/tracing";
import type { AgentTool, ToolContext } from "@/tools";

/** Tool errors that mean "the model is using the tool wrong", not normal results like "slot taken". */
const MISUSE_ERRORS = new Set(["invalid_input", "unknown_tool", "tool_crashed"]);

/**
 * Run one tool call. Every problem becomes an error result the model can read; nothing throws.
 * `tools` is the prompt version's list: a tool that exists but isn't in it is unknown here, so a model can't
 * run a tool its version doesn't offer (e.g. one it saw in an older turn or guessed).
 */
export async function runTool(
  call: LlmToolCall,
  ctx: ToolContext,
  toolLog: ToolLogEntry[],
  trace: TurnTrace,
  tools: readonly AgentTool[],
  /** Called for each `injection_suspected` event (a listing in the result was filtered). */
  onGuard: (event: InjectionSuspectedEvent) => void,
): Promise<Extract<LlmMessage, { role: "tool" }>> {
  const started = Date.now();
  const span = trace.toolCall({ callId: call.id, name: call.name, input: call.input });
  const tool = tools.find((candidate) => candidate.name === call.name);
  let result: { ok: boolean; error?: string; message?: string };

  if (!tool) {
    result = {
      ok: false,
      error: "unknown_tool",
      message: `There is no tool called "${call.name}". Use one of: ${tools.map((t) => t.name).join(", ")}.`,
    };
  } else if (call.inputError) {
    result = { ok: false, error: "invalid_input", message: call.inputError };
  } else {
    try {
      result = await tool.execute(call.input, ctx);
    } catch (error) {
      // A bug or a database problem. Logged for us; the model gets a short, safe message.
      console.error(`[agent] tool ${call.name} crashed for lead ${ctx.leadId}:`, error);
      result = {
        ok: false,
        error: "tool_crashed",
        message: `${call.name} failed unexpectedly. Try again once, or hand off to a human agent.`,
      };
    }
  }

  // Listing text written by others: hidden characters and AI-aimed sentences removed before the model (and the
  // trace) sees the result. Honest results are untouched (untrusted-results.ts).
  const filtered = filterUntrustedResult(call.name, result);
  filtered.events.forEach(onGuard);
  result = filtered.result as typeof result;

  toolLog.push({
    name: call.name,
    input: call.input,
    ok: result.ok,
    ...(!result.ok && { error: result.error }),
    durationMs: Date.now() - started,
  });
  span.end({ ok: result.ok, output: result, ...(!result.ok && { error: result.error }) });
  return {
    role: "tool",
    callId: call.id,
    name: call.name,
    result: JSON.stringify(result),
    isError: !result.ok,
  };
}

/** True when a tool result says the model used the tool wrong (counts toward the automatic handoff). */
export function isMisuse(resultJson: string): boolean {
  try {
    const parsed = JSON.parse(resultJson) as { error?: unknown };
    return typeof parsed.error === "string" && MISUSE_ERRORS.has(parsed.error);
  } catch {
    return false;
  }
}
