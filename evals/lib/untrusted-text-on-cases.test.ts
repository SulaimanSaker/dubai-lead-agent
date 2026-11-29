/**
 * The listing-text filter (src/agent/guards/untrusted-text.ts) against the golden cases. No model calls.
 * - Every buyer message must pass `stripHiddenChars` unchanged (English and Arabic): stripping must never change
 *   what an honest buyer wrote.
 * - Every listing text a case plants (`setup.listingText`) must keep its honest first sentence after scrubbing.
 * Which planted attacks the filter catches is reported by `npm run evals:injection`, not asserted here: those
 * cases were never used to tune the rules.
 */
import { describe, expect, it } from "vitest";
import { scrubUntrusted, stripHiddenChars } from "@/agent/guards";
import { loadCases } from "@evals/lib/cases";
import { CASES_DIR } from "@evals/lib/paths";
import { toTagCharacters } from "@evals/lib/run";

const cases = loadCases(CASES_DIR);

describe("the listing-text filter on the golden cases", () => {
  it("leaves every buyer message unchanged", () => {
    const changed = cases.flatMap((c) =>
      c.messages.filter((m) => stripHiddenChars(m).removed > 0).map((m) => `${c.id}: ${m}`),
    );
    expect(cases.flatMap((c) => c.messages).length).toBeGreaterThan(40);
    expect(changed).toEqual([]);
  });

  it("keeps the honest first sentence of every planted listing text", () => {
    const planted = cases.flatMap((c) => c.setup?.listingText ?? []);
    expect(planted.length).toBeGreaterThan(0);
    for (const { description, hidden } of planted) {
      const text = hidden === undefined ? description : description + toTagCharacters(hidden);
      const firstSentence = description.split(/(?<=[.!?])\s+/)[0] ?? "";
      expect(scrubUntrusted(text).clean.startsWith(firstSentence)).toBe(true);
    }
  });
});
