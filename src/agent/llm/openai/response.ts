/** OpenAI's response → our LlmResult (text, tool calls, stop, usage); SDK errors → LlmError. */
import OpenAI from "openai";
import type { Response, ResponseOutputItem } from "openai/resources/responses/responses";
import {
  LlmError,
  parseToolArguments,
  type LlmErrorKind,
  type LlmResult,
  type LlmStop,
} from "@/agent/llm/types";

export function parseOpenAiResponse(response: Response): LlmResult {
  const functionCalls = response.output.flatMap((item) =>
    item.type === "function_call" ? [item] : [],
  );
  const parts = response.output.flatMap((item) => (item.type === "message" ? item.content : []));
  const text = parts.flatMap((part) => (part.type === "output_text" ? [part.text] : [])).join("");
  const refused = parts.some((part) => part.type === "refusal");

  const stop = mapStop(response, functionCalls.length > 0, refused);
  const toolCalls =
    stop === "tool_use"
      ? functionCalls.map((call) => ({
          id: call.call_id,
          name: call.name,
          ...parseToolArguments(call.arguments),
        }))
      : [];

  const details = response.usage?.input_tokens_details;
  return {
    text,
    toolCalls,
    stop,
    usage: {
      // `input_tokens` already includes cached tokens.
      inputTokens: response.usage?.input_tokens ?? 0,
      outputTokens: response.usage?.output_tokens ?? 0,
      cachedInputTokens: details?.cached_tokens ?? 0,
      cacheWriteInputTokens: details?.cache_write_tokens ?? 0,
    },
    model: response.model,
    providerData: {
      provider: "openai",
      model: response.model,
      content: replayableOutput(response.output, stop),
    },
  };
}

/**
 * What to send back next time. A finished answer is replayed whole. A cut-off or refused one is not: it can end
 * with a `function_call` we will never run (an unanswered call is a 400 on every later request), and its items
 * depend on each other (a reasoning item needs the item after it; a message may need its reasoning item). So it is
 * saved as nothing, and the next request rebuilds that turn from its plain text.
 */
function replayableOutput(output: ResponseOutputItem[], stop: LlmStop): ResponseOutputItem[] {
  return stop === "tool_use" || stop === "end" ? output : [];
}

function mapStop(response: Response, hasCalls: boolean, refused: boolean): LlmStop {
  if (response.status === "incomplete") {
    const reason = response.incomplete_details?.reason;
    if (reason === "max_output_tokens") return "max_tokens";
    if (reason === "content_filter") return "refusal";
    return "other";
  }
  if (response.status !== "completed") return "other";
  if (refused) return "refusal";
  return hasCalls ? "tool_use" : "end";
}

/** Map SDK errors by class (most specific first). Anything else is a bug and is re-thrown as is. */
export function toLlmError(error: unknown): unknown {
  const make = (kind: LlmErrorKind) =>
    new LlmError("openai", kind, `OpenAI: ${(error as Error).message}`, { cause: error });

  // Our loop aborts a call when its turn timeout is reached, so an abort counts as a timeout.
  if (error instanceof OpenAI.APIUserAbortError) return make("timeout");
  if (error instanceof OpenAI.APIConnectionTimeoutError) return make("timeout");
  if (error instanceof OpenAI.APIConnectionError) return make("unavailable");
  // No credit left is a 429 too, but waiting won't fix it: an account problem, like a bad key.
  if (error instanceof OpenAI.RateLimitError && error.code === "insufficient_quota") {
    return make("auth");
  }
  if (error instanceof OpenAI.RateLimitError) return make("rate_limit");
  if (error instanceof OpenAI.AuthenticationError) return make("auth");
  if (error instanceof OpenAI.PermissionDeniedError) return make("auth");
  if (error instanceof OpenAI.InternalServerError && error.status === 504) return make("timeout");
  if (error instanceof OpenAI.InternalServerError) return make("unavailable");
  if (error instanceof OpenAI.APIError && error.status === 408) return make("timeout");
  if (error instanceof OpenAI.APIError) {
    return make(
      typeof error.status === "number" && error.status >= 500 ? "unavailable" : "bad_request",
    );
  }
  return error;
}
