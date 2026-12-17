import { describe, it, expect, vi } from "vitest";
import { render } from "@testing-library/react";

// Monaco does not run in jsdom: stand in a minimal editor that lets the test
// fire a content change the way a keystroke would.
const fake = vi.hoisted(() => {
  const state = { value: "", listener: null as null | (() => void) };
  const editorInstance = {
    getValue: () => state.value,
    setValue: (v: string) => { state.value = v; },
    getModel: () => ({}),
    onDidChangeModelContent: (fn: () => void) => { state.listener = fn; },
    dispose: () => {},
  };
  return { state, editorInstance, type: (v: string) => { state.value = v; state.listener?.(); } };
});
vi.mock("monaco-editor", () => ({
  editor: { create: () => fake.editorInstance, setModelLanguage: () => {} },
}));
vi.mock("../../lib/monacoConfig", () => ({}));

import CodeEditorBase from "./CodeEditorBase";

describe("CodeEditorBase", () => {
  it("sends edits to the latest onChange, not the one from the first render", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<CodeEditorBase defaultLanguage="python" defaultValue="" onChange={first} />);
    rerender(<CodeEditorBase defaultLanguage="python" defaultValue="" onChange={second} />);

    fake.type("print(1)");

    expect(second).toHaveBeenCalledWith("print(1)");
    expect(first).not.toHaveBeenCalled();
  });
});
