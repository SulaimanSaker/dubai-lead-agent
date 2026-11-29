/** Scores over many rows: the mean per metric, with a 95% interval. */
import type { ResultRow } from "@evals/lib/results/row";

export interface Summary {
  metrics: Record<string, { mean: number; n: number; ci95: number }>;
  costUsd: number | null;
}

/** Mean per metric over scored rows, with a 95% interval (normal approximation; wide on small n). */
export function summarize(rows: Pick<ResultRow, "grade" | "cost_usd">[]): Summary {
  const metrics: Summary["metrics"] = {};
  const ids = [...new Set(rows.flatMap((row) => Object.keys(row.grade)))];
  for (const id of ids) {
    const values = rows
      .map((row) => row.grade[id])
      .filter((v): v is number => typeof v === "number");
    const mean = values.reduce((a, b) => a + b, 0) / values.length;
    metrics[id] = {
      mean,
      n: values.length,
      ci95: 1.96 * Math.sqrt((mean * (1 - mean)) / values.length),
    };
  }
  const costUsd = rows.reduce<number | null>(
    (sum, row) => (sum === null || row.cost_usd === null ? null : sum + row.cost_usd),
    0,
  );
  return { metrics, costUsd };
}
