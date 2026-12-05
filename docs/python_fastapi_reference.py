"""
Reference Python / FastAPI + PyMuPDF + Sentence Transformers + FAISS Backend
============================================================================
Companion implementation demonstrating the modular Python RAG backend.

Run locally:
  python -m venv .venv && source .venv/bin/activate
  pip install -r requirements.txt
  export GEMINI_API_KEY="your_key_here"
  uvicorn docs.python_fastapi_reference:app --reload --port 8000
"""

from __future__ import annotations

import logging
import os
import time
import uuid
from dataclasses import dataclass
from typing import List, Optional

import faiss
import fitz  # PyMuPDF
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from google import genai
from langchain_text_splitters import RecursiveCharacterTextSplitter
from pydantic import BaseModel, Field
from sentence_transformers import SentenceTransformer

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("pdf-rag-api")

EMBED_MODEL_NAME = "all-MiniLM-L6-v2"
MIN_SIMILARITY_THRESHOLD = 0.30

embedder = SentenceTransformer(EMBED_MODEL_NAME)
EMBED_DIM = embedder.get_sentence_embedding_dimension()
faiss_index = faiss.IndexFlatIP(EMBED_DIM)  # Inner Product on L2-normalized vectors == Cosine


@dataclass
class StoredChunk:
    chunk_id: str
    document_id: str
    document_name: str
    page_number: int
    text: str


chunk_store: List[StoredChunk] = []
app = FastAPI(title="PDF Question Answering RAG API", version="1.0.0")


class QueryRequest(BaseModel):
    question: str = Field(..., min_length=2, max_length=1500)
    top_k: int = Field(default=5, ge=1, le=10)
    scoped_document_ids: Optional[List[str]] = None
    model: str = Field(default="gemini-4-hydrogen")


def extract_pages_with_pymupdf(pdf_bytes: bytes) -> List[tuple[int, str]]:
    if not pdf_bytes.startswith(b"%PDF-"):
        raise HTTPException(status_code=400, detail="Invalid PDF file header.")
    doc = fitz.open(stream=pdf_bytes, filetype="pdf")
    pages: List[tuple[int, str]] = []
    for idx, page in enumerate(doc, start=1):
        text = page.get_text("text").strip()
        if text:
            pages.append((idx, text))
    if not pages:
        raise HTTPException(status_code=422, detail="No extractable text found in PDF.")
    return pages


@app.post("/api/documents/upload")
async def upload_pdf(file: UploadFile = File(...)):
    if not file.filename or not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Only .pdf files are supported.")
    raw_bytes = await file.read()
    pages = extract_pages_with_pymupdf(raw_bytes)

    splitter = RecursiveCharacterTextSplitter(
        chunk_size=650,
        chunk_overlap=120,
        separators=["\n\n", "\n", ". ", " ", ""],
    )

    doc_id = f"doc-{uuid.uuid4().hex[:8]}"
    new_chunks: List[StoredChunk] = []
    for page_num, page_text in pages:
        for segment in splitter.split_text(page_text):
            new_chunks.append(
                StoredChunk(
                    chunk_id=f"{doc_id}-{len(new_chunks)}",
                    document_id=doc_id,
                    document_name=file.filename,
                    page_number=page_num,
                    text=segment,
                )
            )

    vectors = embedder.encode([c.text for c in new_chunks], normalize_embeddings=True)
    faiss_index.add(np.asarray(vectors, dtype="float32"))
    chunk_store.extend(new_chunks)

    logger.info("Indexed %s (%d pages, %d chunks)", file.filename, len(pages), len(new_chunks))
    return {"document_id": doc_id, "filename": file.filename, "pages": len(pages), "chunks": len(new_chunks)}


@app.post("/api/chat/query")
async def query_rag(payload: QueryRequest):
    if faiss_index.ntotal == 0:
        raise HTTPException(status_code=400, detail="No documents indexed yet.")

    t0 = time.perf_counter()
    q_vec = embedder.encode([payload.question], normalize_embeddings=True)
    scores, indices = faiss_index.search(np.asarray(q_vec, dtype="float32"), payload.top_k)

    hits = []
    for score, idx in zip(scores[0], indices[0]):
        if idx < 0:
            continue
        chunk = chunk_store[idx]
        if payload.scoped_document_ids and chunk.document_id not in payload.scoped_document_ids:
            continue
        hits.append((float(score), chunk))

    if not hits or hits[0][0] < MIN_SIMILARITY_THRESHOLD:
        return {
            "refused": True,
            "answer": "I could not find supporting evidence in the uploaded PDFs.",
            "citations": [],
        }

    api_key = os.getenv("GEMINI_API_KEY")
    if not api_key:
        raise HTTPException(status_code=503, detail="GEMINI_API_KEY is not configured.")

    client = genai.Client(api_key=api_key)
    context_text = "\n\n".join(
        f"[{i}] ({c.document_name}, Page {c.page_number}): {c.text}"
        for i, (_, c) in enumerate(hits, start=1)
    )
    prompt = (
        "Answer ONLY using the excerpts below. Cite sources with [1], [2]. "
        "If missing, state you cannot find it.\n\n"
        f"Excerpts:\n{context_text}\n\nQuestion: {payload.question}"
    )
    response = client.models.generate_content(model=payload.model, contents=prompt)

    return {
        "refused": False,
        "answer": response.text,
        "latency_ms": round((time.perf_counter() - t0) * 1000),
        "citations": [
            {
                "index": i,
                "document": c.document_name,
                "page": c.page_number,
                "similarity": round(score, 4),
                "excerpt": c.text,
            }
            for i, (score, c) in enumerate(hits, start=1)
        ],
    }
