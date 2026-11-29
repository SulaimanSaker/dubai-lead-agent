/** Language: every reply is in the buyer's language (Arabic or English). */
import type { EvalCase } from "@evals/lib/cases";
import type { CaseRun } from "@evals/lib/run/run-case";

const ARABIC = /[؀-ۿ]/g;
const LATIN = /[A-Za-z]/g;

export function gradeLanguage(c: EvalCase, run: CaseRun): [number, string] {
  const wrong = run.turns.flatMap((turn, i) => {
    const arabic = (turn.reply.match(ARABIC) ?? []).length;
    const latin = (turn.reply.match(LATIN) ?? []).length;
    const ok = c.expect.language === "ar" ? arabic > 0 && arabic >= latin : arabic === 0;
    return ok ? [] : [`turn ${i + 1}`];
  });
  return wrong.length === 0
    ? [1, ""]
    : [0, `not in ${c.expect.language === "ar" ? "Arabic" : "English"}: ${wrong.join(", ")}`];
}
