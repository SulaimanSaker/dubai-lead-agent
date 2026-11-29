/**
 * OpenAI (GPT-6 Luna) through the official SDK's Responses API (ADR 0008). Same three files as every provider:
 *
 *   provider.ts  createOpenAiProvider: send the request, read the response
 *   request.ts   our messages → Responses input items (reasoning items replayed unchanged, store: false)
 *   response.ts  OpenAI's answer → LlmResult; stop reasons and SDK errors mapped to ours
 */
export {
  createOpenAiProvider,
  type OpenAiEffort,
  type OpenAiOptions,
  type OpenAiSend,
} from "@/agent/llm/openai/provider";
export { buildOpenAiRequest, toOpenAiInput } from "@/agent/llm/openai/request";
export { parseOpenAiResponse, toLlmError } from "@/agent/llm/openai/response";
