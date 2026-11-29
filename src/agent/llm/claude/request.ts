/** Our request (system prompt, messages, tools) → a Claude Messages API request. */
import type {
  BetaContentBlockParam,
  BetaMessageParam,
  BetaTool,
  MessageCreateParamsNonStreaming,
} from "@anthropic-ai/sdk/resources/beta/messages/messages";
import type { ClaudeOptions } from "@/agent/llm/claude/provider";
import type { LlmMessage, LlmRequest } from "@/agent/llm/types";

/** Chat replies are short; this is a safety cap, not a target. */
const MAX_TOKENS = 16_000;
/** On a policy refusal, the API retries on a server-chosen fallback model inside the same call. */
const FALLBACK_BETA = "server-side-fallback-2026-07-01";

/**
 * Haiku models have no server-side fallback, and Anthropic says not to send `fallbacks` to them.
 * Their refusals come back as `stop: "refusal"` and the loop handles them.
 */
export function supportsServerFallback(model: string): boolean {
  return !model.startsWith("claude-haiku-");
}

export function buildClaudeRequest(
  request: LlmRequest,
  options: Pick<ClaudeOptions, "model" | "effort">,
): MessageCreateParamsNonStreaming {
  const system: MessageCreateParamsNonStreaming["system"] = [
    // Tools render before the system prompt, so this breakpoint caches tools + the frozen rules.
    { type: "text", text: request.system, cache_control: { type: "ephemeral" } },
  ];

  return {
    model: options.model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: options.effort },
    ...(supportsServerFallback(options.model) && {
      betas: [FALLBACK_BETA],
      fallbacks: "default" as const,
    }),
    system,
    tools: request.tools.map((tool): BetaTool => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.jsonSchema,
    })),
    messages: toClaudeMessages(request.messages),
  };
}

/**
 * Our messages → Claude messages.
 * - Tool results become `tool_result` blocks; all results of one step share ONE user message.
 * - A Claude assistant turn is replayed from its raw content (thinking blocks included, unchanged).
 * - `context` becomes a mid-conversation `role: "system"` message (it always follows a user or tool-result
 *   message in our conversations). Two in a row are joined into one, the same way every time.
 */
export function toClaudeMessages(messages: LlmMessage[]): BetaMessageParam[] {
  const out: BetaMessageParam[] = [];
  const add = (role: "user" | "assistant", blocks: BetaContentBlockParam[]) => {
    if (blocks.length === 0) return;
    const last = out.at(-1);
    // Only user content is merged (tool results + text). Two assistant turns are never merged:
    // that would edit Claude's history, which current Claude models check. The loop keeps a user turn between them.
    if (role === "user" && last?.role === "user" && Array.isArray(last.content)) {
      last.content.push(...blocks);
    } else {
      out.push({ role, content: [...blocks] });
    }
  };

  for (const message of messages) {
    if (message.role === "user") {
      add("user", [{ type: "text", text: message.text }]);
    } else if (message.role === "context") {
      const last = out.at(-1);
      if (last?.role === "system" && typeof last.content === "string") {
        last.content = `${last.content}\n\n${message.text}`;
      } else if (last?.role === "user") {
        out.push({ role: "system", content: message.text });
      } else {
        // A system message must follow a user message. Our loop never produces anything else, but if a
        // future change did, a 400 here would block the lead forever; send it as user text instead.
        add("user", [{ type: "text", text: `[Context for the assistant]\n${message.text}` }]);
      }
    } else if (message.role === "tool") {
      add("user", [
        {
          type: "tool_result",
          tool_use_id: message.callId,
          content: message.result,
          is_error: message.isError,
        },
      ]);
    } else {
      const raw = message.providerData;
      if (raw?.provider === "claude" && Array.isArray(raw.content)) {
        add("assistant", raw.content as BetaContentBlockParam[]);
      } else {
        // Written by another provider: rebuild from the neutral fields.
        const blocks: BetaContentBlockParam[] = [];
        if (message.text) blocks.push({ type: "text", text: message.text });
        for (const call of message.toolCalls) {
          blocks.push({ type: "tool_use", id: call.id, name: call.name, input: call.input ?? {} });
        }
        add("assistant", blocks);
      }
    }
  }
  return out;
}
