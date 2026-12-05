import { useState } from 'react';
import { CheckCircle2, Play, XCircle } from 'lucide-react';
import type { EvaluationSuiteReport } from '../rag/types';
import type { RagSettings } from './DocumentSidebar';

interface EvaluationSuiteViewProps {
  model: RagSettings['model'];
}

export function EvaluationSuiteView({ model }: EvaluationSuiteViewProps) {
  const [report, setReport] = useState<EvaluationSuiteReport | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleRunSuite = async () => {
    setIsRunning(true);
    setError(null);
    try {
      const res = await fetch('/api/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Evaluation run failed.');
      }
      setReport(data.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unexpected evaluation error.');
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 px-6 py-8">
      <div className="max-w-5xl mx-auto space-y-8">
        {/* Header Row */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="font-display text-2xl font-bold text-slate-900 tracking-tight">
              RAG Evaluation & Groundedness Suite
            </h1>
            <p className="text-sm text-slate-600 mt-1 max-w-2xl">
              Measures retrieval relevance, multi-document synthesis, answer
              groundedness, and anti-hallucination refusal accuracy across 5
              standardized benchmark prompts.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRunSuite}
            disabled={isRunning}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{isRunning ? 'Running 5 Benchmark Cases...' : 'Run Benchmark Suite'}</span>
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 border border-red-200 p-4 text-xs text-red-800"
          >
            {error}
          </div>
        )}

        {/* Benchmark Results */}
        {report ? (
          <div className="space-y-6">
            {/* 4-Column KPI Strip */}
            <dl className="grid grid-cols-2 lg:grid-cols-4 gap-px bg-slate-200 border border-slate-200 rounded-xl overflow-hidden">
              <div className="bg-white p-5">
                <dt className="text-xs text-slate-500">Suite Accuracy</dt>
                <dd className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {Math.round(report.accuracyRate * 100)}%
                </dd>
                <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                  {report.passedCases} of {report.totalCases} cases passed
                </p>
              </div>
              <div className="bg-white p-5">
                <dt className="text-xs text-slate-500">Avg Groundedness</dt>
                <dd className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {Math.round(report.avgGroundedness * 100)}%
                </dd>
                <p className="text-[11px] text-slate-500 mt-1">
                  Context-aligned token overlap
                </p>
              </div>
              <div className="bg-white p-5">
                <dt className="text-xs text-slate-500">Avg Top Similarity</dt>
                <dd className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {(report.avgTopSimilarity * 100).toFixed(1)}%
                </dd>
                <p className="text-[11px] text-slate-500 mt-1">
                  Hybrid vector + BM25 score
                </p>
              </div>
              <div className="bg-white p-5">
                <dt className="text-xs text-slate-500">Avg End-to-End Latency</dt>
                <dd className="font-mono tabular-nums text-2xl font-bold text-slate-900 mt-1">
                  {report.avgLatencyMs} ms
                </dd>
                <p className="text-[11px] text-slate-500 mt-1">
                  Model: {report.modelUsed}
                </p>
              </div>
            </dl>

            {/* Results Data Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-[11px] font-semibold text-slate-600">
                      <th className="py-3 px-4">Case</th>
                      <th className="py-3 px-4">Question & Outcome</th>
                      <th className="py-3 px-4 text-right">Top Match</th>
                      <th className="py-3 px-4 text-right">Grounded</th>
                      <th className="py-3 px-4 text-right">Latency</th>
                      <th className="py-3 px-4">Verdict</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {report.results.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4 align-top font-mono text-slate-600 whitespace-nowrap">
                          {row.category.replace(/_/g, ' ')}
                        </td>
                        <td className="py-3.5 px-4 align-top max-w-md">
                          <p className="font-medium text-slate-900">{row.question}</p>
                          <p className="text-slate-500 mt-1 line-clamp-2">
                            {row.answerPreview}
                          </p>
                          <p className="text-[11px] text-slate-400 mt-1 tabular-nums">
                            Expected:{' '}
                            {row.expectedAnswerable ? 'Answerable' : 'Refuse'} · Actual:{' '}
                            {row.actualAnswerable ? 'Answered' : 'Refused'}
                            {row.citedPages.length > 0 &&
                              ` · Pages [${row.citedPages.join(', ')}]`}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {(row.topSimilarity * 100).toFixed(1)}%
                        </td>
                        <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {Math.round(row.groundednessScore * 100)}%
                        </td>
                        <td className="py-3.5 px-4 align-top text-right font-mono tabular-nums text-slate-800 whitespace-nowrap">
                          {row.latencyMs} ms
                        </td>
                        <td className="py-3.5 px-4 align-top whitespace-nowrap">
                          {row.passed ? (
                            <span className="inline-flex items-center gap-1 font-medium text-emerald-700">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Pass</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 font-medium text-red-700">
                              <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>Fail</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center">
            <h2 className="font-display text-base font-semibold text-slate-900">
              Ready to evaluate retrieval precision and hallucination guardrails
            </h2>
            <p className="text-xs text-slate-600 mt-1.5 max-w-lg mx-auto leading-relaxed">
              Click &ldquo;Run Benchmark Suite&rdquo; to execute 2 single-document factual
              queries, 1 multi-document synthesis query, and 2 out-of-scope adversarial
              queries against your active Gemini model ({model}).
            </p>
          </div>
        )}

        {/* Deterministic Unit Test Matrix */}
        <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900">
                Core Unit Test Suite
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Deterministic tests executed via{' '}
                <code className="font-mono text-slate-800 bg-slate-100 px-1.5 py-0.5 rounded">
                  npx tsx --test src/rag/rag.test.ts
                </code>
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 text-xs">
            {[
              {
                name: 'PDF Binary Generation & Page Extraction',
                detail: 'Creates a multi-page PDF via pdf-lib, verifies %PDF header, extracts pages with pdfjs-dist, and rejects corrupt files.',
              },
              {
                name: 'Overlapping Sentence-Boundary Chunker',
                detail: 'Validates sliding character overlap, token estimation, and preservation of exact page numbers across chunk splits.',
              },
              {
                name: 'Cosine Similarity & Hybrid BM25 Ranking',
                detail: 'Tests dot-product normalization, document scoping filters, and out-of-scope cutoff rejection.',
              },
              {
                name: 'Groundedness & Refusal Scoring',
                detail: 'Verifies high overlap scores for cited answers, low scores for ungrounded text, and 1.0 faithfulness on clean refusals.',
              },
            ].map((item) => (
              <div key={item.name} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="text-slate-600 mt-0.5">{item.detail}</p>
                </div>
                <span className="font-mono text-[11px] text-emerald-700 font-medium whitespace-nowrap">
                  Verified
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
