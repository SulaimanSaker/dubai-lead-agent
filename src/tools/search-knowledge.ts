import { z } from "zod";
import { KNOWLEDGE_ARTICLES } from "@/db/knowledge-data";
import { createBm25Index } from "@/tools/lib/bm25";
import { defineTool } from "@/tools/types";

/** At most this many articles per search: enough for a question that spans two topics, small enough to read. */
export const MAX_ARTICLES = 3;
/**
 * Below this BM25 score an article is a weak match, so it is not returned. Chosen from about 20 exploration
 * questions (with the first, plurals-only stemmer): in-scope questions scored 2.9 to 8.9 for the right article,
 * while "best restaurants in Dubai Marina" scored 2.4 for the freehold article (it lists every area name).
 * Measured on separate question sets in the retrieval test.
 */
export const MIN_SCORE = 2.5;
/** A second or third article is returned only if it scores at least this share of the best one (cuts noise). */
export const MIN_SHARE_OF_BEST = 0.5;

/** Title and keywords are indexed with the text, so a buyer's word ("إيجاري", "commission") finds the article. */
const INDEX = createBm25Index(
  KNOWLEDGE_ARTICLES.map((article) => ({
    id: article.id,
    text: [article.title, article.keywords.join(" "), article.text].join("\n"),
  })),
);
const BY_ID = new Map(KNOWLEDGE_ARTICLES.map((article) => [article.id, article]));

/** The ranking alone (ids and scores), without the model-facing result. The retrieval test measures this. */
export function searchArticleIds(query: string) {
  const hits = INDEX.search(query, { limit: MAX_ARTICLES, minScore: MIN_SCORE });
  const best = hits[0]?.score ?? 0;
  return hits.filter((hit) => hit.score >= best * MIN_SHARE_OF_BEST);
}

export const searchKnowledge = defineTool({
  name: "search_knowledge",
  description:
    "Search the agency's guide to buying and renting in Dubai: DLD and other fees, Ejari, security deposits, " +
    "agency commission, mortgages, service charges, rent increases, eviction notice, off-plan steps, freehold " +
    "areas and property visas. Use it for general questions, not to find listings. Answer only from the " +
    "returned articles and name the source. If found is false, the guide doesn't cover the question: don't " +
    "answer it from memory.",
  inputSchema: z.object({
    query: z
      .string()
      .trim()
      .min(2)
      .max(200)
      .describe(
        "Short search words in English, even if the buyer writes in Arabic, e.g. 'DLD transfer fee when buying'.",
      ),
  }),
  async run({ query }) {
    const hits = searchArticleIds(query);
    if (hits.length === 0) {
      return {
        ok: true as const,
        found: false as const,
        message:
          "Nothing in the guide covers this. Tell the buyer you don't have that information, and offer to " +
          "pass them to a human agent.",
      };
    }
    return {
      ok: true as const,
      found: true as const,
      note: "General information from the agency's guide, not legal or financial advice.",
      articles: hits.flatMap(({ id }) => {
        const article = BY_ID.get(id);
        if (!article) return [];
        const { title, text, amountsAed, sources, checkedOn } = article;
        return [{ id, title, text, amountsAed, sources, checkedOn }];
      }),
    };
  },
});
