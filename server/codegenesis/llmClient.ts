import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import type { UserSettings } from '../../src/codegenesis/types.ts';

const ALLOWED_GEMINI_MODELS = new Set(['gemini-3.1-flash-lite', 'gemini-4-hydrogen']);

let cachedAi: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  if (!cachedAi) {
    cachedAi = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAi;
}

export function isGeminiAvailable(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim() && process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY');
}

export async function generateTextWithSettings(params: {
  systemPrompt: string;
  userPrompt: string;
  settings: UserSettings;
  temperature?: number;
}): Promise<{ text: string; providerUsed: string }> {
  const { systemPrompt, userPrompt, settings, temperature = 0.2 } = params;

  if (settings.llmProvider === 'ollama' || settings.llmProvider === 'openai-compatible') {
    const endpoint = settings.endpointUrl?.trim();
    if (!endpoint) {
      throw new Error(`Endpoint URL is required for provider "${settings.llmProvider}".`);
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);
    try {
      if (settings.llmProvider === 'ollama') {
        const url = endpoint.replace(/\/+$/, '') + '/api/chat';
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model: settings.modelName || 'qwen2.5-coder:7b',
            stream: false,
            messages: [
              { role: 'system', content: systemPrompt },
              { role: 'user', content: userPrompt },
            ],
            options: { temperature },
          }),
        });
        if (!res.ok) {
          throw new Error(`Ollama endpoint returned HTTP ${res.status}`);
        }
        const json = (await res.json()) as { message?: { content?: string }; response?: string };
        return {
          text: json.message?.content ?? json.response ?? '',
          providerUsed: `ollama:${settings.modelName}`,
        };
      }

      const url = endpoint.replace(/\/+$/, '') + '/v1/chat/completions';
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model: settings.modelName || 'local-model',
          temperature,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        throw new Error(`OpenAI-compatible endpoint returned HTTP ${res.status}`);
      }
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return {
        text: json.choices?.[0]?.message?.content ?? '',
        providerUsed: `openai-compatible:${settings.modelName}`,
      };
    } finally {
      clearTimeout(timeout);
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    throw new Error('Server Gemini API key is not configured and no local LLM endpoint is active.');
  }

  const chosenModel = ALLOWED_GEMINI_MODELS.has(settings.modelName)
    ? settings.modelName
    : 'gemini-3.1-flash-lite';

  const config: Record<string, unknown> = {
    systemInstruction: systemPrompt,
    temperature,
  };
  if (chosenModel === 'gemini-4-hydrogen') {
    config.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }

  const response = await ai.models.generateContent({
    model: chosenModel,
    contents: userPrompt,
    config,
  });

  return {
    text: response.text ?? '',
    providerUsed: `gemini:${chosenModel}`,
  };
}

export function extractJsonFromText<T>(raw: string): T | null {
  const trimmed = raw.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate) as T;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      try {
        return JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return null;
      }
    }
    return null;
  }
}
