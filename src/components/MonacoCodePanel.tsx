import Editor, { loader } from '@monaco-editor/react';
import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import cssWorker from 'monaco-editor/language/css/css.worker.js?worker';
import htmlWorker from 'monaco-editor/language/html/html.worker.js?worker';
import jsonWorker from 'monaco-editor/language/json/json.worker.js?worker';
import tsWorker from 'monaco-editor/language/typescript/ts.worker.js?worker';

// Configure local bundled Monaco workers so zero external CDN fetches occur
const selfEnv = self as unknown as {
  MonacoEnvironment?: {
    getWorker: (workerId: string, label: string) => Worker;
  };
};

if (!selfEnv.MonacoEnvironment) {
  selfEnv.MonacoEnvironment = {
    getWorker(_workerId: string, label: string) {
      if (label === 'json') return new jsonWorker();
      if (label === 'css' || label === 'scss' || label === 'less') return new cssWorker();
      if (label === 'html' || label === 'handlebars' || label === 'razor') return new htmlWorker();
      if (label === 'typescript' || label === 'javascript') return new tsWorker();
      return new editorWorker();
    },
  };
}

loader.config({ monaco });

interface MonacoCodePanelProps {
  path: string;
  language: string;
  value: string;
  onChange: (nextValue: string) => void;
  height?: string;
}

export function MonacoCodePanel({
  path,
  language,
  value,
  onChange,
  height = '100%',
}: MonacoCodePanelProps) {
  return (
    <div className="h-full w-full overflow-hidden bg-[#080E1E]" data-testid="monaco-editor-container">
      <Editor
        height={height}
        path={path}
        language={language}
        value={value}
        theme="vs-dark"
        onChange={(val) => onChange(val ?? '')}
        options={{
          minimap: { enabled: false },
          fontSize: 13,
          fontFamily: 'JetBrains Mono, ui-monospace, monospace',
          lineHeight: 20,
          scrollBeyondLastLine: false,
          automaticLayout: true,
          tabSize: 2,
          padding: { top: 12, bottom: 12 },
          renderLineHighlight: 'line',
        }}
      />
    </div>
  );
}
