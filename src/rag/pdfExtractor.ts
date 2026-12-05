import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import type { PageContent } from './types';

export class PdfExtractionError extends Error {
  public readonly code: 'INVALID_PDF' | 'EMPTY_TEXT' | 'PARSE_FAILED';

  constructor(message: string, code: 'INVALID_PDF' | 'EMPTY_TEXT' | 'PARSE_FAILED') {
    super(message);
    this.name = 'PdfExtractionError';
    this.code = code;
  }
}

export interface ExtractedPdfResult {
  pageCount: number;
  pages: PageContent[];
  totalCharacters: number;
}

export function isPdfBuffer(buffer: Buffer): boolean {
  if (!buffer || buffer.length < 5) return false;
  const header = buffer.subarray(0, 8).toString('latin1');
  return header.includes('%PDF-');
}

/**
 * Extracts text content page-by-page from a binary PDF buffer using pdfjs-dist.
 * Preserves line breaks based on Y-coordinate changes so paragraph structure stays intact.
 */
export async function extractPagesFromPdfBuffer(buffer: Buffer): Promise<ExtractedPdfResult> {
  if (!isPdfBuffer(buffer)) {
    throw new PdfExtractionError(
      'Uploaded file is not a valid PDF document (missing %PDF header).',
      'INVALID_PDF'
    );
  }

  let loadingTask: pdfjsLib.PDFDocumentLoadingTask | null = null;
  let pdfDoc: pdfjsLib.PDFDocumentProxy | null = null;

  try {
    loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      verbosity: 0,
      disableFontFace: true,
      useSystemFonts: true,
    });

    pdfDoc = await loadingTask.promise;
    const pageCount = pdfDoc.numPages;
    const pages: PageContent[] = [];
    let totalCharacters = 0;

    for (let pageNum = 1; pageNum <= pageCount; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const content = await page.getTextContent();
      const lines: string[] = [];
      let currentLine = '';
      let lastY: number | null = null;

      for (const item of content.items) {
        if (!('str' in item)) continue;
        const textItem = item as { str: string; transform?: number[]; hasEOL?: boolean };
        const y = Array.isArray(textItem.transform) ? textItem.transform[5] : null;

        if (lastY !== null && y !== null && Math.abs(y - lastY) > 4) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = textItem.str;
        } else {
          if (currentLine && textItem.str && !currentLine.endsWith(' ') && !textItem.str.startsWith(' ')) {
            currentLine += ' ';
          }
          currentLine += textItem.str;
        }

        if (textItem.hasEOL) {
          if (currentLine.trim()) {
            lines.push(currentLine.trim());
          }
          currentLine = '';
        }

        if (y !== null) {
          lastY = y;
        }
      }

      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }

      const pageText = lines.join('\n').trim();
      if (pageText) {
        pages.push({ pageNumber: pageNum, text: pageText });
        totalCharacters += pageText.length;
      }
    }

    if (totalCharacters < 15) {
      throw new PdfExtractionError(
        'No selectable text could be extracted from this PDF. Scanned image-only PDFs require OCR before indexing.',
        'EMPTY_TEXT'
      );
    }

    return { pageCount, pages, totalCharacters };
  } catch (err) {
    if (err instanceof PdfExtractionError) {
      throw err;
    }
    const msg = err instanceof Error ? err.message : String(err);
    throw new PdfExtractionError(`Failed to parse PDF document: ${msg}`, 'PARSE_FAILED');
  } finally {
    if (pdfDoc && typeof (pdfDoc as { cleanup?: () => Promise<void> }).cleanup === 'function') {
      await (pdfDoc as { cleanup: () => Promise<void> }).cleanup().catch(() => {});
    }
    if (loadingTask && typeof loadingTask.destroy === 'function') {
      await loadingTask.destroy().catch(() => {});
    }
  }
}

export interface SamplePdfPageSpec {
  heading: string;
  paragraphs: string[];
}

/**
 * Generates a standards-compliant multi-page binary PDF using pdf-lib.
 * Used for creating verifiable sample corpus PDFs on disk and deterministic tests.
 */
export async function createMultiPagePdfBuffer(
  documentTitle: string,
  pagesSpec: SamplePdfPageSpec[]
): Promise<Buffer> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(documentTitle);
  const regularFont = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const boldFont = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612;
  const pageHeight = 792;
  const marginX = 54;
  const maxLineWidth = pageWidth - marginX * 2;

  const wrapText = (text: string, font: typeof regularFont, size: number): string[] => {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxLineWidth) {
        current = candidate;
      } else {
        if (current) lines.push(current);
        current = word;
      }
    }
    if (current) lines.push(current);
    return lines;
  };

  for (let i = 0; i < pagesSpec.length; i++) {
    const spec = pagesSpec[i];
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    let cursorY = pageHeight - 60;

    // Header
    page.drawText(documentTitle, {
      x: marginX,
      y: cursorY,
      size: 10,
      font: regularFont,
      color: rgb(0.35, 0.4, 0.48),
    });
    cursorY -= 26;

    // Section heading
    const headingLines = wrapText(spec.heading, boldFont, 15);
    for (const line of headingLines) {
      page.drawText(line, {
        x: marginX,
        y: cursorY,
        size: 15,
        font: boldFont,
        color: rgb(0.06, 0.09, 0.16),
      });
      cursorY -= 22;
    }
    cursorY -= 8;

    // Body paragraphs
    for (const para of spec.paragraphs) {
      const bodyLines = wrapText(para, regularFont, 11);
      for (const line of bodyLines) {
        if (cursorY < 70) break;
        page.drawText(line, {
          x: marginX,
          y: cursorY,
          size: 11,
          font: regularFont,
          color: rgb(0.15, 0.2, 0.28),
        });
        cursorY -= 16;
      }
      cursorY -= 10;
    }

    // Page footer
    page.drawText(`Page ${i + 1} of ${pagesSpec.length}`, {
      x: marginX,
      y: 36,
      size: 9,
      font: regularFont,
      color: rgb(0.45, 0.5, 0.58),
    });
  }

  const bytes = await pdfDoc.save();
  return Buffer.from(bytes);
}
