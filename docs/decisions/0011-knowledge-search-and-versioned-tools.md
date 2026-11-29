# 0011 — Knowledge search (BM25), and the tool list as part of the prompt version

- **Status:** accepted (2026-11-29)
- **Date:** 2026-11-29

## Context

Buyers ask general questions ("what do I pay the Land Department?", "what's Ejari?") that no tool could answer.
Prompt v3 says facts come only from tools, so the agent could only say it didn't know, or answer from memory. A
production assistant must retrieve information, validate what it says, and handle questions it has no information
for.

Two constraints shaped the design:

- **Prices.** The price guard trusts only `…Aed` number fields in tool results (ADR 0009). Any new source of
  amounts must follow that rule.
- **Comparable versions.** The model reads the tool list (names, descriptions, input schemas) just like the system
  prompt. Until now one global list went to every prompt version, so adding a tool would have quietly changed v1–v3
  and their saved eval results.

## Decision

- **A small, fact-checked guide** in `src/db/knowledge-data.ts`: 12 short articles, each with source URLs and a
  check date. Numbers only where an official or consistent source backs them; market practice is labelled as
  practice. Things that change often (visa thresholds, a bank's lending) point to a human. Every AED amount in an
  article's text is also in its `amountsAed` field; a test checks this with the guard's own parser.
- **BM25 keyword search**, written in-house (`src/tools/lib/bm25.ts`, ~100 lines): English stemming (first step of
  Porter), NLTK stopwords minus "off", "up", "down", Arabic spelling normalisation and keywords. The
  `search_knowledge` tool returns up to 3 articles scoring at least 2.5, extras only within half of the best, or
  `{ ok: true, found: false }`. "Not found" is a normal result, not a tool error, so it never counts toward the
  automatic handoff.
- **Retrieval is measured without the model** (`search-knowledge.retrieval.test.ts`): question sets written before
  running them, never tuned on, with their first numbers as floors. A change is judged on a new held-out set.
- **The tool list is part of the prompt version** (`PromptVersion.tools`), and the loop runs only the version's
  tools (anything else is `unknown_tool`). v1–v3 keep the six tools they were measured with; tests pin their names
  and order, the sha256 of their full definitions, and the sha256 of the judge prompt for each version.
- **Prompt v4** = v3 + `search_knowledge` + one rule (answer general questions only from the guide, name the source,
  don't compute amounts from percentages, say so when it has no answer). Checked by 5 knowledge eval cases with a
  new code check, `mustSay`.
- **v4 is selectable but not the app's prompt.** The rule written before its eval run (knowledge cases pass,
  regression ≥ v3's 96%, security 15/15) was not met: regression 93%, security 14/15, knowledge 15/15
  (Haiku 5.5, 43 cases × 3). `CURRENT_PROMPT` stays v3.

## Alternatives considered

- **Embeddings** (a local model in LM Studio, or an API, plus a vector store). Better at paraphrases ("kicked out"
  ≈ eviction), but a service that CI can't reach, for 12 articles. Right later, as hybrid search (BM25 +
  embeddings, e.g. pgvector), once the guide has hundreds of documents.
- **All articles in the system prompt** (~2K tokens, cached). Works at this size, but gives no "not found" signal,
  no per-answer source in the trace, and doesn't scale.
- **A search library** (MiniSearch, Lunr). Fine, but a dependency for ~100 lines, and harder to explain line by
  line.
- **Keep one global tool list.** Simpler, but every new tool silently changes every released version.

## Consequences

- Adding or removing a tool needs a new prompt version and an eval run. The `add-agent-tool` and `change-prompt`
  skills say so.
- **Tool objects are shared between versions.** Editing an existing tool's description or schema changes every
  version that uses it. For a change in one version only, add a new tool object; the definitions hash test catches
  the shared case.
- **`amountsAed` allows thresholds, not only prices.** Once the DLD or mortgage article has been returned, the
  guard also allows "AED 500,000" or "AED 5 million" anywhere in the reply, even about something else. Accepted:
  the guide is agency-written, and computed amounts are still blocked. A `mustNotSay` case could cover misuse.
- **Keyword search has known limits** (held-out set 2: right article first 23/26, correct "not found" 6/7):
  paraphrases with no shared word, and Arabic questions that match only one keyword score under the threshold.
- **v4's open problem:** in 2 of 9 runs of the "buyer names a wrong price" cases (both in the English ones), the
  reply fell back to the price-guard safe reply (v3: 0 of 9), and one run didn't save the buyer's "rent". Unknown
  whether it is v4's extra rule or noise at 3 reps. Next step: more reps of those cases on v3 and v4, then a v5 if
  it is real.
