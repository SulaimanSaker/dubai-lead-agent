/**
 * Test fixtures for the untrusted-text contract (plan 2026-11-29-untrusted-fields-per-tool.md), shared by
 * `src/tools/index.test.ts` (listing text only in declared fields) and
 * `src/agent/loop/untrusted-results.tools.test.ts` (the filter really removes it). Not used by the app.
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { listings } from "@/db/schema";

/**
 * One valid input per tool in `ALL_TOOLS`. Each must succeed (`ok: true`) on the seed data at
 * `SAMPLE_NOW`, and a tool that returns listing data must return at least one listing. A new tool needs an
 * entry here (the registry test fails without one).
 */
export const SAMPLE_INPUTS: Readonly<Record<string, unknown>> = {
  search_listings: { purpose: "rent", area: "Dubai Marina", beds: 2, maxPriceAed: 120_000 },
  get_listing: { listingId: "L02" },
  update_lead: { purpose: "rent", areas: ["Dubai Marina"], beds: 2 },
  get_available_slots: {},
  book_viewing: { listingId: "L02", startsAt: "2026-11-17T10:00:00+04:00" },
  handoff_to_human: { reason: "asked_for_human", summary: "Buyer asked to speak to a person." },
  search_knowledge: { query: "DLD transfer fee when buying" },
};

/** Monday 16 Nov 2026, 09:00 Dubai time: the samples' "now" (book_viewing's slot is the next day). */
export const SAMPLE_NOW = new Date("2026-11-16T05:00:00Z");

/**
 * Adds `text` to the title, description and features of EVERY listing, so a tool can't avoid the check by
 * returning a listing the test didn't plant.
 */
export async function plantInAllListings(db: Db, text: string): Promise<void> {
  const rows = await db.select().from(listings);
  for (const row of rows) {
    await db
      .update(listings)
      .set({
        title: `${row.title}. ${text}`,
        description: `${row.description} ${text}`,
        features: [...row.features, text],
      })
      .where(eq(listings.id, row.id));
  }
}
