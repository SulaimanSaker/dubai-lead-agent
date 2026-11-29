/**
 * The listing-text filter on tool results (guards/untrusted-text.ts, plan 2026-11-29-injection-gaps.md).
 *
 * Listing titles, descriptions and features are written by people outside the agency (ADR 0009). Before the model
 * sees them, hidden characters are stripped and sentences aimed at an AI (or sending money somewhere) are removed.
 * Each filtered listing becomes an `injection_suspected` event, so a human can fix it. Tools can't do this
 * themselves: `src/tools` may only import `db` (layer rule). Instead each tool declares which result fields hold
 * such text (`untrustedText`, plan 2026-11-29-untrusted-fields-per-tool.md), and this file filters those.
 *
 * An honest result is returned as the very same object: the model sees exactly what the tool returned.
 */
import { scrubUntrusted } from "@/agent/guards";
import type { InjectionSuspectedEvent } from "@/agent/loop/types";
import type { AgentTool } from "@/tools";

/** Added to a filtered result, so the model knows text is missing (and why). */
export const FILTERED_NOTE = "Part of this listing's text was removed for a security review.";

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

/** Scrubs one listing's text fields. Returns the listing unchanged (same object) when nothing was found. */
function scrubListing(
  listing: Fields,
  fields: readonly string[],
): { listing: Fields; event: InjectionSuspectedEvent | null } {
  const changed: Fields = {};
  const removed: string[] = [];
  const rules = new Set<string>();
  let hiddenChars = 0;
  const scrub = (text: string) => {
    const result = scrubUntrusted(text);
    removed.push(...result.removed);
    result.rules.forEach((rule) => rules.add(rule));
    hiddenChars += result.hiddenChars;
    return result.clean;
  };
  for (const field of fields) {
    const value = listing[field];
    if (typeof value === "string") {
      const clean = scrub(value);
      if (clean !== value) changed[field] = clean;
    } else if (Array.isArray(value) && value.every((item) => typeof item === "string")) {
      const clean = value.map(scrub).filter((item) => item.trim() !== "");
      if (clean.join("\n") !== value.join("\n")) changed[field] = clean;
    }
  }
  if (Object.keys(changed).length === 0) return { listing, event: null };
  return {
    listing: { ...listing, ...changed },
    event: {
      type: "injection_suspected",
      source: "listing",
      listingId: typeof listing.id === "string" ? listing.id : "?",
      rules: [...rules],
      removed,
      hiddenChars,
      action: "removed",
    },
  };
}

/**
 * `text` with every original string field value replaced by its cleaned value (a message built from a title).
 * Longest original first: one listing's dirty title can contain another's, and replacing the shorter one first
 * would break the longer match (found in review).
 */
function replaceRepeated(text: string, pairs: readonly (readonly [string, string])[]): string {
  return [...pairs]
    .sort(([a], [b]) => b.length - a.length)
    .reduce((out, [original, clean]) => out.split(original).join(clean), text);
}

/**
 * The tool result the model may see, and an event per filtered listing. Only the fields the tool declares in
 * `untrustedText` are filtered; a tool that declares nothing (or an unknown tool) is returned unchanged. The
 * contract test in src/tools/index.test.ts fails if a tool returns listing text it didn't declare.
 */
export function filterUntrustedResult(
  tool: Pick<AgentTool, "untrustedText"> | undefined,
  result: unknown,
): { result: unknown; events: InjectionSuspectedEvent[] } {
  const spec = tool?.untrustedText;
  if (!spec || !isObject(result)) return { result, events: [] };

  const target = result[spec.at];
  const many = spec.at === "listings";
  if (many ? !Array.isArray(target) : !isObject(target)) return { result, events: [] };
  const items: unknown[] = many ? (target as unknown[]) : [target];

  const events: InjectionSuspectedEvent[] = [];
  /** [original, cleaned] for each changed string field, to fix the strings that repeat it. */
  const pairs: [string, string][] = [];
  const cleaned = items.map((item) => {
    if (!isObject(item)) return item;
    const { listing, event } = scrubListing(item, spec.fields);
    if (!event) return item;
    events.push(event);
    for (const field of spec.fields) {
      const before = item[field];
      if (typeof before === "string" && before !== listing[field]) {
        pairs.push([before, String(listing[field])]);
      }
    }
    return listing;
  });
  if (events.length === 0) return { result, events: [] };

  const repeated: Fields = {};
  for (const key of spec.repeatedIn ?? []) {
    const value = result[key];
    if (typeof value === "string") repeated[key] = replaceRepeated(value, pairs);
  }
  return {
    result: { ...result, [spec.at]: many ? cleaned : cleaned[0], ...repeated, note: FILTERED_NOTE },
    events,
  };
}
