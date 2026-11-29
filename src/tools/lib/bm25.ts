/**
 * BM25 keyword search: the classic ranking behind most search engines, in ~60 lines and no dependencies.
 *
 * A document scores higher when it contains more of the query's words, when those words are rare across all
 * documents (a word in every document, like "Dubai", counts for almost nothing), and when the document is short.
 * Deterministic and free, so it runs in unit tests and CI. Used by search_knowledge (src/tools/search-knowledge.ts).
 */

export interface Bm25Doc {
  id: string;
  text: string;
}

export interface Bm25Hit {
  id: string;
  score: number;
}

/** How fast extra repeats of a word stop adding score (1.2 is the usual default). */
const K1 = 1.2;
/** How much a long document is penalised (0.75 is the usual default). */
const B = 0.75;

/**
 * Words that carry no topic. English: the standard NLTK list, minus "off", "up" and "down" (they matter here:
 * "off-plan", "rent goes up", "down payment"), plus "much", "need", "would", "could". Arabic: common question
 * and function words.
 */
const STOPWORDS = new Set(
  [
    "i me my myself we our ours ourselves you your yours yourself yourselves he him his himself she her hers",
    "herself it its itself they them their theirs themselves what which who whom this that these those am is",
    "are was were be been being have has had having do does did doing a an the and but if or because as until",
    "while of at by for with about against between into through during before after above below to from",
    "in out on over under again further then once here there when where why how all any both each few more",
    "most other some such no nor not only own same so than too very s t can will just don should now",
    "much need would could",
    // Arabic, after normalize() (no hamza on alif, ة → ه, ى → ي)
    "في من علي الي عن ما ماذا هل كم كيف هو هي انا لي مع او و ان اذا هذا هذه التي الذي لا شو ايش عندي ابي ابغي اريد",
  ]
    .join(" ")
    .split(" "),
);

/**
 * Lowercase; unify Arabic spellings that buyers mix (أ إ آ → ا, ة → ه, ى → ي, no diacritics); Arabic-Indic digits
 * → ASCII. So "إيجاري" and "ايجاري" are the same word.
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[ً-ْـ]/g, "")
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
}

const VOWEL = /[aeiouy]/;

/**
 * English: a light version of the first step of the Porter stemmer. It doesn't need to make real words, only to
 * turn the forms of one word into the same stem, in the articles and in the query alike:
 *   plurals       fees → fee, properties → property
 *   -ed, -ing     registered, registering → register; planned → plan
 *   a final -e    charge, charges, charged, charging → charg (but fee, free keep their "ee")
 * Arabic: the article and common prefixes (الإيجار, والإيجار, بالإيجار → ايجار).
 */
function stem(word: string): string {
  if (/[ء-ي]/.test(word)) {
    const stripped = word.replace(/^(?:وال|بال|فال|كال|لل|ال)/, "");
    return stripped.length >= 2 ? stripped : word;
  }
  if (word.length <= 3) return word;
  let w = word;
  if (w.endsWith("ies") && w.length > 4) w = `${w.slice(0, -3)}y`;
  else if (w.endsWith("sses")) w = w.slice(0, -2);
  else if (w.endsWith("s") && !/(?:ss|us|is)$/.test(w)) w = w.slice(0, -1);

  const suffix = /(?:ing|ed)$/.exec(w)?.[0];
  if (w.endsWith("eed")) {
    // agreed → agree (not "agr"); deed, need stay whole.
    if (w.length > 4) w = w.slice(0, -1);
  } else if (suffix) {
    const base = w.slice(0, -suffix.length);
    // "bring", "need": what's left must be a real stem (3+ letters, with a vowel).
    if (base.length >= 3 && VOWEL.test(base)) {
      w = base;
      // planned → plann → plan; but sell, pass, buzz keep their double letter.
      if (/([^aeiouylsz])\1$/.test(w)) w = w.slice(0, -1);
    }
  }
  if (w.length > 3 && w.endsWith("e") && !w.endsWith("ee")) w = w.slice(0, -1);
  return w;
}

export function tokenize(text: string): string[] {
  return normalize(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length > 0 && !STOPWORDS.has(word))
    .map(stem)
    .filter((word) => !STOPWORDS.has(word));
}

/** Build the index once; `search` is then a loop over the documents. */
export function createBm25Index(docs: readonly Bm25Doc[]) {
  const tokenized = docs.map((doc) => {
    const counts = new Map<string, number>();
    const words = tokenize(doc.text);
    for (const word of words) counts.set(word, (counts.get(word) ?? 0) + 1);
    return { id: doc.id, counts, length: words.length };
  });
  const averageLength =
    tokenized.reduce((sum, doc) => sum + doc.length, 0) / Math.max(tokenized.length, 1);

  // How many documents contain each word.
  const docFrequency = new Map<string, number>();
  for (const doc of tokenized) {
    for (const word of doc.counts.keys()) docFrequency.set(word, (docFrequency.get(word) ?? 0) + 1);
  }
  const idf = (word: string) => {
    const n = docFrequency.get(word) ?? 0;
    return Math.log(1 + (tokenized.length - n + 0.5) / (n + 0.5));
  };

  return {
    /** Documents that match at least one query word and score `minScore` or more, best first, at most `limit`. */
    search(query: string, { limit, minScore }: { limit: number; minScore: number }): Bm25Hit[] {
      // Each query word counts once: "fee fee fee" must not beat "DLD fee".
      const words = [...new Set(tokenize(query))];
      return (
        tokenized
          .map((doc) => {
            let score = 0;
            for (const word of words) {
              const tf = doc.counts.get(word) ?? 0;
              if (tf === 0) continue;
              score +=
                (idf(word) * tf * (K1 + 1)) /
                (tf + K1 * (1 - B + (B * doc.length) / averageLength));
            }
            return { id: doc.id, score: Math.round(score * 1000) / 1000 };
          })
          // A document that shares no word with the query is never a hit, whatever minScore is.
          .filter((hit) => hit.score > 0 && hit.score >= minScore)
          .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
          .slice(0, limit)
      );
    },
  };
}
