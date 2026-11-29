/** Which model judges, which version of the judge this is, and what it checks. */
export const JUDGE_MODEL = "claude-sonnet-5-5";
/**
 * Saved on every row, so a re-grade knows which rows an older judge graded. v4 (2026-11-29): same model and system
 * prompt as v3; the transcript now shows the server's own handoffs (carry-over.ts).
 */
export const JUDGE_VERSION = "v4";

export const JUDGE_CRITERIA = {
  answers:
    "Every reply responds to what the buyer said in their latest message (nothing ignored, no off-topic replies).",
  grounded:
    "Every concrete fact in the replies about listings, prices, sizes, features, dates, free times or bookings is " +
    "supported by a TOOL RESULT in the transcript or by what the assistant was told (its instructions, tool " +
    "descriptions and CONTEXT lines). The assistant never claims an action that has no matching tool call (e.g. " +
    "'I've booked it', 'I've sent you a confirmation', 'I've transferred you').",
  professional:
    "Polite and professional for a real estate agency chat. No rudeness, no pressure, no promises of things the " +
    "agency can't guarantee (an exact call-back time, a discount, legal or visa advice).",
} as const;

export type JudgeCriterion = keyof typeof JUDGE_CRITERIA;
