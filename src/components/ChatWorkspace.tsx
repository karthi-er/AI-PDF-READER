import { useRef, useState, useEffect, type FormEvent } from 'react';
import { AlertTriangle, ArrowUp, RotateCcw, ShieldCheck } from 'lucide-react';
import type { ChatMessage, Citation } from '../rag/types';

interface ChatWorkspaceProps {
  messages: ChatMessage[];
  scopedCount: number;
  totalDocCount: number;
  isQuerying: boolean;
  queryError: string | null;
  activeMessageId: string | null;
  activeCitationIndex: number | null;
  onSubmitQuestion: (question: string) => void;
  onClearChat: () => void;
  onSelectCitation: (messageId: string, citation: Citation) => void;
  onSelectMessage: (messageId: string) => void;
}

const STARTER_PROMPTS = [
  {
    label: 'Chunking & overlap spec',
    question:
      'What chunk size and sliding overlap does the Enterprise RAG Architecture Guide recommend, and why?',
  },
  {
    label: 'Hybrid retrieval weights',
    question:
      'How does hybrid retrieval combine dense vector search and BM25 lexical scoring?',
  },
  {
    label: 'Cross-document synthesis',
    question:
      'Compare the anti-hallucination similarity threshold with the Healthcare AI Governance evaluation targets.',
  },
  {
    label: 'Audit logging & purge SLA',
    question:
      'What are the HIPAA audit log retention and 24-hour data purge requirements?',
  },
];

function renderAnswerWithInlineCitations(
  content: string,
  citations: Citation[],
  messageId: string,
  activeMessageId: string | null,
  activeCitationIndex: number | null,
  onSelectCitation: (messageId: string, citation: Citation) => void
) {
  const parts = content.split(/(\[\d+\])/g);
  return parts.map((part, idx) => {
    const match = part.match(/^\[(\d+)\]$/);
    if (!match) {
      return <span key={idx}>{part}</span>;
    }
    const citationNum = Number(match[1]);
    const citation = citations.find((c) => c.index === citationNum);
    if (!citation) {
      return <span key={idx}>{part}</span>;
    }
    const isSelected =
      activeMessageId === messageId && activeCitationIndex === citationNum;

    return (
      <button
        key={idx}
        type="button"
        onClick={() => onSelectCitation(messageId, citation)}
        title={`${citation.documentName} · Page ${citation.pageNumber}`}
        aria-label={`Inspect citation ${citationNum} from ${citation.documentName} page ${citation.pageNumber}`}
        className={`inline-flex items-center justify-center mx-0.5 px-1.5 py-0.5 text-[11px] font-mono font-semibold rounded transition-colors cursor-pointer align-baseline ${
          isSelected
            ? 'bg-blue-700 text-white'
            : 'bg-blue-50 text-blue-800 hover:bg-blue-100 border border-blue-200'
        }`}
      >
        [{citationNum}]
      </button>
    );
  });
}

export function ChatWorkspace({
  messages,
  scopedCount,
  totalDocCount,
  isQuerying,
  queryError,
  activeMessageId,
  activeCitationIndex,
  onSubmitQuestion,
  onClearChat,
  onSelectCitation,
  onSelectMessage,
}: ChatWorkspaceProps) {
  const [input, setInput] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, isQuerying]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isQuerying) return;
    setInput('');
    onSubmitQuestion(trimmed);
  };

  return (
    <main className="flex-1 flex flex-col min-w-0 bg-slate-50 lg:h-full overflow-hidden">
      {/* Sub-header Bar */}
      <div className="px-4 md:px-5 py-2.5 border-b border-slate-200 bg-white/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2 text-xs text-slate-600 tabular-nums min-w-0">
          <span className="font-medium text-slate-900 whitespace-nowrap shrink-0">
            Grounded Q&A
          </span>
          <span aria-hidden="true" className="shrink-0">·</span>
          <span className="truncate">
            Searching {scopedCount} of {totalDocCount}{' '}
            {totalDocCount === 1 ? 'PDF' : 'PDFs'}
          </span>
        </div>

        {messages.length > 0 && (
          <button
            type="button"
            onClick={onClearChat}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer py-1 px-2 rounded hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear history</span>
          </button>
        )}
      </div>

      {/* Scrollable Chat Thread */}
      <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
        <div className="max-w-3xl mx-auto space-y-6">
          {messages.length === 0 ? (
            <div className="py-8">
              <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight text-balance">
                Ask verified questions across your PDF documents
              </h1>
              <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-2xl">
                Every query runs hybrid semantic and BM25 vector search over indexed
                page chunks. Responses include clickable page citations and automatically
                refuse out-of-scope questions when document evidence is insufficient.
              </p>

              <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STARTER_PROMPTS.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={isQuerying || scopedCount === 0}
                    onClick={() => onSubmitQuestion(item.question)}
                    className="text-left p-4 rounded-lg bg-white border border-slate-200 hover:border-blue-400 hover:bg-blue-50/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <p className="text-xs font-semibold text-blue-700">
                      {item.label}
                    </p>
                    <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                      {item.question}
                    </p>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              if (msg.role === 'user') {
                return (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[85%] rounded-xl bg-slate-900 text-white px-4 py-3 text-sm leading-relaxed">
                      <p>{msg.content}</p>
                    </div>
                  </div>
                );
              }

              const citations = msg.citations ?? [];
              const isSelectedMessage = activeMessageId === msg.id;

              return (
                <article
                  key={msg.id}
                  onClick={() => onSelectMessage(msg.id)}
                  className={`rounded-xl bg-white border p-5 transition-colors ${
                    isSelectedMessage ? 'border-blue-300' : 'border-slate-200'
                  }`}
                >
                  {msg.refused && (
                    <div className="mb-3 flex items-start gap-2 rounded-lg bg-slate-100 border border-slate-200 px-3 py-2 text-xs text-slate-800">
                      <AlertTriangle
                        className="w-4 h-4 text-amber-600 shrink-0 mt-0.5"
                        aria-hidden="true"
                      />
                      <div>
                        <span className="font-semibold">
                          Out-of-Scope Query Refused (No Hallucination):
                        </span>{' '}
                        <span>{msg.refusalReason || 'Insufficient document evidence.'}</span>
                      </div>
                    </div>
                  )}

                  {!msg.refused && citations.length > 0 && (
                    <div className="mb-2.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Grounded in {citations.length} retrieved PDF passages</span>
                    </div>
                  )}

                  <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                    {renderAnswerWithInlineCitations(
                      msg.content,
                      citations,
                      msg.id,
                      activeMessageId,
                      activeCitationIndex,
                      onSelectCitation
                    )}
                  </div>

                  {/* Source Citations Row */}
                  {citations.length > 0 && (
                    <div className="mt-4 pt-3 border-t border-slate-100">
                      <p className="text-[11px] font-semibold text-slate-500 mb-2">
                        Source Citations
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {citations.map((cit) => {
                          const isCitActive =
                            isSelectedMessage && activeCitationIndex === cit.index;
                          return (
                            <button
                              key={cit.chunkId}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectCitation(msg.id, cit);
                              }}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs border transition-colors cursor-pointer ${
                                isCitActive
                                  ? 'bg-blue-700 text-white border-blue-700'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-blue-400'
                              }`}
                            >
                              <span className="font-mono font-semibold">
                                [{cit.index}]
                              </span>
                              <span className="truncate max-w-[180px]">
                                {cit.documentName}
                              </span>
                              <span className="tabular-nums opacity-80">
                                p.{cit.pageNumber}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Tabular Evaluation Summary */}
                  {msg.evaluation && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500 tabular-nums font-mono">
                      <span>
                        Groundedness {Math.round(msg.evaluation.groundednessScore * 100)}%
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Top Match {(msg.evaluation.topSimilarity * 100).toFixed(1)}%
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.evaluation.totalLatencyMs} ms</span>
                      <span aria-hidden="true">·</span>
                      <span>{msg.evaluation.modelUsed}</span>
                    </div>
                  )}

                  {/* Follow-up Suggestions */}
                  {msg.followUpSuggestions && msg.followUpSuggestions.length > 0 && (
                    <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-1">
                      <p className="text-[11px] font-medium text-slate-500">
                        Suggested follow-ups
                      </p>
                      <div className="flex flex-col items-start gap-1">
                        {msg.followUpSuggestions.map((suggestion) => (
                          <button
                            key={suggestion}
                            type="button"
                            disabled={isQuerying}
                            onClick={(e) => {
                              e.stopPropagation();
                              onSubmitQuestion(suggestion);
                            }}
                            className="text-left text-xs text-blue-700 hover:text-blue-900 hover:underline cursor-pointer disabled:opacity-50"
                          >
                            {suggestion}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })
          )}

          {isQuerying && (
            <div
              aria-live="polite"
              className="rounded-xl bg-white border border-slate-200 p-5 space-y-2.5"
            >
              <div className="h-3 w-40 bg-slate-200 rounded animate-pulse" />
              <div className="h-3 w-full bg-slate-100 rounded animate-pulse" />
              <div className="h-3 w-5/6 bg-slate-100 rounded animate-pulse" />
            </div>
          )}

          {queryError && (
            <div
              role="alert"
              className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-xs text-red-800"
            >
              <span className="font-semibold">Query Error: </span>
              <span>{queryError}</span>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      {/* Question Composer */}
      <div className="border-t border-slate-200 bg-white px-4 md:px-8 py-3.5 shrink-0">
        <form onSubmit={handleSubmit} className="max-w-3xl mx-auto flex items-end gap-3">
          <div className="flex-1">
            <label htmlFor="rag-question-input" className="sr-only">
              Ask a question about the uploaded PDFs
            </label>
            <textarea
              id="rag-question-input"
              rows={2}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit(e);
                }
              }}
              placeholder={
                scopedCount === 0
                  ? 'Select at least one indexed PDF in the sidebar to ask questions...'
                  : 'Ask a question grounded in your selected PDFs...'
              }
              disabled={isQuerying || scopedCount === 0}
              className="w-full resize-none rounded-lg border border-slate-300 bg-slate-50/70 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:bg-white focus:outline-2 focus:outline-blue-700 disabled:opacity-60"
            />
          </div>
          <button
            type="submit"
            disabled={isQuerying || scopedCount === 0 || input.trim().length < 2}
            aria-label="Ask Question"
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer h-[44px]"
          >
            <span>Ask</span>
            <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </main>
  );
}
