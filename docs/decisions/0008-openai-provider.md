# 0008 — OpenAI (GPT-6 Luna) as a third provider, on the Responses API

- **Status:** accepted
- **Date:** 2026-11-29

## Context

We want a second cloud model in the comparison, from a different vendor. OpenAI's `gpt-6-luna` costs the same per token
as Claude Haiku 5.5: $0.10 per million input tokens, $0.50 per million output, and $0.01 for cached input. Above 272K
input tokens the whole request costs 2× input and 1.5× output. Source: OpenAI's model page, checked 2026-11-29.

gpt-6-luna is a reasoning model. Its effort can be `none`, `low`, `medium` (the default), `high`, `xhigh` or `max`.
OpenAI offers two APIs for it:

- **Chat Completions**: supports function calling **only with reasoning off** (`reasoning_effort: none`).
- **Responses**: function calling with reasoning on. Each response is a list of output items: `reasoning`, `message`
  and `function_call`.

The project already depends on the `openai` SDK, which the LM Studio adapter uses.

## Decision

- Add a new adapter, `src/agent/llm/openai.ts`, selected with `LLM_PROVIDER=openai`. It uses the official
  `openai` SDK's **Responses API**.
- **Stateless:** `store: false` and `include: ["reasoning.encrypted_content"]`. The response's output items, reasoning
  included, are saved in `providerData` and replayed unchanged on the next call, the same way the Claude adapter
  replays thinking blocks. We don't use `previous_response_id`, because the conversation lives in our database
  (ADR 0004).
- A cut-off or refused response is not replayed from its raw items. It is rebuilt from its plain text instead. An
  unanswered `function_call` makes every later request fail, and the raw items depend on each other: a reasoning
  item needs the item after it, and a message may need its reasoning item.
- `context` messages become `developer` messages in the same place in the conversation. The system prompt goes in
  `instructions` and never changes (ADR 0006).
- Tools are sent with `strict: false`. Strict mode needs every property to be required, and our Zod schemas have
  optional fields. Zod still validates every tool call.
- Defaults: `OPENAI_MODEL=gpt-6-luna` and `OPENAI_EFFORT=low`, the same effort as Claude, for cost and speed. No
  `temperature`.
- Errors are mapped to `LlmError` the same way as for the other providers. Running out of credit (a 429 with code
  `insufficient_quota`) maps to `auth`, not `rate_limit`, because waiting won't fix it.

## Alternatives considered

- **Reuse the LM Studio adapter (Chat Completions) with a different base URL and key.** It's the least code, but tools
  would only work with reasoning off. We would be testing a weaker setup than the one OpenAI recommends.
- **Stateful Responses (`store: true` + `previous_response_id`).** Requests would be smaller, but the history would
  live on OpenAI's servers as well as ours. A conversation couldn't switch provider, and replays wouldn't be
  reproducible from our database.
- **Strict function schemas.** They would guarantee schema-valid arguments, but every tool schema would have to mark
  optional fields as nullable and required. That changes the shared tool definitions for one provider. Zod already
  catches bad arguments, and the loop lets the model fix them.

## Consequences

- There are now three adapters behind `LlmProvider`, and the shared contract test runs every scenario through all
  three.
- The ESLint rule that blocks provider SDKs outside `src/agent/llm/` had to be anchored (`/openai`). Its bare `openai`
  pattern also matched our own `@/agent/llm/openai` path.
- Prices for OpenAI models live in `pricing.ts` next to Claude's, keyed by provider. They are dated, so check them
  when prices change.
- `OPENAI_API_KEY` is required for this provider. Without it, the first call fails with an `auth` LlmError.
- The eval runner accepts `--provider openai` and, as for Claude, requires that the requested model answers.
