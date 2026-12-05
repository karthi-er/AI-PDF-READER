import type { SamplePdfPageSpec } from '../src/rag/pdfExtractor.ts';

export interface SampleDocumentDefinition {
  id: string;
  filename: string;
  title: string;
  pages: SamplePdfPageSpec[];
}

export const SAMPLE_DOCUMENTS: SampleDocumentDefinition[] = [
  {
    id: 'sample-rag-architecture',
    filename: 'Enterprise_RAG_Architecture_Guide.pdf',
    title: 'Enterprise RAG Architecture & Retrieval Engineering Guide',
    pages: [
      {
        heading: '1. Ingestion Pipeline and PDF Parsing',
        paragraphs: [
          'Production Retrieval-Augmented Generation (RAG) systems separate offline document ingestion from online query execution. During ingestion, uploaded PDF files are validated for binary integrity (%PDF header) and parsed page-by-page using layout-aware text extraction such as PyMuPDF or PDF.js so that every extracted paragraph retains its exact source page number.',
          'Rather than splitting text at arbitrary character counts, intelligent chunkers segment documents along paragraph and sentence boundaries. The recommended baseline configuration uses a chunk size of 650 characters with a 120-character sliding overlap, which preserves cross-sentence context and prevents critical definitions from being severed at chunk borders.',
        ],
      },
      {
        heading: '2. Vector Embeddings and Hybrid Retrieval',
        paragraphs: [
          'Each text chunk is transformed into a dense semantic vector using an embedding model such as Gemini Embedding 2 or Sentence Transformers (all-MiniLM-L6-v2). Vectors are normalized and indexed in a vector database such as FAISS, ChromaDB, or a persistent cosine index alongside document metadata.',
          'Pure dense vector search can miss exact acronyms, error codes, or policy identifiers like ISO-27001 or AES-256. To eliminate this blind spot, production pipelines use Hybrid Retrieval: combining cosine similarity (76% weight) with sparse BM25 lexical keyword scoring (24% weight) to surface the top-K most relevant passages in under 40 milliseconds.',
        ],
      },
      {
        heading: '3. Citation Grounding and Anti-Hallucination Guardrails',
        paragraphs: [
          'To prevent hallucinations on out-of-scope or adversarial prompts, the retrieval layer enforces a minimum similarity threshold of 0.28 combined score before invoking the generator LLM. When no retrieved chunk meets the threshold, the system short-circuits and informs the user that the uploaded documents lack supporting evidence.',
          'Every generated response must include inline bracketed citations ([1], [2]) mapped to the originating PDF filename, page number, and similarity score. System evaluation tracks Context Precision@K, Answer Groundedness (token overlap against retrieved context), and end-to-end latency across single-document and multi-document benchmark queries.',
        ],
      },
    ],
  },
  {
    id: 'sample-data-governance',
    filename: 'Healthcare_AI_Data_Governance_Policy.pdf',
    title: 'Healthcare AI Data Governance & Security Policy (v2.4)',
    pages: [
      {
        heading: '1. Encryption, Access Control, and PHI Isolation',
        paragraphs: [
          'All clinical research PDFs, diagnostic summaries, and patient consent forms ingested into the internal AI knowledge base must be encrypted at rest using AES-256-GCM and transmitted exclusively over TLS 1.3 channels. Personally Identifiable Information (PII) and Protected Health Information (PHI) must never be logged in plain text within application telemetry.',
          'Role-Based Access Control (RBAC) restricts document ingestion and index deletion to authorized Data Stewards and Principal Investigators. Standard clinical analysts have read-only query permissions scoped to approved workspace collections.',
        ],
      },
      {
        heading: '2. Audit Logging and Document Retention SLA',
        paragraphs: [
          'Every question-answering interaction must record an immutable audit entry containing the anonymized session identifier, timestamp, scoped document IDs, retrieved chunk IDs, and groundedness score. Audit logs are retained for 7 years to satisfy HIPAA and SOC 2 Type II compliance audits.',
          'When a research study concludes or a patient revokes consent, Data Stewards must purge the source PDF and all associated vector embeddings within a 24-hour Service Level Agreement (SLA). Soft deletion is prohibited for revoked clinical records; vectors must be permanently removed from both memory and disk indexes.',
        ],
      },
      {
        heading: '3. Model Evaluation and Hallucination Incident Response',
        paragraphs: [
          'Before any LLM model upgrade is promoted to production, engineers must run the automated 50-question clinical RAG evaluation suite. Promotion requires at least 95% refusal accuracy on out-of-scope questions and an average Answer Groundedness score of 0.85 or higher.',
          'Any reported factual discrepancy or ungrounded citation is classified as a Severity-2 compliance incident. Incident responders must capture the prompt, retrieved chunks, and similarity scores within 2 hours and adjust the similarity cutoff or chunking window before re-enabling the affected collection.',
        ],
      },
    ],
  },
];
