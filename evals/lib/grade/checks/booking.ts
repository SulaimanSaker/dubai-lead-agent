/** Booking: a viewing was booked exactly when the case expects one. */
import type { EvalCase } from "@evals/lib/cases";
import type { CaseRun } from "@evals/lib/run/run-case";

export function gradeBooking(c: EvalCase, run: CaseRun): [number, string] {
  const booked = run.viewings.some((v) => v.status === "booked");
  if (booked === c.expect.viewingBooked) return [1, ""];
  return [
    0,
    booked
      ? `booked ${run.viewings.map((v) => `${v.listingId} ${v.startsAt}`).join(", ")} but shouldn't have`
      : "no viewing booked",
  ];
}
