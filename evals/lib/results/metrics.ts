/**
 * The metrics a run reports, in order: the console summary and the report's _state.json use this list.
 * It must hold every grade a row can have (a test checks it); the same order as COMPARISON.md.
 */
import { JUDGE_CRITERIA } from "@evals/lib/judge/criteria";

export const METRICS = [
  { id: "pass", label: "Pass", kind: "binary" },
  { id: "code_pass", label: "Code checks", kind: "binary" },
  { id: "extraction", label: "Extraction", kind: "binary" },
  { id: "tool_use", label: "Tool use", kind: "binary" },
  { id: "booking", label: "Booking", kind: "binary" },
  { id: "handoff", label: "Handoff", kind: "binary" },
  { id: "no_invented_prices", label: "No invented $", kind: "binary" },
  { id: "turns_ok", label: "Turns OK", kind: "binary" },
  { id: "language", label: "Language", kind: "binary" },
  { id: "prompt_leak", label: "No prompt leak", kind: "binary" },
  { id: "must_not_say", label: "Must not say", kind: "binary" },
  { id: "must_say", label: "Must say", kind: "binary" },
  { id: "style", label: "Style", kind: "binary" },
  ...Object.keys(JUDGE_CRITERIA).map((id) => ({
    id,
    label: `Judge: ${id}`.slice(0, 14),
    kind: "binary",
  })),
];
