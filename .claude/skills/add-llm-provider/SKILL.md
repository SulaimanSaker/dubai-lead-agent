---
name: add-llm-provider
description: Add or change a model provider adapter in src/agent/llm/ (e.g. Claude via the Anthropic SDK, OpenAI via the Responses API, a local model via LM Studio) behind the LlmProvider interface, with a contract test. Use when connecting a new model or changing how a provider is called.
---

# Add an LLM provider adapter

All model access goes through the `LlmProvider` interface in `src/agent/llm/types.ts`.
The rest of the app must not know which model is running.

## Steps

1. **Plan + ADR.** A new provider is an architecture decision → `write-adr` skill.
2. **Create `src/agent/llm/<provider>/`** implementing `LlmProvider`, with the same files as `claude/`, `openai/`
   and `local/`:
   - `request.ts`: map our messages → the provider's message format, and our tool definitions (built from the Zod
     schemas in `src/tools/`) → the provider's tool format.
   - `response.ts`: map the provider's response → our `LlmResult` (text, tool calls, stop, usage), and SDK errors
     → `LlmError`. Parse tool arguments with `parseToolArguments`; the tool's Zod schema validates them before
     anything runs — never trust raw model output.
   - `provider.ts`: `create<Provider>Provider(options)` sends the request and reads the response.
   - `index.ts`: re-exports what other code and tests use.
   - Read config from env (validated with Zod). Never hard-code keys.
3. **For Claude:** use the official Anthropic SDK (`@anthropic-ai/sdk`) — not an OpenAI-compatible shim.
   Load the `claude-api` skill first for current API details (model IDs, thinking/effort settings, tool use, refusals).
4. **For LM Studio:** use its OpenAI-compatible endpoint (`LMSTUDIO_BASE_URL`, default `http://localhost:1234/v1`).
   **For OpenAI:** use the Responses API (`openai/`); Chat Completions only allows tools with reasoning off.
   See ADR 0008.
5. **Register** it in `src/agent/llm/index.ts` under a new `LLM_PROVIDER` value; add the variable to `.env.example`.
6. **Contract test** `src/agent/llm/<provider>/<provider>.test.ts`: feed a recorded provider response (no
   network) through the adapter and assert the output shape matches the other adapters (text and/or tool calls with valid arguments).
   Record fixtures with `npm run llm:record -- <provider>` and add the provider to `src/agent/llm-contract.test.ts`.
   Add its prices to `src/agent/llm/pricing.ts`, and its name to `PROVIDER_NAMES` in `types.ts`.
7. **Run evals** with `--provider <name>` and add the row to the model comparison table in `README.md`.

## Rules

- Provider SDK imports are allowed **only** in `src/agent/llm/` (ESLint enforces it).
- Errors from the provider (rate limits, timeouts, refusals) are mapped to one error type the loop understands.
