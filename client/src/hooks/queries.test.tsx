import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import React from "react";

const get = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/services/APIclient", () => ({
  api: { get, post: vi.fn(async () => ({ token: "t", user: {} })), put: vi.fn(), patch: vi.fn(), delete: vi.fn(async () => undefined) },
}));

import { makeQueryClient, queryClient } from "@/lib/queryClient";
import { changeOwnPassword, loginUser, logout } from "@/services/AuthService";
import { keys, useClassrooms, useProblems, useReload } from "./queries";
import { useOwnCollections } from "./ownLists";

const inside = (client: QueryClient) => ({
  wrapper: ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
});
const refused = Object.assign(new Error("403"), { response: { status: 403, data: { message: "No access" } } });
const offline = new Error("Network Error");

beforeEach(() => { get.mockReset(); toast.error.mockReset(); toast.success.mockReset(); });

describe("loading", () => {
  it("asks once more after a lost connection, but not after a refusal", async () => {
    get.mockRejectedValue(refused);
    const first = renderHook(() => useClassrooms(), inside(makeQueryClient()));
    await waitFor(() => expect(first.result.current.error).toBe(refused));
    expect(get).toHaveBeenCalledTimes(1);

    get.mockReset().mockRejectedValueOnce(offline).mockResolvedValue([{ id: 1 }]);
    const second = renderHook(() => useClassrooms(), inside(makeQueryClient()));
    await waitFor(() => expect(second.result.current.data).toEqual([{ id: 1 }]), { timeout: 3000 });
    expect(get).toHaveBeenCalledTimes(2);
  });

  it("keeps what is on screen when loading it again fails, and says so", async () => {
    get.mockResolvedValueOnce([{ id: 1 }]).mockRejectedValue(refused);
    const { result } = renderHook(() => ({ classes: useClassrooms(), reload: useReload() }), inside(makeQueryClient()));
    await waitFor(() => expect(result.current.classes.data).toBeDefined());
    await act(() => result.current.reload(keys.classrooms));
    expect(result.current.classes.data).toEqual([{ id: 1 }]);
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("older information"), expect.anything());
  });

  it("gives the message of a list that has no place for an error on its page", async () => {
    get.mockRejectedValue(refused);
    renderHook(() => useProblems("Failed to load your problems"), inside(makeQueryClient()));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Failed to load your problems"));
  });
});

describe("shared computers", () => {
  it("forgets everything loaded when somebody signs out or in", async () => {
    for (const change of [async () => logout(), () => loginUser({ email: "a", password: "b" })]) {
      queryClient.setQueryData(keys.classrooms, [{ id: 1, name: "The previous student's class" }]);
      await change();
      expect(queryClient.getQueryCache().getAll()).toEqual([]);
    }
  });
});

it("loads the page behind the password dialog once the password is changed", async () => {
  get.mockRejectedValueOnce(refused).mockResolvedValue([{ id: 1 }]);
  const { result } = renderHook(() => useClassrooms(), inside(queryClient));
  await waitFor(() => expect(result.current.error).toBe(refused));
  await act(() => changeOwnPassword("old", "new"));
  await waitFor(() => expect(result.current.data).toEqual([{ id: 1 }]));
});

it("loads the problems again when a collection is deleted, because they name their collections", async () => {
  get.mockImplementation(async (url: string) => (url === "/problems" ? [{ problemId: 1, collectionIds: [5] }] : [{ collectionId: 5, name: "Loops" }]));
  const { result } = renderHook(() => ({ problems: useProblems(), own: useOwnCollections() }), inside(makeQueryClient()));
  await waitFor(() => expect(result.current.problems.data).toBeDefined());
  get.mockImplementation(async (url: string) => (url === "/problems" ? [{ problemId: 1, collectionIds: [] }] : []));
  await act(async () => { expect(await result.current.own.remove(5)).toBe(true); });
  await waitFor(() => expect(result.current.problems.data).toEqual([{ problemId: 1, collectionIds: [] }]));
  expect(result.current.own.collections).toEqual([]);
});
