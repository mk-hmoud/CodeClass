import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { getAllCodeDrafts, getCodeDraft, removeCodeDraft, saveCodeDraft } from "./CodeDraftManager";
import { makeToken } from "@/test/token";

const DAY = 24 * 60 * 60 * 1000;
const signIn = (id: number) => localStorage.setItem("token", makeToken({ id, first_name: "Ömer" }));

beforeEach(() => { localStorage.clear(); signIn(1); });
afterEach(() => { vi.useRealTimers(); });

describe("code drafts", () => {
  it("keeps a draft after the due date, so late work is not lost", () => {
    saveCodeDraft(5, "print(1)", "python", "Lab", 2, 9);
    // The due date an older version of the app stored with the draft.
    const key = Object.keys(localStorage).find((k) => k.startsWith("code-draft-"))!;
    const stored = JSON.parse(localStorage.getItem(key)!);
    localStorage.setItem(key, JSON.stringify({ ...stored, expirationDate: new Date(Date.now() - DAY).toISOString() }));
    expect(getCodeDraft(5, 9)?.code).toBe("print(1)");
    expect(getAllCodeDrafts()).toHaveLength(1);
  });

  it("drops drafts nobody touched for two months", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 1));
    saveCodeDraft(5, "a", "python", "Lab", 2, 9);
    saveCodeDraft(6, "b", "python", "Lab", 2, 9);
    vi.setSystemTime(new Date(2026, 0, 1).getTime() + 59 * DAY);
    expect(getAllCodeDrafts()).toHaveLength(2);
    vi.setSystemTime(new Date(2026, 0, 1).getTime() + 61 * DAY);
    expect(getAllCodeDrafts()).toHaveLength(0);
    expect(Object.keys(localStorage)).toEqual(["token"]);
  });

  it("stores every file of a systems problem", () => {
    const files = [{ path: "a.c", content: "int a;" }, { path: "b.c", content: "int b;" }];
    saveCodeDraft(5, "", "c", "Lab", 2, 9, files);
    expect(getCodeDraft(5, 9)?.files).toEqual(files);
    removeCodeDraft(5, 9);
    expect(getCodeDraft(5, 9)).toBeNull();
  });

  it("keeps users of a shared computer apart", () => {
    saveCodeDraft(5, "mine", "python", "Lab", 2, 9);
    signIn(2);
    expect(getCodeDraft(5, 9)).toBeNull();
    expect(getAllCodeDrafts()).toEqual([]);
  });
});
