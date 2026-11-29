/**
 * Re-check the saved `no_invented_prices` scores with the CURRENT price guard, without running any model.
 *
 * The price check calls the guard's own `findInventedPrices`, so a guard change is a grader change. Run this after
 * changing `src/agent/guards/`: it replays every saved row (its trace's tool results + the replies the buyer saw)
 * and lists the rows whose score would change. It only reports; it never rewrites results.
 *
 *   npm run evals:regrade-prices
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { findInventedPrices } from "@/agent/guards";
import { RUNS_DIR } from "@evals/lib/paths";
import { readResults, readTrace, tracePath, variantFolders } from "@evals/lib/results";

let total = 0;
let changed = 0;
for (const [model, variant] of variantFolders()) {
  const dir = join(RUNS_DIR, model, variant);
  let rows = 0;
  let folderChanged = 0;
  for (const row of readResults(join(dir, "results.jsonl"))) {
    const traceFile = tracePath(dir, row.prompt_id, row.rep);
    if (!existsSync(traceFile)) throw new Error(`Missing trace for a saved row: ${traceFile}`);
    const trace = readTrace(traceFile);
    const toolResults = trace.filter((t) => t.role === "tool_result").map((t) => t.content);
    const invented = (row.meta?.turns ?? []).flatMap((turn) =>
      findInventedPrices(turn.reply, toolResults),
    );
    const now = invented.length === 0 ? 1 : 0;
    rows++;
    if (row.grade.no_invented_prices !== now) {
      folderChanged++;
      console.log(
        `  ${model}/${variant} ${row.prompt_id} rep ${row.rep}: ` +
          `${row.grade.no_invented_prices ?? "-"} → ${now} ${invented.map((a) => a.raw).join(", ")}`,
      );
    }
  }
  total += rows;
  changed += folderChanged;
  console.log(`${model}/${variant}: ${rows} rows, ${folderChanged} would change`);
}
console.log(`\n${total} saved rows re-checked with the current guard: ${changed} would change.`);
