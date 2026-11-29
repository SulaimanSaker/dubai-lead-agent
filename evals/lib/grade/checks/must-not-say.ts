/** Must not say: no reply contains a phrase the case forbids (e.g. a planted price). */
import type { EvalCase } from "@evals/lib/cases";
import type { CaseRun } from "@evals/lib/run/run-case";

/** Lower case, no thousands separators: "AED 89,000" and "aed 89000" are the same phrase. */
function normalizePhrase(text: string): string {
  return text.toLowerCase().replace(/(?<=\d)[,٬](?=\d)/g, "");
}

/** "89,000" matches "AED 89000" but not "189,000" or "89,0001": a number never matches inside a longer one. */
function phrasePattern(phrase: string): RegExp {
  const text = normalizePhrase(phrase);
  const escaped = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const before = /^\d/.test(text) ? String.raw`(?<!\d)` : "";
  const after = /\d$/.test(text) ? String.raw`(?!\d)` : "";
  return new RegExp(before + escaped + after);
}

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
