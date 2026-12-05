import type { PageContent } from './types';

export interface ChunkingOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  minChunkLength?: number;
}

export interface RawChunk {
  pageNumber: number;
  chunkIndex: number;
  text: string;
  charCount: number;
  tokenEstimate: number;
}

export function normalizePageText(raw: string): string {
  return raw
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words * 1.33));
}

function splitIntoSentences(text: string): string[] {
  const blocks = text.split(/\n\n+/);
  const segments: string[] = [];

  for (const block of blocks) {
    const trimmed = block.trim();
    if (!trimmed) continue;

    // Split long paragraphs at sentence boundaries while preserving readability
    const sentences = trimmed.split(/(?<=[.!?])\s+(?=[A-Z0-9"([])/);
    for (const s of sentences) {
      const clean = s.trim();
      if (clean) segments.push(clean);
    }
  }

  return segments;
}

/**
 * Splits per-page PDF text into semantically coherent, overlapping chunks
 * while preserving exact page numbers for citation attribution.
 */
export function chunkPages(
  pages: PageContent[],
  options: ChunkingOptions = {}
): RawChunk[] {
  const chunkSize = options.chunkSize ?? 650;
  const chunkOverlap = Math.min(options.chunkOverlap ?? 120, Math.floor(chunkSize / 2));
  const minChunkLength = options.minChunkLength ?? 40;

  if (chunkSize < 100) {
    throw new Error('chunkSize must be at least 100 characters');
  }

  const allChunks: RawChunk[] = [];
  let globalIndex = 0;

  for (const page of pages) {
    const normalized = normalizePageText(page.text);
    if (!normalized) continue;

    const units = splitIntoSentences(normalized);
    if (units.length === 0) continue;

    let currentUnits: string[] = [];
    let currentLen = 0;

    const flushChunk = () => {
      const joined = currentUnits.join(' ').trim();
      if (joined.length >= minChunkLength || allChunks.length === 0) {
        allChunks.push({
          pageNumber: page.pageNumber,
          chunkIndex: globalIndex++,
          text: joined,
          charCount: joined.length,
          tokenEstimate: estimateTokenCount(joined),
        });
      }
    };

    for (const unit of units) {
      // Handle unusually long single sentence / table row by hard-splitting cleanly
      if (unit.length > chunkSize) {
        if (currentUnits.length > 0) {
          flushChunk();
          currentUnits = [];
          currentLen = 0;
        }
        let cursor = 0;
        while (cursor < unit.length) {
          const sliceEnd = Math.min(cursor + chunkSize, unit.length);
          const slice = unit.slice(cursor, sliceEnd).trim();
          if (slice.length >= minChunkLength || allChunks.length === 0) {
            allChunks.push({
              pageNumber: page.pageNumber,
              chunkIndex: globalIndex++,
              text: slice,
              charCount: slice.length,
              tokenEstimate: estimateTokenCount(slice),
            });
          }
          if (sliceEnd >= unit.length) break;
          cursor = Math.max(cursor + 1, sliceEnd - chunkOverlap);
        }
        continue;
      }

      const separatorLen = currentUnits.length > 0 ? 1 : 0;
      if (currentLen + separatorLen + unit.length > chunkSize && currentUnits.length > 0) {
        flushChunk();

        // Build overlap window from trailing units of the previous chunk
        const overlapUnits: string[] = [];
        let overlapLen = 0;
        for (let i = currentUnits.length - 1; i >= 0; i--) {
          const candidate = currentUnits[i];
          const extra = overlapUnits.length > 0 ? 1 : 0;
          if (overlapLen + extra + candidate.length <= chunkOverlap) {
            overlapUnits.unshift(candidate);
            overlapLen += extra + candidate.length;
          } else {
            break;
          }
        }
        currentUnits = overlapUnits;
        currentLen = overlapLen;
      }

      currentUnits.push(unit);
      currentLen += (currentUnits.length > 1 ? 1 : 0) + unit.length;
    }

    if (currentUnits.length > 0) {
      flushChunk();
    }
  }

  return allChunks;
}
