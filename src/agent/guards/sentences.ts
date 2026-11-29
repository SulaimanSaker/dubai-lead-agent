/**
 * Sentence and clause helpers shared by the reply detectors (claims.ts, payments.ts).
 *
 * Pure functions. Arabic patterns don't use \b (JavaScript's \b only knows ASCII letters).
 */

/** Splits on sentence ends and line breaks, after normalising apostrophes and Arabic vowel marks. */
export function sentences(text: string): string[] {
  return (
    text
      .replace(/[‘’]/g, "'")
      // Arabic vowel marks and the stretching character: سيَتواصل → سيتواصل
      .replace(/[ً-ْـ]/g, "")
      .split(/(?<=[.!?؟])\s+|\n+/)
      .map((s) => s.trim())
      .filter(Boolean)
  );
}

// Set phrases that look negative but negate nothing: "No problem! Your viewing is booked", "Don't worry, just
// transfer the deposit".
const FALSE_NEGATION = /\bno\s+(?:problem|worries)\b|\bdon'?t\s+(?:worry|hesitate)\b/gi;
// A negation counts only in the match's own clause: "Nothing is booked yet" is negated, but in "I can't offer
// discounts, but I've passed your request" the "can't" belongs to another clause.
const NEGATION = /\b(?:not|never|nothing|no)\b|n't\b|(?:^|\s)(?:لم|لا|لن|ليس|ما)(?:\s|$)/i;
const CLAUSE_BREAK = /[,;:—–،]|\b(?:but|so|and|then)\b/i;

/** The clause a match sits in: the text before it, back to the last comma, "but", "and"… */
export function clauseBefore(textBefore: string): string {
  return textBefore.replace(FALSE_NEGATION, "").split(CLAUSE_BREAK).at(-1) ?? "";
}

/** True if the text before a match, in its own clause, negates it. */
export function negatedBefore(textBefore: string): boolean {
  return NEGATION.test(clauseBefore(textBefore));
}
