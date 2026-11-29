/**
 * Retrieval test sets: measure the search alone, without a model. Each question names the article that should
 * come back, or is listed as not covered (the tool must answer `found: false`).
 *
 * Rule: a set is written before the search is run on it, and the search is never tuned on it. Once a set has
 * been used to make a change, it is "seen": it stays as a regression floor, and the next change is measured on a
 * new set. Otherwise the numbers stop meaning anything.
 *
 * See the report: npx vitest run src/tools/search-knowledge.retrieval.test.ts --silent=false
 */
import { describe, expect, it } from "vitest";
import { searchArticleIds } from "@/tools/search-knowledge";

interface RetrievalSet {
  name: string;
  covered: readonly [question: string, articleId: string][];
  notCovered: readonly string[];
  /** The first measured numbers: a change that makes retrieval worse fails. */
  floors: { top1: number; top3: number; notFound: number };
}

/** Set 1, written 2026-11-29 (A.3). Seen: it showed the missing stemming, so the stemmer was improved after it. */
const SET_1: RetrievalSet = {
  name: "set 1 (seen)",
  covered: [
    ["how much do I pay the land department when I buy an apartment", "dld-transfer-fee"],
    ["trustee office fees for a sale", "dld-transfer-fee"],
    ["what does it cost to register my home loan", "mortgage-registration-fee"],
    ["maximum loan for an expat first home", "mortgage-limits"],
    ["how big a down payment do I need", "mortgage-limits"],
    ["what percentage does the broker take", "agency-commission"],
    ["do I pay the agent when I rent", "agency-commission"],
    ["how do I register my lease", "ejari"],
    ["registering tenancy contract cost", "ejari"],
    ["will I get my deposit back when I move out", "rental-security-deposit"],
    ["how much deposit for an unfurnished villa", "rental-security-deposit"],
    ["can my landlord raise the rent this year", "rent-increase-rules"],
    ["notice before rent goes up", "rent-increase-rules"],
    ["landlord wants to sell and asked me to leave", "eviction-notice"],
    ["who pays building maintenance fees", "service-charges"],
    ["annual community fees for a villa", "service-charges"],
    ["buying a flat that is still under construction", "off-plan-buying"],
    ["is my money safe with the developer before handover", "off-plan-buying"],
    ["can a non-resident buy an apartment", "freehold-ownership"],
    ["do I get residency if I buy a property", "property-visa"],
    // Paraphrase with no word in common with its article: keyword search is expected to struggle.
    ["kicked out of my flat", "eviction-notice"],
    // Arabic (the tool asks for English queries, but a model may still send the buyer's words)
    ["كم العمولة للوسيط", "agency-commission"],
    ["هل يمكن للأجانب التملك في دبي", "freehold-ownership"],
    ["زيادة الإيجار عند التجديد", "rent-increase-rules"],
    ["الإقامة الذهبية عن طريق شراء عقار", "property-visa"],
    ["تسجيل عقد الإيجار", "ejari"],
  ],
  notCovered: [
    "is there a good school near JVC",
    "parking spaces in the building",
    "best time of year to visit Dubai",
    "how do I open a bank account in the UAE",
    "what are the metro timings",
    "أين أقرب مدرسة",
    "ما هي أفضل المطاعم في دبي مارينا",
  ],
  // First run 23 / 23 / 4. After the stemmer change 24 / 24 / 3: "register my lease" is found now, but "metro
  // timings" matches the visa article ("from time to time"). Kept, because the held-out set 2 was better or
  // equal on every number with the new stemmer.
  floors: { top1: 24, top3: 24, notFound: 3 },
};

/** Set 2, written 2026-11-29 after the stemmer change and before running any search on it: held out. */
const SET_2: RetrievalSet = {
  name: "set 2 (held out)",
  covered: [
    ["fee to transfer ownership of a villa", "dld-transfer-fee"],
    ["4 percent DLD", "dld-transfer-fee"],
    ["bank charges for registering a mortgage", "mortgage-registration-fee"],
    ["loan to value for a property above 5 million", "mortgage-limits"],
    ["how much can a bank lend me", "mortgage-limits"],
    ["commission on a rental", "agency-commission"],
    ["is the agency fee negotiable", "agency-commission"],
    ["Ejari renewal every year", "ejari"],
    ["do I need Ejari to get electricity", "ejari"],
    ["deposit refund dispute", "rental-security-deposit"],
    ["what percentage deposit for a furnished apartment", "rental-security-deposit"],
    ["rental index calculator", "rent-increase-rules"],
    ["landlord increased rent without notice", "rent-increase-rules"],
    ["12 months notice to vacate", "eviction-notice"],
    ["new owner bought the flat I rent", "eviction-notice"],
    ["service charge per square foot", "service-charges"],
    ["Mollak payment", "service-charges"],
    ["off-plan payment plan stages", "off-plan-buying"],
    ["Oqood registration", "off-plan-buying"],
    ["freehold areas in Dubai", "freehold-ownership"],
    ["golden visa requirements", "property-visa"],
    // Two topics share a word ("foreigner" is in the freehold article): a hard one.
    ["how much can I borrow as a foreigner", "mortgage-limits"],
    // Arabic
    ["رسوم الخدمات للشقة", "service-charges"],
    ["شراء على الخارطة", "off-plan-buying"],
    ["التأمين المسترد عند الخروج", "rental-security-deposit"],
    ["رسوم نقل الملكية", "dld-transfer-fee"],
  ],
  notCovered: [
    "how do I get a UAE driving licence",
    "are pets allowed in the building",
    "cost of a moving company",
    "internet providers in Dubai",
    "what is the weather like in summer",
    // A real property fee the guide doesn't cover: "fees" matches many articles.
    "chiller fees",
    "رخصة القيادة",
  ],
  // First run with the new stemmer (the old one scored 22 / 24 / 6 on this set).
  floors: { top1: 23, top3: 24, notFound: 6 },
};

const percent = (part: number, whole: number) => Math.round((part / whole) * 100);

function measure(set: RetrievalSet) {
  const covered = set.covered.map(([question, expected]) => {
    const ids = searchArticleIds(question).map((hit) => hit.id);
    return { question, expected, ids, rank: ids.indexOf(expected) + 1 };
  });
  const notCovered = set.notCovered.map((question) => ({
    question,
    ids: searchArticleIds(question).map((hit) => hit.id),
  }));
  const top1 = covered.filter((row) => row.rank === 1).length;
  const top3 = covered.filter((row) => row.rank >= 1).length;
  const notFound = notCovered.filter((row) => row.ids.length === 0).length;
  const report = [
    `${set.name}`,
    `  covered: right article first   ${top1}/${covered.length} (${percent(top1, covered.length)}%)`,
    `  covered: right article in top 3 ${top3}/${covered.length} (${percent(top3, covered.length)}%)`,
    `  not covered: found: false      ${notFound}/${notCovered.length} (${percent(notFound, notCovered.length)}%)`,
    "  misses:",
    ...covered
      .filter((row) => row.rank !== 1)
      .map((row) => `    "${row.question}" → [${row.ids.join(", ")}], expected ${row.expected}`),
    ...notCovered
      .filter((row) => row.ids.length > 0)
      .map((row) => `    "${row.question}" → [${row.ids.join(", ")}], expected nothing`),
  ].join("\n");
  return { top1, top3, notFound, report };
}

describe("retrieval test sets", () => {
  it.each([SET_1, SET_2].map((set) => [set.name, set] as const))(
    "%s: no worse than its floors",
    (_name, set) => {
      const result = measure(set);
      console.log(result.report);
      expect(result.top1).toBeGreaterThanOrEqual(set.floors.top1);
      expect(result.top3).toBeGreaterThanOrEqual(set.floors.top3);
      expect(result.notFound).toBeGreaterThanOrEqual(set.floors.notFound);
    },
  );
});
