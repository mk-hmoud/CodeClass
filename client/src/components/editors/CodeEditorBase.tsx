import React, { useEffect, useRef, useState } from "react";
import * as monaco from "@/lib/monaco";
import { DARK_THEME } from "@/lib/editorTheme";

interface CodeEditorBaseProps {
  defaultLanguage: string;
  defaultValue: string;
  onChange?: (code: string) => void;
  supportedLanguages?: string[];
}

const CodeEditorBase: React.FC<CodeEditorBaseProps> = ({
  defaultLanguage,
  defaultValue,
  onChange,
  supportedLanguages = ["JavaScript", "Python", "CPP"],
}) => {
  const editorRef = useRef<HTMLDivElement>(null);
  const monacoInstance = useRef<monaco.editor.IStandaloneCodeEditor | null>(
    null
  );
  const [language, setLanguage] = useState(defaultLanguage);
  // Monaco is created once, so its change listener must not capture the
  // first render's onChange: callers close over state (other languages' code,
  // edit mode) that would otherwise be stale and silently overwrite edits.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (editorRef.current && !monacoInstance.current) {
      monacoInstance.current = monaco.editor.create(editorRef.current, {
        value: defaultValue,
        language: language,
        theme: DARK_THEME,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        fontFamily: "Menlo, Monaco, 'Courier New', monospace",
        fontSize: 14,
        lineHeight: 21,
        automaticLayout: true,
        tabSize: 2,
        scrollbar: {
          useShadows: false,
          vertical: "visible",
          horizontal: "visible",
          verticalScrollbarSize: 10,
          horizontalScrollbarSize: 10,
        },
        padding: {
          top: 16,
          bottom: 16,
        },
      });

      monacoInstance.current.onDidChangeModelContent(() => {
        if (monacoInstance.current) {
          const value = monacoInstance.current.getValue();

          onChangeRef.current?.(value);
        }
      });

      return () => {
        if (monacoInstance.current) {
          monacoInstance.current.dispose();
          monacoInstance.current = null;
        }
      };
    }
    // Created once; value and language are synced by the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (monacoInstance.current) {
      const model = monacoInstance.current.getModel();
      if (model) {
        monaco.editor.setModelLanguage(model, language);
      }
    }
  }, [language]);

  useEffect(() => {
    if (
      monacoInstance.current &&
      defaultValue !== monacoInstance.current.getValue()
    ) {
      monacoInstance.current.setValue(defaultValue);
    }
  }, [defaultValue]);

  useEffect(() => {
    setLanguage(defaultLanguage);
  }, [defaultLanguage]);

  return (
    <div className="h-full flex flex-col">
      <div ref={editorRef} className="flex-grow" />
    </div>
  );
};

export default CodeEditorBase;
