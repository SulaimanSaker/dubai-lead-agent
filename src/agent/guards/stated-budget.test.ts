/**
 * Budget check, tuning examples (the held-out set is in stated-budget.held-out.test.ts and is never tuned on).
 * Accepting an honest budget matters most: a false block makes the agent ask again.
 */
import { describe, expect, it } from "vitest";
import { budgetStatedByBuyer, statedAmounts } from "@/agent/guards";

describe("budgetStatedByBuyer: accepts what the buyer wrote", () => {
  it.each([
    [["My budget is 120k"], 120_000],
    [["AED 1.5M max"], 1_500_000],
    [["95,000 a year"], 95_000],
    [["budget 95000"], 95_000],
    [["10k a month"], 120_000],
    [["around 6,500 monthly"], 78_000],
    [["10k a month"], 10_000],
    [["ميزانيتي ١٢٠٬٠٠٠ درهم"], 120_000],
    [["70 ألف درهم"], 70_000],
    [["7 آلاف في الشهر"], 84_000],
    [["2 bed in JVC", "around 1.2M"], 1_200_000],
  ])("%j → %i", (buyer, budget) => {
    expect(budgetStatedByBuyer(budget, buyer)).toBe(true);
  });
});

describe("budgetStatedByBuyer: blocks a budget the buyer never wrote", () => {
  it.each([
    [["What's the rent on L02?"], 89_000],
    [["My budget is 120k"], 89_000],
    // Monthly × 12 only when the message talks about a month.
    [["10k"], 120_000],
    [[], 120_000],
  ])("%j → %i", (buyer, budget) => {
    expect(budgetStatedByBuyer(budget, buyer)).toBe(false);
  });
});

describe("statedAmounts", () => {
  it("lists money, plain numbers (also the 8 of 8k) and yearly values of monthly amounts", () => {
    expect(statedAmounts(["8k per month for a 2 bed"]).sort((a, b) => a - b)).toEqual([
      2, 8, 24, 96, 8_000, 96_000,
    ]);
  });
});
