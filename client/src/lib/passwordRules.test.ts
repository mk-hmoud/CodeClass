import { expect, it } from "vitest";
import { generatePassword, passwordMeetsAllRules } from "./passwordRules";

it("generates passwords that the server accepts", () => {
  const made = Array.from({ length: 500 }, () => generatePassword());
  expect(made.filter((p) => !passwordMeetsAllRules(p))).toEqual([]);
  expect(new Set(made).size).toBe(500);
});
