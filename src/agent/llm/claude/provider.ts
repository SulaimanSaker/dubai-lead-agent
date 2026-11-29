/** The provider the agent calls: build the request, send it, read the response. */
import Anthropic from "@anthropic-ai/sdk";
import type {
  BetaMessage,
  MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import { buildClaudeRequest } from "@/agent/llm/claude/request";
import { parseClaudeResponse, toLlmError } from "@/agent/llm/claude/response";
import type { LlmProvider } from "@/agent/llm/types";

export type ClaudeEffort = "low" | "medium" | "high" | "xhigh" | "max";
export type ClaudeSend = (
  params: MessageCreateParamsNonStreaming,
  requestOptions: { signal?: AbortSignal },
) => Promise<BetaMessage>;

export interface ClaudeOptions {
  model: string;
  effort: ClaudeEffort;
  apiKey?: string;
  /** Replaces the real API call. Used by tests (recorded responses) and the fixture recorder. */
  send?: ClaudeSend;
  /** Called with every raw response (fixture recording; tracing later). */
  onRawResponse?: (response: BetaMessage) => void;
}

/**
 * Claude through the official Anthropic SDK.
 *
 * - Thinking stays on; `effort` is the control. We set it explicitly: defaults differ per model
 *   (Haiku 5.5 and Opus 5.5: medium, Sonnet 5.5: high) and chat does well at `low`.
 * - No `temperature` (rejected by current models) and `tool_choice` stays `auto` (forced choice is a 400).
 * - Retries for 429 / 5xx / network errors are done by the SDK (`maxRetries`), with backoff.
 */
export function createClaudeProvider(options: ClaudeOptions): LlmProvider {
  let send = options.send;
  const getSend = (): ClaudeSend => {
    if (!send) {
      const client = new Anthropic({ apiKey: options.apiKey, maxRetries: 2, timeout: 60_000 });
      send = (params, requestOptions) => client.beta.messages.create(params, requestOptions);
    }
    return send;
  };

  return {
    name: "claude",
    model: options.model,
    async generate(request) {
      const params = buildClaudeRequest(request, options);
      let response: BetaMessage;
      try {
        response = await getSend()(params, { signal: request.signal });
      } catch (error) {
        throw toLlmError(error);
      }
      options.onRawResponse?.(response);
      return parseClaudeResponse(response);
    },
  };
}
