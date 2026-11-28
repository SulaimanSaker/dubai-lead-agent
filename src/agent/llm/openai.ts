import OpenAI from "openai";
import type {
  FunctionTool,
  Response,
  ResponseCreateParamsNonStreaming,
  ResponseInputItem,
  ResponseOutputItem,
} from "openai/resources/responses/responses";
import {
  LlmError,
  parseToolArguments,
  type LlmErrorKind,
  type LlmMessage,
  type LlmProvider,
  type LlmRequest,
  type LlmResult,
  type LlmStop,
} from "@/agent/llm/types";

export type OpenAiEffort = "none" | "low" | "medium" | "high" | "xhigh" | "max";
export type OpenAiSend = (
  params: ResponseCreateParamsNonStreaming,
  requestOptions: { signal?: AbortSignal },
) => Promise<Response>;

export interface OpenAiOptions {
  model: string;
  effort: OpenAiEffort;
  apiKey?: string;
  /** Replaces the real API call. Used by tests (recorded responses) and the fixture recorder. */
  send?: OpenAiSend;
  /** Called with every raw response (fixture recording). */
  onRawResponse?: (response: Response) => void;
}

/** Chat replies are short; this is a safety cap (reasoning tokens count against it too), not a target. */
const MAX_OUTPUT_TOKENS = 16_000;

/**
 * OpenAI (GPT-6 Luna) through the official SDK's **Responses API**. See docs/decisions/0008-openai-provider.md.
 *
 * - Responses, not Chat Completions: gpt-6-luna supports function calling on Chat Completions only with
 *   reasoning turned off (`reasoning_effort: none`).
 * - Stateless: `store: false`, and the encrypted reasoning items come back in the response. We save them in
 *   `providerData` and replay them unchanged, like Claude's thinking blocks. No `previous_response_id`: the
 *   conversation lives in our database (ADR 0004).
 * - `effort` is set explicitly (gpt-6-luna's default is medium). No `temperature`.
 * - Retries for 429 / 5xx / network errors are done by the SDK (`maxRetries`), with backoff.
 */
export function createOpenAiProvider(options: OpenAiOptions): LlmProvider {
  let send = options.send;
  const getSend = (): OpenAiSend => {
    if (!send) {
      if (!options.apiKey) {
        throw new LlmError("openai", "auth", "OpenAI: OPENAI_API_KEY is not set (.env.local).");
      }
      const client = new OpenAI({ apiKey: options.apiKey, maxRetries: 2, timeout: 60_000 });
      send = (params, requestOptions) => client.responses.create(params, requestOptions);
    }
    return send;
  };

  return {
    name: "openai",
    model: options.model,
    async generate(request) {
      const params = buildOpenAiRequest(request, options);
      const call = getSend();
      let response: Response;
      try {
        response = await call(params, { signal: request.signal });
      } catch (error) {
        throw toLlmError(error);
      }
      options.onRawResponse?.(response);
      return parseOpenAiResponse(response);
    },
  };
}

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
