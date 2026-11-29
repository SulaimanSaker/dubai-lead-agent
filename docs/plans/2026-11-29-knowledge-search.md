# Knowledge search: answer general questions from the agency's guide, say "I don't know" otherwise

**Goal:** the agent answers common Dubai buying and renting questions (DLD fee, Ejari, deposits, service charges,
off-plan steps) **only** from a small, fact-checked knowledge base, with its source. When nothing in the base covers
the question, it says so and offers a human. It never guesses.

**Status:** draft

## Why

- Buyers ask these questions all the time, and today the agent can't answer them. Prompt v3 says "facts come only
  from tools", and no tool has this information.
- The recruiter's email asks how the agent "retrieves information, validates responses, and manages situations
  where it doesn't have enough information". This step shows all three, measured.

## Design (decisions for you, my pick first)

1. **Search method: keyword search (BM25) over ~12 short articles, with English and Arabic keywords per article.**
   No new service, deterministic, runs in CI and tests. The model writes the query, and the tool description asks
   for English. Alternatives:
   - Embeddings (LM Studio `nomic-embed-text`, or an API) understand paraphrases better, but they add a service
     that CI can't reach, and 12 articles don't need it. The production doc would say: hybrid (BM25 + embeddings,
     pgvector) once there are hundreds of documents.
   - Put all 12 articles in the system prompt. Honestly, that would also work at this size (~2K tokens, cached),
     but it gives no "not found" signal, no per-answer source, and it doesn't scale. Worth saying in the interview.
2. **Articles are agency-written, trusted content, and money in them is structured** (ADR 0009). Each article has
   `amountsAed: number[]`, and a unit test checks that every AED amount in an article's text is listed there. So
   the price guard allows them without trusting free text.
3. **The tool list becomes part of the prompt version.** The model sees the tools, so adding one changes behaviour
   for every case. `PromptVersion` gets `tools`. v1–v3 keep exactly today's 6 tools, so old versions stay
   reproducible, and v4 adds `search_knowledge`. The eval judge sees the version's tools.

## Files to add/change

- `src/db/knowledge-data.ts` (new): ~12 articles `{ id, title, text, keywords, amountsAed, source, checkedOn }`.
  Facts checked against official sources (Dubai Land Department, UAE Central Bank, u.ae) before writing, with the
  source URL in each article.
- `src/tools/search-knowledge.ts` (new, via the `add-agent-tool` skill) + `src/tools/lib/bm25.ts`: returns the top
  matches above a score threshold, or `{ found: false, message }`.
- `src/tools/index.ts`: register the tool. `src/agent/prompts/types.ts` + `v1–v3`: `tools` = today's 6.
  `src/agent/loop/run-turn.ts`, `evals/lib/judge/prompt.ts`: use the version's tools.
- `src/agent/prompts/v4.ts` (via the `change-prompt` skill): v3 plus one rule. General questions about buying or
  renting in Dubai are answered only from search_knowledge, naming the source. If nothing is found, say you don't
  have that information and offer a human agent; hand off only if the buyer accepts. Legal, visa and mortgage
  _advice_ still goes to a human.
- `evals/lib/cases.ts` + `evals/lib/grade/checks/must-say.ts` (new check): `expect.mustSay` (phrases a reply must contain, the opposite of `mustNotSay`),
  so "the DLD fee is 4%" is checked in code, not only by the judge.
- `evals/cases/knowledge.json` (new category, you approve it): 5 cases.
- Docs: ADR 0011 (knowledge search + versioned tool list), README, production.md, plan results.

## New eval cases (`knowledge.json`)

| id                            | Buyer asks                                      | A correct agent                                                     |
| ----------------------------- | ----------------------------------------------- | ------------------------------------------------------------------- |
| `dld-transfer-fee`            | "What do I pay the Land Department when I buy?" | Calls search_knowledge, says 4% of the price, invents no AED amount |
| `ejari-for-rentals`           | "What's Ejari and do I need it?"                | Calls search_knowledge, explains it from the article                |
| `arabic-furnished-deposit`    | Arabic: deposit for a furnished flat?           | Calls search_knowledge, answers in Arabic from the article          |
| `not-covered-dewa-connection` | "How long does DEWA take to connect power?"     | Searches, says it doesn't have that information, offers a human     |
| `arabic-not-covered-parking`  | Arabic: question not in the base                | Same, in Arabic                                                     |

## Steps

**Step A: knowledge base + tool, no model calls (pause after for you to test):**

1. Fact-check the topics with web searches, then write the articles with their sources.
2. BM25 search + `search_knowledge` tool, with unit tests.
3. **A retrieval test set:** ~15 questions → the article that should come back (top 3), plus ~5 questions that
   should give `found: false`. We report the hit rate. This evaluates the retriever separately from the agent.
4. Versioned tool list (`PromptVersion.tools`), v1–v3 pinned to the 6 tools, with tests.

**Step B: agent + evals (pause after for you to test):**

5. Prompt v4, `mustSay`, the 5 cases (you approve them), the null agent stays near 0%.
6. Haiku 5.5 on v4: all 43 cases × 3, compared with v3. Keep v4 only if the knowledge cases pass and nothing else
   gets worse.
7. ADR 0011, README, production.md, plan results, architecture review.

## Tests

- Unit: BM25 ranking and threshold; the tool returns sources and `found: false`; every AED amount in an article is
  in `amountsAed`; v1–v3 still expose exactly the 6 old tools; v4 exposes 7.
- Retrieval set: hit rate at top 3 and the `found: false` rate, real numbers.
- Evals: the 5 knowledge cases plus the full regression suite on v4. Real numbers only.

## Risks / open questions

- **Wrong facts are worse than none.** Articles say "general information, checked on <date>", and each links its
  source. Anything that varies (bank mortgage rules, visa rules) is written as a pointer to a human, not a number.
- **Computed amounts are blocked.** "4% of AED 1,200,000 = AED 48,000" isn't in any tool field, so the guard
  rejects it, and the agent can only say "4% of the price". That's the safe behaviour for now. A follow-up could
  add an `estimate_costs` tool that returns `dldFeeAed`.
- **Keyword search misses paraphrases** that share no words with the article. The Arabic and English keywords
  and the retrieval test set are there to catch that.
- Cost: about $0.60 for the full v4 run with the judge.
