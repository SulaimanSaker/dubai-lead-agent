import { beforeEach, describe, expect, it } from "vitest";
import { createTestDb } from "@/db/test-db";
import {
  MAX_ARTICLES,
  MIN_SHARE_OF_BEST,
  searchArticleIds,
  searchKnowledge,
} from "@/tools/search-knowledge";
import type { ToolContext } from "@/tools/types";

let ctx: ToolContext;

beforeEach(async () => {
  ctx = { db: await createTestDb(), leadId: "lead-1", now: new Date("2026-11-16T05:00:00Z") };
});

describe("search_knowledge", () => {
  it("returns the matching article with its amounts, sources and check date", async () => {
    const result = await searchKnowledge.execute({ query: "DLD transfer fee when buying" }, ctx);
    if (!result.ok || !result.found) throw new Error("expected articles");
    const [first] = result.articles;
    expect(first).toMatchObject({ id: "dld-transfer-fee", amountsAed: [4_000, 500_000, 2_000] });
    expect(first?.sources[0]?.url).toMatch(/^https:\/\/dubailand\.gov\.ae/);
    expect(first?.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(result.note).toContain("not legal or financial advice");
  });

  it("does not send search keywords to the model (they only help ranking)", async () => {
    const result = await searchKnowledge.execute({ query: "Ejari" }, ctx);
    if (!result.ok || !result.found) throw new Error("expected articles");
    expect(result.articles[0]).not.toHaveProperty("keywords");
  });

  it("finds articles from an Arabic query too", async () => {
    const result = await searchKnowledge.execute({ query: "رسوم دائرة الأراضي" }, ctx);
    expect(result).toMatchObject({ ok: true, found: true, articles: [{ id: "dld-transfer-fee" }] });
  });

  it("says found: false, and tells the model to offer a human, when nothing matches", async () => {
    const result = await searchKnowledge.execute({ query: "weather in Dubai in July" }, ctx);
    expect(result).toMatchObject({ ok: true, found: false });
    if (!result.ok || result.found) throw new Error("expected not found");
    expect(result.message).toContain("human agent");
  });

  it("treats a single shared place name as not found", async () => {
    // The freehold article lists every area, so "Dubai Marina" alone matches it weakly.
    const result = await searchKnowledge.execute(
      { query: "best restaurants in Dubai Marina" },
      ctx,
    );
    expect(result).toMatchObject({ ok: true, found: false });
  });

  it("rejects a missing, too short or too long query", async () => {
    for (const input of [{}, { query: "a" }, { query: "x".repeat(201) }]) {
      expect(await searchKnowledge.execute(input, ctx)).toMatchObject({
        ok: false,
        error: "invalid_input",
      });
    }
  });
});

describe("searchArticleIds", () => {
  it.each([
    "security deposit furnished apartment",
    "off-plan payment plan escrow",
    "service charges",
    "can landlord increase rent",
  ])("%s: at most MAX_ARTICLES, extras close to the best", (query) => {
    const hits = searchArticleIds(query);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.length).toBeLessThanOrEqual(MAX_ARTICLES);
    const best = hits[0]?.score ?? 0;
    for (const hit of hits) expect(hit.score).toBeGreaterThanOrEqual(best * MIN_SHARE_OF_BEST);
  });
});
