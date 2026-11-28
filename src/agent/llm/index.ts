import { createClaudeProvider } from "@/agent/llm/claude";
import { readLlmConfig, type LlmConfig } from "@/agent/llm/config";
import { createLocalProvider } from "@/agent/llm/local";
import { createOpenAiProvider } from "@/agent/llm/openai";
import type { LlmProvider } from "@/agent/llm/types";

export * from "@/agent/llm/types";

/** The model provider chosen by `LLM_PROVIDER` (claude | openai | local). */
export function getProvider(config: LlmConfig = readLlmConfig()): LlmProvider {
  switch (config.LLM_PROVIDER) {
    case "claude":
      return createClaudeProvider({
        model: config.CLAUDE_MODEL,
        effort: config.CLAUDE_EFFORT,
        apiKey: config.ANTHROPIC_API_KEY,
      });
    case "openai":
      return createOpenAiProvider({
        model: config.OPENAI_MODEL,
        effort: config.OPENAI_EFFORT,
        apiKey: config.OPENAI_API_KEY,
      });
    case "local":
      return createLocalProvider({
        baseUrl: config.LMSTUDIO_BASE_URL,
        model: config.LMSTUDIO_MODEL,
      });
  }
}
