/**
 * Claude through the official Anthropic SDK. Same three files as every provider:
 *
 *   provider.ts  createClaudeProvider: send the request, read the response
 *   request.ts   our messages → Claude messages (thinking blocks replayed unchanged, prompt cache)
 *   response.ts  Claude's answer → LlmResult; stop reasons and SDK errors mapped to ours
 */
export {
  createClaudeProvider,
  type ClaudeEffort,
  type ClaudeOptions,
  type ClaudeSend,
} from "@/agent/llm/claude/provider";
export {
  buildClaudeRequest,
  supportsServerFallback,
  toClaudeMessages,
} from "@/agent/llm/claude/request";
export { parseClaudeResponse, toLlmError } from "@/agent/llm/claude/response";
