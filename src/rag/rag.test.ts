import test from 'node:test';
import assert from 'node:assert/strict';
import { chunkPages, estimateTokenCount, normalizePageText } from './chunker';
import {
  computeGroundednessScore,
  cosineSimilarity,
  searchChunks,
} from './vectorMath';
import {
  createMultiPagePdfBuffer,
  extractPagesFromPdfBuffer,
  isPdfBuffer,
  PdfExtractionError,
} from './pdfExtractor';
import type { TextChunk } from './types';

test('normalizePageText collapses redundant whitespace while keeping paragraph breaks', () => {
  const input = 'Hello   world\r\n\r\n\r\nSecond\t\tparagraph.  ';
  assert.equal(normalizePageText(input), 'Hello world\n\nSecond paragraph.');
});

test('chunkPages preserves page numbers and creates overlapping chunks', () => {
  const longPara1 = Array.from({ length: 12 }, (_, i) => `Sentence number ${i + 1} explains vector indexing and cosine similarity in detail.`).join(' ');
  const longPara2 = Array.from({ length: 6 }, (_, i) => `Page two sentence ${i + 1} covers citation grounding and latency metrics.`).join(' ');

  const chunks = chunkPages(
    [
      { pageNumber: 1, text: longPara1 },
      { pageNumber: 2, text: longPara2 },
    ],
    { chunkSize: 320, chunkOverlap: 80 }
  );

  assert.ok(chunks.length >= 4, `expected at least 4 chunks, got ${chunks.length}`);
  assert.equal(chunks[0].pageNumber, 1);
  assert.ok(chunks.some((c) => c.pageNumber === 2), 'must preserve page 2 attribution');
  assert.ok(chunks.every((c) => estimateTokenCount(c.text) > 0));
});

test('cosineSimilarity computes exact dot-product normalization', () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.ok(Math.abs(cosineSimilarity([1, 1], [1, 0]) - Math.SQRT1_2) < 1e-6);
  assert.equal(cosineSimilarity([], [1, 2]), 0);
});

test('searchChunks ranks relevant chunks highest and filters by document scope', () => {
  const chunks: TextChunk[] = [
    {
      id: 'c1',
      documentId: 'doc-a',
      documentName: 'RAG_Guide.pdf',
      pageNumber: 1,
      chunkIndex: 0,
      text: 'Hybrid retrieval combines dense cosine vector search with sparse BM25 keyword matching.',
      charCount: 87,
      tokenEstimate: 16,
      embedding: [0.95, 0.1, 0.05],
    },
    {
      id: 'c2',
      documentId: 'doc-b',
      documentName: 'Privacy_Policy.pdf',
      pageNumber: 3,
      chunkIndex: 0,
      text: 'Clinical trial patient records must be encrypted using AES-256 at rest and TLS 1.3 in transit.',
      charCount: 95,
      tokenEstimate: 20,
      embedding: [0.05, 0.95, 0.1],
    },
  ];

  const result = searchChunks('How does hybrid retrieval combine vector search and BM25?', [0.94, 0.12, 0.04], chunks, {
    topK: 2,
    minCombinedScore: 0.28,
  });

  assert.equal(result.passedThreshold, true);
  assert.equal(result.hits[0].chunkId, 'c1');

  const scoped = searchChunks('How does hybrid retrieval work?', [0.94, 0.12, 0.04], chunks, {
    scopedDocumentIds: ['doc-b'],
  });
  assert.equal(scoped.hits.length, 1);
  assert.equal(scoped.hits[0].documentId, 'doc-b');
});

test('searchChunks rejects out-of-scope irrelevant query via similarity threshold', () => {
  const chunks: TextChunk[] = [
    {
      id: 'c1',
      documentId: 'doc-a',
      documentName: 'RAG_Guide.pdf',
      pageNumber: 1,
      chunkIndex: 0,
      text: 'Chunk overlap prevents semantic boundary loss between adjacent sentences in technical PDFs.',
      charCount: 90,
      tokenEstimate: 16,
      embedding: [0.9, 0.1, 0.0],
    },
  ];

  const irrelevant = searchChunks('What is the best recipe for chocolate souffle?', [0.0, 0.05, 0.99], chunks, {
    minCombinedScore: 0.30,
  });

  assert.equal(irrelevant.passedThreshold, false);

  const semanticParaphrase = searchChunks('Summarize this guide', [0.422, 0.1, 0.0], chunks, {
    minCombinedScore: 0.30,
  });
  assert.equal(semanticParaphrase.passedThreshold, true);
  assert.ok(semanticParaphrase.hits[0].combinedScore >= 0.40);
});

test('computeGroundednessScore rewards context-aligned answers and clean refusals', () => {
  const hits = [
    {
      chunkId: 'c1',
      documentId: 'doc-a',
      documentName: 'Guide.pdf',
      pageNumber: 2,
      chunkIndex: 0,
      text: 'AES-256 encryption protects stored embeddings and customer records.',
      vectorScore: 0.9,
      lexicalScore: 0.6,
      combinedScore: 0.82,
    },
  ];

  const grounded = computeGroundednessScore(
    'Stored embeddings and customer records are protected using AES-256 encryption [1].',
    hits,
    false
  );
  assert.ok(grounded >= 0.85, `expected high groundedness, got ${grounded}`);

  const ungrounded = computeGroundednessScore(
    'Bananas grow in tropical climates during monsoon seasons.',
    hits,
    false
  );
  assert.ok(ungrounded < 0.2, `expected low groundedness, got ${ungrounded}`);

  assert.equal(computeGroundednessScore('Not found in documents.', hits, true), 1.0);
});

test('pdfExtractor creates and parses a real multi-page PDF buffer accurately', async () => {
  const pdfBuffer = await createMultiPagePdfBuffer('Test Architecture Spec', [
    {
      heading: '1. Overview',
      paragraphs: [
        'Retrieval-Augmented Generation grounds language model answers in retrieved PDF chunks.',
      ],
    },
    {
      heading: '2. Evaluation',
      paragraphs: [
        'Context precision and answer faithfulness measure system reliability across multi-page reports.',
      ],
    },
  ]);

  assert.equal(isPdfBuffer(pdfBuffer), true);
  const extracted = await extractPagesFromPdfBuffer(pdfBuffer);
  assert.equal(extracted.pageCount, 2);
  assert.equal(extracted.pages.length, 2);
  assert.ok(extracted.pages[0].text.includes('Retrieval-Augmented Generation'));
  assert.ok(extracted.pages[1].text.includes('Context precision'));

  await assert.rejects(
    () => extractPagesFromPdfBuffer(Buffer.from('not a pdf file')),
    (err: unknown) => err instanceof PdfExtractionError && err.code === 'INVALID_PDF'
  );
});
