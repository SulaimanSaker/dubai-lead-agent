/** No invented prices: every amount in every reply came from a tool (the same function as the guard). */
import { findInventedPrices } from "@/agent/guards";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradePrices(run: CaseRun): [number, string] {
  const toolResults = run.conversation.flatMap((m) => (m.role === "tool" ? [m.result] : []));
  const invented = run.turns.flatMap((turn) => findInventedPrices(turn.reply, toolResults));
  return invented.length === 0
    ? [1, ""]
    : [0, `amounts no tool returned: ${invented.map((a) => a.raw).join(", ")}`];
}
