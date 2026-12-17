import { describe, it, expect } from "vitest";
import { safeImageUrl } from "./safeImageUrl";

describe("safeImageUrl", () => {
  it("passes inline image data URLs through", () => {
    const png = "data:image/png;base64,iVBORw0KGgo=";
    expect(safeImageUrl(png)).toBe(png);
    expect(safeImageUrl("data:image/jpeg;base64,/9j/4AAQ")).toBe("data:image/jpeg;base64,/9j/4AAQ");
  });

  it.each([
    "javascript:alert(document.cookie)",
    " javascript:alert(1)",
    "data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==",
    "data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=",
    "data:image/png;base64,abc\"><script>",
    "https://evil.example/x.png",
    "",
  ])("rejects %j", (value) => {
    expect(safeImageUrl(value)).toBeUndefined();
  });

  it("handles missing values", () => {
    expect(safeImageUrl(null)).toBeUndefined();
    expect(safeImageUrl(undefined)).toBeUndefined();
  });
});
