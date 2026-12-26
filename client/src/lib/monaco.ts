// The code editor with only the languages this app uses; importing the whole
// "monaco-editor" package adds about 80 more. Import the editor from here.
import "monaco-editor/esm/vs/editor/edcore.main";
import "monaco-editor/esm/vs/basic-languages/cpp/cpp.contribution"; // C too
import "monaco-editor/esm/vs/basic-languages/javascript/javascript.contribution";
import "monaco-editor/esm/vs/basic-languages/python/python.contribution";
import "monaco-editor/esm/vs/basic-languages/shell/shell.contribution";
import "monaco-editor/esm/vs/basic-languages/sql/sql.contribution";
import "monaco-editor/esm/vs/basic-languages/typescript/typescript.contribution";
import "monaco-editor/esm/vs/language/typescript/monaco.contribution";
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker";
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker";

import { editor } from "monaco-editor/esm/vs/editor/editor.api";
import { DARK_THEME } from "./editorTheme";

editor.defineTheme(DARK_THEME, {
  base: "vs-dark",
  inherit: true,
  rules: [],
  colors: { "editor.background": "#0b111e", "editorGutter.background": "#0b111e" },
});

self.MonacoEnvironment = {
  getWorker: (_, label) =>
    label === "typescript" || label === "javascript" ? new tsWorker() : new editorWorker(),
};

export * from "monaco-editor/esm/vs/editor/editor.api";
