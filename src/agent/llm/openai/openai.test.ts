import { readFileSync } from "node:fs";
import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";
import {
  buildOpenAiRequest,
  createOpenAiProvider,
  parseOpenAiResponse,
  toOpenAiInput,
  type OpenAiSend,
} from "@/agent/llm/openai";
import { LlmError, toAssistantMessage, type LlmRequest } from "@/agent/llm/types";

type Response = Awaited<ReturnType<OpenAiSend>>;

const TOOL = {
  name: "search_listings",
  description: "Search listings.",
  jsonSchema: { type: "object" as const, properties: { area: { type: "string" } } },
};

const baseRequest: LlmRequest = {
  system: "Fixed rules.",
  messages: [{ role: "user", text: "hi" }],
  tools: [TOOL],
};

function fixture(name: string): Response {
  const url = new URL(`../fixtures/openai-${name}.json`, import.meta.url);
  return (JSON.parse(readFileSync(url, "utf8")) as { response: Response }).response;
}

function response(output: unknown[], extra: Record<string, unknown> = {}): Response {
  return {
    id: "resp_1",
    object: "response",
    model: "gpt-6-luna",
    status: "completed",
    incomplete_details: null,
    output,
    usage: {
      input_tokens: 100,
      input_tokens_details: { cached_tokens: 0, cache_write_tokens: 0 },
      output_tokens: 10,
      output_tokens_details: { reasoning_tokens: 0 },
      total_tokens: 110,
    },
    ...extra,
  } as unknown as Response;
}

const reasoning = { id: "rs_1", type: "reasoning", summary: [], encrypted_content: "enc" };
const message = (text: string) => ({
  id: "msg_1",
  type: "message",
  role: "assistant",
  status: "completed",
  phase: "final_answer",
  content: [{ type: "output_text", text, annotations: [] }],
});
const functionCall = (callId: string, args: string) => ({
  id: `fc_${callId}`,
  type: "function_call",
  call_id: callId,
  name: "search_listings",
  arguments: args,
  status: "completed",
});

describe("buildOpenAiRequest", () => {
  it("uses the Responses API statelessly, with the frozen rules as instructions", () => {
    const params = buildOpenAiRequest(baseRequest, { model: "gpt-6-luna", effort: "low" });
    expect(params).toMatchObject({
      model: "gpt-6-luna",
      instructions: "Fixed rules.",
      reasoning: { effort: "low" },
      store: false,
      include: ["reasoning.encrypted_content"],
      input: [{ role: "user", content: "hi" }],
    });
    expect(params).not.toHaveProperty("temperature");
  });

  it("sends tools as non-strict functions (our schemas have optional fields)", () => {
    const params = buildOpenAiRequest(baseRequest, { model: "gpt-6-luna", effort: "low" });
    expect(params.tools).toEqual([
      {
        type: "function",
        name: "search_listings",
        description: "Search listings.",
        parameters: TOOL.jsonSchema,
        strict: false,
      },
    ]);
  });
});

describe("toOpenAiInput", () => {
  it("sends context as a developer message in place, and tool results as function_call_output", () => {
    expect(
      toOpenAiInput([
        { role: "user", text: "hi" },
        { role: "context", text: "Now: Mon 16 Nov 2026" },
        {
          role: "assistant",
          text: "",
          toolCalls: [
            { id: "call_1", name: "search_listings", input: { area: "JVC" }, inputError: null },
          ],
        },
        {
          role: "tool",
          callId: "call_1",
          name: "search_listings",
          result: '{"ok":true}',
          isError: false,
        },
      ]),
    ).toEqual([
      { role: "user", content: "hi" },
      { role: "developer", content: "Now: Mon 16 Nov 2026" },
      {
        type: "function_call",
        call_id: "call_1",
        name: "search_listings",
        arguments: '{"area":"JVC"}',
      },
      { type: "function_call_output", call_id: "call_1", output: '{"ok":true}' },
    ]);
  });

  it("replays its own turn unchanged, reasoning items included", () => {
    const result = parseOpenAiResponse(response([reasoning, functionCall("call_1", "{}")]));
    expect(toOpenAiInput([toAssistantMessage(result)])).toEqual([
      reasoning,
      functionCall("call_1", "{}"),
    ]);
  });

  it("rebuilds a turn written by another provider from the neutral fields", () => {
    expect(
      toOpenAiInput([
        {
          role: "assistant",
          text: "Let me check.",
          toolCalls: [
            { id: "toolu_1", name: "get_listing", input: { listingId: "L02" }, inputError: null },
          ],
          providerData: { provider: "claude", model: "claude-haiku-5-5", content: [] },
        },
      ]),
    ).toEqual([
      { role: "assistant", content: "Let me check." },
      {
        type: "function_call",
        call_id: "toolu_1",
        name: "get_listing",
        arguments: '{"listingId":"L02"}',
      },
    ]);
  });
});

describe("parseOpenAiResponse", () => {
  it("reads text, tool calls and usage (input already includes cached tokens)", () => {
    const result = parseOpenAiResponse(fixture("tool-call"));
    expect(result.stop).toBe("tool_use");
    expect(result.toolCalls.map((call) => call.name)).toEqual(["search_listings", "update_lead"]);
    expect(result.usage).toEqual({
      inputTokens: 1474,
      outputTokens: 89,
      cachedInputTokens: 1451,
      cacheWriteInputTokens: 20,
    });
    expect(result.model).toBe("gpt-6-luna");
  });

  it("joins the text of message items and ignores reasoning", () => {
    const result = parseOpenAiResponse(response([reasoning, message("Hello")]));
    expect(result).toMatchObject({ stop: "end", text: "Hello", toolCalls: [] });
  });

  it("reports bad JSON arguments as inputError instead of throwing", () => {
    const result = parseOpenAiResponse(response([functionCall("call_1", '{"area": "JV')]));
    expect(result.toolCalls[0]).toMatchObject({ id: "call_1", input: {} });
    expect(result.toolCalls[0]?.inputError).toMatch(/not valid JSON/);
  });

  it("a cut-off response has no tool calls and is replayed as its plain text only", () => {
    const result = parseOpenAiResponse(fixture("max-tokens"));
    expect(result).toMatchObject({
      stop: "max_tokens",
      text: "Here are the details of",
      toolCalls: [],
    });
    expect(result.providerData.content).toEqual([]);
    // No reasoning item, message id or unanswered function_call is sent back.
    expect(toOpenAiInput([toAssistantMessage(result)])).toEqual([
      { role: "assistant", content: "Here are the details of" },
    ]);
  });

  it("maps a refusal part and a content filter to refusal", () => {
    const refusal = parseOpenAiResponse(fixture("refusal"));
    expect(refusal).toMatchObject({ stop: "refusal", text: "", toolCalls: [] });
    const filtered = parseOpenAiResponse(
      response([], { status: "incomplete", incomplete_details: { reason: "content_filter" } }),
    );
    expect(filtered.stop).toBe("refusal");
  });

  it("maps a failed response to other", () => {
    expect(parseOpenAiResponse(response([], { status: "failed" })).stop).toBe("other");
  });
});

describe("createOpenAiProvider", () => {
  const failWith = (error: unknown) =>
    createOpenAiProvider({
      model: "gpt-6-luna",
      effort: "low",
      send: () => Promise.reject(error),
    }).generate(baseRequest);

  it("returns the parsed result, passes the abort signal and reports the raw response", async () => {
    const raw = response([message("Hi")]);
    const send = vi.fn<OpenAiSend>().mockResolvedValue(raw);
    const onRawResponse = vi.fn();
    const signal = new AbortController().signal;
    const provider = createOpenAiProvider({
      model: "gpt-6-luna",
      effort: "low",
      send,
      onRawResponse,
    });

    const result = await provider.generate({ ...baseRequest, signal });

    expect(provider).toMatchObject({ name: "openai", model: "gpt-6-luna" });
    expect(result.text).toBe("Hi");
    expect(send.mock.calls[0]?.[1]).toEqual({ signal });
    expect(onRawResponse).toHaveBeenCalledWith(raw);
  });

  it("fails with an auth LlmError when no API key is set", async () => {
    const provider = createOpenAiProvider({ model: "gpt-6-luna", effort: "low" });
    await expect(provider.generate(baseRequest)).rejects.toMatchObject({
      name: "LlmError",
      provider: "openai",
      kind: "auth",
    });
  });

  it("maps SDK errors to LlmError kinds", async () => {
    const apiError = (status: number, body: Record<string, unknown> = {}) =>
      OpenAI.APIError.generate(status, body, "boom", new Headers());

    await expect(failWith(new OpenAI.APIUserAbortError())).rejects.toMatchObject({
      kind: "timeout",
    });
    await expect(failWith(new OpenAI.APIConnectionTimeoutError())).rejects.toMatchObject({
      kind: "timeout",
    });
    await expect(failWith(new OpenAI.APIConnectionError({ message: "x" }))).rejects.toMatchObject({
      kind: "unavailable",
    });
    await expect(failWith(apiError(429))).rejects.toMatchObject({ kind: "rate_limit" });
    await expect(
      failWith(apiError(429, { error: { code: "insufficient_quota" } })),
    ).rejects.toMatchObject({
      kind: "auth",
    });
    await expect(failWith(apiError(401))).rejects.toMatchObject({ kind: "auth" });
    await expect(failWith(apiError(500))).rejects.toMatchObject({ kind: "unavailable" });
    await expect(failWith(apiError(504))).rejects.toMatchObject({ kind: "timeout" });
    await expect(failWith(apiError(408))).rejects.toMatchObject({ kind: "timeout" });
    await expect(failWith(apiError(400))).rejects.toMatchObject({ kind: "bad_request" });
  });

  it("re-throws errors that are not from the SDK (bugs) unchanged", async () => {
    const bug = new TypeError("oops");
    await expect(failWith(bug)).rejects.toBe(bug);
    await expect(failWith(bug)).rejects.not.toBeInstanceOf(LlmError);
  });
});
