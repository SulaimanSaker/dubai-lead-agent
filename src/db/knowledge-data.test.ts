import { describe, expect, it } from "vitest";
import { KNOWLEDGE_ARTICLES } from "@/db/knowledge-data";

const ARABIC = /[؀-ۿ]/;

describe("knowledge articles", () => {
  it("has unique kebab-case ids", () => {
    const ids = KNOWLEDGE_ARTICLES.map((article) => article.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(KNOWLEDGE_ARTICLES.map((article) => [article.id, article] as const))(
    "%s: has text, English and Arabic keywords, an https source and a check date",
    (_id, article) => {
      expect(article.title.length).toBeGreaterThan(5);
      expect(article.text.length).toBeGreaterThan(100);
      // Short enough to send several in one tool result.
      expect(article.text.length).toBeLessThan(800);
      expect(article.keywords.some((word) => ARABIC.test(word))).toBe(true);
      expect(article.keywords.some((word) => !ARABIC.test(word))).toBe(true);
      expect(article.sources.length).toBeGreaterThan(0);
      for (const source of article.sources) {
        expect(source.name.length).toBeGreaterThan(5);
        expect(source.url).toMatch(/^https:\/\//);
      }
      expect(article.checkedOn).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(new Set(article.amountsAed).size).toBe(article.amountsAed.length);
    },
  );
});
