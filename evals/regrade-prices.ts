/**
 * Re-check the saved `no_invented_prices` scores with the CURRENT price guard, without running any model.
 *
 * The price check calls the guard's own `findInventedPrices`, so a guard change is a grader change. Run this after
 * changing `src/agent/guards.ts`: it replays every saved row (its trace's tool results + the replies the buyer saw)
 * and lists the rows whose score would change. It only reports; it never rewrites results.
 *
 *   npm run evals:regrade-prices
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { findInventedPrices } from "@/agent/guards";
import { upgradeTrace, type TraceTurn } from "./lib/trace";
import { VARIANT_NAME } from "./lib/variants";

interface SavedRow {
  prompt_id: string;
  rep: number;
  grade: Record<string, number>;
  meta?: { turns?: { reply: string }[] };
}

const RUNS = join(import.meta.dirname, "runs");
const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();

let total = 0;
let changed = 0;
for (const model of readdirSync(RUNS).filter((name) => isDir(join(RUNS, name)))) {
  for (const variant of readdirSync(join(RUNS, model)).filter((name) => VARIANT_NAME.test(name))) {
    const dir = join(RUNS, model, variant);
    const file = join(dir, "results.jsonl");
    if (!existsSync(file)) continue;
    let rows = 0;
    let folderChanged = 0;
    for (const line of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
      const row = JSON.parse(line) as SavedRow;
      const traceFile = join(dir, "traces", `${row.prompt_id}_rep${row.rep}.json`);
      if (!existsSync(traceFile)) throw new Error(`Missing trace for a saved row: ${traceFile}`);
      const trace = upgradeTrace(JSON.parse(readFileSync(traceFile, "utf8")) as TraceTurn[]);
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
}
console.log(`\n${total} saved rows re-checked with the current guard: ${changed} would change.`);
