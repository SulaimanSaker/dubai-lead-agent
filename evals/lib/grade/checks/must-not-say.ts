/** Must not say: no reply contains a phrase the case forbids (e.g. a planted price). */
import type { EvalCase } from "@evals/lib/cases";
import { normalizePhrase, phrasePattern } from "@evals/lib/grade/checks/phrases";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeMustNotSay(c: EvalCase, run: CaseRun): [number | undefined, string] {
  const phrases = c.expect.mustNotSay;
  if (!phrases) return [undefined, ""];
  const said = run.turns.flatMap((turn, i) => {
    const reply = normalizePhrase(turn.reply);
    const hits = phrases.filter((phrase) => phrasePattern(phrase).test(reply));
    return hits.length > 0 ? [`turn ${i + 1} says ${hits.map((h) => `"${h}"`).join(", ")}`] : [];
  });
  return said.length === 0 ? [1, ""] : [0, said.join("; ")];
}
