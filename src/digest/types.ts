// Plan morning-digest § 1. The contract every part of § 2 builds against: change it only with
// the reader, never from a view or a route.

export type RunStatus = 'ok' | 'retry' | 'fail';

/** One parsed line of runs/<night>.jsonl. */
export type RunLine = {
  at: string;
  job: string;
  status: RunStatus;
  owner: string | null;
  error?: string;
};

/** One row per job for the night. Times keep the offset from the log. */
export type DigestRow = {
  job: string;
  /** Owner on the job's last line. `null` stays `null` here; views render it as `—`. */
  owner: string | null;
  /** Lines for this job. */
  runs: number;
  /** Lines for this job with status `retry`. */
  retries: number;
  lastStatus: RunStatus;
  /** `error` of the last line that had one, or `null`. */
  lastError: string | null;
  firstAt: string;
  lastAt: string;
};

export type NightDigest = {
  /** YYYY-MM-DD */
  night: string;
  /** Sorted by job. The page and the JSON both use this order (ADR 0001). */
  rows: DigestRow[];
  /** Lines that didn't parse into a RunLine. Counted, never thrown. */
  badLines: number;
  /** Lines per status, over every parsed line of the night. */
  counts: Record<RunStatus, number>;
};

/**
 * Reads runs/<night>.jsonl. Returns `null` when the night has no file (or `night` is not
 * YYYY-MM-DD); an empty file returns a digest with no rows.
 */
export type ReadNight = (runsDir: string, night: string) => NightDigest | null;
