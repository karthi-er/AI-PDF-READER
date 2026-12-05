export interface DocumentRecord {
  id: string;
  filename: string;
  title: string;
  sizeBytes: number;
  pageCount: number;
  chunkCount: number;
  uploadedAt: string;
  isSample: boolean;
  embeddingModel: string;
  previewText: string;
}

export interface TextChunk {
  id: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  charCount: number;
  tokenEstimate: number;
  embedding: number[];
}

export interface PageContent {
  pageNumber: number;
  text: string;
}

export interface RetrievalHit {
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  chunkIndex: number;
  text: string;
  vectorScore: number;
  lexicalScore: number;
  combinedScore: number;
}

export interface Citation {
  index: number;
  chunkId: string;
  documentId: string;
  documentName: string;
  pageNumber: number;
  excerpt: string;
  fullText: string;
  similarityScore: number;
  vectorScore: number;
  lexicalScore: number;
}

export interface EvaluationMetrics {
  topSimilarity: number;
  meanSimilarity: number;
  retrievalPrecisionAtK: number;
  groundednessScore: number;
  retrievalLatencyMs: number;
  generationLatencyMs: number;
  totalLatencyMs: number;
  chunksEvaluated: number;
  chunksRetrieved: number;
  thresholdPassed: boolean;
  modelUsed: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  citations?: Citation[];
  evaluation?: EvaluationMetrics;
  refused?: boolean;
  refusalReason?: string;
  followUpSuggestions?: string[];
  scopedDocumentIds?: string[];
}

export interface BenchmarkCaseResult {
  id: string;
  category: 'in_domain' | 'multi_doc' | 'out_of_scope';
  question: string;
  expectedAnswerable: boolean;
  actualAnswerable: boolean;
  passed: boolean;
  topSimilarity: number;
  groundednessScore: number;
  citedPages: number[];
  latencyMs: number;
  answerPreview: string;
}

export interface EvaluationSuiteReport {
  runAt: string;
  modelUsed: string;
  totalCases: number;
  passedCases: number;
  accuracyRate: number;
  avgGroundedness: number;
  avgTopSimilarity: number;
  avgLatencyMs: number;
  results: BenchmarkCaseResult[];
}
