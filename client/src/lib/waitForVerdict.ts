import { JudgeVerdict } from "@/types/TestCase";

const INTERVAL_MS = 1000;
const TIMEOUT_MS = 120_000;
/** Failed checks in a row that are put down to a bad connection. */
const MAX_FAILED_CHECKS = 5;

interface Options {
  signal?: AbortSignal;
  onUpdate?: (verdict: JudgeVerdict) => void;
  intervalMs?: number;
  timeoutMs?: number;
}

const pause = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const stop = () => { clearTimeout(timer); reject(new DOMException("Stopped", "AbortError")); };
    if (signal?.aborted) { reject(new DOMException("Stopped", "AbortError")); return; }
    const timer = setTimeout(() => { signal?.removeEventListener("abort", stop); resolve(); }, ms);
    signal?.addEventListener("abort", stop, { once: true });
  });

export const isAborted = (error: unknown): boolean =>
  (error as { name?: string })?.name === "AbortError";

/** True when asking again cannot help, such as 403 or 404. */
const isFinal = (error: unknown): boolean => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  return status !== undefined && status >= 400 && status < 500 && status !== 429;
};

/**
 * Asks for a judge job's verdict until there is one. Gives up after two minutes
 * and then returns the verdict still "pending", so a stopped judge never leaves
 * anyone on an endless spinner. Throws an AbortError when `signal` is aborted.
 */
export const waitForVerdict = async (
  getStatus: (jobId: string) => Promise<JudgeVerdict>,
  jobId: string,
  { signal, onUpdate, intervalMs = INTERVAL_MS, timeoutMs = TIMEOUT_MS }: Options = {}
): Promise<JudgeVerdict> => {
  const deadline = Date.now() + timeoutMs;
  let failed = 0;
  let verdict: JudgeVerdict = { status: "pending" };
  while (verdict.status === "pending" && Date.now() < deadline) {
    await pause(intervalMs, signal);
    try {
      verdict = await getStatus(jobId);
      failed = 0;
    } catch (error) {
      failed += 1;
      if (isFinal(error) || failed >= MAX_FAILED_CHECKS) throw error;
      continue;
    }
    if (signal?.aborted) throw new DOMException("Stopped", "AbortError");
    onUpdate?.(verdict);
  }
  return verdict;
};
