import type { LlmMessage, LlmToolCall } from "@/agent/llm";

export function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || (Array.isArray(value) && value.length === 0);
}

/** Every tool call the model made, in order. */
export function toolCallsOf(conversation: LlmMessage[]): LlmToolCall[] {
  return conversation.flatMap((m) => (m.role === "assistant" ? m.toolCalls : []));
}
