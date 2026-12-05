import { useRef, useState, type DragEvent } from 'react';
import { Download, Eye, FileText, Trash2, UploadCloud } from 'lucide-react';
import type { DocumentRecord } from '../rag/types';

export interface RagSettings {
  model: 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite';
  topK: number;
  minSimilarity: number;
}

interface DocumentSidebarProps {
  documents: DocumentRecord[];
  selectedDocIds: string[];
  inspectedDocId: string | null;
  onToggleDocScope: (docId: string) => void;
  onSelectAllDocs: () => void;
  onClearDocScope: () => void;
  onInspectDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => void;
  onUploadFile: (file: File) => void;
  isUploading: boolean;
  uploadError: string | null;
  settings: RagSettings;
  onChangeSettings: (next: RagSettings) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}

export function DocumentSidebar({
  documents,
  selectedDocIds,
  inspectedDocId,
  onToggleDocScope,
  onSelectAllDocs,
  onClearDocScope,
  onInspectDoc,
  onDeleteDoc,
  onUploadFile,
  isUploading,
  uploadError,
  settings,
  onChangeSettings,
}: DocumentSidebarProps) {
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      onUploadFile(file);
    }
  };

  const allSelected =
    documents.length > 0 && selectedDocIds.length === documents.length;

  return (
    <aside
      aria-label="Document library and retrieval settings"
      className="w-full lg:w-[290px] xl:w-[308px] border-b lg:border-b-0 lg:border-r border-slate-200 bg-white flex flex-col shrink-0 lg:h-full overflow-hidden"
    >
      {/* Library Header */}
      <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-sm font-semibold text-slate-900">
            PDF Knowledge Base
          </h2>
          <p className="text-xs text-slate-500 tabular-nums mt-0.5">
            {documents.length} {documents.length === 1 ? 'document' : 'documents'} ·{' '}
            {selectedDocIds.length} scoped
          </p>
        </div>
        {documents.length > 0 && (
          <button
            type="button"
            onClick={allSelected ? onClearDocScope : onSelectAllDocs}
            className="text-xs font-medium text-blue-700 hover:text-blue-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-blue-700 rounded px-1.5 py-1"
          >
            {allSelected ? 'Clear scope' : 'Select all'}
          </button>
        )}
      </div>

      {/* Dropzone */}
      <div className="p-4 border-b border-slate-100">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`rounded-lg border border-dashed p-3.5 text-center transition-colors ${
            isDragging
              ? 'border-blue-600 bg-blue-50/70'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <UploadCloud
            className="w-5 h-5 text-slate-500 mx-auto mb-1.5"
            aria-hidden="true"
          />
          <p className="text-xs font-medium text-slate-700">
            Drop a PDF here to index
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Max 15 MB · Page-aware chunking
          </p>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,application/pdf"
            disabled={isUploading}
            aria-hidden="true"
            tabIndex={-1}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                onUploadFile(file);
                e.target.value = '';
              }
            }}
            className="sr-only"
          />
          <button
            type="button"
            disabled={isUploading}
            onClick={() => fileInputRef.current?.click()}
            className="mt-2.5 inline-flex items-center px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            {isUploading ? 'Processing PDF...' : 'Browse PDF'}
          </button>
        </div>

        {uploadError && (
          <div
            role="alert"
            className="mt-2.5 px-3 py-2 rounded-md bg-red-50 border border-red-200 text-xs text-red-700"
          >
            {uploadError}
          </div>
        )}
      </div>

      {/* Document List */}
      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {documents.length === 0 ? (
          <div className="p-6 text-center">
            <p className="text-xs font-medium text-slate-700">
              No PDFs indexed yet
            </p>
            <p className="text-xs text-slate-500 mt-1">
              Upload a PDF document above to extract pages and build vector embeddings.
            </p>
          </div>
        ) : (
          documents.map((doc) => {
            const isChecked = selectedDocIds.includes(doc.id);
            const isInspected = inspectedDocId === doc.id;
            return (
              <div
                key={doc.id}
                className={`px-4 py-3 transition-colors ${
                  isInspected ? 'bg-blue-50/40' : 'hover:bg-slate-50/70'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <input
                    id={`scope-${doc.id}`}
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => onToggleDocScope(doc.id)}
                    aria-label={`Include ${doc.filename} in search scope`}
                    className="mt-1 h-4 w-4 rounded border-slate-300 text-blue-700 focus:ring-blue-700 cursor-pointer shrink-0"
                  />
                  <div className="min-w-0 flex-1">
                    <label
                      htmlFor={`scope-${doc.id}`}
                      className="flex items-center gap-1.5 text-xs font-semibold text-slate-900 cursor-pointer"
                    >
                      <FileText
                        className="w-3.5 h-3.5 text-slate-400 shrink-0"
                        aria-hidden="true"
                      />
                      <span className="truncate" title={doc.filename}>
                        {doc.filename}
                      </span>
                    </label>
                    <p className="text-[11px] text-slate-500 tabular-nums mt-1">
                      {doc.pageCount} {doc.pageCount === 1 ? 'page' : 'pages'} ·{' '}
                      {doc.chunkCount} chunks · {formatBytes(doc.sizeBytes)}
                    </p>
                    <div className="mt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onInspectDoc(doc.id)}
                        aria-label={`Inspect chunks for ${doc.filename}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 cursor-pointer py-0.5"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        <span>Inspect chunks</span>
                      </button>
                      <span aria-hidden="true" className="text-slate-300 text-xs">
                        ·
                      </span>
                      <a
                        href={`/api/documents/${doc.id}/download`}
                        target="_blank"
                        rel="noreferrer"
                        aria-label={`Download ${doc.filename}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600 hover:text-blue-700 py-0.5"
                      >
                        <Download className="w-3 h-3" aria-hidden="true" />
                        <span>PDF</span>
                      </a>
                      <span aria-hidden="true" className="text-slate-300 text-xs">
                        ·
                      </span>
                      <button
                        type="button"
                        onClick={() => onDeleteDoc(doc.id)}
                        aria-label={`Delete ${doc.filename}`}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500 hover:text-red-700 cursor-pointer py-0.5"
                      >
                        <Trash2 className="w-3 h-3" aria-hidden="true" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Retrieval Configuration */}
      <div className="p-4 border-t border-slate-200 bg-slate-50/70 space-y-3">
        <h3 className="text-xs font-semibold text-slate-900">
          Pipeline Configuration
        </h3>

        <div>
          <label
            htmlFor="model-select"
            className="block text-[11px] font-medium text-slate-600 mb-1"
          >
            LLM Provider Model
          </label>
          <select
            id="model-select"
            value={settings.model}
            onChange={(e) =>
              onChangeSettings({
                ...settings,
                model: e.target.value as RagSettings['model'],
              })
            }
            className="w-full px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-2 focus:outline-blue-700"
          >
            <option value="gemini-3.1-flash-lite">Gemini 3.1 Flash Lite (Fast RAG)</option>
            <option value="gemini-4-hydrogen">Gemini 4 Hydrogen (Deep Reasoning)</option>
          </select>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
              <label htmlFor="topk-select" className="font-medium">
                Top-K Hits
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {settings.topK}
              </span>
            </div>
            <select
              id="topk-select"
              value={settings.topK}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  topK: Number(e.target.value),
                })
              }
              className="w-full px-2 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            >
              <option value={3}>3 chunks</option>
              <option value={5}>5 chunks</option>
              <option value={8}>8 chunks</option>
            </select>
          </div>

          <div>
            <div className="flex items-center justify-between text-[11px] text-slate-600 mb-1">
              <label htmlFor="threshold-range" className="font-medium">
                Min Cutoff
              </label>
              <span className="font-mono tabular-nums text-slate-900">
                {Math.round(settings.minSimilarity * 100)}%
              </span>
            </div>
            <input
              id="threshold-range"
              type="range"
              min={0.15}
              max={0.55}
              step={0.02}
              value={settings.minSimilarity}
              onChange={(e) =>
                onChangeSettings({
                  ...settings,
                  minSimilarity: Number(e.target.value),
                })
              }
              className="w-full accent-blue-700 cursor-pointer mt-1.5"
            />
          </div>
        </div>
      </div>
    </aside>
  );
}
