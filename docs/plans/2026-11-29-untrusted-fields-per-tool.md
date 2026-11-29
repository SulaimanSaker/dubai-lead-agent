# Untrusted text fields declared on each tool

**Goal:** each tool says which fields of its result hold text written by people outside the agency, so the listing
filter covers a new or renamed tool without anyone editing `untrusted-results.ts`, and a test fails if a tool
returns listing text it did not declare.
**Status:** done (2026-11-30)

**Why:** ADR 0014, known limits: "The filter is keyed on tool names (`get_listing`, `search_listings`,
`book_viewing`). A new or renamed tool that returns listing text needs a branch in `untrusted-results.ts` and a
test; a field list declared on each tool would be sturdier." Today a new tool that returns a listing description
skips the filter silently.

**Files to add/change:**

- `src/tools/types.ts`: a new optional `untrustedText` on `AgentTool` and `defineTool`:
  ```ts
  /** Result fields written by people outside the agency. The agent loop scrubs them before the model sees them. */
  export interface UntrustedText {
    /** Where the listing text is: one object (`listing`) or an array of objects (`listings`). */
    at: "listing" | "listings";
    /** Text fields of each object: a string or a string array. */
    fields: readonly string[];
    /** Top-level strings that repeat one of those fields (book_viewing's `message` repeats the title). */
    repeatedIn?: readonly string[];
  }
  ```
- `src/tools/get-listing.ts`: `{ at: "listing", fields: ["title", "description", "features"] }`.
- `src/tools/search-listings.ts`: `{ at: "listings", fields: ["title"] }`.
- `src/tools/book-viewing.ts`: `{ at: "listing", fields: ["title"], repeatedIn: ["message"] }`.
- `src/agent/loop/untrusted-results.ts`: `filterUntrustedResult(tool, result)` reads the declaration. No tool names
  left in the file. Same output as today for the 3 tools (same object back when nothing is found, same
  `FILTERED_NOTE`, same events).
- `src/agent/loop/run-tool.ts`: pass the tool, not its name.
- `src/tools/index.test.ts`: the safety net (see Tests).
- Docs: `docs/architecture.md` (listing-text filter paragraph), `src/agent/CLAUDE.md` (rule for new tools), `.claude/skills/add-agent-tool` (declare `untrustedText`),
  ADR 0014 (known limit resolved), this plan closed.

**Steps** (learning mode: stop after each one so the human can test):

1. Add the `UntrustedText` type and declare it on the 3 tools. No behaviour change.
2. Make `filterUntrustedResult` read the declaration; `runTool` passes the tool. All existing tests stay green
   without edits: that shows nothing changed.
3. Add the contract test.
4. Docs, `npm run check`, `architecture-reviewer` subagent, close the plan.

**Tests:**

- Existing `untrusted-results` / `loop.test.ts` listing-filter tests pass unchanged (same results, same events).
- New unit tests for the generic filter: a made-up tool that declares `{ at: "listing", fields: ["description"] }`
  is filtered, and one that declares nothing is left alone.
- **Contract test (the safety net):** plant a marker sentence in the `title`, `description` and `features` of one
  seeded listing, run every tool in `ALL_TOOLS` with a sample input, and fail if the marker shows up anywhere in a
  result outside the fields that tool declares. A `SAMPLE_INPUTS` map must have an entry for every tool, so a new
  tool can't skip the test.

**Risks / open questions:**

- **`area` and `handoverDate`** are also listing text that isn't filtered (ADR 0014, another known limit).
  Proposal: leave them out of this step and out of the contract test's planted fields; this step is about _how_ the
  fields are declared, not _which_ fields. Adding them later is a one-line change per tool.
- **ADR:** ADR 0014 is accepted. Proposal: no new ADR; add a dated update line under its known limits saying this
  one is resolved and pointing here. The design choice (declare on the tool) is the one ADR 0014 already suggested.
- **Layer rule:** the type lives in `src/tools` (which imports only `db`); `src/agent` already imports tool types.
  No new import direction.
- **Evals:** no prompt or model change, so no eval run. `npm run evals:injection` (replay, no model calls) should
  give the same numbers as before.

## Result

Built as planned, plus three fixes from the architecture review.

- `untrustedText` declared on `get_listing`, `search_listings`, `book_viewing`; `filterUntrustedResult(tool, result)`
  reads it, no tool names left in `untrusted-results.ts`. The listing-filter tests in `loop.test.ts` pass without
  edits, so the 3 tools behave as before.
- Contract test (`src/tools/index.test.ts`): a marker in every listing; no leaks outside declared fields, no stale
  declarations, a sample input for every tool (`src/tools/lib/tool-samples.ts`).
- Review fixes: (1) the marker is planted in **all** listings, not only L02, so a tool can't pass by returning
  other listings; (2) new `src/agent/loop/untrusted-results.tools.test.ts` runs every tool through the real filter
  and fails if a planted attack survives (the contract test only checks where text is); (3) `repeatedIn`
  replaces the longest original first. The `repeatedIn` comment now says it fixes exact copies of string fields only.
- Each new test was shown to fail on purpose: no declaration on `search_listings` (leak `listings[].title`), a
  misspelled `"description"` (leak `listing.description`), no `repeatedIn` on `book_viewing` (both tests fail), no
  longest-first sort (the ordering test fails).
- Docs: `docs/architecture.md`, `src/agent/CLAUDE.md`, `.claude/skills/add-agent-tool`, ADR 0014 (dated
  "resolved" note on the known limit, rule for new code).
- Numbers: `npm run check` 56 files, 803 tests (781 before this plan). `npm run evals:injection` unchanged: budget
  check Haiku 0/282 (10 of 365 not in the buyer's words, all other models), payment check 1 flag in 1,093 replies,
  listing filter 5 of 6 planted case texts caught (`listing-text-launder-budget` is the known paraphrase miss).
- Still open (ADR 0014): `area` / `handoverDate` unfiltered; paraphrases with no rule word.
