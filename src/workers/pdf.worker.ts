import { open, PdfbloodError } from "pdfblood";

export type PdfWorkerResponse =
  | { ok: true; markdown: string; incomplete: boolean }
  | { ok: false; message: string };

const scope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<ArrayBuffer>) => void) | null;
  postMessage(message: PdfWorkerResponse): void;
};

function errorMessage(error: unknown): string {
  if (error instanceof PdfbloodError) {
    if (error.code === "limit_exceeded") {
      return "The PDF is too large or complex to convert on this device.";
    }
    if (error.code === "encrypted") {
      return "This PDF is password-protected. Remove the password and try again.";
    }
    if (
      error.code === "invalid_pdf" ||
      error.code === "damaged_stream" ||
      error.code === "damaged_file"
    ) {
      return "The PDF could not be read. It may be damaged or invalid.";
    }
  }
  if (error instanceof Error && error.message.trim()) {
    return error.message;
  }
  return "The PDF could not be converted.";
}

async function convert(buffer: ArrayBuffer): Promise<void> {
  let incomplete = false;
  try {
    const pdf = await open(buffer, {
      transfer: true,
      maxMemory: "768M",
      onWarning: (warning) => {
        if (warning.partial) incomplete = true;
      },
    });
    let markdown: string;
    try {
      markdown = await pdf.extractMarkdown({ links: "web" });
    } finally {
      await pdf.close();
    }
    if (!markdown.trim()) {
      scope.postMessage({
        ok: false,
        message: "The PDF has no extractable text. It may be a scanned document that needs OCR.",
      });
      return;
    }
    scope.postMessage({
      ok: true,
      markdown,
      incomplete,
    });
  } catch (error) {
    scope.postMessage({ ok: false, message: errorMessage(error) });
  }
}

scope.onmessage = (event) => {
  void convert(event.data);
};
