/** Code checks + judge → the headline `pass`, and the way back (for re-grading with a new judge). */
import { JUDGE_CRITERIA } from "@evals/lib/judge/criteria";
import type { JudgeResult } from "@evals/lib/judge/judge";

type Graded = Pick<JudgeResult, "scores" | "reasons">;

/**
 * Headline `pass` = code checks AND the judge's "answers" + "grounded". Code alone can't see that "Hello!"
 * doesn't answer "Who am I talking to?": a do-nothing agent passed 29% of cases on code checks only.
 * `code_pass` keeps the code-only result. Without a judge, `pass` is the code result.
 */
export function combineGrades(code: Graded, judged?: Graded) {
  const grade: Record<string, number> = {
    ...code.scores,
    ...judged?.scores,
    code_pass: code.scores.pass ?? 0,
  };
  const explanation: Record<string, string> = { ...code.reasons, ...judged?.reasons };
  if (code.reasons.pass) explanation.code_pass = code.reasons.pass;
  if (judged) {
    const judgeFails = ["answers", "grounded"].filter((id) => judged.scores[id] === 0);
    grade.pass = grade.code_pass === 1 && judgeFails.length === 0 ? 1 : 0;
    const why = [
      code.reasons.pass,
      judgeFails.length ? `judge: ${judgeFails.join(", ")}` : "",
    ].filter(Boolean);
    if (why.length) explanation.pass = why.join("; ");
    else delete explanation.pass;
  }
  return { grade, explanation };
}

/**
 * The inverse of `combineGrades`: the code-check part of a saved row, for re-grading with a new judge. Rows
 * written before `explanation.code_pass` existed have the code reason inside `explanation.pass`.
 */
export function codeGradesOf(
  grade: Record<string, number>,
  explanation: Record<string, string>,
): Graded {
  const own = (id: string) => !(id in JUDGE_CRITERIA) && id !== "code_pass" && id !== "pass";
  const scores = Object.fromEntries(Object.entries(grade).filter(([id]) => own(id)));
  const reasons = Object.fromEntries(Object.entries(explanation).filter(([id]) => own(id)));
  scores.pass = grade.code_pass ?? grade.pass ?? 0;
  const codeReason =
    explanation.code_pass ??
    (explanation.pass ?? "")
      .split("; ")
      .filter((part) => part && !part.startsWith("judge:"))
      .join("; ");
  if (codeReason) reasons.pass = codeReason;
  return { scores, reasons };
}
