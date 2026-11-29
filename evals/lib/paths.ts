/** Where the eval suite keeps its data. In one place, so a script works from any folder. */
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";

export const EVALS_DIR = join(import.meta.dirname, "..");
/** The golden cases (protected: never edit them to make an eval pass). */
export const CASES_DIR = join(EVALS_DIR, "cases");
/** Saved runs: runs/<model>/<variant>/results.jsonl + traces/ (report layout). */
export const RUNS_DIR = join(EVALS_DIR, "runs");
/** Human labels for checking the judge. */
export const CALIBRATION_DIR = join(EVALS_DIR, "calibration");

export const isDir = (path: string) => existsSync(path) && statSync(path).isDirectory();
