import type { PdfWorkerResponse } from "@/workers/pdf.worker";

const MAX_PDF_FILE_BYTES = 50 * 1024 * 1024;
const PDF_CONVERSION_TIMEOUT_MS = 180_000;

export interface PdfExtractionResult {
  markdown: string;
  incomplete: boolean;
}

export async function extractPdfMarkdown(
  file: File,
  signal?: AbortSignal,
): Promise<PdfExtractionResult> {
  if (file.size === 0) {
    throw new Error("The file is empty.");
  }
  if (file.size > MAX_PDF_FILE_BYTES) {
    throw new Error("The file is too large. The maximum size is 50 MB.");
  }
  if (signal?.aborted) {
    throw new DOMException("The PDF conversion was cancelled.", "AbortError");
  }

  const buffer = await file.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException("The PDF conversion was cancelled.", "AbortError");
  }

  return new Promise<PdfExtractionResult>((resolve, reject) => {
    const worker = new Worker(new URL("../workers/pdf.worker.ts", import.meta.url), {
      type: "module",
      name: "escruta-pdf",
    });
    let settled = false;
    let timer: number | undefined;

    function cleanup() {
      if (timer !== undefined) window.clearTimeout(timer);
      signal?.removeEventListener("abort", handleAbort);
      worker.terminate();
    }

    function fail(message: string) {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new Error(message));
    }

    function handleAbort() {
      if (settled) return;
      settled = true;
      cleanup();
      reject(new DOMException("The PDF conversion was cancelled.", "AbortError"));
    }

    signal?.addEventListener("abort", handleAbort, { once: true });

    timer = window.setTimeout(() => {
      fail("PDF conversion timed out.");
    }, PDF_CONVERSION_TIMEOUT_MS);

    worker.onmessage = (event: MessageEvent<PdfWorkerResponse>) => {
      if (settled) return;
      if (!event.data.ok) {
        fail(event.data.message);
        return;
      }
      settled = true;
      cleanup();
      resolve({
        markdown: event.data.markdown,
        incomplete: event.data.incomplete,
      });
    };

    worker.onerror = (event) => {
      fail(event.message || "The PDF could not be converted.");
    };

    worker.onmessageerror = () => {
      fail("The PDF could not be converted.");
    };

    worker.postMessage(buffer, [buffer]);
  });
}

export function fileTitleWithoutExtension(fileName: string): string {
  const trimmed = fileName.trim();
  const title = trimmed
    .replace(/\.[^.]+$/, "")
    .trim()
    .slice(0, 200)
    .trim();
  return title || trimmed.slice(0, 200) || "Imported PDF";
}
