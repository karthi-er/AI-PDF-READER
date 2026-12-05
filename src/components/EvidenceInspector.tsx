import type { ChatMessage, DocumentRecord } from '../rag/types';

export interface InspectedChunk {
  id: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  charCount: number;
  tokenEstimate: number;
  hasEmbedding: boolean;
  embeddingDimensions: number;
}

interface EvidenceInspectorProps {
  mode: 'citations' | 'chunks';
  onChangeMode: (mode: 'citations' | 'chunks') => void;
  activeMessage: ChatMessage | null;
  activeCitationIndex: number | null;
  onSelectCitationIndex: (idx: number) => void;
  inspectedDoc: DocumentRecord | null;
  inspectedChunks: InspectedChunk[];
  isLoadingChunks: boolean;
}

export function EvidenceInspector({
  mode,
  onChangeMode,
  activeMessage,
  activeCitationIndex,
  onSelectCitationIndex,
  inspectedDoc,
  inspectedChunks,
  isLoadingChunks,
}: EvidenceInspectorProps) {
  const citations = activeMessage?.citations ?? [];
  const evaluation = activeMessage?.evaluation;

  return (
    <aside
      aria-label="Evidence and chunk inspector"
      className="w-full lg:w-[340px] xl:w-[370px] border-t lg:border-t-0 lg:border-l border-slate-200 bg-white flex flex-col shrink-0 lg:h-full overflow-hidden"
    >
      {/* Inspector Header + Segmented Toggle */}
      <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-3">
        <h2 className="font-display text-sm font-semibold text-slate-900">
          Evidence Inspector
        </h2>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => onChangeMode('citations')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'citations'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Citations
          </button>
          <button
            type="button"
            onClick={() => onChangeMode('chunks')}
            className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'chunks'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            PDF Chunks
          </button>
        </div>
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {mode === 'citations' ? (
          <>
            {!activeMessage ? (
              <div className="py-10 text-center">
                <p className="text-xs font-medium text-slate-700">
                  No response selected
                </p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  Ask a question or click any citation badge in the chat to inspect
                  source passages, page numbers, and similarity metrics.
                </p>
              </div>
            ) : (
              <>
                {/* Evaluation Breakdown Table */}
                {evaluation && (
                  <section aria-label="Retrieval and generation metrics">
                    <h3 className="text-xs font-semibold text-slate-900 mb-2">
                      RAG Telemetry
                    </h3>
                    <dl className="grid grid-cols-2 gap-px bg-slate-200 border border-slate-200 rounded-lg overflow-hidden text-xs">
                      <div className="bg-white p-2.5">
                        <dt className="text-[11px] text-slate-500">Top Similarity</dt>
                        <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {(evaluation.topSimilarity * 100).toFixed(1)}%
                        </dd>
                      </div>
                      <div className="bg-white p-2.5">
                        <dt className="text-[11px] text-slate-500">Groundedness</dt>
                        <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {Math.round(evaluation.groundednessScore * 100)}%
                        </dd>
                      </div>
                      <div className="bg-white p-2.5">
                        <dt className="text-[11px] text-slate-500">Retrieval Time</dt>
                        <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {evaluation.retrievalLatencyMs} ms
                        </dd>
                      </div>
                      <div className="bg-white p-2.5">
                        <dt className="text-[11px] text-slate-500">Generation Time</dt>
                        <dd className="font-mono tabular-nums font-semibold text-slate-900 mt-0.5">
                          {evaluation.generationLatencyMs} ms
                        </dd>
                      </div>
                    </dl>
                  </section>
                )}

                {/* Citations List */}
                <section aria-label="Retrieved source passages">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-slate-900">
                      Grounded Passages
                    </h3>
                    <span className="text-[11px] text-slate-500 tabular-nums">
                      {citations.length} cited
                    </span>
                  </div>

                  {citations.length === 0 ? (
                    <div className="p-3.5 rounded-lg border border-slate-200 bg-slate-50 text-xs text-slate-600 leading-relaxed">
                      No grounded passages were cited for this response because the
                      question fell outside the indexed document evidence.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {citations.map((cit) => {
                        const isHighlighted = activeCitationIndex === cit.index;
                        return (
                          <div
                            key={cit.chunkId}
                            onClick={() => onSelectCitationIndex(cit.index)}
                            className={`rounded-lg border p-3.5 transition-colors cursor-pointer ${
                              isHighlighted
                                ? 'border-blue-600 bg-blue-50/30'
                                : 'border-slate-200 bg-white hover:border-slate-300'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono text-xs font-semibold text-blue-700">
                                Citation [{cit.index}]
                              </span>
                              <span className="text-[11px] font-mono tabular-nums text-slate-600">
                                Page {cit.pageNumber}
                              </span>
                            </div>

                            <p className="text-xs font-medium text-slate-900 truncate mt-1">
                              {cit.documentName}
                            </p>

                            <p className="text-xs text-slate-700 leading-relaxed mt-2">
                              {cit.fullText}
                            </p>

                            <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center gap-3 text-[11px] font-mono tabular-nums text-slate-500">
                              <span>
                                Hybrid {(cit.similarityScore * 100).toFixed(1)}%
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>Vec {(cit.vectorScore * 100).toFixed(0)}%</span>
                              <span aria-hidden="true">·</span>
                              <span>BM25 {(cit.lexicalScore * 100).toFixed(0)}%</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </>
            )}
          </>
        ) : (
          /* PDF Chunks Inspector Mode */
          <section aria-label="Document chunk breakdown">
            {!inspectedDoc ? (
              <div className="py-10 text-center">
                <p className="text-xs font-medium text-slate-700">
                  No PDF selected for inspection
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Click &ldquo;Inspect chunks&rdquo; on any PDF in the left library to
                  view its extracted pages and overlapping text chunks.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="pb-2.5 border-b border-slate-100">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {inspectedDoc.filename}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {inspectedDoc.pageCount} pages · {inspectedDoc.chunkCount} chunks ·{' '}
                    Embedding: {inspectedDoc.embeddingModel}
                  </p>
                </div>

                {isLoadingChunks ? (
                  <div className="space-y-2.5">
                    <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
                    <div className="h-20 bg-slate-100 rounded-lg animate-pulse" />
                  </div>
                ) : (
                  inspectedChunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      className="rounded-lg border border-slate-200 p-3 bg-white space-y-1.5"
                    >
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                        <span className="font-semibold text-slate-800">
                          Chunk #{chunk.chunkIndex + 1} · Page {chunk.pageNumber}
                        </span>
                        <span>
                          ~{chunk.tokenEstimate} tok ·{' '}
                          {chunk.hasEmbedding
                            ? `${chunk.embeddingDimensions}d vec`
                            : 'pending vec'}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {chunk.text}
                      </p>
                    </div>
                  ))
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </aside>
  );
}
