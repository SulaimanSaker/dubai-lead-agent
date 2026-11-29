/** Lead score and the one-line summary for the human agent. */
import type { Lead } from "@/db/schema";
import { missingLeadFields, REQUIRED_LEAD_FIELDS } from "@/tools/lib/leads";

const REQUIRED_FIELD_COUNT = REQUIRED_LEAD_FIELDS.length;

/**
 * Lead score, 0–100, computed in code (not by the model), so it is explainable and repeatable.
 * Known needs 50 · timeline up to 20 · financing up to 15 · a booked viewing 15.
 */
const TIMELINE_POINTS: Record<NonNullable<Lead["timeline"]>, number> = {
  asap: 20,
  "1_3_months": 15,
  "3_6_months": 8,
  "6_plus_months": 4,
  browsing: 0,
};
const FINANCING_POINTS: Record<NonNullable<Lead["financing"]>, number> = { cash: 15, mortgage: 10 };

export type ScoreLabel = "hot" | "warm" | "cold";

export function scoreLead(
  lead: Lead,
  bookedViewings: number,
): { value: number; label: ScoreLabel } {
  let value = 0;
  if (lead.purpose) value += 10;
  if (lead.areas && lead.areas.length > 0) value += 10;
  if (lead.beds !== null) value += 10;
  if (lead.budgetAed !== null) value += 20;
  if (lead.timeline) value += TIMELINE_POINTS[lead.timeline];
  if (lead.financing) value += FINANCING_POINTS[lead.financing];
  if (bookedViewings > 0) value += 15;
  return { value, label: value >= 70 ? "hot" : value >= 40 ? "warm" : "cold" };
}

const TIMELINE_TEXT: Record<NonNullable<Lead["timeline"]>, string> = {
  asap: "as soon as possible",
  "1_3_months": "in 1–3 months",
  "3_6_months": "in 3–6 months",
  "6_plus_months": "in 6+ months",
  browsing: "just browsing",
};

/** One readable line for the human agent, built from the saved fields (no model call). */
export function summarizeLead(lead: Lead, bookedViewings: number): string {
  const nothingKnown = missingLeadFields(lead).length === REQUIRED_FIELD_COUNT;
  const home = lead.beds === null ? "a home" : lead.beds === 0 ? "a studio" : `a ${lead.beds}-bed`;
  const parts = [
    `Wants to ${lead.purpose === "sale" ? "buy" : lead.purpose === "rent" ? "rent" : "rent or buy"} ${home}`,
    lead.areas?.length ? `in ${lead.areas.join(" or ")}` : null,
    lead.budgetAed !== null
      ? `budget AED ${lead.budgetAed.toLocaleString("en-US")}${lead.purpose === "rent" ? " a year" : ""}`
      : null,
    lead.financing ? `paying ${lead.financing === "cash" ? "cash" : "with a mortgage"}` : null,
    lead.timeline ? TIMELINE_TEXT[lead.timeline] : null,
  ].filter(Boolean);
  // The handoff and viewings are always shown, even when no requirement is known yet.
  let summary = nothingKnown ? "No requirements yet." : `${parts.join(", ")}.`;
  if (bookedViewings > 0)
    summary += ` ${bookedViewings} viewing${bookedViewings > 1 ? "s" : ""} booked.`;
  if (lead.status === "handed_off") {
    summary +=
      ` Handed off (${lead.handoffReason ?? "other"}): ${lead.handoffSummary ?? ""}`.trimEnd();
  }
  return summary;
}
