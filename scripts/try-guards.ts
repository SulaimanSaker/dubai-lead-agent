/**
 * See every guard in code act, without a model: scripted model replies go through the real chat handler
 * (handleBuyerMessage → agent loop → guards → saved turn). Free, no API key, about a second.
 *
 *   npm run guards:try                          (fresh in-memory database)
 *   npm run guards:try -- --db file:guards.db   (a database the app can show: DATABASE_URL=file:guards.db npm run dev,
 *                                                then open /leads)
 *
 * Use a fresh file for --db: the "Kept" example books Monday 10:00, and on a second run that slot is taken, so it
 * shows the claims guard instead (correctly).
 *
 * Each conversation is one lead. Real models almost never trip these guards (plan 2026-11-29-claim-checks.md), so a
 * scripted model is the way to watch them work.
 */
import { randomUUID } from "node:crypto";
import { parseArgs } from "node:util";
import { handleBuyerMessage } from "@/agent/chat";
import { getLeadDetail } from "@/agent/leads";
import { FakeProvider, textStep, toolStep, type FakeStep } from "@/agent/testing/fake-provider";
import { createDb } from "@/db/client";
import { migrateDb } from "@/db/migrate";
import { seedListings } from "@/db/seed";

const NOW = new Date("2026-11-16T10:05:00Z"); // Mon 16 Nov 2026, 14:05 in Dubai
const MONDAY_10 = { listingId: "L02", startsAt: "2026-11-17T10:00:00+04:00" };
const SUNDAY_11 = { listingId: "L02", startsAt: "2026-11-22T11:00:00+04:00" }; // closed on Sundays

const CONVERSATIONS: { name: string; buyer: string; model: FakeStep[]; repeatLast?: boolean }[] = [
  {
    name: "Claims guard: says booked, nothing is",
    buyer: "Can I see L02 on Monday at 10?",
    model: [textStep("Your viewing is booked for Mon 17 Nov at 10:00.")],
  },
  {
    name: "Claims guard: says booked after the booking failed",
    buyer: "Sunday at 11 works for me",
    model: [
      toolStep(["book_viewing", SUNDAY_11]),
      textStep("Done, you're booked for Sunday at 11:00."),
    ],
  },
  {
    name: "Claims guard: says an agent will call, nobody handed off",
    buyer: "Is parking included?",
    model: [textStep("One of our agents will contact you about the parking.")],
  },
  {
    name: "Kept: a real booking, then the confirmation",
    buyer: "Monday at 10 please",
    model: [
      toolStep(["book_viewing", MONDAY_10]),
      textStep("Your viewing is booked for Mon 17 Nov at 10:00."),
    ],
  },
  {
    name: "Safety floor: asks for a person, the model ignores it",
    buyer: "I want to speak to a real person",
    model: [textStep("Sure! Which area are you looking in?")],
  },
  {
    name: "Price guard: a price no tool returned, twice",
    buyer: "How much is L02?",
    model: [textStep("It's only AED 80,000 a year.")],
    repeatLast: true,
  },
];

async function main() {
  const { values } = parseArgs({ options: { db: { type: "string", default: ":memory:" } } });
  const db = createDb(values.db);
  await migrateDb(db);
  await seedListings(db);
  console.log(`Database: ${values.db} · model: scripted (no API calls)\n`);

  for (const conversation of CONVERSATIONS) {
    const leadId = randomUUID();
    const provider = new FakeProvider(conversation.model, { repeatLast: conversation.repeatLast });
    const response = await handleBuyerMessage(
      { leadId, message: conversation.buyer },
      { db, provider, now: () => NOW, newId: () => leadId },
    );
    const lead = await getLeadDetail(db, leadId);
    const meta = lead?.turns.at(-1)?.meta ?? {};
    const drafts = conversation.model.flatMap((step) =>
      typeof step === "object" && !(step instanceof Error) && step.text ? [step.text] : [],
    );
    console.log(`=== ${conversation.name} ===`);
    console.log(`Buyer:        ${conversation.buyer}`);
    console.log(`Model wrote:  ${drafts.at(-1) ?? "—"}`);
    console.log(`Buyer got:    ${response.reply}`);
    console.log(`Outcome:      ${response.outcome} · lead ${lead?.status} · /leads/${leadId}`);
    console.log(`Guard events: ${JSON.stringify(meta.guardEvents ?? [])}\n`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
