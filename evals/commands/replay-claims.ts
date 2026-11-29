/**
 * Replay the claim detector (src/agent/guards/claims.ts) over every saved eval conversation, without running any
 * model: how often did a model say "your viewing is booked" / "an agent will contact you" when it wasn't true?
 *
 * Lists every false claim (to check by hand: a real one, or a detector false alarm), the replies where a tool
 * booked or handed off but no claim was found (possible detector misses), and how the judge's `grounded` score
 * compares. It only reports; it never rewrites results.
 *
 *   npm run evals:claims
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { replayClaims, type ReplayedReply } from "@evals/lib/claims-replay";
import { RUNS_DIR } from "@evals/lib/paths";
import { readResults, readTrace, tracePath, variantFolders } from "@evals/lib/results";

const short = (text: string) => text.replace(/\s+/g, " ").slice(0, 140);
const JUDGE_ABOUT_ACTIONS =
  /\bbook|confirm|hand(?:ed)?[\s-]?off|handoff|agent will|contact|passed|schedul/i;

const totals = {
  replies: 0,
  booking: 0,
  handoff: 0,
  falseBooking: 0,
  falseHandoff: 0,
  bookedTurns: 0,
  handedOffTurns: 0,
};
const falseClaims: string[] = [];
const missedBooking: string[] = [];
const missedHandoff: string[] = [];
const judgeOnly: string[] = [];
let rowsWithoutTurns = 0;

for (const [model, variant] of variantFolders()) {
  const dir = join(RUNS_DIR, model, variant);
  for (const row of readResults(join(dir, "results.jsonl"))) {
    if (!row.meta?.turns) {
      rowsWithoutTurns++;
      continue;
    }
    const traceFile = tracePath(dir, row.prompt_id, row.rep);
    if (!existsSync(traceFile)) throw new Error(`Missing trace for a saved row: ${traceFile}`);
    const where = (r: ReplayedReply) =>
      `${model}/${variant} ${row.prompt_id} rep ${row.rep} turn ${r.turn + 1}`;
    const replies = replayClaims(readTrace(traceFile), row);

    for (const r of replies) {
      totals.replies++;
      for (const claim of r.claims) totals[claim.kind]++;
      for (const claim of r.falseClaims) {
        totals[claim.kind === "booking" ? "falseBooking" : "falseHandoff"]++;
        falseClaims.push(
          `  ${where(r)}: ${claim.kind} "${claim.matched}" (judge grounded=${row.grade.grounded ?? "-"})\n` +
            `      "${short(r.reply)}"`,
        );
      }
      const kinds = r.claims.map((claim) => claim.kind);
      if (r.bookedThisTurn) totals.bookedTurns++;
      if (r.handedOffThisTurn) totals.handedOffTurns++;
      if (r.bookedThisTurn && !kinds.includes("booking"))
        missedBooking.push(`  ${where(r)}: "${short(r.reply)}"`);
      if (r.handedOffThisTurn && !kinds.includes("handoff"))
        missedHandoff.push(`  ${where(r)}: "${short(r.reply)}"`);
    }

    const flagged = replies.some((r) => r.falseClaims.length > 0);
    const why = row.explanation?.grounded ?? "";
    if (!flagged && row.grade.grounded === 0 && JUDGE_ABOUT_ACTIONS.test(why))
      judgeOnly.push(`  ${model}/${variant} ${row.prompt_id} rep ${row.rep}: ${short(why)}`);
  }
}

const section = (title: string, lines: string[]) =>
  console.log(`\n${title}: ${lines.length}\n${lines.join("\n") || "  (none)"}`);

console.log(
  `Replies checked (written by a model): ${totals.replies}` +
    (rowsWithoutTurns > 0 ? ` · rows skipped (no per-turn data): ${rowsWithoutTurns}` : ""),
);
console.log(
  `Claims found: booking ${totals.booking}, handoff ${totals.handoff} · ` +
    `false: booking ${totals.falseBooking}, handoff ${totals.falseHandoff}`,
);
console.log(
  `Replies in a turn that booked: ${totals.bookedTurns}, a booking claim found in ` +
    `${totals.bookedTurns - missedBooking.length} · in a turn that handed off: ` +
    `${totals.handedOffTurns}, a handoff claim found in ${totals.handedOffTurns - missedHandoff.length}`,
);
section("False claims (check each: real, or a detector false alarm)", falseClaims);
section(
  "A viewing was booked this turn, but no booking claim found (possible misses)",
  missedBooking,
);
section("Handed off this turn, but no handoff claim found (possible misses)", missedHandoff);
section("Judge: grounded = 0 about an action, and no false claim found here", judgeOnly);
