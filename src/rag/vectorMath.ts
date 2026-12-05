import type { RetrievalHit, TextChunk } from './types';

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'when', 'where', 'which', 'who', 'why', 'how',
  'this', 'these', 'those', 'can', 'could', 'would', 'should', 'do', 'does',
  'did', 'have', 'had', 'or', 'not', 'but', 'if', 'about', 'into', 'than',
  'then', 'they', 'their', 'them', 'we', 'our', 'you', 'your',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length > 1 && !STOP_WORDS.has(token));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length === 0 || b.length === 0 || a.length !== b.length) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return Math.max(-1, Math.min(1, dot / denom));
}

export function buildIdfMap(chunks: Pick<TextChunk, 'text'>[]): Map<string, number> {
  const docFreq = new Map<string, number>();
  const totalDocs = Math.max(1, chunks.length);

  for (const chunk of chunks) {
    const uniqueTerms = new Set(tokenize(chunk.text));
    for (const term of uniqueTerms) {
      docFreq.set(term, (docFreq.get(term) ?? 0) + 1);
    }
  }

  const idfMap = new Map<string, number>();
  for (const [term, df] of docFreq.entries()) {
    // Standard BM25 IDF smoothed formula
    const idf = Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
    idfMap.set(term, Math.max(0.1, idf));
  }
  return idfMap;
}

export function computeBm25Score(
  queryTokens: string[],
  docText: string,
  avgDocLen: number,
  idfMap: Map<string, number>
): number {
  if (queryTokens.length === 0) return 0;
  const docTokens = tokenize(docText);
  if (docTokens.length === 0) return 0;

  const k1 = 1.5;
  const b = 0.75;
  const tfMap = new Map<string, number>();
  for (const t of docTokens) {
    tfMap.set(t, (tfMap.get(t) ?? 0) + 1);
  }

  let score = 0;
  const uniqueQuery = new Set(queryTokens);
  for (const term of uniqueQuery) {
    const tf = tfMap.get(term) ?? 0;
    if (tf === 0) continue;
    const idf = idfMap.get(term) ?? 0.5;
    const numerator = tf * (k1 + 1);
    const denominator = tf + k1 * (1 - b + b * (docTokens.length / Math.max(1, avgDocLen)));
    score += idf * (numerator / denominator);
  }

  // Normalize roughly into [0, 1] via saturation curve so it pairs cleanly with cosine similarity
  return score / (score + 2.5);
}

export interface SearchOptions {
  topK?: number;
  minCombinedScore?: number;
  scopedDocumentIds?: string[];
  vectorWeight?: number;
}

export function searchChunks(
  query: string,
  queryEmbedding: number[] | null,
  chunks: TextChunk[],
  options: SearchOptions = {}
): { hits: RetrievalHit[]; evaluatedCount: number; passedThreshold: boolean } {
  const topK = options.topK ?? 5;
  const minCombinedScore = options.minCombinedScore ?? 0.28;

  const scopedSet =
    options.scopedDocumentIds && options.scopedDocumentIds.length > 0
      ? new Set(options.scopedDocumentIds)
      : null;

  const candidateChunks = scopedSet
    ? chunks.filter((c) => scopedSet.has(c.documentId))
    : chunks;

  if (candidateChunks.length === 0) {
    return { hits: [], evaluatedCount: 0, passedThreshold: false };
  }

  const queryTokens = tokenize(query);
  const idfMap = buildIdfMap(candidateChunks);
  const avgDocLen =
    candidateChunks.reduce((sum, c) => sum + tokenize(c.text).length, 0) /
    candidateChunks.length;

  const scored: RetrievalHit[] = candidateChunks.map((chunk) => {
    const hasValidEmbeddings =
      queryEmbedding !== null &&
      queryEmbedding.length > 0 &&
      chunk.embedding.length === queryEmbedding.length;

    const rawCosine = hasValidEmbeddings
      ? cosineSimilarity(queryEmbedding, chunk.embedding)
      : 0;
    // Clamp cosine into [0, 1] and apply BM25 as an additive lexical boost when embeddings exist
    const vectorScore = Math.max(0, rawCosine);
    const lexicalScore = computeBm25Score(queryTokens, chunk.text, avgDocLen, idfMap);
    const combinedScore = Number(
      (hasValidEmbeddings
        ? Math.min(1, vectorScore + 0.2 * lexicalScore)
        : lexicalScore
      ).toFixed(4)
    );

    return {
      chunkId: chunk.id,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      pageNumber: chunk.pageNumber,
      chunkIndex: chunk.chunkIndex,
      text: chunk.text,
      vectorScore: Number(vectorScore.toFixed(4)),
      lexicalScore: Number(lexicalScore.toFixed(4)),
      combinedScore,
    };
  });

  scored.sort((a, b) => b.combinedScore - a.combinedScore);
  const topHits = scored.slice(0, topK);

  const best = topHits[0];
  const passedThreshold = Boolean(best && best.combinedScore >= minCombinedScore);

  return {
    hits: topHits,
    evaluatedCount: candidateChunks.length,
    passedThreshold,
  };
}

/**
 * Evaluates what fraction of informative tokens in the generated answer are
 * supported by the retrieved context chunks (groundedness / faithfulness proxy).
 */
export function computeGroundednessScore(
  answer: string,
  hits: RetrievalHit[],
  refused: boolean
): number {
  if (refused) {
    // A clean refusal when context lacks evidence is 100% faithful (zero hallucination)
    return 1.0;
  }
  const cleanAnswer = answer.replace(/\[\d+\]/g, ' ');
  const answerTokens = tokenize(cleanAnswer);
  if (answerTokens.length === 0 || hits.length === 0) return 0;

  const contextVocab = new Set<string>();
  for (const hit of hits) {
    for (const token of tokenize(hit.text)) {
      contextVocab.add(token);
    }
  }

  let matched = 0;
  for (const token of answerTokens) {
    if (contextVocab.has(token)) {
      matched++;
    }
  }

  const ratio = matched / answerTokens.length;
  // Scale slightly so grammatical glue/paraphrasing in faithful answers reads accurately in [0, 1]
  return Number(Math.min(1, ratio * 1.15).toFixed(2));
}
