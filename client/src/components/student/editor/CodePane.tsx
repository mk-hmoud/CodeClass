import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { useTheme } from "@/contexts/ThemeContext";
import * as monaco from "@/lib/monaco";
import { DARK_THEME } from "@/lib/editorTheme";

export interface CodePaneHandle {
  getCode: () => string;
  setCode: (code: string) => void;
}

interface Props {
  /** Used once, on mount. */
  initialCode: string;
  language: string;
  onChange: () => void;
  /** Ctrl+Enter */
  onRun: () => void;
  /** Ctrl+Shift+Enter */
  onSubmit: () => void;
}

/** The text editor for a problem that is answered with one piece of code. */
const CodePane = forwardRef<CodePaneHandle, Props>((props, ref) => {
  const { theme } = useTheme();
  const hostRef = useRef<HTMLDivElement>(null);
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null);
  // Monaco takes its listeners once, on mount; through this ref they always
  // call the current ones (with, say, the language chosen since).
  const propsRef = useRef(props);
  propsRef.current = props;

  useImperativeHandle(ref, () => ({
    getCode: () => editorRef.current?.getValue() ?? "",
    setCode: (code) => editorRef.current?.setValue(code),
  }), []);

  useEffect(() => {
    if (!hostRef.current) return;
    const editor = monaco.editor.create(hostRef.current, {
      value: propsRef.current.initialCode,
      language: propsRef.current.language,
      theme: theme === "dark" ? DARK_THEME : "vs",
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      fontFamily: "'JetBrains Mono', 'Fira Code', Menlo, Monaco, 'Courier New', monospace",
      fontSize: 14,
      lineHeight: 22,
      automaticLayout: true,
      tabSize: 2,
      cursorBlinking: "smooth",
      cursorSmoothCaretAnimation: "on",
      smoothScrolling: true,
      renderLineHighlight: "gutter",
      bracketPairColorization: { enabled: true },
      scrollbar: { useShadows: false, verticalScrollbarSize: 6, horizontalScrollbarSize: 6 },
      padding: { top: 16, bottom: 16 },
    });
    editorRef.current = editor;
    editor.onDidChangeModelContent(() => propsRef.current.onChange());
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, () => { propsRef.current.onRun(); });
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => { propsRef.current.onSubmit(); }
    );
    return () => { editor.dispose(); editorRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    monaco.editor.setTheme(theme === "dark" ? DARK_THEME : "vs");
  }, [theme]);

  useEffect(() => {
    const model = editorRef.current?.getModel();
    if (model) monaco.editor.setModelLanguage(model, props.language);
  }, [props.language]);

  return <div ref={hostRef} className="flex-1" />;
});
CodePane.displayName = "CodePane";

export default CodePane;
