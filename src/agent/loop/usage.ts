/** Token totals for one turn, summed over its model calls. */
import type { LlmUsage } from "@/agent/llm";

export function emptyUsage(): LlmUsage {
  return { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, cacheWriteInputTokens: 0 };
}

export function addUsage(total: LlmUsage, add: LlmUsage) {
  total.inputTokens += add.inputTokens;
  total.outputTokens += add.outputTokens;
  total.cachedInputTokens += add.cachedInputTokens;
  total.cacheWriteInputTokens += add.cacheWriteInputTokens;
}
