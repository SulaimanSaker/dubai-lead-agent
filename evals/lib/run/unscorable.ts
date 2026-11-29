/**
 * A run is scored only when its result says something about the model: not when the service failed, and not when
 * another model or prompt answered than the one we asked for. Those go to errors.jsonl instead.
 */
import type { CaseRun } from "@evals/lib/run/run-case";

/** Turn outcomes that mean the service failed, not the model: such attempts go to errors.jsonl. */
const INFRA_OUTCOMES = new Set(["timeout", "provider_error", "internal_error"]);

export interface Unscorable {
  failureClass: string;
  detail: string;
}

/** Why a finished run can't be scored, or undefined if it can. */
export function whyUnscorable(
  run: CaseRun,
  expect: { model?: string; promptVersion: string },
): Unscorable | undefined {
  const infra = run.turns.filter((turn) => INFRA_OUTCOMES.has(turn.outcome));
  if (infra.length > 0) {
    return {
      failureClass: "serving",
      detail: `turn outcomes: ${run.turns.map((t) => t.outcome).join(", ")}`,
    };
  }
  // Cloud models must answer with exactly the requested model (catches silent fallbacks).
  const wrongModel = expect.model && run.turns.find((turn) => turn.model !== expect.model);
  if (wrongModel) {
    return {
      failureClass: "model_mismatch",
      detail: `asked for ${expect.model}, answered by ${wrongModel.model}`,
    };
  }
  // Same idea for the prompt: every saved turn must say it used the version we asked for.
  const wrongPrompt = run.metas.find((meta) => meta.promptVersion !== expect.promptVersion);
  if (wrongPrompt) {
    return {
      failureClass: "prompt_mismatch",
      detail: `asked for prompt ${expect.promptVersion}, a turn used ${String(wrongPrompt.promptVersion)}`,
    };
  }
  return undefined;
}
