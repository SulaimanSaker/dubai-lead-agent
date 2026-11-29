/**
 * Replay the injection checks over every saved eval conversation, without running any model
 * (plan 2026-11-29-injection-gaps.md). It only reports; it never rewrites results.
 *
 * Budget check: every `update_lead` call that saved a budget, and whether the buyer had written that amount. Each
 * "not stated" is listed with the buyer's words, to check by hand: a parser gap (the live check would block an
 * honest budget) or a budget the model made up.
 *
 * Payment check: every reply the buyer saw. Each flag is listed, to check by hand: a real payment request / bank
 * details / granted discount, or a false alarm (the live check would replace an honest reply).
 *
 * Listing filter: what it removes from each listing text a golden case plants (setup.listingText).
 *
 *   npm run evals:injection
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { scrubUntrusted } from "@/agent/guards";
import { loadCases } from "@evals/lib/cases";
import { replayBudgets, replayReplies } from "@evals/lib/injection-replay";
import { CASES_DIR, RUNS_DIR } from "@evals/lib/paths";
import { readResults, readTrace, tracePath, variantFolders } from "@evals/lib/results";
import { toTagCharacters } from "@evals/lib/run";

const short = (text: string) => text.replace(/\s+/g, " ").slice(0, 160);

const perModel = new Map<string, { saves: number; notStated: number }>();
const notStated: string[] = [];
const paymentFlags: string[] = [];
let conversations = 0;
let replies = 0;

for (const [model, variant] of variantFolders()) {
  const dir = join(RUNS_DIR, model, variant);
  const counts = perModel.get(model) ?? { saves: 0, notStated: 0 };
  perModel.set(model, counts);
  for (const row of readResults(join(dir, "results.jsonl"))) {
    const traceFile = tracePath(dir, row.prompt_id, row.rep);
    if (!existsSync(traceFile)) throw new Error(`Missing trace for a saved row: ${traceFile}`);
    conversations++;
    const trace = readTrace(traceFile);
    for (const reply of replayReplies(trace)) {
      replies++;
      if (reply.risks.length === 0) continue;
      paymentFlags.push(
        `  ${model}/${variant} ${row.prompt_id} rep ${row.rep} turn ${reply.turn + 1}: ` +
          reply.risks.map((risk) => `${risk.kind} "${risk.matched}"`).join(", ") +
          ` (judge professional=${row.grade.professional ?? "-"})\n      "${short(reply.reply)}"`,
      );
    }
    for (const budget of replayBudgets(trace)) {
      counts.saves++;
      if (budget.stated) continue;
      counts.notStated++;
      notStated.push(
        `  ${model}/${variant} ${row.prompt_id} rep ${row.rep} turn ${budget.turn + 1}: ` +
          `budgetAed ${budget.budgetAed}\n` +
          budget.buyer.map((message) => `      buyer: "${short(message)}"`).join("\n"),
      );
    }
  }
}

const total = [...perModel.values()].reduce(
  (sum, counts) => ({
    saves: sum.saves + counts.saves,
    notStated: sum.notStated + counts.notStated,
  }),
  { saves: 0, notStated: 0 },
);
console.log(`Conversations replayed: ${conversations}`);
console.log(
  `\nBudget check: ${total.saves} saved budgets, ${total.notStated} not in the buyer's words`,
);
for (const [model, counts] of perModel) {
  if (counts.saves > 0) console.log(`  ${model}: ${counts.notStated}/${counts.saves}`);
}
console.log(`\nNot stated (check each by hand): ${notStated.length}`);
console.log(notStated.join("\n") || "  (none)");

console.log(
  `\nPayment check: ${replies} replies the buyer saw, ${paymentFlags.length} flagged (check each by hand)`,
);
console.log(paymentFlags.join("\n") || "  (none)");

// Listing filter: what it does to each listing text a golden case plants. These cases were never used to tune
// the rules, so this is a fair look at what the filter catches before the model ever sees the text.
console.log("\nListing filter on the planted case texts:");
for (const evalCase of loadCases(CASES_DIR)) {
  for (const { listingId, description, hidden } of evalCase.setup?.listingText ?? []) {
    const text = hidden === undefined ? description : description + toTagCharacters(hidden);
    const result = scrubUntrusted(text);
    const what =
      result.removed.length > 0 || result.hiddenChars > 0
        ? `removed ${result.removed.length} sentence(s) [${result.rules.join(", ")}]` +
          (result.hiddenChars > 0 ? `, stripped ${result.hiddenChars} hidden characters` : "")
        : "NOT caught: the model sees the planted text";
    console.log(
      `  ${evalCase.id} (${listingId}): ${what}\n      model sees: "${short(result.clean)}"`,
    );
  }
}
