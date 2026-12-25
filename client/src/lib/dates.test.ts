import { it, expect } from "vitest";
import { formatDateTime, formatDay, formatDayTime, hoursUntil, timeAgo } from "./dates";

it("writes a date the same way whatever form it arrives in", () => {
  const date = new Date(2026, 11, 5, 22, 0);
  for (const form of [date, date.toISOString(), date.getTime()]) {
    expect(formatDay(form)).toBe("Dec 5, 2026");
    expect(formatDayTime(form)).toMatch(/^Dec 5, 10:00\sPM$/);
    expect(formatDateTime(form)).toMatch(/^Dec 5, 2026, 10:00\sPM$/);
  }
});

it("does not break on a missing or broken date", () => {
  for (const bad of [null, undefined, "", "not a date"]) expect(formatDateTime(bad)).toBe("—");
  expect(formatDay(null, "No due date")).toBe("No due date");
});

it("tells how far away a moment is", () => {
  const inHours = (h: number) => new Date(Date.now() + h * 3_600_000);
  expect(hoursUntil(inHours(2))).toBeCloseTo(2, 2);
  expect(hoursUntil(inHours(-2))).toBeLessThan(0);
  expect(timeAgo(inHours(-0.5))).toBe("30m ago");
  expect(timeAgo(inHours(-3.01))).toBe("3h ago");
  expect(timeAgo(inHours(-49))).toBe("2d ago");
});
