/** Our request (system prompt, messages, tools) → an OpenAI Responses API request. */
import type {
  FunctionTool,
  ResponseCreateParamsNonStreaming,
  ResponseInputItem,
} from "openai/resources/responses/responses";
import type { OpenAiOptions } from "@/agent/llm/openai/provider";
import type { LlmMessage, LlmRequest } from "@/agent/llm/types";

/** Chat replies are short; this is a safety cap (reasoning tokens count against it too), not a target. */
const MAX_OUTPUT_TOKENS = 16_000;

export function buildOpenAiRequest(
  request: LlmRequest,
  options: Pick<OpenAiOptions, "model" | "effort">,
): ResponseCreateParamsNonStreaming {
  return {
    model: options.model,
    instructions: request.system,
    input: toOpenAiInput(request.messages),
    // Not strict: strict mode needs every property to be required, and our Zod schemas have optional fields.
    // The tool's Zod schema checks the arguments before anything runs.
    tools: request.tools.map((tool): FunctionTool => ({
      type: "function",
      name: tool.name,
      description: tool.description,
      parameters: tool.jsonSchema,
      strict: false,
    })),
    reasoning: { effort: options.effort },
    max_output_tokens: MAX_OUTPUT_TOKENS,
    store: false,
    include: ["reasoning.encrypted_content"],
  };
}

/**
 * Our messages → Responses input items.
 * - An OpenAI assistant turn is replayed from its saved output items (reasoning included, unchanged).
 * - A turn written by another provider is rebuilt from the neutral fields.
 * - `context` becomes a `developer` message in the same place (the instructions stay frozen, ADR 0006).
 * - Tool results become `function_call_output` items (the result JSON already says `ok: false` on errors).
 */
export function toOpenAiInput(messages: LlmMessage[]): ResponseInputItem[] {
  const out: ResponseInputItem[] = [];
  for (const message of messages) {
    if (message.role === "user") {
      out.push({ role: "user", content: message.text });
    } else if (message.role === "context") {
      out.push({ role: "developer", content: message.text });
    } else if (message.role === "tool") {
      out.push({ type: "function_call_output", call_id: message.callId, output: message.result });
    } else {
      const raw = message.providerData;
      if (raw?.provider === "openai" && Array.isArray(raw.content) && raw.content.length > 0) {
        out.push(...(raw.content as ResponseInputItem[]));
      } else {
        if (message.text) out.push({ role: "assistant", content: message.text });
        for (const call of message.toolCalls) {
          out.push({
            type: "function_call",
            call_id: call.id,
            name: call.name,
            arguments: JSON.stringify(call.input ?? {}),
          });
        }
      }
    }
  }
  return out;
}
