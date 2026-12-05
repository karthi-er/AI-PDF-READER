# AI-Powered PDF Question Answering System Using Retrieval-Augmented Generation (RAG)

A full-stack, evaluation-driven Retrieval-Augmented Generation (RAG) workbench for uploading multi-page PDF documents, generating dense vector embeddings, running hybrid semantic + BM25 search, and producing strictly grounded answers with page-level citations and anti-hallucination guardrails.

---

## Architecture Overview

```
+-------------------------------------------------------------------+
|                        React + Tailwind UI                        |
|  [PDF Library & Scope] | [Grounded Chat + Citations] | [Inspector]|
+-----------------------------------+-------------------------------+
                                    | REST / JSON + Multipart Form
                                    v
+-------------------------------------------------------------------+
|                   Express / FastAPI API Layer                     |
|  Validation (Zod/Pydantic) · Upload Guardrails · Request Logging  |
+----+------------------------------+--------------------------+----+
     |                              |                          |
     v                              v                          v
+----+-------------+   +------------+-----------+   +----------+----+
| PDF Ingestion    |   | Hybrid Retrieval       |   | RAG Evaluator |
| · PDF.js/PyMuPDF |   | · Gemini Embedding 2   |   | · Precision@K |
| · Page Extraction|   | · Cosine + BM25 Rank   |   | · Groundedness|
| · Overlap Chunks |   | · Threshold Cutoff     |   | · 5-Case Suite|
+----+-------------+   +------------+-----------+   +---------------+
     |                              |
     v                              v
+----+------------------------------+-------------------------------+
|          Persistent Vector Store (JSON / FAISS / Chroma)          |
+-------------------------------------------------------------------+
                                    |
                                    v
+-------------------------------------------------------------------+
|            Grounded LLM Synthesis (Gemini 4 Hydrogen)             |
|    Strict Context-Only Prompt + Structured Citation Alignment     |
+-------------------------------------------------------------------+
```

---

## Core Engineering Features

1. **Multi-Page PDF Ingestion**: Validates `%PDF-` binary headers, extracts text page-by-page preserving paragraph boundaries, and assigns exact page numbers to every chunk.
2. **Intelligent Sliding-Overlap Chunking**: Splits text at sentence boundaries (650 chars target, 120 chars overlap) to prevent definitions from breaking across chunks.
3. **Hybrid Semantic + Lexical Retrieval**: Combines dense cosine similarity (`gemini-embedding-2`, 76% weight) with sparse BM25 keyword scoring (24% weight) for acronym and exact-term recall.
4. **Two-Stage Anti-Hallucination Guardrail**:
   - *Gate 1 (Retrieval Cutoff)*: Queries falling below the configurable similarity threshold short-circuit before calling the generator LLM.
   - *Gate 2 (Faithfulness Check)*: Structured JSON output enforces `isAnswerable` verification against retrieved chunks before producing prose.
5. **Clickable Page Citations & Evidence Inspector**: Every inline `[1]`, `[2]` citation links directly to the source PDF filename, page number, vector similarity score, and full excerpt.
6. **Automated RAG Evaluation Suite**: Benchmarks in-domain accuracy, multi-document synthesis, out-of-scope refusal rate, groundedness score, and latency.

---

## Quick Start

### 1. Node / TypeScript Full-Stack Application (Active Runtime)
```bash
npm install
# Configure GEMINI_API_KEY in your environment or AI Studio Secrets panel
npm run dev
```

### 2. Run Unit Tests
```bash
npx --yes tsx --test src/rag/rag.test.ts
```

### 3. Production Build
```bash
npm run build
npm start
```

### 4. Python / FastAPI Reference Implementation
See `requirements.txt` and `docs/python_fastapi_reference.py` for the equivalent Python + FastAPI + PyMuPDF + Sentence Transformers + FAISS reference server.

---

## API Endpoints

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service status, indexed counts, and available models |
| `GET` | `/api/documents` | List all indexed PDF documents |
| `POST` | `/api/documents/upload` | Upload & index a PDF (`multipart/form-data`, max 15 MB) |
| `GET` | `/api/documents/:id/chunks` | Inspect extracted page chunks and embedding metadata |
| `GET` | `/api/documents/:id/download` | Stream the raw PDF binary |
| `DELETE` | `/api/documents/:id` | Remove a document and purge its vectors |
| `GET` | `/api/chat` | Retrieve persisted conversation history |
| `POST` | `/api/chat/query` | Execute hybrid RAG query with citations & metrics |
| `DELETE` | `/api/chat` | Clear conversation history |
| `POST` | `/api/evaluate` | Run the 5-case RAG evaluation benchmark suite |
