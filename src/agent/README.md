# src/agent

The agent: it takes one buyer message, talks to the model, runs tools, checks the reply and saves the turn.
Rules for changing it: [`CLAUDE.md`](CLAUDE.md). The whole system: [`docs/architecture.md`](../../docs/architecture.md).

## Read it in this order

1. **[`index.ts`](index.ts)**: the public API the app uses (`sendBuyerMessage`, `getLeads`, `getLead`).
2. **[`chat/handle-message.ts`](chat/handle-message.ts)**: one buyer message, end to end: validate the input,
   create the lead, load the conversation, run the loop (traced), save the turn in one batch, return the reply.
3. **[`loop/run-turn.ts`](loop/run-turn.ts)**: the agent loop, in numbered steps. First, hidden characters are
   stripped from the buyer's message. 0. code handoff rules check the buyer's message;
   1. add the turn's context (Dubai time, lead so far) after the buyer's message;
   2. call the model (frozen system prompt + conversation + tools);
   3. the model asked for tools → run them, add the results, back to 2 (repeated misuse → a human takes over);
      listing text in a result is filtered first; `update_lead` with a budget the buyer never wrote doesn't run;
   4. the model replied → price guard: every amount must come from a tool (else one retry, then a safe reply);
      then the payment check: no bank details, payment instructions or granted discounts (else a fixed reply);
      then the claims guard: a claimed booking or handoff must be in the database (else a fixed reply);
   5. return the reply;
   6. safety floor: a rule fired in step 0 and nobody handed off → the server hands off.

   Every other way out (too many steps, timeout, provider error, refusal, cut-off, a bug) ends in a fixed safe
   reply with a named outcome.

4. **[`guards/price-guard.ts`](guards/price-guard.ts)**: why the agent can't invent a price.
   **[`loop/handoff-floor.ts`](loop/handoff-floor.ts)**: why a plain "I want a person" reaches one, even with the
   model down.
   **[`guards/untrusted-text.ts`](guards/untrusted-text.ts)** and **[`guards/payments.ts`](guards/payments.ts)**: why
   a note planted in a listing can't move money (ADR 0014).
5. **[`llm/claude/`](llm/claude/)**: how one model provider is called. Every provider has the same three files.

## Folders

| Folder     | What                                                                                                                                                                 |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chat/`    | the entry point for one buyer message; the per-lead queue (no two turns of one lead at the same time)                                                                |
| `loop/`    | the model ↔ tools loop, its limits and outcomes, running one tool, server handoffs, the safety floor, the budget check, the listing-text filter on tool results      |
| `guards/`  | money in text, the price guard, the handoff rules, action claims, payments in replies, the budget source, listing-text filtering, the fixed safe replies (EN and AR) |
| `prompts/` | versioned prompts (`v1`–`v3`); a version = system prompt + turn context + price-correction note                                                                      |
| `llm/`     | the only code that talks to a model: `claude/`, `openai/`, `local/` behind one `LlmProvider` interface                                                               |
| `tracing/` | what the agent reports (an interface, no SDK); `tracing/langfuse/` sends it to Langfuse                                                                              |
| `leads/`   | lead score and summary (pure functions), and what each page shows                                                                                                    |
| `store/`   | the database client and the saved conversation                                                                                                                       |
| `testing/` | a scripted fake model and a recording tracer, for tests                                                                                                              |

Every folder except `testing/` has an `index.ts` with a short map of its files; other code usually imports the
folder, not its files (exceptions: ADR 0010).
