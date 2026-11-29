import { describe, expect, it } from "vitest";
import { createBm25Index, tokenize } from "@/tools/lib/bm25";

describe("tokenize", () => {
  it("lowercases, drops stopwords and English plurals", () => {
    expect(tokenize("What are the DLD fees for properties?")).toEqual(["dld", "fee", "property"]);
  });

  it("keeps double-s words whole", () => {
    expect(tokenize("process address")).toEqual(["process", "address"]);
  });

  it("gives every form of a word the same stem (-s, -ed, -ing, final -e)", () => {
    const same = (words: string) => new Set(tokenize(words)).size;
    expect(same("register registers registered registering")).toBe(1);
    expect(same("charge charges charged charging")).toBe(1);
    expect(same("lease leases leased")).toBe(1);
    expect(same("plan plans planned planning")).toBe(1);
    expect(same("agree agreed")).toBe(1);
  });

  it("keeps short words, 'ee' endings and stems that would lose their vowel", () => {
    expect(tokenize("fee fees free deed bring sell selling")).toEqual([
      "fee",
      "fee",
      "free",
      "deed",
      "bring",
      "sell",
      "sell",
    ]);
  });

  it("keeps 'off' and 'down', which matter here (off-plan, down payment)", () => {
    expect(tokenize("off-plan down payment")).toEqual(["off", "plan", "down", "payment"]);
  });

  it("unifies Arabic spellings: hamza, taa marbuta, diacritics", () => {
    expect(tokenize("إيجاري")).toEqual(tokenize("ايجاري"));
    expect(tokenize("شقة مفروشة")).toEqual(["شقه", "مفروشه"]);
    expect(tokenize("ألفًا")).toEqual(tokenize("الفا"));
  });

  it("strips the Arabic article and common prefixes", () => {
    expect(tokenize("الإيجار والإيجار بالإيجار")).toEqual(["ايجار", "ايجار", "ايجار"]);
  });

  it("reads Arabic-Indic digits as ASCII", () => {
    expect(tokenize("٤٪")).toEqual(["4"]);
  });

  it("returns nothing for a query of only stopwords", () => {
    expect(tokenize("what is it")).toEqual([]);
    expect(tokenize("ما هو")).toEqual([]);
  });
});

describe("createBm25Index", () => {
  const index = createBm25Index([
    { id: "ejari", text: "Ejari registers the tenancy contract in Dubai." },
    { id: "deposit", text: "The security deposit for a rental in Dubai is refundable." },
    {
      id: "fees",
      text: "Fees in Dubai: the DLD transfer fee, the trustee fee and other fees in Dubai.",
    },
  ]);
  const all = { limit: 10, minScore: 0 };

  it("ranks the document with the rare query word first", () => {
    expect(index.search("Ejari in Dubai", all)[0]?.id).toBe("ejari");
  });

  it("gives a word found in every document almost no weight", () => {
    const [hit] = index.search("Dubai", all);
    expect(hit?.score).toBeLessThan(0.3);
  });

  it("counts a repeated query word once", () => {
    expect(index.search("deposit deposit deposit", all)).toEqual(index.search("deposit", all));
  });

  it("drops documents below minScore and returns at most limit", () => {
    expect(index.search("Ejari deposit fee", { limit: 2, minScore: 0 })).toHaveLength(2);
    expect(index.search("Dubai", { limit: 10, minScore: 0.5 })).toEqual([]);
  });

  it("returns nothing when no word matches, even with minScore 0", () => {
    expect(index.search("parking at the mall", all)).toEqual([]);
  });

  it("scores a shorter document higher for the same match", () => {
    const lengths = createBm25Index([
      { id: "short", text: "visa rules" },
      { id: "long", text: "visa rules and many other words about many other topics here" },
      { id: "other", text: "something else" },
    ]);
    expect(lengths.search("visa", all).map((hit) => hit.id)).toEqual(["short", "long"]);
  });
});
