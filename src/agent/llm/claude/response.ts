/** Claude's response → our LlmResult (text, tool calls, stop, usage); SDK errors → LlmError. */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage } from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { LlmError, type LlmErrorKind, type LlmResult, type LlmStop } from "@/agent/llm/types";

export function parseClaudeResponse(response: BetaMessage): LlmResult {
  const stop = mapStop(response.stop_reason);
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  const toolCalls =
    stop === "tool_use"
      ? response.content.flatMap((block) =>
          block.type === "tool_use"
            ? [{ id: block.id, name: block.name, input: block.input, inputError: null }]
            : [],
        )
      : [];
  const usage = response.usage;
  const cached = usage.cache_read_input_tokens ?? 0;

  return {
    text,
    toolCalls,
    stop,
    usage: {
      inputTokens: usage.input_tokens + cached + (usage.cache_creation_input_tokens ?? 0),
      outputTokens: usage.output_tokens,
      cachedInputTokens: cached,
      cacheWriteInputTokens: usage.cache_creation_input_tokens ?? 0,
    },
    model: response.model,
    providerData: {
      provider: "claude",
      model: response.model,
      content: replayableContent(response),
    },
  };
}

/**
 * What to send back next time. A cut-off or refused answer can end with a `tool_use` we will never run;
 * replaying it without a `tool_result` is a 400 on every later request. So we drop those unpaired
 * `tool_use` blocks (they come after the thinking blocks, which stay valid and unchanged).
 */
function replayableContent(response: BetaMessage): BetaMessage["content"] {
  if (response.stop_reason === "tool_use") return response.content;
  return response.content.filter((block) => block.type !== "tool_use");
}

function mapStop(reason: BetaMessage["stop_reason"]): LlmStop {
  switch (reason) {
    case "end_turn":
    case "stop_sequence":
      return "end";
    case "tool_use":
      return "tool_use";
    case "max_tokens":
    case "model_context_window_exceeded":
      return "max_tokens";
    case "refusal":
      return "refusal";
    default:
      return "other";
  }
}

/** Map SDK errors by class (most specific first). Anything else is a bug and is re-thrown as is. */
export function toLlmError(error: unknown): unknown {
  const make = (kind: LlmErrorKind) =>
    new LlmError("claude", kind, `Claude: ${(error as Error).message}`, { cause: error });

  // Our loop aborts a call when its turn timeout is reached, so an abort counts as a timeout.
  if (error instanceof Anthropic.APIUserAbortError) return make("timeout");
  if (error instanceof Anthropic.APIConnectionTimeoutError) return make("timeout");
  if (error instanceof Anthropic.APIConnectionError) return make("unavailable");
  if (error instanceof Anthropic.RequestTimeoutError) return make("timeout");
  if (error instanceof Anthropic.GatewayTimeoutError) return make("timeout");
  if (error instanceof Anthropic.RateLimitError) return make("rate_limit");
  if (error instanceof Anthropic.AuthenticationError) return make("auth");
  if (error instanceof Anthropic.PermissionDeniedError) return make("auth");
  if (error instanceof Anthropic.InternalServerError) return make("unavailable");
  if (error instanceof Anthropic.APIError) {
    return make(
      typeof error.status === "number" && error.status >= 500 ? "unavailable" : "bad_request",
    );
  }
  return error;
}
