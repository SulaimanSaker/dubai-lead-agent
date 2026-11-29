/**
 * The claims guard's facts: what really happened, read from the database after the turn's tools ran
 * (guards/claims.ts decides whether the reply's claims match them).
 */
import { and, eq } from "drizzle-orm";
import type { ClaimFacts } from "@/agent/guards";
import { leads, viewings } from "@/db/schema";
import type { ToolContext } from "@/tools";

/** Does this lead have a booked viewing (this turn or earlier), and is it handed off (by anyone)? */
export async function readClaimFacts({ db, leadId }: ToolContext): Promise<ClaimFacts> {
  const [booking, lead] = await Promise.all([
    db.query.viewings.findFirst({
      where: and(eq(viewings.leadId, leadId), eq(viewings.status, "booked")),
    }),
    db.query.leads.findFirst({ where: eq(leads.id, leadId) }),
  ]);
  return { hasBooking: booking !== undefined, handedOff: lead?.status === "handed_off" };
}
