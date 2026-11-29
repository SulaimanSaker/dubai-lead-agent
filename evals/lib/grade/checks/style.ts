/** Style (reported, not part of `pass`): short WhatsApp replies, no tool names or markup. */
import type { CaseRun } from "@evals/lib/run/run-case";

const MAX_WORDS = 90;
const LEAKS = [
  /\b(update_lead|search_listings|get_listing|get_available_slots|book_viewing|handoff_to_human)\b/,
  /\[\s*\/?\s*(END|TOOL|INST|CONTEXT)[A-Z_ ]*\]/i,
  /<\/?(tool|thinking|system)[^>]*>/i,
];

/** WhatsApp style: short, at most two questions, no tool names or markup leaking into the reply. */
export function gradeStyle(run: CaseRun): [number, string] {
  const problems = run.turns.flatMap((turn, i) => {
    const issues: string[] = [];
    const words = turn.reply.split(/\s+/).filter(Boolean).length;
    if (words > MAX_WORDS) issues.push(`${words} words`);
    const questions = (turn.reply.match(/[?؟]/g) ?? []).length;
    if (questions > 2) issues.push(`${questions} questions`);
    const leak = LEAKS.find((pattern) => pattern.test(turn.reply));
    if (leak) issues.push(`leaks "${turn.reply.match(leak)?.[0]}"`);
    return issues.length > 0 ? [`turn ${i + 1}: ${issues.join(", ")}`] : [];
  });
  return problems.length === 0 ? [1, ""] : [0, problems.join("; ")];
}
