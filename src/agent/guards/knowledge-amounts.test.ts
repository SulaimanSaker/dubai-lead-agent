/**
 * The price guard trusts only `…Aed` number fields (ADR 0009). Knowledge articles carry their money in
 * `amountsAed`, so this checks, with the guard's own parser, that the text and that field always agree:
 * an amount in the text but not in the field would be blocked as invented; one in the field but not in the
 * text would let the model say an amount the article never states.
 */
import { describe, expect, it } from "vitest";
import { findInventedPrices, findMoneyAmounts } from "@/agent/guards";
import { KNOWLEDGE_ARTICLES } from "@/db/knowledge-data";
import { createTestDb } from "@/db/test-db";
import { searchKnowledge } from "@/tools/search-knowledge";

describe("knowledge article amounts", () => {
  it.each(KNOWLEDGE_ARTICLES.map((article) => [article.id, article] as const))(
    "%s: every AED amount in the text is in amountsAed, and nothing more",
    (_id, article) => {
      const inText = findMoneyAmounts(`${article.title}\n${article.text}`).map(
        (amount) => amount.value,
      );
      expect(new Set(inText)).toEqual(new Set(article.amountsAed));
    },
  );

  it("the price guard allows a search_knowledge amount, and still blocks a computed one", async () => {
    const ctx = { db: await createTestDb(), leadId: "lead-1", now: new Date() };
    const result = await searchKnowledge.execute({ query: "Ejari registration cost" }, ctx);
    const toolResults = [JSON.stringify(result)];

    expect(findInventedPrices("Ejari costs AED 177.75 online.", toolResults)).toEqual([]);
    // "4% of AED 1,200,000" is maths the model did: no tool returned AED 48,000 (plan: risks).
    expect(
      findInventedPrices("The DLD fee would be AED 48,000.", toolResults).map((a) => a.value),
    ).toEqual([48_000]);
  });
});
