/** The local model's response → our LlmResult (text, tool calls, stop, usage); SDK errors → LlmError. */
import OpenAI from "openai";
import type { ChatCompletion } from "openai/resources/chat/completions/completions";
import {
  LlmError,
  parseToolArguments,
  type LlmErrorKind,
  type LlmResult,
  type LlmStop,
} from "@/agent/llm/types";

export function parseLocalResponse(response: ChatCompletion): LlmResult {
  const choice = response.choices[0];
  if (!choice) {
    throw new LlmError("local", "unavailable", "Local model returned no choices.");
  }
  const message = choice.message;
  const functionCalls = (message.tool_calls ?? []).flatMap((call) =>
    call.type === "function" ? [call] : [],
  );

  // Some local servers report "stop" even when the message contains tool calls, or "tool_calls" with none.
  // Contract: `tool_use` always comes with at least one call.
  let stop = mapStop(choice.finish_reason);
  if (functionCalls.length > 0 && stop === "end") stop = "tool_use";
  if (functionCalls.length === 0 && stop === "tool_use") stop = "end";

  const toolCalls =
    stop === "tool_use"
      ? functionCalls.map((call, index) => ({
          // Ids must be unique across the whole conversation (Claude rejects duplicates after a switch).
          id: call.id || `${response.id}_${index}`,
          name: call.function.name,
          ...parseToolArguments(call.function.arguments),
        }))
      : [];

  return {
    text: message.content ?? "",
    toolCalls,
    stop,
    usage: {
      inputTokens: response.usage?.prompt_tokens ?? 0,
      outputTokens: response.usage?.completion_tokens ?? 0,
      cachedInputTokens: response.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      cacheWriteInputTokens: 0,
    },
    model: response.model,
    providerData: { provider: "local", model: response.model, content: message },
  };
}

function mapStop(reason: ChatCompletion.Choice["finish_reason"]): LlmStop {
  switch (reason) {
    case "stop":
      return "end";
    case "tool_calls":
    case "function_call":
      return "tool_use";
    case "length":
      return "max_tokens";
    case "content_filter":
      return "refusal";
    default:
      return "other";
  }
}

/** Map SDK errors by class (most specific first). Anything else is a bug and is re-thrown as is. */
export function toLlmError(error: unknown, baseUrl: string): unknown {
  const make = (kind: LlmErrorKind, hint = "") =>
    new LlmError("local", kind, `Local model: ${(error as Error).message}${hint}`, {
      cause: error,
    });

  // Our loop aborts a call when its turn timeout is reached, so an abort counts as a timeout.
  if (error instanceof OpenAI.APIUserAbortError) return make("timeout");
  if (error instanceof OpenAI.APIConnectionTimeoutError) return make("timeout");
  if (error instanceof OpenAI.APIConnectionError) {
    return make("unavailable", ` (is the LM Studio server running at ${baseUrl}?)`);
  }
  if (error instanceof OpenAI.RateLimitError) return make("rate_limit");
  if (error instanceof OpenAI.AuthenticationError) return make("auth");
  if (error instanceof OpenAI.InternalServerError) return make("unavailable");
  if (error instanceof OpenAI.APIError) {
    return make(
      typeof error.status === "number" && error.status >= 500 ? "unavailable" : "bad_request",
    );
  }
  return error;
}
