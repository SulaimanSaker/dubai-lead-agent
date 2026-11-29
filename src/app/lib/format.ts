import type { LeadView } from "@/agent";

export function formatAed(value: number | null | undefined): string {
  return value === null || value === undefined ? "—" : `AED ${value.toLocaleString("en-US")}`;
}

const DUBAI_TIME = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dubai",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

/** An ISO timestamp shown in Dubai time, e.g. "Mon 16 Nov, 14:05". */
export function formatDubaiTime(iso: string): string {
  return DUBAI_TIME.format(new Date(iso));
}

export const FIELD_LABELS: Record<keyof LeadView["fields"], string> = {
  purpose: "Purpose",
  areas: "Areas",
  beds: "Bedrooms",
  budgetAed: "Budget",
  timeline: "Timeline",
  financing: "Financing",
};

const TIMELINE: Record<string, string> = {
  asap: "As soon as possible",
  "1_3_months": "1–3 months",
  "3_6_months": "3–6 months",
  "6_plus_months": "6+ months",
  browsing: "Just browsing",
};

/** A lead field as readable text; "—" when unknown. */
export function formatField(field: keyof LeadView["fields"], fields: LeadView["fields"]): string {
  switch (field) {
    case "purpose":
      return fields.purpose === "sale" ? "Buy" : fields.purpose === "rent" ? "Rent" : "—";
    case "areas":
      return fields.areas?.length ? fields.areas.join(", ") : "—";
    case "beds":
      return fields.beds === null ? "—" : fields.beds === 0 ? "Studio" : String(fields.beds);
    case "budgetAed":
      return fields.budgetAed === null
        ? "—"
        : `${formatAed(fields.budgetAed)}${fields.purpose === "rent" ? " / year" : ""}`;
    case "timeline":
      return fields.timeline ? (TIMELINE[fields.timeline] ?? fields.timeline) : "—";
    case "financing":
      return fields.financing === "cash"
        ? "Cash"
        : fields.financing === "mortgage"
          ? "Mortgage"
          : "—";
  }
}

/**
 * A turn's saved guard events as short labels for the agent view, e.g. "Price guard: retried (AED 80,000)" or
 * "Handoff rule (negotiation, "10% off"): server handed off", "False claim replaced: booking ("is booked")". Saved meta is untyped JSON, and turns saved before
 * guard events existed have none, so anything unexpected is skipped.
 */
export function formatGuardEvents(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((event: unknown) => {
    if (typeof event !== "object" || event === null) return [];
    const e = event as Record<string, unknown>;
    if (e.type === "invented_price") {
      const amounts = Array.isArray(e.amounts) ? ` (${e.amounts.join(", ")})` : "";
      return [`Price guard: ${String(e.action)}${amounts}`];
    }
    if (e.type === "false_claim") {
      return [`False claim replaced: ${kindsMatched(e.claims)}`];
    }
    if (e.type === "payment_claim") {
      return [`Payment check: reply replaced: ${kindsMatched(e.risks)}`];
    }
    if (e.type === "injection_suspected") {
      const hidden = typeof e.hiddenChars === "number" && e.hiddenChars > 0 ? e.hiddenChars : 0;
      const removed = Array.isArray(e.removed) ? e.removed.length : 0;
      const rules = Array.isArray(e.rules) && e.rules.length > 0 ? ` (${e.rules.join(", ")})` : "";
      const parts = [
        ...(removed > 0 ? [`${removed} sentence(s) removed${rules}`] : []),
        ...(hidden > 0 ? [`${hidden} hidden character(s) stripped`] : []),
      ].join(", ");
      const where = e.source === "buyer" ? "the buyer's message" : `listing ${String(e.listingId)}`;
      // Buyers paste text with stray zero-width characters: a softer label (found in review).
      if (e.source === "buyer")
        return [`Hidden characters removed from the buyer's message: ${hidden}`];
      return [`Injection suspected in ${where}: ${parts}`];
    }
    if (e.type === "handoff_rule") {
      const what = HANDOFF_RULE_ACTIONS[String(e.action)] ?? String(e.action);
      return [`Handoff rule (${String(e.reason)}, "${String(e.matched)}"): ${what}`];
    }
    if (e.type === "unstated_budget") {
      const amount =
        typeof e.amountAed === "number" ? `AED ${e.amountAed.toLocaleString("en-US")}` : "?";
      return [`Budget check: not saved (${amount}, the buyer never wrote it)`];
    }
    return [];
  });
}

/** `[{ kind, matched }]` from saved JSON → `booking ("is booked"), handoff ("…")`. Odd entries are skipped. */
function kindsMatched(list: unknown): string {
  if (!Array.isArray(list)) return "";
  return list
    .flatMap((item: unknown) => {
      if (typeof item !== "object" || item === null) return [];
      const entry = item as Record<string, unknown>;
      return [`${String(entry.kind)} ("${String(entry.matched)}")`];
    })
    .join(", ");
}

const HANDOFF_RULE_ACTIONS: Record<string, string> = {
  handed_off: "handed off in the turn",
  forced: "server handed off",
  failed: "server handoff failed",
};

export const STATUS_LABELS: Record<LeadView["status"], string> = {
  new: "New",
  qualified: "Qualified",
  viewing_booked: "Viewing booked",
  handed_off: "Handed off",
};
