/**
 * PDF Signature Extractor
 * Extracts PKCS#7 signature data from signed PDF documents by parsing
 * the /ByteRange and /Contents fields from the PDF signature dictionary.
 */

export interface PdfSignatureSlot {
  /** Raw DER-encoded PKCS#7 / CMS SignedData buffer */
  pkcs7Der: Buffer;
  /** The byte ranges that were signed (pairs: [offset, length, offset, length]) */
  byteRange: [number, number, number, number];
  /** The signed data bytes (everything except the /Contents hex string itself) */
  signedBytes: Buffer;
  /** Index of this signature in the document (0-based) */
  index: number;
}

/**
 * Extract all digital signatures from a PDF buffer.
 * Supports PAdES and standard PKCS#7-signed PDFs.
 */
export function extractPdfSignatures(pdfBuffer: Buffer): PdfSignatureSlot[] {
  const slots: PdfSignatureSlot[] = [];
  const pdfStr = pdfBuffer.toString("binary");

  // Find all signature dictionaries containing /ByteRange and /Contents
  // Pattern: locate /ByteRange [...] and /Contents <hex> in the same dict
  const byteRangeRegex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  let match: RegExpExecArray | null;
  let index = 0;

  while ((match = byteRangeRegex.exec(pdfStr)) !== null) {
    const b0 = parseInt(match[1], 10);
    const b1 = parseInt(match[2], 10);
    const b2 = parseInt(match[3], 10);
    const b3 = parseInt(match[4], 10);

    // The /Contents field is the hex-encoded PKCS#7 blob between b1 and b2
    // It sits at offset b1 (which is right after the first signed chunk)
    // The hex string is surrounded by < > angle brackets
    const contentsStart = b0 + b1;
    const contentsEnd = b2;
    const contentsLength = contentsEnd - contentsStart;

    if (contentsLength <= 0 || contentsLength > 2 * 1024 * 1024) {
      // Sanity check: skip if contents region is unreasonably large
      index++;
      continue;
    }

    // Extract the hex content (strip angle brackets and whitespace)
    const rawContents = pdfBuffer.slice(contentsStart, contentsEnd).toString("binary");
    const hexMatch = rawContents.match(/<([0-9a-fA-F\s]*)>/);
    if (!hexMatch) {
      index++;
      continue;
    }

    const hexStr = hexMatch[1].replace(/\s/g, "");
    if (hexStr.length === 0) {
      index++;
      continue;
    }

    let pkcs7Der: Buffer;
    try {
      pkcs7Der = Buffer.from(hexStr, "hex");
    } catch {
      index++;
      continue;
    }

    // The signed bytes are the two chunks outside the /Contents field
    const chunk1 = pdfBuffer.slice(b0, b0 + b1);
    const chunk2 = pdfBuffer.slice(b2, b2 + b3);
    const signedBytes = Buffer.concat([chunk1, chunk2]);

    slots.push({
      pkcs7Der,
      byteRange: [b0, b1, b2, b3],
      signedBytes,
      index,
    });

    index++;
  }

  return slots;
}
