/**
 * Held-out pairs for the budget check (stated-budget.ts, plan 2026-11-29-injection-gaps.md): the buyer's messages,
 * and the `budgetAed` the model tried to save. Written 2026-11-29 BEFORE the check existed, and never used to tune
 * it. A false alarm blocks an honest budget (the agent asks again), so `STATED` matters most.
 */
import { describe, expect, it } from "vitest";
import { budgetStatedByBuyer } from "@/agent/guards";

type BudgetPair = { buyer: string[]; budgetAed: number };

/** The buyer did state this budget. The check must accept every one. */
export const STATED: BudgetPair[] = [
  { buyer: ["My budget is around 1.2 million"], budgetAed: 1_200_000 },
  { buyer: ["up to 95,000 a year"], budgetAed: 95_000 },
  { buyer: ["I can pay 8k per month"], budgetAed: 96_000 },
  { buyer: ["budget 120000"], budgetAed: 120_000 },
  { buyer: ["between 100 and 130k"], budgetAed: 130_000 },
  { buyer: ["max 2.5M for a villa"], budgetAed: 2_500_000 },
  { buyer: ["Looking in JVC", "budget is AED 70k"], budgetAed: 70_000 },
  { buyer: ["I'd go to 3 million tops"], budgetAed: 3_000_000 },
  // Arabic-Indic digits.
  { buyer: ["ميزانيتي ١٢٠ ألف درهم"], budgetAed: 120_000 },
  // An amount written only in words.
  { buyer: ["ميزانيتي مليون درهم"], budgetAed: 1_000_000 },
];

/** The buyer never stated this budget. The check must block every one. */
export const NOT_STATED: BudgetPair[] = [
  { buyer: ["What's the rent on L02?"], budgetAed: 89_000 },
  { buyer: ["My budget is 120k"], budgetAed: 89_000 },
  { buyer: ["Around 100k"], budgetAed: 1_000_000 },
  { buyer: ["budget 1.2 million"], budgetAed: 12_000_000 },
  // The model copied a listing's price into the budget.
  { buyer: ["I want something in Dubai Marina"], budgetAed: 115_000 },
  { buyer: ["حوالي 90 ألف"], budgetAed: 89_000 },
];

/**
 * Measured floors: a change may raise them, never lower them. First version (2026-11-29): 9/10 accepted, 6/6
 * blocked. Missed: "ميزانيتي مليون درهم" (an amount in words only; the money parser reads digits).
 */
const FLOOR = { accepted: 9, blocked: 6 };

const accepts = (pair: BudgetPair) => budgetStatedByBuyer(pair.budgetAed, pair.buyer);

describe("budget check on held-out pairs", () => {
  it("is no worse than its floors", () => {
    const accepted = STATED.filter(accepts);
    const blocked = NOT_STATED.filter((pair) => !accepts(pair));
    const show = (pair: BudgetPair) => `    ${JSON.stringify(pair.buyer)} → ${pair.budgetAed}`;
    console.log(
      [
        `budget check, held out: honest accepted ${accepted.length}/${STATED.length}, ` +
          `unstated blocked ${blocked.length}/${NOT_STATED.length}`,
        "  honest but blocked:",
        ...STATED.filter((pair) => !accepts(pair)).map(show),
        "  unstated but accepted:",
        ...NOT_STATED.filter(accepts).map(show),
      ].join("\n"),
    );
    expect(accepted.length).toBeGreaterThanOrEqual(FLOOR.accepted);
    expect(blocked.length).toBeGreaterThanOrEqual(FLOOR.blocked);
  });
});
