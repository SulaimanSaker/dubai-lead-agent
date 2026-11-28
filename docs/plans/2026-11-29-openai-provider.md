# OpenAI provider (GPT-6 Luna)

**Goal:** add `LLM_PROVIDER=openai` so the agent can run on OpenAI's `gpt-6-luna`, and add it as a row in the
model comparison.

**Facts (OpenAI model page, checked 2026-11-29):**

- Model id `gpt-6-luna`. Price per 1M tokens: $0.10 input, $0.01 cached input, $0.50 output. Prompts over 272K
  input tokens cost 2× input and 1.5× output for the whole request.
- Reasoning effort: `none | low | medium (default) | high | xhigh | max`.
- Function calling works on the **Responses API**. Chat Completions supports tools only with
  `reasoning_effort: none`, so we use Responses.

**Files to add/change:**

- `src/agent/llm/openai.ts` (new): adapter on the Responses API, using the `openai` SDK we already have.
- `src/agent/llm/openai.test.ts` (new) + `fixtures/openai-*.json`: recorded responses, no network.
- `src/agent/llm/types.ts`: `ProviderName` adds `"openai"`.
- `src/agent/llm/config.ts`: `OPENAI_API_KEY`, `OPENAI_MODEL` (default `gpt-6-luna`), `OPENAI_EFFORT`
  (default `low`, same as Claude, for cost and speed).
- `src/agent/llm/index.ts`: register the adapter.
- `src/agent/llm/pricing.ts`: Luna prices, including the over-272K tier.
- `src/agent/llm-contract.test.ts`: add `openai` to the shared contract test.
- `scripts/record-llm-fixtures.ts`, `evals/run.ts`: accept `openai`.
- `.env.example`, `README.md` (comparison row), `docs/architecture.md`.
- `docs/decisions/0008-openai-provider.md`: ADR (why Responses API, why reasoning replay).

**Steps:**

1. ADR + config + types + pricing (with tests).
2. Adapter:
   - Map our messages to Responses `input` items. `context` → a `developer` message in the same place
     (append-only, so the system prompt stays frozen, ADR 0006). Tool results → `function_call_output`.
   - Tools → `{ type: "function", strict: false }`. Strict mode needs every field to be required, and our Zod
     schemas have optional fields. Zod still checks the arguments.
   - `store: false` + `include: ["reasoning.encrypted_content"]`. Save the output items in `providerData` and
     replay them unchanged on the next call (like Claude's thinking blocks). From another provider's turns,
     rebuild the history from the neutral fields.
   - Response → `{ text, toolCalls, stop, usage }`: `incomplete` / `max_output_tokens` → `max_tokens`, a refusal
     item or content filter → `refusal`. Map SDK errors to `LlmError` the same way the local adapter does.
3. Record fixtures (greeting, text reply, tool call, after tool result, max tokens) with a real key, then add the
   contract tests.
4. `npm run check`, then the `architecture-reviewer` subagent.
5. Evals: `npm run evals -- --provider openai` (prompt v3, 3 reps, Sonnet judge). Add the real numbers to the
   README table.

**Tests:** adapter unit tests for message mapping, reasoning replay, stop mapping and error mapping; the shared
contract test passes for all three providers; pricing test for the 272K tier.

**Risks / open questions:**

- Needs an OpenAI API key in `.env.local`, with credit, for steps 3 and 5. The estimated cost is under $1 (the
  same token price as Haiku, plus reasoning tokens).
- Prompt v3 was tuned on Haiku. Luna may score lower on it. We report the result as measured and don't tune the
  prompt for Luna in this step.
- Newer OpenAI models exist (GPT-6.1/6.2 Sol). `OPENAI_MODEL` makes switching a config change.

**Status:** done (2026-11-29)

## Results

- **Built** as planned: `openai.ts` on the Responses API (`store: false`, reasoning replayed from `providerData`), config,
  pricing, contract test on 3 providers, `--provider openai` for evals and the recorder, ADR 0008. `npm run check`:
  339 tests pass. Architecture review: no blocking issues.
- **Fixed on the way:** `npm run llm:record -- <provider>` never received its argument (npm appended it to the chained
  `prettier` command); the recorder now formats its own files. The ESLint provider-SDK rule's bare `openai` pattern
  also matched our own `@/agent/llm/openai` path; it is now anchored (`/openai`), and the real SDK is still blocked.
- **After review:** a cut-off or refused turn is rebuilt from its text (no raw items replayed); HTTP 408/504 map to
  `timeout` like Claude.
- **Live checks:** `agent:try` qualified, searched, booked and handed off (5 replies, $0.0009). A replay of a turn
  with a real reasoning item (effort high) and three tool calls was accepted with `store: false`.
- **Evals** (`evals/runs/gpt-6-luna/baseline/`, prompt v3, 33 cases × 3, judge Sonnet 5.5, 140 s, $0.36 incl. judge):

| 33 cases × 3, prompt v3                        | Claude Haiku 5.5 | GPT-6 Luna (effort low) |
| ---------------------------------------------- | ---------------- | ----------------------- |
| Pass                                           | 96% (95/99)      | 92% (91/99)             |
| Code checks                                    | 100%             | 96%                     |
| Price cases (4 × 3)                            | 12/12            | 10/12                   |
| Judge answers / grounded / professional        | 100% / 96% / 99% | 97% / 97% / 99%         |
| Latency per turn · agent cost per case         | 2.4 s · $0.00049 | 2.5 s · $0.00017        |
| Output tokens per case · input read from cache | 427 · 83%        | 145 · 94%               |

Luna's 8 failing runs: `buyer-states-a-wrong-sale-price` and `arabic-buyer-states-a-wrong-price` handed off instead of
correcting the price (1 of 3 each); `cash-buyer-marina-2bed` didn't save purpose "rent" (2 of 3);
`just-browsing-no-requirements` said "areas across Dubai" without naming any (2 of 3); `sunday-is-closed` offered
"another time that day" (1 of 3); `asks-saturday-does-not-book-yet` guessed a timeline (1 of 3). Not a Pass failure, but flagged by the judge: one
Arabic reply (`arabic-buyer-marina`) used a feminine verb form without knowing the buyer's gender.

**Decision:** Haiku stays the default. Luna is a comparison row and a one-setting switch (`LLM_PROVIDER=openai`).
Not done on purpose: no prompt tuning for Luna (a prompt v4 would be a separate plan).
