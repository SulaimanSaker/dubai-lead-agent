/** Our messages and token counts, in the shape Langfuse shows best. */
import type { LlmMessage, LlmUsage } from "@/agent/llm";

/** Messages as Langfuse shows them: readable chat format, without provider-internal data. */
export function toLangfuseMessages(messages: LlmMessage[]) {
  return messages.map((message) => {
    if (message.role === "user") return { role: "user", content: message.text };
    if (message.role === "context") return { role: "system", content: message.text };
    if (message.role === "tool") {
      return {
        role: "tool",
        name: message.name,
        tool_call_id: message.callId,
        content: message.result,
      };
    }
    return {
      role: "assistant",
      content: message.text,
      ...(message.toolCalls.length > 0 && {
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          name: call.name,
          arguments: call.input,
        })),
      }),
    };
  });
}

/** Token counts with the cache split out, so Langfuse shows what was cached. */
export function usageDetails(usage: LlmUsage): Record<string, number> {
  return {
    input: Math.max(0, usage.inputTokens - usage.cachedInputTokens - usage.cacheWriteInputTokens),
    cache_read_input_tokens: usage.cachedInputTokens,
    cache_creation_input_tokens: usage.cacheWriteInputTokens,
    output: usage.outputTokens,
    total: usage.inputTokens + usage.outputTokens,
  };
}
