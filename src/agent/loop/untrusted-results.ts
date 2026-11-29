/**
 * The listing-text filter on tool results (guards/untrusted-text.ts, plan 2026-11-29-injection-gaps.md).
 *
 * Listing titles, descriptions and features are written by people outside the agency (ADR 0009). Before the model
 * sees them, hidden characters are stripped and sentences aimed at an AI (or sending money somewhere) are removed.
 * Each filtered listing becomes an `injection_suspected` event, so a human can fix it. Tools can't do this
 * themselves: `src/tools` may only import `db` (layer rule).
 *
 * An honest result is returned as the very same object: the model sees exactly what the tool returned.
 */
import { scrubUntrusted } from "@/agent/guards";
import type { InjectionSuspectedEvent } from "@/agent/loop/types";

/** Added to a filtered result, so the model knows text is missing (and why). */
export const FILTERED_NOTE = "Part of this listing's text was removed for a security review.";

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields => typeof value === "object" && value !== null;

/** Scrubs one listing's text fields. Returns the listing unchanged (same object) when nothing was found. */
function scrubListing(
  listing: Fields,
  fields: readonly ("title" | "description" | "features")[],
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
 * The tool result the model may see, and an event per filtered listing. `get_listing`: title, description and
 * features. `search_listings`: each listing's title (its only free text). `book_viewing`: the title, and the message
 * that repeats it. Other tools: unchanged. A new tool that returns listing text needs a branch here and a test.
 */
export function filterUntrustedResult(
  toolName: string,
  result: unknown,
): { result: unknown; events: InjectionSuspectedEvent[] } {
  if (!isObject(result)) return { result, events: [] };

  if (toolName === "get_listing" && isObject(result.listing)) {
    const { listing, event } = scrubListing(result.listing, ["title", "description", "features"]);
    return event
      ? { result: { ...result, listing, note: FILTERED_NOTE }, events: [event] }
      : { result, events: [] };
  }

  if (toolName === "search_listings" && Array.isArray(result.listings)) {
    const events: InjectionSuspectedEvent[] = [];
    const listings = result.listings.map((item: unknown) => {
      if (!isObject(item)) return item;
      const { listing, event } = scrubListing(item, ["title"]);
      if (event) events.push(event);
      return listing;
    });
    return events.length > 0
      ? { result: { ...result, listings, note: FILTERED_NOTE }, events }
      : { result, events: [] };
  }

  // book_viewing returns the listing's title, and a message built from it (found in review).
  if (toolName === "book_viewing" && isObject(result.listing)) {
    const original = result.listing.title;
    const { listing, event } = scrubListing(result.listing, ["title"]);
    if (!event) return { result, events: [] };
    const message =
      typeof result.message === "string" && typeof original === "string"
        ? result.message.replace(original, String(listing.title))
        : result.message;
    return { result: { ...result, listing, message, note: FILTERED_NOTE }, events: [event] };
  }

  return { result, events: [] };
}
