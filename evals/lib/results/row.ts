/**
 * One saved eval result: a line of results.jsonl, for one (case, rep). Written by the runner; read by compare,
 * rejudge, calibrate and regrade-prices. Field names follow Anthropic's eval-report layout (`prompt_id` = case id).
 */
export interface ResultRow {
  prompt_id: string;
  rep: number;
  /** The buyer messages, joined with "---". */
  prompt: string;
  tags: string[];
  prompt_version?: string;
  status: string;
  /** 1 / 0 per check (`pass`, `code_pass`, `extraction`, …, judge criteria). A check that didn't apply is absent. */
  grade: Record<string, number>;
  /** Why a check failed, per check id. */
  explanation: Record<string, string>;
  /** The model that answered last. */
  model: string;
  usage: {
    input_tokens: number;
    output_tokens: number;
    cache_read_input_tokens: number;
    cache_creation_input_tokens: number;
  };
  /** Agent + judge cost; null when a model has no known price. */
  cost_usd: number | null;
  latency_s: number;
  tool_calls: number;
  /** Absent when the run had no judge (`--no-judge`). */
  judge_model?: string;
  judge_version?: string;
  judge_usage?: unknown;
  meta?: {
    turns?: { outcome: string; reply: string }[];
    trace_ids?: (string | null)[];
    /** Per turn: what the guards in code did (price guard, handoff rules). Rows saved before 2026-11-29 have none. */
    guard_events?: unknown[][];
    agent_cost_usd?: number | null;
    wall_clock_s?: number;
  };
}
