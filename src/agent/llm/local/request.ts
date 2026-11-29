/** Our request (system prompt, messages, tools) → an OpenAI-compatible Chat Completions request. */
import type {
  ChatCompletionCreateParamsNonStreaming,
  ChatCompletionMessageParam,
} from "openai/resources/chat/completions/completions";
import type { LlmMessage, LlmRequest } from "@/agent/llm/types";

export function buildLocalRequest(
  request: LlmRequest,
  model: string,
): ChatCompletionCreateParamsNonStreaming {
  return {
    model,
    temperature: 0,
    messages: [{ role: "system", content: request.system }, ...toLocalMessages(request.messages)],
    tools: request.tools.map((tool) => ({
      type: "function",
      function: { name: tool.name, description: tool.description, parameters: tool.jsonSchema },
    })),
  };
}

/**
 * Our messages → OpenAI chat messages. Always rebuilt from the neutral fields (no hidden state).
 * `context` is appended to the message before it: local chat templates (Gemma's) accept only one system
 * message at the start and strict user/assistant turns.
 */
export function toLocalMessages(messages: LlmMessage[]): ChatCompletionMessageParam[] {
  const out: ChatCompletionMessageParam[] = [];
  for (const message of messages) {
    if (message.role === "context") {
      const last = out.at(-1);
      const note = `[Context for the assistant]\n${message.text}`;
      if ((last?.role === "user" || last?.role === "tool") && typeof last.content === "string") {
        last.content = `${last.content}\n\n${note}`;
      } else {
        out.push({ role: "user", content: note });
      }
    } else if (message.role === "user") {
      out.push({ role: "user", content: message.text });
    } else if (message.role === "tool") {
      out.push({ role: "tool", tool_call_id: message.callId, content: message.result });
    } else if (message.toolCalls.length === 0) {
      out.push({ role: "assistant", content: message.text });
    } else {
      out.push({
        role: "assistant",
        content: message.text || null,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.input ?? {}) },
        })),
      });
    }
  }
  return out;
}
