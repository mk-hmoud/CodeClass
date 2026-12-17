import { describe, it, expect } from "vitest";
import { render } from "@testing-library/react";
import Markdown from "./Markdown";

describe("Markdown", () => {
  it("renders formatting and math", () => {
    const { container } = render(<Markdown>{"**bold** and $x^2$"}</Markdown>);
    expect(container.querySelector("strong")?.textContent).toBe("bold");
    expect(container.querySelector(".katex")).not.toBeNull();
  });

  it("escapes raw HTML instead of rendering it", () => {
    const { container } = render(
      <Markdown>{'<img src=x onerror="alert(1)"><script>alert(2)</script>'}</Markdown>
    );
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector("img[onerror]")).toBeNull();
  });

  it("drops javascript: links", () => {
    const { container } = render(<Markdown>{"[click](javascript:alert(1))"}</Markdown>);
    const a = container.querySelector("a");
    expect(a?.getAttribute("href") ?? "").not.toMatch(/javascript:/i);
  });

  it("does not run KaTeX's trusted commands", () => {
    const { container } = render(<Markdown>{"$\\href{javascript:alert(1)}{x}$"}</Markdown>);
    expect(container.innerHTML).not.toMatch(/href="javascript:/i);
  });

  it("opens links in a new tab without an opener", () => {
    const { container } = render(<Markdown>{"[docs](https://example.com)"}</Markdown>);
    const a = container.querySelector("a")!;
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toContain("noopener");
  });
});
