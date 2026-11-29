/** The provider the agent calls: build the request, send it, read the response. */
import OpenAI from "openai";
import type {
  Response,
  ResponseCreateParamsNonStreaming,
} from "openai/resources/responses/responses";
import { buildOpenAiRequest } from "@/agent/llm/openai/request";
import { parseOpenAiResponse, toLlmError } from "@/agent/llm/openai/response";
import { LlmError, type LlmProvider } from "@/agent/llm/types";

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
