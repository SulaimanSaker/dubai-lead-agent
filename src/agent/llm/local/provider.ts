/** The provider the agent calls: build the request, send it, read the response. */
import OpenAI from "openai";
import type {
  ChatCompletion,
  ChatCompletionCreateParamsNonStreaming,
} from "openai/resources/chat/completions/completions";
import { buildLocalRequest } from "@/agent/llm/local/request";
import { parseLocalResponse, toLlmError } from "@/agent/llm/local/response";
import type { LlmProvider } from "@/agent/llm/types";

export type LocalSend = (
  params: ChatCompletionCreateParamsNonStreaming,
  requestOptions: { signal?: AbortSignal },
) => Promise<ChatCompletion>;

export interface LocalOptions {
  baseUrl: string;
  model: string;
  /** Replaces the real API call. Used by tests (recorded responses) and the fixture recorder. */
  send?: LocalSend;
  /** Called with every raw response (fixture recording; tracing later). */
  onRawResponse?: (response: ChatCompletion) => void;
}

/**
 * A local model in LM Studio through its OpenAI-compatible API.
 * `temperature: 0` so development runs are as repeatable as a local model allows.
 */
export function createLocalProvider(options: LocalOptions): LlmProvider {
  let send = options.send;
  const getSend = (): LocalSend => {
    if (!send) {
      // LM Studio ignores the key, but the SDK requires one. A 4 GB GPU is slow: allow 2 minutes.
      const client = new OpenAI({
        baseURL: options.baseUrl,
        apiKey: "lm-studio",
        maxRetries: 1,
        timeout: 120_000,
      });
      send = (params, requestOptions) => client.chat.completions.create(params, requestOptions);
    }
    return send;
  };

  return {
    name: "local",
    model: options.model,
    async generate(request) {
      const params = buildLocalRequest(request, options.model);
      let response: ChatCompletion;
      try {
        response = await getSend()(params, { signal: request.signal });
      } catch (error) {
        throw toLlmError(error, options.baseUrl);
      }
      options.onRawResponse?.(response);
      return parseLocalResponse(response);
    },
  };
}
