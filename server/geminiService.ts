import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { ChatMessage, RetrievalHit } from '../src/rag/types.ts';

export const ALLOWED_GENERATION_MODELS = [
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen (Balanced RAG)',
    description: 'High-accuracy synthesis with strict citation adherence',
  },
  {
    id: 'gemini-3.1-flash-lite',
    label: 'Gemini 3.1 Flash Lite (Low Latency)',
    description: 'Fast extraction and factual question answering',
  },
] as const;

export type SupportedGenerationModel = (typeof ALLOWED_GENERATION_MODELS)[number]['id'];

export const EMBEDDING_MODEL = 'gemini-embedding-2';

export class GeminiApiError extends Error {
  public readonly statusCode: number;
  public readonly code: string;

  constructor(message: string, statusCode = 500, code = 'GEMINI_ERROR') {
    super(message);
    this.name = 'GeminiApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function hasGeminiApiKey(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new GeminiApiError(
      'GEMINI_API_KEY is not configured. Add your Gemini API key in Settings > Secrets to run embeddings and RAG queries.',
      503,
      'API_KEY_MISSING'
    );
  }

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('429') ||
        msg.includes('503') ||
        msg.includes('500') ||
        msg.includes('RESOURCE_EXHAUSTED') ||
        msg.includes('UNAVAILABLE');

      if (!isTransient || attempt === maxAttempts) {
        break;
      }
      const delayMs = 400 * Math.pow(2, attempt - 1);
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw mapGeminiError(lastError);
}

function mapGeminiError(err: unknown): GeminiApiError {
  if (err instanceof GeminiApiError) return err;
  const msg = err instanceof Error ? err.message : String(err);

  if (msg.includes('API_KEY_INVALID') || msg.includes('PERMISSION_DENIED') || msg.includes('403')) {
    return new GeminiApiError(
      'Gemini API key was rejected (403/Invalid Key). Please verify your GEMINI_API_KEY in Settings > Secrets.',
      403,
      'API_KEY_INVALID'
    );
  }
  if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
    return new GeminiApiError(
      'Gemini API rate limit or quota exceeded (429). Please retry shortly or check your quota in Settings > Secrets.',
      429,
      'RATE_LIMITED'
    );
  }
  if (msg.includes('NOT_FOUND') || msg.includes('404')) {
    return new GeminiApiError(
      `Requested Gemini model was not found (404): ${msg}`,
      404,
      'MODEL_NOT_FOUND'
    );
  }
  return new GeminiApiError(`Gemini API request failed: ${msg}`, 502, 'UPSTREAM_ERROR');
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];
  const ai = getClient();
  const concurrency = 6;
  const allEmbeddings: number[][] = new Array(texts.length);

  for (let i = 0; i < texts.length; i += concurrency) {
    const slice = texts.slice(i, i + concurrency);
    const batchVectors = await Promise.all(
      slice.map(async (text) => {
        const result = await withRetry(() =>
          ai.models.embedContent({
            model: EMBEDDING_MODEL,
            contents: text,
          })
        );
        const vec = result.embeddings?.[0]?.values;
        if (!vec || vec.length === 0) {
          throw new GeminiApiError(
            'Gemini embedding response did not contain vector values.',
            502,
            'EMBEDDING_EMPTY'
          );
        }
        return vec;
      })
    );
    for (let j = 0; j < batchVectors.length; j++) {
      allEmbeddings[i + j] = batchVectors[j];
    }
  }

  return allEmbeddings;
}

export interface GroundedRagOutput {
  isAnswerable: boolean;
  answer: string;
  citedIndices: number[];
  refusalReason: string;
  followUpSuggestions: string[];
}

export async function generateGroundedRagAnswer(params: {
  question: string;
  hits: RetrievalHit[];
  history: ChatMessage[];
  model: SupportedGenerationModel;
}): Promise<GroundedRagOutput> {
  const ai = getClient();

  const contextBlock = params.hits
    .map(
      (hit, idx) =>
        `[${idx + 1}] Source: "${hit.documentName}" | Page ${hit.pageNumber} | Relevance: ${(hit.combinedScore * 100).toFixed(1)}%\n${hit.text}`
    )
    .join('\n\n---\n\n');

  const recentHistory = params.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const prompt = [
    recentHistory ? `CONVERSATION HISTORY:\n${recentHistory}\n` : '',
    `RETRIEVED PDF CONTEXT EXCERPTS:\n${contextBlock}\n`,
    `USER QUESTION:\n${params.question}`,
  ]
    .filter(Boolean)
    .join('\n');

  const systemInstruction = [
    'You are an enterprise Retrieval-Augmented Generation (RAG) analyst.',
    'Answer the user question STRICTLY and EXCLUSIVELY using facts found in the RETRIEVED PDF CONTEXT EXCERPTS.',
    'Rules:',
    '1. Cite supporting excerpts inline using bracketed numbers like [1] or [1][2] matching the excerpt numbers.',
    '2. If the excerpts do NOT contain enough information to answer the question accurately, set isAnswerable to false, explain clearly what is missing without guessing or using outside knowledge, and leave citedIndices empty.',
    '3. Never extrapolate, fabricate numbers, or rely on general world knowledge outside the provided excerpts.',
    '4. When answerable, provide a concise, well-structured technical answer (2-5 sentences or bullet points) and list every excerpt index you actually relied on in citedIndices.',
    '5. Suggest 2 short, concrete follow-up questions grounded in the retrieved excerpts.',
  ].join('\n');

  const config: Record<string, unknown> = {
    systemInstruction,
    responseMimeType: 'application/json',
    responseSchema: {
      type: Type.OBJECT,
      properties: {
        isAnswerable: {
          type: Type.BOOLEAN,
          description: 'True only if the provided context excerpts directly support answering the question.',
        },
        answer: {
          type: Type.STRING,
          description: 'Grounded answer with inline [1], [2] citations, or a clear refusal stating the context lacks the answer.',
        },
        citedIndices: {
          type: Type.ARRAY,
          items: { type: Type.INTEGER },
          description: '1-based indices of the context excerpts directly cited in the answer.',
        },
        refusalReason: {
          type: Type.STRING,
          description: 'Short explanation if isAnswerable is false; empty string otherwise.',
        },
        followUpSuggestions: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description: 'Up to 2 relevant follow-up questions answerable from the uploaded documents.',
        },
      },
      required: ['isAnswerable', 'answer', 'citedIndices', 'refusalReason', 'followUpSuggestions'],
    },
  };

  if (params.model === 'gemini-4-hydrogen') {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: params.model,
      contents: prompt,
      config,
    })
  );

  const rawText = (response.text ?? '{}').trim();
  try {
    const parsed = JSON.parse(rawText) as Partial<GroundedRagOutput>;
    return {
      isAnswerable: Boolean(parsed.isAnswerable),
      answer: typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim()
        : 'I could not find sufficient evidence in the uploaded PDFs to answer that question.',
      citedIndices: Array.isArray(parsed.citedIndices)
        ? parsed.citedIndices.filter((n) => Number.isInteger(n) && n >= 1 && n <= params.hits.length)
        : [],
      refusalReason: typeof parsed.refusalReason === 'string' ? parsed.refusalReason : '',
      followUpSuggestions: Array.isArray(parsed.followUpSuggestions)
        ? parsed.followUpSuggestions.filter((s): s is string => typeof s === 'string').slice(0, 2)
        : [],
    };
  } catch {
    return {
      isAnswerable: true,
      answer: rawText,
      citedIndices: [1],
      refusalReason: '',
      followUpSuggestions: [],
    };
  }
}
