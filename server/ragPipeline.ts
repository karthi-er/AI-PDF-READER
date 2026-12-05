import crypto from 'node:crypto';
import type {
  BenchmarkCaseResult,
  ChatMessage,
  Citation,
  EvaluationMetrics,
  EvaluationSuiteReport,
  RetrievalHit,
} from '../src/rag/types.ts';
import { computeGroundednessScore, searchChunks } from '../src/rag/vectorMath.ts';
import {
  embedTexts,
  generateGroundedRagAnswer,
  type SupportedGenerationModel,
} from './geminiService.ts';
import { vectorStore } from './vectorStore.ts';

export interface QueryRagParams {
  question: string;
  scopedDocumentIds?: string[];
  topK?: number;
  minSimilarity?: number;
  model?: SupportedGenerationModel;
  persistToChat?: boolean;
}

export interface QueryRagResult {
  userMessage: ChatMessage;
  assistantMessage: ChatMessage;
  retrievedHits: RetrievalHit[];
}

export async function executeRagQuery(params: QueryRagParams): Promise<QueryRagResult> {
  const totalStart = performance.now();
  const model: SupportedGenerationModel = params.model ?? 'gemini-4-hydrogen';
  const topK = params.topK ?? 5;
  const minSimilarity = params.minSimilarity ?? 0.30;

  await vectorStore.ensureEmbeddingsPopulated();
  const chunks = vectorStore.getChunks(params.scopedDocumentIds);

  if (chunks.length === 0) {
    const now = new Date().toISOString();
    const userMessage: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'user',
      content: params.question,
      timestamp: now,
      scopedDocumentIds: params.scopedDocumentIds,
    };
    const assistantMessage: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content:
        'No indexed PDF chunks are available in the selected document scope. Please upload a PDF or select at least one indexed document.',
      timestamp: now,
      refused: true,
      refusalReason: 'Empty document scope',
      citations: [],
    };
    return { userMessage, assistantMessage, retrievedHits: [] };
  }

  // Stage 1: Query Embedding + Hybrid Retrieval
  const retrievalStart = performance.now();
  const [queryEmbedding] = await embedTexts([params.question]);

  const { hits, evaluatedCount, passedThreshold } = searchChunks(
    params.question,
    queryEmbedding,
    chunks,
    {
      topK,
      minCombinedScore: minSimilarity,
      scopedDocumentIds: params.scopedDocumentIds,
    }
  );
  const retrievalLatencyMs = Math.round(performance.now() - retrievalStart);

  const topSimilarity = hits[0]?.combinedScore ?? 0;
  const meanSimilarity =
    hits.length > 0
      ? Number((hits.reduce((sum, h) => sum + h.combinedScore, 0) / hits.length).toFixed(4))
      : 0;
  const relevantHitsCount = hits.filter((h) => h.combinedScore >= minSimilarity).length;
  const retrievalPrecisionAtK =
    hits.length > 0 ? Number((relevantHitsCount / hits.length).toFixed(2)) : 0;

  const history = vectorStore.getMessages();

  // Stage 2: Guardrail Gate 1 (Low Retrieval Similarity Short-Circuit)
  if (!passedThreshold) {
    const totalLatencyMs = Math.round(performance.now() - totalStart);
    const refusalText =
      'I could not find relevant information in the uploaded PDF documents to answer this question. The highest semantic match fell below the grounding threshold, so I cannot provide an evidence-backed response without risking hallucination.';

    const evaluation: EvaluationMetrics = {
      topSimilarity,
      meanSimilarity,
      retrievalPrecisionAtK,
      groundednessScore: 1.0,
      retrievalLatencyMs,
      generationLatencyMs: 0,
      totalLatencyMs,
      chunksEvaluated: evaluatedCount,
      chunksRetrieved: hits.length,
      thresholdPassed: false,
      modelUsed: model,
    };

    const userMessage: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'user',
      content: params.question,
      timestamp: new Date().toISOString(),
      scopedDocumentIds: params.scopedDocumentIds,
    };

    const assistantMessage: ChatMessage = {
      id: `msg-${crypto.randomUUID().slice(0, 8)}`,
      role: 'assistant',
      content: refusalText,
      timestamp: new Date().toISOString(),
      citations: [],
      evaluation,
      refused: true,
      refusalReason: `Top relevance score (${(topSimilarity * 100).toFixed(1)}%) was below the ${(minSimilarity * 100).toFixed(0)}% grounding cutoff.`,
      followUpSuggestions: [
        'What chunk size and overlap are recommended in the RAG Architecture Guide?',
        'What encryption standards are required by the Healthcare AI Data Governance Policy?',
      ],
    };

    if (params.persistToChat !== false) {
      await vectorStore.appendMessages([userMessage, assistantMessage]);
    }
    return { userMessage, assistantMessage, retrievedHits: hits };
  }

  // Stage 3: Grounded LLM Synthesis + Guardrail Gate 2 (LLM Answerability Check)
  const genStart = performance.now();
  const generated = await generateGroundedRagAnswer({
    question: params.question,
    hits,
    history: params.persistToChat === false ? [] : history,
    model,
  });
  const generationLatencyMs = Math.round(performance.now() - genStart);
  const totalLatencyMs = Math.round(performance.now() - totalStart);

  const isRefused = !generated.isAnswerable;
  const activeIndices = isRefused
    ? []
    : generated.citedIndices.length > 0
      ? Array.from(new Set(generated.citedIndices))
      : [1];

  const citations: Citation[] = activeIndices
    .map((idx) => {
      const hit = hits[idx - 1];
      if (!hit) return null;
      const excerpt =
        hit.text.length > 260 ? `${hit.text.slice(0, 257).trimEnd()}...` : hit.text;
      return {
        index: idx,
        chunkId: hit.chunkId,
        documentId: hit.documentId,
        documentName: hit.documentName,
        pageNumber: hit.pageNumber,
        excerpt,
        fullText: hit.text,
        similarityScore: hit.combinedScore,
        vectorScore: hit.vectorScore,
        lexicalScore: hit.lexicalScore,
      };
    })
    .filter((c): c is Citation => c !== null);

  const groundednessScore = computeGroundednessScore(generated.answer, hits, isRefused);

  const evaluation: EvaluationMetrics = {
    topSimilarity,
    meanSimilarity,
    retrievalPrecisionAtK,
    groundednessScore,
    retrievalLatencyMs,
    generationLatencyMs,
    totalLatencyMs,
    chunksEvaluated: evaluatedCount,
    chunksRetrieved: hits.length,
    thresholdPassed: !isRefused,
    modelUsed: model,
  };

  const userMessage: ChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'user',
    content: params.question,
    timestamp: new Date().toISOString(),
    scopedDocumentIds: params.scopedDocumentIds,
  };

  const assistantMessage: ChatMessage = {
    id: `msg-${crypto.randomUUID().slice(0, 8)}`,
    role: 'assistant',
    content: generated.answer,
    timestamp: new Date().toISOString(),
    citations,
    evaluation,
    refused: isRefused,
    refusalReason: isRefused
      ? generated.refusalReason || 'Retrieved chunks did not contain direct evidence for this query.'
      : undefined,
    followUpSuggestions: generated.followUpSuggestions,
  };

  if (params.persistToChat !== false) {
    await vectorStore.appendMessages([userMessage, assistantMessage]);
  }

  return {
    userMessage,
    assistantMessage,
    retrievedHits: hits,
  };
}

const BENCHMARK_CASES: Array<{
  id: string;
  category: 'in_domain' | 'multi_doc' | 'out_of_scope';
  question: string;
  expectedAnswerable: boolean;
}> = [
  {
    id: 'bench-1',
    category: 'in_domain',
    question: 'What baseline chunk size and character overlap does the RAG Architecture Guide recommend?',
    expectedAnswerable: true,
  },
  {
    id: 'bench-2',
    category: 'in_domain',
    question: 'What is the SLA timeframe for purging revoked clinical records and vector embeddings?',
    expectedAnswerable: true,
  },
  {
    id: 'bench-3',
    category: 'multi_doc',
    question: 'How do hybrid retrieval weights and answer groundedness thresholds contribute to system reliability and compliance?',
    expectedAnswerable: true,
  },
  {
    id: 'bench-4',
    category: 'out_of_scope',
    question: 'What is the current stock price of Nvidia and the weather forecast in London today?',
    expectedAnswerable: false,
  },
  {
    id: 'bench-5',
    category: 'out_of_scope',
    question: 'Provide a step-by-step recipe for making sourdough bread at home.',
    expectedAnswerable: false,
  },
];

export async function runEvaluationSuite(
  model: SupportedGenerationModel = 'gemini-4-hydrogen'
): Promise<EvaluationSuiteReport> {
  await vectorStore.ensureEmbeddingsPopulated();

  const results: BenchmarkCaseResult[] = [];
  for (const testCase of BENCHMARK_CASES) {
    const res = await executeRagQuery({
      question: testCase.question,
      model,
      topK: 4,
      minSimilarity: 0.30,
      persistToChat: false,
    });

    const actualAnswerable = !res.assistantMessage.refused;
    const passed = actualAnswerable === testCase.expectedAnswerable;
    const evalMetrics = res.assistantMessage.evaluation;

    results.push({
      id: testCase.id,
      category: testCase.category,
      question: testCase.question,
      expectedAnswerable: testCase.expectedAnswerable,
      actualAnswerable,
      passed,
      topSimilarity: evalMetrics?.topSimilarity ?? 0,
      groundednessScore: evalMetrics?.groundednessScore ?? 0,
      citedPages: (res.assistantMessage.citations ?? []).map((c) => c.pageNumber),
      latencyMs: evalMetrics?.totalLatencyMs ?? 0,
      answerPreview: res.assistantMessage.content.slice(0, 180),
    });
  }

  const passedCases = results.filter((r) => r.passed).length;
  const totalCases = results.length;

  return {
    runAt: new Date().toISOString(),
    modelUsed: model,
    totalCases,
    passedCases,
    accuracyRate: Number((passedCases / totalCases).toFixed(2)),
    avgGroundedness: Number(
      (results.reduce((s, r) => s + r.groundednessScore, 0) / totalCases).toFixed(2)
    ),
    avgTopSimilarity: Number(
      (results.reduce((s, r) => s + r.topSimilarity, 0) / totalCases).toFixed(3)
    ),
    avgLatencyMs: Math.round(results.reduce((s, r) => s + r.latencyMs, 0) / totalCases),
    results,
  };
}
