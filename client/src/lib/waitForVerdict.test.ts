import { describe, it, expect, vi } from "vitest";
import { isAborted, waitForVerdict } from "./waitForVerdict";
import { JudgeVerdict } from "@/types/TestCase";

const pending: JudgeVerdict = { status: "pending" };
const completed: JudgeVerdict = { status: "completed" };
const fast = { intervalMs: 1, timeoutMs: 1000 };

describe("waitForVerdict", () => {
  it("asks until there is a verdict", async () => {
    const get = vi.fn().mockResolvedValueOnce(pending).mockResolvedValueOnce(pending).mockResolvedValue(completed);
    expect(await waitForVerdict(get, "j", fast)).toEqual(completed);
    expect(get).toHaveBeenCalledTimes(3);
  });

  it("gives up on a judge that never answers", async () => {
    const get = vi.fn().mockResolvedValue(pending);
    expect(await waitForVerdict(get, "j", { intervalMs: 5, timeoutMs: 40 })).toEqual(pending);
  });

  it("survives a short connection problem but not a long one", async () => {
    const down = new Error("Network Error");
    const get = vi.fn().mockRejectedValueOnce(down).mockRejectedValueOnce(down).mockResolvedValue(completed);
    expect(await waitForVerdict(get, "j", fast)).toEqual(completed);
    await expect(waitForVerdict(vi.fn().mockRejectedValue(down), "j", fast)).rejects.toBe(down);
  });

  it("stops at once when the server refuses", async () => {
    const refused = { response: { status: 404 } };
    const get = vi.fn().mockRejectedValue(refused);
    await expect(waitForVerdict(get, "j", fast)).rejects.toBe(refused);
    expect(get).toHaveBeenCalledTimes(1);
  });

  it("stops asking after the page is left", async () => {
    const leaving = new AbortController();
    const get = vi.fn().mockResolvedValue(pending);
    const waiting = waitForVerdict(get, "j", { ...fast, signal: leaving.signal }).catch((e) => e);
    await new Promise((r) => setTimeout(r, 20));
    leaving.abort();
    expect(isAborted(await waiting)).toBe(true);
    const calls = get.mock.calls.length;
    await new Promise((r) => setTimeout(r, 20));
    expect(get).toHaveBeenCalledTimes(calls);
  });
});
