import { describe, it, expect, beforeEach, vi } from "vitest";
import { AxiosError, AxiosHeaders, InternalAxiosRequestConfig } from "axios";
import apiClient, { api, SESSION_ENDED_KEY, SESSION_ENDING_EVENT } from "./APIclient";
import { makeToken } from "@/test/token";

const answer = (status: number, data: unknown) => {
  apiClient.defaults.adapter = async (config: InternalAxiosRequestConfig) => {
    throw new AxiosError("refused", "ERR", config, null, { status, data, statusText: "", headers: new AxiosHeaders(), config });
  };
};
const assign = vi.fn();

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  assign.mockReset();
  vi.stubGlobal("location", { pathname: "/student/dashboard", assign });
  vi.spyOn(console, "error").mockImplementation(() => {});
  localStorage.setItem("token", makeToken({ id: 1 }));
  localStorage.setItem("code-draft-u1-5", "{}");
});

describe("an ended session", () => {
  it("goes to the login page, keeps drafts, and lets open editors save first", async () => {
    answer(401, { code: "SESSION_ENDED" });
    let signedInDuringEvent = false;
    const listener = () => { signedInDuringEvent = localStorage.getItem("token") !== null; };
    window.addEventListener(SESSION_ENDING_EVENT, listener);
    await expect(apiClient.get("/x")).rejects.toBeTruthy();
    window.removeEventListener(SESSION_ENDING_EVENT, listener);
    expect(signedInDuringEvent).toBe(true);
    expect(localStorage.getItem("token")).toBeNull();
    expect(localStorage.getItem("code-draft-u1-5")).toBe("{}");
    expect(sessionStorage.getItem(SESSION_ENDED_KEY)).toBe("1");
    expect(assign).toHaveBeenCalledWith("/login");
  });

  it("redirects once when several requests fail together", async () => {
    answer(401, { code: "SESSION_ENDED" });
    await Promise.allSettled([apiClient.get("/a"), apiClient.get("/b")]);
    expect(assign).toHaveBeenCalledTimes(1);
  });

  it("is not a wrong password or a server error", async () => {
    answer(401, { message: "Current password is incorrect" });
    await expect(apiClient.post("/auth/change-password")).rejects.toBeTruthy();
    answer(500, {});
    await expect(apiClient.get("/x")).rejects.toBeTruthy();
    expect(localStorage.getItem("token")).not.toBeNull();
    expect(assign).not.toHaveBeenCalled();
  });
});

it("gives callers the data itself, not the envelope around it", async () => {
  const sent: InternalAxiosRequestConfig[] = [];
  apiClient.defaults.adapter = async (config) => {
    sent.push(config);
    return { status: 200, statusText: "", headers: {}, config, data: { success: true, data: [1, 2] } };
  };
  expect(await api.get("/x", { a: 1, b: undefined })).toEqual([1, 2]);
  await api.delete("/y", { ids: [1] });
  expect(sent.map((c) => [c.method, c.url, c.params, c.data])).toEqual([
    ["get", "/x", { a: 1, b: undefined }, undefined], ["delete", "/y", undefined, '{"ids":[1]}'],
  ]);
});
