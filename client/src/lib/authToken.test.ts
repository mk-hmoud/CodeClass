import { describe, it, expect } from "vitest";
import { decodeToken, dashboardPathForRole } from "./authToken";
import { makeToken } from "@/test/token";

describe("decodeToken", () => {
  it("reads names outside plain ASCII", () => {
    const user = { id: 3, first_name: "Ömer", last_name: "Şahin محمد" };
    expect(decodeToken(makeToken(user))).toEqual(user);
  });

  it("reads tokens whose base64url text uses - and _", () => {
    const user = { id: 1, name: "???>>>~~~ÿÿÿ" };
    const token = makeToken(user);
    expect(token.split(".")[1]).toMatch(/[-_]/);
    expect(decodeToken(token)).toEqual(user);
  });

  it("returns null for anything that is not a token", () => {
    for (const bad of [null, "", "abc", "a.b.c", "undefined"]) expect(decodeToken(bad)).toBeNull();
  });
});

it("sends unknown roles to the login page", () => {
  expect(dashboardPathForRole("student")).toBe("/student/dashboard");
  expect(dashboardPathForRole(undefined)).toBe("/login");
});
