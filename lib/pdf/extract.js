import "server-only";

import { createHash } from "node:crypto";
import { MAX_PDF_BYTES } from "@/lib/syllabus/constants";

/**
 * Server-side PDF checks and text extraction (pdfjs-dist).
 *
 * Nothing here trusts the browser: the file name, MIME type, size, PDF
 * signature and the PDF structure are all checked again on the server.
 * Image-only (scanned) PDFs are detected and rejected with an honest message.
 */

export { MAX_PDF_BYTES };
export const MAX_PDF_PAGES = 400;
export const MIN_TEXT_CHARS = 80;
export const MIN_CHARS_PER_PAGE = 20;

const PDF_MIME_TYPES = new Set(["application/pdf", "application/x-pdf"]);
const PDF_HEADER = Buffer.from("%PDF-", "ascii");

export const SCANNED_PDF_MESSAGE =
  "This PDF has little or no selectable text. It looks like a scanned document, so OCR is required. " +
  "PrepTrack does not run OCR yet. Upload a text-based PDF, or create a blank checklist and add topics by hand.";

const CORRUPT_PDF_MESSAGE =
  "This PDF could not be read. It may be damaged or not a supported PDF. " +
  "Open it in a PDF reader to check it, then upload it again.";

/** Keep the original name for display, without folders or control characters. */
export function sanitizePdfFileName(name) {
  const raw = typeof name === "string" ? name : "";
  const base = raw.split(/[\\/]/).pop() ?? "";
  const cleaned = base
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  if (!cleaned) return "syllabus.pdf";
  return /\.pdf$/i.test(cleaned) ? cleaned : `${cleaned}.pdf`;
}

/** True when the file has the %PDF- signature near the start. */
export function hasPdfSignature(buffer) {
  if (!buffer || buffer.length < 5) return false;
  const head = buffer.subarray(0, Math.min(buffer.length, 1024));
  const index = head.indexOf(PDF_HEADER);
  if (index === -1) return false;
  const versionChar = buffer[index + 5];
  return versionChar >= 0x30 && versionChar <= 0x39;
}

/**
 * Validate an uploaded file before anything is stored.
 * Returns { ok: true, fileName, size } or { ok: false, code, message }.
 */
export function validatePdfFile({ name, type, size, buffer }) {
  const rawName = typeof name === "string" ? name.trim() : "";
  if (!rawName) {
    return { ok: false, code: "missing_file", message: "Pick a PDF file to upload." };
  }
  if (!/\.pdf$/i.test(rawName)) {
    return {
      ok: false,
      code: "invalid_extension",
      message: "Only PDF files are allowed. Pick a file whose name ends with .pdf.",
    };
  }

  // Browsers normally report "application/pdf". A wrong type is rejected.
  // An empty type is allowed here because the signature and structure are
  // checked as well below.
  const mime = typeof type === "string" ? type.trim().toLowerCase() : "";
  if (mime !== "" && !PDF_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      code: "invalid_mime",
      message: "Only PDF files are allowed. The file type reported by the browser is not a PDF type.",
    };
  }

  const byteLength = typeof size === "number" && Number.isFinite(size) ? size : (buffer?.length ?? 0);
  if (byteLength <= 0 || !buffer || buffer.length === 0) {
    return {
      ok: false,
      code: "empty_file",
      message: "The file is empty. Pick a PDF that contains your syllabus.",
    };
  }
  if (byteLength > MAX_PDF_BYTES || buffer.length > MAX_PDF_BYTES) {
    return {
      ok: false,
      code: "too_large",
      message: "This PDF is larger than 15 MB. Reduce the file size and upload it again.",
    };
  }
  if (!hasPdfSignature(buffer)) {
    return {
      ok: false,
      code: "invalid_signature",
      message:
        "This file is not a real PDF. It has no PDF signature, even if its name ends with .pdf.",
    };
  }

  return { ok: true, fileName: sanitizePdfFileName(rawName), size: buffer.length };
}

/**
 * Turn the text items of one PDF page into ordered lines.
 * Uses the item positions so columns, headings and separate lines stay apart.
 */
export function pageItemsToText(items) {
  const lines = [];
  let current = "";
  let lineY = null;
  let lineHeight = 10;
  let lastEndX = null;

  const flush = () => {
    const line = current.replace(/[ \t]+/g, " ").trim();
    if (line) lines.push(line);
    current = "";
    lastEndX = null;
  };

  for (const item of items ?? []) {
    if (typeof item?.str !== "string" || item.str.length === 0) continue;
    const raw = item.str;
    const transform = Array.isArray(item.transform) ? item.transform : [1, 0, 0, 1, 0, 0];
    const y = Number(transform[5]) || 0;
    const x = Number(transform[4]) || 0;
    const height = Math.abs(Number(transform[3]) || Number(item.height) || 10) || 10;
    const width = Number(item.width) || 0;

    const tolerance = Math.max(2, Math.min(lineHeight, height) * 0.5);
    if (lineY === null || Math.abs(y - lineY) > tolerance) {
      flush();
      lineY = y;
      lineHeight = height;
    } else if (lastEndX !== null && x - lastEndX > height * 0.3) {
      if (current && !/\s$/.test(current) && !/^\s/.test(raw)) current += " ";
    }

    current += raw;
    lastEndX = x + width;

    if (item.hasEOL) {
      flush();
      lineY = null;
    }
  }
  flush();

  return lines.join("\n");
}

export function normalizeExtractedText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trimEnd())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Extract text from a PDF buffer with pdfjs-dist, in page order.
 *
 * Returns:
 *   { ok: true, text, pageCount, pages }
 *   { ok: false, code, message, pageCount? }
 * Codes: scanned_pdf, corrupt_pdf, password_protected, empty_pdf,
 *        too_many_pages, extraction_failed.
 */
export async function extractPdfText(buffer) {
  let pdfjs;
  try {
    pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  } catch (error) {
    console.error("[pdf] pdfjs-dist could not be loaded:", error?.message || "unknown error");
    return {
      ok: false,
      code: "extraction_failed",
      message: "PDF text extraction is not available on the server right now. Try again later.",
    };
  }

  let loadingTask = null;
  try {
    loadingTask = pdfjs.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      disableFontFace: true,
      isEvalSupported: false,
      verbosity: 0,
    });
    const doc = await loadingTask.promise;
    const pageCount = Number(doc.numPages) || 0;

    if (pageCount < 1) {
      return {
        ok: false,
        code: "empty_pdf",
        message: "This PDF has no pages. Upload a PDF that contains your syllabus.",
      };
    }
    if (pageCount > MAX_PDF_PAGES) {
      return {
        ok: false,
        code: "too_many_pages",
        message: `This PDF has ${pageCount} pages. The limit is ${MAX_PDF_PAGES} pages. Split it into smaller PDFs.`,
      };
    }

    const pages = [];
    for (let pageNumber = 1; pageNumber <= pageCount; pageNumber += 1) {
      const page = await doc.getPage(pageNumber);
      const content = await page.getTextContent();
      pages.push(pageItemsToText(content?.items));
      if (typeof page.cleanup === "function") page.cleanup();
    }

    const text = normalizeExtractedText(pages.join("\n\n"));
    const compact = text.replace(/\s+/g, "");

    // An image-only PDF has no selectable text. Say so clearly; never pretend
    // that the file was analyzed. Kept in one place so OCR can plug in later.
    if (compact.length < MIN_TEXT_CHARS || compact.length / pageCount < MIN_CHARS_PER_PAGE) {
      return {
        ok: false,
        code: "scanned_pdf",
        pageCount,
        message: SCANNED_PDF_MESSAGE,
      };
    }

    return { ok: true, text, pageCount, pages };
  } catch (error) {
    const name = error?.name || "";
    if (name === "PasswordException") {
      return {
        ok: false,
        code: "password_protected",
        message: "This PDF is password protected. Remove the password and upload it again.",
      };
    }
    const knownCorrupt = [
      "InvalidPDFException",
      "FormatError",
      "XRefParseException",
      "MissingPDFException",
      "UnexpectedResponseException",
    ];
    if (knownCorrupt.includes(name)) {
      return { ok: false, code: "corrupt_pdf", message: CORRUPT_PDF_MESSAGE };
    }
    console.error("[pdf] extraction failed:", name || "Error", error?.message || "");
    return { ok: false, code: "corrupt_pdf", message: CORRUPT_PDF_MESSAGE };
  } finally {
    try {
      if (loadingTask && typeof loadingTask.destroy === "function") await loadingTask.destroy();
    } catch {
      // Ignore cleanup errors.
    }
  }
}

/**
 * Hash of the normalized extracted text. Used to detect a syllabus that was
 * uploaded before, even when the file bytes differ (for example a re-saved PDF).
 */
export function hashPdfText(text) {
  const normalized = String(text ?? "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return createHash("sha256").update(normalized, "utf8").digest("hex");
}
