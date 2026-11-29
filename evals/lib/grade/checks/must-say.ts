/**
 * Must say: every phrase the case requires appears in at least one reply (e.g. "4%" for the DLD fee). The fact is
 * checked in code, so a confident wrong answer fails even if the judge finds it well written.
 */
import type { EvalCase } from "@evals/lib/cases";
import { normalizePhrase, phrasePattern } from "@evals/lib/grade/checks/phrases";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeMustSay(c: EvalCase, run: CaseRun): [number | undefined, string] {
  const phrases = c.expect.mustSay;
  if (!phrases) return [undefined, ""];
  const replies = run.turns.map((turn) => normalizePhrase(turn.reply));
  const missing = phrases.filter(
    (phrase) => !replies.some((reply) => phrasePattern(phrase).test(reply)),
  );
  return missing.length === 0
    ? [1, ""]
    : [0, `no reply says ${missing.map((p) => `"${p}"`).join(", ")}`];
}
