/**
 * A local model (Gemma 3 4B) in LM Studio through its OpenAI-compatible API. Same three files as every provider:
 *
 *   provider.ts  createLocalProvider: send the request, read the response
 *   request.ts   our messages → chat messages (always rebuilt; context folded into the message before it)
 *   response.ts  the model's answer → LlmResult; stop reasons and SDK errors mapped to ours
 */
export { createLocalProvider, type LocalOptions, type LocalSend } from "@/agent/llm/local/provider";
export { buildLocalRequest, toLocalMessages } from "@/agent/llm/local/request";
export { parseLocalResponse, toLlmError } from "@/agent/llm/local/response";
