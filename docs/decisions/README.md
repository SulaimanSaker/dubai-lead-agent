# Architecture Decision Records (ADRs)

Short notes on important decisions: what we chose, why, and what we rejected.
New ADRs: use the `write-adr` skill. Never edit an accepted ADR's decision — write a new one that supersedes it.

| #    | Decision                                                                                                                  | Status   |
| ---- | ------------------------------------------------------------------------------------------------------------------------- | -------- |
| 0001 | [Stack](0001-stack.md)                                                                                                    | accepted |
| 0002 | [Model choice and swappable model layer](0002-model-layer.md)                                                             | accepted |
| 0003 | [libSQL client as the SQLite driver](0003-libsql-driver.md)                                                               | accepted |
| 0004 | [The agent layer may use the database](0004-agent-owns-conversation.md)                                                   | accepted |
| 0005 | [Tracing with Langfuse behind an observer interface](0005-tracing.md)                                                     | accepted |
| 0006 | [Frozen system prompt; changing context as messages](0006-frozen-system-prompt.md)                                        | accepted |
| 0007 | [Evals: code checks first, a different model as judge, versioned grading](0007-evals-and-judge.md)                        | accepted |
| 0008 | [OpenAI (GPT-6 Luna) as a third provider, on the Responses API](0008-openai-provider.md)                                  | accepted |
| 0009 | [Prices come from structured fields, never from tool text](0009-untrusted-tool-text.md)                                   | accepted |
| 0010 | [Code layout: small files, one job each, grouped by stage](0010-code-layout.md)                                           | accepted |
| 0011 | [Knowledge search (BM25), and the tool list as part of the prompt version](0011-knowledge-search-and-versioned-tools.md)  | accepted |
| 0012 | [Handoff rules in code, and a safety floor after the loop](0012-handoff-rules-and-safety-floor.md)                        | accepted |
| 0013 | [Replies may only claim bookings and handoffs that happened](0013-claims-guard.md)                                        | accepted |
| 0014 | [Prompt-injection defences in code: budget source, payment check, listing-text filter](0014-prompt-injection-defences.md) | proposed |
