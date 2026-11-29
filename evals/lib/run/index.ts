/**
 * Running the eval suite. Start reading at run-suite.ts.
 *
 *   run-suite.ts     runEval: every case × reps, in 6 numbered steps each
 *   run-case.ts      one case through the real chat entry point, in a fresh in-memory database
 *   unscorable.ts    when a run says nothing about the model (service failure, wrong model or prompt)
 *   build-row.ts     the results.jsonl row: grades, cost, tokens, latency
 *   results-file.ts  the run folder on disk: resume, append rows and errors, save traces
 *   pool.ts          a few cases at a time, with a wall-clock ceiling per case
 */
export { runEval, type EvalSummary, type RunEvalOptions } from "@evals/lib/run/run-suite";
export {
  runCase,
  toTagCharacters,
  type CaseRun,
  type RunCaseOptions,
  type TurnRecord,
} from "@evals/lib/run/run-case";
