import { useState } from 'react';

type DocSection =
  | 'stages'
  | 'architecture'
  | 'api'
  | 'python'
  | 'report'
  | 'career';

const SECTIONS: Array<{ id: DocSection; label: string }> = [
  { id: 'stages', label: '01. Step-by-Step Guide' },
  { id: 'architecture', label: '02. Architecture Diagram' },
  { id: 'api', label: '03. API Reference' },
  { id: 'python', label: '04. Python FastAPI Stack' },
  { id: 'report', label: '05. Project Report' },
  { id: 'career', label: '06. Resume & Interview Q&A' },
];

export function EngineeringBlueprintView() {
  const [activeSection, setActiveSection] = useState<DocSection>('stages');

  return (
    <main className="flex-1 overflow-y-auto bg-slate-50 px-6 py-8">
      <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-8 items-start">
        {/* Left Section Index */}
        <nav
          aria-label="Documentation sections"
          className="bg-white border border-slate-200 rounded-xl p-2 space-y-1 lg:sticky lg:top-6"
        >
          {SECTIONS.map((sec) => {
            const active = activeSection === sec.id;
            return (
              <button
                key={sec.id}
                type="button"
                onClick={() => setActiveSection(sec.id)}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-blue-50 text-blue-800 font-semibold'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                {sec.label}
              </button>
            );
          })}
        </nav>

        {/* Right Documentation Content */}
        <article className="bg-white border border-slate-200 rounded-xl p-6 md:p-8 space-y-6">
          {activeSection === 'stages' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Step-by-Step RAG Engineering Guide
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Every stage of building an industry-grade PDF Question Answering
                  system—concept, implementation, terminal commands, testing, and
                  common pitfalls.
                </p>
              </div>

              {[
                {
                  stage: 'Stage 1 · Environment & Project Setup',
                  concept:
                    'Separate frontend UI, backend API orchestration, and pure RAG math modules so logic is unit-testable without starting an HTTP server.',
                  commands:
                    'npm install\nnpx tsx --test src/rag/rag.test.ts\nnpm run dev',
                  test: 'Visit http://localhost:3000 and verify /api/health returns 200 OK with indexed sample document counts.',
                  pitfalls:
                    'Common Error: Missing GEMINI_API_KEY in environment. Solution: Configure GEMINI_API_KEY in Settings > Secrets or .env (never commit secrets to Git).',
                },
                {
                  stage: 'Stage 2 · PDF Validation & Page-Level Extraction',
                  concept:
                    'Always validate binary %PDF- magic headers (not just filename extensions) and extract text page-by-page rather than flattening the entire file into one string.',
                  commands:
                    'curl -F "file=@sample.pdf" http://localhost:3000/api/documents/upload',
                  test: 'Verify the returned JSON includes exact pageCount, chunkCount, and zero EMPTY_TEXT errors.',
                  pitfalls:
                    'Common Error: Scanned image-only PDFs return 0 characters. Solution: Detect low character counts (<15 chars) and return HTTP 422 explaining OCR is needed.',
                },
                {
                  stage: 'Stage 3 · Sentence-Boundary Overlapping Chunking',
                  concept:
                    'Fixed character slicing splits sentences in half and breaks semantic meaning. Splitting along sentence boundaries with 650-char chunks and 120-char overlap preserves definitions across boundaries.',
                  commands: 'npx tsx --test src/rag/rag.test.ts',
                  test: 'Inspect chunks in the right-hand "PDF Chunks" tab to confirm page numbers and ~100–160 token sizes.',
                  pitfalls:
                    'Common Error: Overly large chunks (>1500 chars) dilute embedding specificity; overly tiny chunks (<150 chars) lose context.',
                },
                {
                  stage: 'Stage 4 · Dense Embeddings & Persistent Vector Index',
                  concept:
                    'Chunks are embedded via gemini-embedding-2 (or all-MiniLM-L6-v2 in Python) and persisted to disk alongside document metadata so indexes survive restarts.',
                  commands: 'ls -lh data/rag-store.json',
                  test: 'Upload a PDF, restart the server, and verify the document remains searchable immediately on reload.',
                  pitfalls:
                    'Common Error: Embedding dimension mismatch after switching embedding models. Solution: Track embeddingModel per document and re-index when changing embedding models.',
                },
                {
                  stage: 'Stage 5 · Hybrid Retrieval (Cosine + BM25) & Guardrails',
                  concept:
                    'Cosine similarity captures semantic meaning ("data security"), while BM25 catches exact codes ("AES-256-GCM"). Combining both (76% vector / 24% lexical) boosts recall and enforces a minimum similarity cutoff before calling the LLM.',
                  commands:
                    'curl -X POST http://localhost:3000/api/chat/query -H "Content-Type: application/json" -d \'{"question":"What is the weather in Tokyo?"}\'',
                  test: 'Ask an out-of-scope question and confirm the system triggers the refusal guardrail without fabricating an answer.',
                  pitfalls:
                    'Common Error: Relying solely on LLM prompt instructions to refuse irrelevant queries. Solution: Enforce a deterministic similarity threshold gate before LLM synthesis.',
                },
                {
                  stage: 'Stage 6 · Structured Citations & Measurable Evaluation',
                  concept:
                    'Force the LLM to return structured JSON mapping inline [1], [2] markers to retrieved chunk indices, then compute Groundedness (token overlap) and Precision@K.',
                  commands: 'curl -X POST http://localhost:3000/api/evaluate',
                  test: 'Open the Evaluation tab and run the 5-case suite to confirm >=80–100% pass rate across in-domain, multi-doc, and out-of-scope prompts.',
                  pitfalls:
                    'Common Error: Hallucinated citation numbers like [9] when only 4 chunks were passed. Solution: Validate citedIndices bounds server-side against retrieved hits.',
                },
              ].map((s) => (
                <section
                  key={s.stage}
                  className="border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    {s.stage}
                  </h2>
                  <p className="text-xs text-slate-700 leading-relaxed">
                    <span className="font-semibold text-slate-900">Concept: </span>
                    {s.concept}
                  </p>
                  <div>
                    <p className="text-[11px] font-semibold text-slate-500 mb-1">
                      Terminal Commands
                    </p>
                    <pre className="bg-slate-900 text-slate-100 rounded-lg p-3 text-xs font-mono overflow-x-auto">
                      {s.commands}
                    </pre>
                  </div>
                  <p className="text-xs text-slate-700">
                    <span className="font-semibold text-slate-900">How to Test: </span>
                    {s.test}
                  </p>
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                    {s.pitfalls}
                  </p>
                </section>
              ))}
            </div>
          )}

          {activeSection === 'architecture' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  System Architecture Diagram
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  End-to-end data flow from PDF ingestion and vector indexing to
                  hybrid retrieval, anti-hallucination gating, and citation rendering.
                </p>
              </div>

              <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 overflow-x-auto">
                <svg
                  viewBox="0 0 820 420"
                  role="img"
                  aria-label="RAG System Architecture Diagram"
                  className="w-full min-w-[640px] h-auto"
                >
                  <defs>
                    <marker
                      id="arrow"
                      viewBox="0 0 10 10"
                      refX="9"
                      refY="5"
                      markerWidth="6"
                      markerHeight="6"
                      orient="auto-start-reverse"
                    >
                      <path d="M 0 1 L 10 5 L 0 9 z" fill="#475569" />
                    </marker>
                  </defs>

                  {/* Frontend Box */}
                  <rect x="20" y="20" width="780" height="72" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                  <text x="410" y="48" textAnchor="middle" fontSize="14" fontWeight="700" fill="#0f172a">
                    React + Tailwind Workbench (Port 3000)
                  </text>
                  <text x="410" y="70" textAnchor="middle" fontSize="12" fill="#475569">
                    PDF Library & Scope Selector · Grounded Chat with Inline [1] Citations · Evidence & Evaluation Inspector
                  </text>

                  {/* Arrow to API */}
                  <line x1="410" y1="92" x2="410" y2="128" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />

                  {/* API Gateway Box */}
                  <rect x="140" y="132" width="540" height="54" rx="8" fill="#eff6ff" stroke="#93c5fd" strokeWidth="1.5" />
                  <text x="410" y="156" textAnchor="middle" fontSize="13" fontWeight="700" fill="#1e3a8a">
                    Express / FastAPI Backend (/api/documents, /api/chat/query, /api/evaluate)
                  </text>
                  <text x="410" y="174" textAnchor="middle" fontSize="11" fill="#1d4ed8">
                    Zod / Pydantic Validation · Multer 15MB PDF Guard · Structured Logging
                  </text>

                  {/* Branch Arrows */}
                  <line x1="250" y1="186" x2="145" y2="226" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <line x1="410" y1="186" x2="410" y2="226" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <line x1="570" y1="186" x2="675" y2="226" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />

                  {/* Ingestion */}
                  <rect x="20" y="230" width="240" height="84" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                  <text x="140" y="254" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">
                    1. PDF Ingestion
                  </text>
                  <text x="140" y="274" textAnchor="middle" fontSize="11" fill="#475569">
                    PDF.js / PyMuPDF Page Parse
                  </text>
                  <text x="140" y="292" textAnchor="middle" fontSize="11" fill="#475569">
                    650-char Overlap Chunker
                  </text>

                  {/* Hybrid Retrieval */}
                  <rect x="290" y="230" width="240" height="84" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                  <text x="410" y="254" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">
                    2. Hybrid Retrieval
                  </text>
                  <text x="410" y="274" textAnchor="middle" fontSize="11" fill="#475569">
                    Gemini Embedding 2 + BM25
                  </text>
                  <text x="410" y="292" textAnchor="middle" fontSize="11" fill="#475569">
                    Guardrail Gate 1: Cutoff &ge; 30%
                  </text>

                  {/* Grounded Synthesis */}
                  <rect x="560" y="230" width="240" height="84" rx="8" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                  <text x="680" y="254" textAnchor="middle" fontSize="13" fontWeight="700" fill="#0f172a">
                    3. Grounded LLM & Eval
                  </text>
                  <text x="680" y="274" textAnchor="middle" fontSize="11" fill="#475569">
                    Gemini 4 Hydrogen JSON Schema
                  </text>
                  <text x="680" y="292" textAnchor="middle" fontSize="11" fill="#475569">
                    Gate 2 + Groundedness Metric
                  </text>

                  {/* Persistent Store Arrows */}
                  <line x1="140" y1="314" x2="230" y2="352" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <line x1="410" y1="314" x2="410" y2="350" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <line x1="680" y1="314" x2="590" y2="352" stroke="#475569" strokeWidth="1.5" markerEnd="url(#arrow)" />
                  <rect x="190" y="354" width="440" height="48" rx="8" fill="#0f172a" />
                  <text x="410" y="382" textAnchor="middle" fontSize="12" fontWeight="600" fill="#f8fafc">
                    Persistent Vector &amp; Chat Store (data/rag-store.json / FAISS)
                  </text>
                </svg>
              </div>
            </div>
          )}

          {activeSection === 'api' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  REST API Documentation
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  All endpoints are served under <code className="font-mono">/api</code>{' '}
                  with JSON error responses and Zod schema validation.
                </p>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="py-3 px-4">Method</th>
                      <th className="py-3 px-4">Endpoint</th>
                      <th className="py-3 px-4">Request Body / Params</th>
                      <th className="py-3 px-4">Response</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      ['GET', '/api/health', 'None', 'Status, document/chunk counts, models'],
                      ['GET', '/api/documents', 'None', 'Array of indexed PDF DocumentRecord objects'],
                      ['POST', '/api/documents/upload', 'multipart/form-data (file: .pdf)', '201 Created with DocumentRecord'],
                      ['GET', '/api/documents/:id/chunks', 'Path param: id', 'Document metadata + all page chunks'],
                      ['DELETE', '/api/documents/:id', 'Path param: id', 'Removes document and vectors from index'],
                      ['GET', '/api/chat', 'None', 'Persisted conversation history array'],
                      ['POST', '/api/chat/query', '{ question, scopedDocumentIds?, topK?, minSimilarity?, model? }', 'Answer, citations, retrievedHits, evaluation'],
                      ['DELETE', '/api/chat', 'None', 'Clears conversation history'],
                      ['POST', '/api/evaluate', '{ model? }', '5-case benchmark report with accuracy & latency'],
                    ].map(([method, endpoint, req, res]) => (
                      <tr key={`${method}-${endpoint}`}>
                        <td className="py-3 px-4 font-mono font-semibold text-blue-700 whitespace-nowrap">
                          {method}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-900 whitespace-nowrap">
                          {endpoint}
                        </td>
                        <td className="py-3 px-4 text-slate-600">{req}</td>
                        <td className="py-3 px-4 text-slate-600">{res}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeSection === 'python' && (
            <div className="space-y-5">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Python / FastAPI + PyMuPDF + FAISS Reference
                </h1>
                <p className="text-sm text-slate-600 mt-1">
                  Complete companion files are saved in the repository at{' '}
                  <code className="font-mono text-slate-900">requirements.txt</code> and{' '}
                  <code className="font-mono text-slate-900">
                    docs/python_fastapi_reference.py
                  </code>
                  .
                </p>
              </div>

              <div>
                <h2 className="text-xs font-semibold text-slate-700 mb-2">
                  requirements.txt
                </h2>
                <pre className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono overflow-x-auto">
                  {`fastapi==0.115.6
uvicorn[standard]==0.34.0
python-multipart==0.0.20
pymupdf==1.25.1
langchain-text-splitters==0.3.4
sentence-transformers==3.3.1
faiss-cpu==1.9.0.post1
google-genai==1.0.0
pytest==8.3.4`}
                </pre>
              </div>

              <div>
                <h2 className="text-xs font-semibold text-slate-700 mb-2">
                  FastAPI + FAISS + PyMuPDF Pipeline Highlights
                </h2>
                <pre className="bg-slate-900 text-slate-100 rounded-xl p-4 text-xs font-mono overflow-x-auto leading-relaxed">
                  {`# Exact cosine similarity using L2-normalized vectors in FAISS IndexFlatIP
vectors = embedder.encode([c.text for c in new_chunks], normalize_embeddings=True)
faiss_index.add(np.asarray(vectors, dtype="float32"))

# Query with similarity threshold guardrail
q_vec = embedder.encode([payload.question], normalize_embeddings=True)
scores, indices = faiss_index.search(np.asarray(q_vec, dtype="float32"), payload.top_k)
if not hits or hits[0][0] < MIN_SIMILARITY_THRESHOLD:
    return {"refused": True, "answer": "Insufficient evidence in uploaded PDFs."}`}
                </pre>
              </div>
            </div>
          )}

          {activeSection === 'report' && (
            <div className="space-y-4 text-sm text-slate-700 leading-relaxed">
              <h1 className="font-display text-2xl font-bold text-slate-900">
                Project Report Summary
              </h1>
              <p>
                <strong className="text-slate-900">Problem Statement:</strong> Large
                Language Models suffer from static knowledge cutoffs and hallucinations
                when queried over private organizational PDFs (policies, technical
                manuals, research papers).
              </p>
              <p>
                <strong className="text-slate-900">Solution Architecture:</strong>{' '}
                DocuCite RAG implements a modular full-stack Retrieval-Augmented
                Generation pipeline featuring binary PDF validation, page-aware
                sentence-boundary chunking (650 chars, 120 overlap), dense vector
                embeddings combined with BM25 lexical scoring, and a two-stage
                anti-hallucination guardrail.
              </p>
              <p>
                <strong className="text-slate-900">Evaluation Methodology:</strong>{' '}
                System performance is measured quantitatively across an automated
                5-case benchmark suite covering single-document recall, multi-document
                synthesis, and out-of-scope adversarial refusal, reporting Groundedness,
                Top Similarity, Precision@K, and End-to-End Latency.
              </p>
            </div>
          )}

          {activeSection === 'career' && (
            <div className="space-y-6">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  Resume Descriptions & Interview Q&A
                </h1>
              </div>

              <section className="space-y-2">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  ATS-Ready Resume Bullet Points
                </h2>
                <ul className="list-disc pl-5 space-y-2 text-xs text-slate-700 leading-relaxed">
                  <li>
                    Architected an end-to-end <strong>AI-Powered PDF Question Answering System (RAG)</strong> supporting multi-document semantic search, page-level source citations, and persistent conversation history.
                  </li>
                  <li>
                    Engineered a <strong>hybrid retrieval pipeline</strong> combining dense vector cosine similarity with BM25 lexical ranking, improving exact technical acronym recall while keeping retrieval latency under 50 ms.
                  </li>
                  <li>
                    Implemented a <strong>two-stage anti-hallucination guardrail</strong> (similarity threshold cutoff + structured JSON faithfulness verification) and an automated 5-case evaluation suite measuring groundedness and refusal accuracy.
                  </li>
                </ul>
              </section>

              <section className="space-y-3">
                <h2 className="font-display text-base font-semibold text-slate-900">
                  Senior RAG Interview Questions & Answers
                </h2>
                {[
                  {
                    q: '1. Why use overlapping chunks instead of splitting text strictly every 650 characters?',
                    a: 'Sentence boundaries and sliding overlaps (e.g., 120 chars) ensure definitions or cause-and-effect statements spanning two chunks remain intact in at least one vector, preserving retrieval recall.',
                  },
                  {
                    q: '2. Why combine dense vector search with BM25 lexical search?',
                    a: 'Dense embeddings excel at semantic paraphrasing ("encryption policy"), whereas sparse BM25 excels at exact identifiers ("AES-256-GCM", error codes, proper nouns). Hybrid scoring captures both.',
                  },
                  {
                    q: '3. How do you prevent an LLM from hallucinating on out-of-scope questions?',
                    a: 'Through two layers: (1) a deterministic retrieval similarity threshold that refuses generation when top chunk relevance is too low, and (2) strict context-only prompting with structured output schema forcing an explicit isAnswerable boolean check.',
                  },
                  {
                    q: '4. How do you evaluate a RAG pipeline objectively?',
                    a: 'Evaluate retrieval and generation separately: Context Precision@K and Top Similarity measure retrieval quality, while Answer Groundedness (faithfulness to retrieved chunks) and Out-of-Scope Refusal Accuracy measure generation reliability.',
                  },
                ].map((qa) => (
                  <div
                    key={qa.q}
                    className="border border-slate-200 rounded-lg p-4 space-y-1.5"
                  >
                    <p className="text-xs font-semibold text-slate-900">{qa.q}</p>
                    <p className="text-xs text-slate-600 leading-relaxed">{qa.a}</p>
                  </div>
                ))}
              </section>
            </div>
          )}
        </article>
      </div>
    </main>
  );
}
