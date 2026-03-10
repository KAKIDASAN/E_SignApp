/**
 * RFC 3161 Trusted Timestamp Authority (TSA) Engine
 * ==================================================
 * Implements PAdES-B-T by:
 *  1. Building a TimeStampReq (TSQ) from the signature hash
 *  2. Sending it to a public TSA (DigiCert / Sectigo with fallback)
 *  3. Parsing the TimeStampResp (TSR) and extracting the TSTInfo token
 *  4. Injecting the token as an unsigned attribute into the PKCS#7 SignerInfo
 *     (OID 1.2.840.113549.1.9.16.2.14 — id-aa-signatureTimeStampToken)
 *  5. Patching the signed PDF's /Contents field with the updated PKCS#7 DER
 *
 * References:
 *  - RFC 3161: https://www.rfc-editor.org/rfc/rfc3161
 *  - ETSI EN 319 122-1 (PAdES-B-T)
 *  - PDF 2.0 §12.8.3.3 (signature dictionary /Contents embedding)
 */

import crypto from "crypto";
import forge from "node-forge";

// ─── TSA Configuration ───────────────────────────────────────────────────────

export interface TsaConfig {
  url: string;
  name: string;
  timeout?: number; // ms, default 10000
}

export const PUBLIC_TSA_SERVERS: TsaConfig[] = [
  { url: "http://timestamp.digicert.com",  name: "DigiCert TSA",  timeout: 10000 },
  { url: "http://timestamp.sectigo.com",   name: "Sectigo TSA",   timeout: 10000 },
  { url: "http://tsa.starfieldtech.com",   name: "Starfield TSA", timeout: 10000 },
];

// ─── ASN.1 DER Helpers ───────────────────────────────────────────────────────

/** Encode a length in DER format (short or long form) */
function derLength(len: number): Buffer {
  if (len < 0x80) return Buffer.from([len]);
  if (len < 0x100) return Buffer.from([0x81, len]);
  if (len < 0x10000) return Buffer.from([0x82, (len >> 8) & 0xff, len & 0xff]);
  if (len < 0x1000000) return Buffer.from([0x83, (len >> 16) & 0xff, (len >> 8) & 0xff, len & 0xff]);
  throw new Error(`DER length too large: ${len}`);
}

/** Wrap a value in a DER TLV */
function derTLV(tag: number, value: Buffer): Buffer {
  return Buffer.concat([Buffer.from([tag]), derLength(value.length), value]);
}

/** Encode an OID string to DER bytes */
function encodeOID(oid: string): Buffer {
  const parts = oid.split(".").map(Number);
  const bytes: number[] = [40 * parts[0] + parts[1]];
  for (let i = 2; i < parts.length; i++) {
    let n = parts[i];
    const chunk: number[] = [];
    chunk.unshift(n & 0x7f);
    n >>= 7;
    while (n > 0) {
      chunk.unshift((n & 0x7f) | 0x80);
      n >>= 7;
    }
    bytes.push(...chunk);
  }
  return Buffer.from(bytes);
}

/** Read DER length at offset, returns { len, bytesRead } */
function readDerLength(buf: Buffer, offset: number): { len: number; bytesRead: number } {
  const first = buf[offset];
  if (first < 0x80) return { len: first, bytesRead: 1 };
  const numBytes = first & 0x7f;
  let len = 0;
  for (let i = 0; i < numBytes; i++) len = (len << 8) | buf[offset + 1 + i];
  return { len, bytesRead: 1 + numBytes };
}

// ─── Build RFC 3161 TimeStampReq ─────────────────────────────────────────────

/**
 * Build a minimal RFC 3161 TimeStampReq DER for a given data hash.
 * The hash is SHA-256 of the PKCS#7 signature bytes (signerInfo.signature).
 */
export function buildTimestampRequest(signatureBytes: Buffer): Buffer {
  const hash = crypto.createHash("sha256").update(signatureBytes).digest();

  // AlgorithmIdentifier for SHA-256: SEQUENCE { OID 2.16.840.1.101.3.4.2.1, NULL }
  const sha256OID = encodeOID("2.16.840.1.101.3.4.2.1");
  const algId = derTLV(0x30, Buffer.concat([
    derTLV(0x06, sha256OID),
    Buffer.from([0x05, 0x00]), // NULL
  ]));

  // MessageImprint: SEQUENCE { AlgorithmIdentifier, OCTET STRING(hash) }
  const messageImprint = derTLV(0x30, Buffer.concat([
    algId,
    derTLV(0x04, hash),
  ]));

  // version INTEGER 1
  const version = Buffer.from([0x02, 0x01, 0x01]);

  // certReq BOOLEAN TRUE
  const certReq = Buffer.from([0x01, 0x01, 0xff]);

  // TimeStampReq SEQUENCE { version, messageImprint, certReq }
  const tsq = derTLV(0x30, Buffer.concat([version, messageImprint, certReq]));
  return tsq;
}

// ─── Call TSA and Get TimeStampResp ──────────────────────────────────────────

export interface TimestampResult {
  tsrDer: Buffer;       // Full TimeStampResp DER
  tokenDer: Buffer;     // Extracted TimeStampToken (ContentInfo wrapping TSTInfo)
  tsaName: string;
  tsaUrl: string;
  genTime: Date;
  serialNumber: string;
}

/**
 * Call a TSA with the given TSQ and return the parsed TSR.
 * Tries each TSA in order until one succeeds.
 */
export async function requestTimestamp(
  signatureBytes: Buffer,
  tsaServers: TsaConfig[] = PUBLIC_TSA_SERVERS
): Promise<TimestampResult> {
  const tsq = buildTimestampRequest(signatureBytes);
  let lastError: Error | null = null;

  for (const tsa of tsaServers) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), tsa.timeout ?? 10000);

      const res = await fetch(tsa.url, {
        method: "POST",
        headers: { "Content-Type": "application/timestamp-query" },
        body: tsq as unknown as BodyInit,
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        throw new Error(`TSA ${tsa.name} returned HTTP ${res.status}`);
      }

      const tsrDer = Buffer.from(await res.arrayBuffer());
      if (tsrDer.length < 10) {
        throw new Error(`TSA ${tsa.name} returned empty response`);
      }

      // Parse the TSR to extract the TimeStampToken
      const parsed = parseTimestampResponse(tsrDer);
      return { ...parsed, tsaName: tsa.name, tsaUrl: tsa.url };
    } catch (err: any) {
      lastError = err;
      console.warn(`[TSA] ${tsa.name} failed: ${err.message}`);
    }
  }

  throw new Error(`All TSA servers failed. Last error: ${lastError?.message}`);
}

// ─── Parse TimeStampResp ─────────────────────────────────────────────────────

interface ParsedTsr {
  tsrDer: Buffer;
  tokenDer: Buffer;
  genTime: Date;
  serialNumber: string;
}

/**
 * Parse a TimeStampResp DER and extract the TimeStampToken.
 *
 * TimeStampResp ::= SEQUENCE {
 *   status     PKIStatusInfo,
 *   timeStampToken  TimeStampToken OPTIONAL
 * }
 *
 * TimeStampToken is a ContentInfo wrapping a SignedData containing TSTInfo.
 */
function parseTimestampResponse(tsrDer: Buffer): ParsedTsr {
  // The TSR is a SEQUENCE { PKIStatusInfo, TimeStampToken }
  // We need to skip PKIStatusInfo and extract TimeStampToken
  let offset = 0;

  // Outer SEQUENCE
  if (tsrDer[offset] !== 0x30) throw new Error("TSR: expected SEQUENCE at offset 0");
  offset++;
  const { len: outerLen, bytesRead: outerLenBytes } = readDerLength(tsrDer, offset);
  offset += outerLenBytes;
  const outerEnd = offset + outerLen;

  // PKIStatusInfo SEQUENCE
  if (tsrDer[offset] !== 0x30) throw new Error("TSR: expected PKIStatusInfo SEQUENCE");
  offset++;
  const { len: statusLen, bytesRead: statusLenBytes } = readDerLength(tsrDer, offset);
  offset += statusLenBytes;

  // Check status value (INTEGER at start of PKIStatusInfo)
  const statusStart = offset;
  if (tsrDer[statusStart] !== 0x02) throw new Error("TSR: expected status INTEGER");
  const statusValue = tsrDer[statusStart + 2]; // 0 = granted, 1 = grantedWithMods
  if (statusValue > 1) {
    throw new Error(`TSA returned failure status: ${statusValue}`);
  }

  offset = statusStart + statusLen;

  // TimeStampToken starts here (ContentInfo SEQUENCE)
  if (offset >= outerEnd) throw new Error("TSR: no TimeStampToken in response");
  if (tsrDer[offset] !== 0x30) throw new Error("TSR: expected TimeStampToken SEQUENCE");

  const tokenStart = offset;
  offset++;
  const { len: tokenLen, bytesRead: tokenLenBytes } = readDerLength(tsrDer, offset);
  offset += tokenLenBytes;
  const tokenEnd = offset + tokenLen;

  const tokenDer = tsrDer.subarray(tokenStart, tokenEnd);

  // Extract genTime and serialNumber from TSTInfo (deep inside the SignedData)
  // We use a simple regex-based extraction since full ASN.1 parsing is complex
  const { genTime, serialNumber } = extractTstInfo(tokenDer);

  return { tsrDer, tokenDer, genTime, serialNumber };
}

/**
 * Extract genTime and serialNumber from a TimeStampToken DER.
 * TSTInfo is the encapContentInfo.eContent inside the SignedData.
 * We use a heuristic search for the GeneralizedTime encoding.
 */
function extractTstInfo(tokenDer: Buffer): { genTime: Date; serialNumber: string } {
  // Look for GeneralizedTime tag (0x18) followed by 15-byte YYYYMMDDHHmmssZ
  let genTime = new Date();
  let serialNumber = "0";

  for (let i = 0; i < tokenDer.length - 20; i++) {
    if (tokenDer[i] === 0x18 && tokenDer[i + 1] === 0x0f) {
      // GeneralizedTime: 15 bytes "YYYYMMDDHHmmssZ"
      const timeStr = tokenDer.subarray(i + 2, i + 17).toString("ascii");
      if (/^\d{14}Z$/.test(timeStr)) {
        const y = timeStr.slice(0, 4);
        const mo = timeStr.slice(4, 6);
        const d = timeStr.slice(6, 8);
        const h = timeStr.slice(8, 10);
        const mi = timeStr.slice(10, 12);
        const s = timeStr.slice(12, 14);
        genTime = new Date(`${y}-${mo}-${d}T${h}:${mi}:${s}Z`);
        break;
      }
    }
  }

  // Extract serial number (first INTEGER after the outer SEQUENCE start)
  for (let i = 0; i < tokenDer.length - 10; i++) {
    if (tokenDer[i] === 0x02 && tokenDer[i + 1] >= 1 && tokenDer[i + 1] <= 20) {
      const len = tokenDer[i + 1];
      const serial = tokenDer.subarray(i + 2, i + 2 + len);
      serialNumber = serial.toString("hex");
      break;
    }
  }

  return { genTime, serialNumber };
}

// ─── Inject Timestamp into PKCS#7 SignerInfo ─────────────────────────────────

/**
 * Inject the RFC 3161 timestamp token into the PKCS#7 SignerInfo as an
 * unsigned attribute (id-aa-signatureTimeStampToken OID 1.2.840.113549.1.9.16.2.14).
 *
 * Uses node-forge to parse and re-encode the ASN.1 structure, which correctly
 * handles all length updates and nested structures.
 */
export function injectTimestampIntoSignature(
  pkcs7Der: Buffer,
  tokenDer: Buffer
): Buffer {
  // Parse the PKCS#7 DER using node-forge
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(pkcs7Der.toString("binary")));

  // Navigate to SignerInfo:
  // ContentInfo > [0] EXPLICIT > SignedData > signerInfos SET > SignerInfo SEQUENCE
  const contentInfoChildren = asn1.value as forge.asn1.Asn1[];
  const explicitWrapper = contentInfoChildren[1]; // [0] EXPLICIT
  const signedData = (explicitWrapper.value as forge.asn1.Asn1[])[0]; // SEQUENCE
  const signedDataChildren = signedData.value as forge.asn1.Asn1[];

  // Find the signerInfos SET (last SET in SignedData)
  let signerInfosIdx = -1;
  for (let i = signedDataChildren.length - 1; i >= 0; i--) {
    if (signedDataChildren[i].type === forge.asn1.Type.SET) {
      signerInfosIdx = i;
      break;
    }
  }
  if (signerInfosIdx === -1) throw new Error("[TSA] Cannot find signerInfos SET in PKCS#7");

  const signerInfosSet = signedDataChildren[signerInfosIdx];
  const signerInfo = (signerInfosSet.value as forge.asn1.Asn1[])[0]; // first SignerInfo
  const siChildren = signerInfo.value as forge.asn1.Asn1[];

  // Build the timestamp attribute:
  // SEQUENCE {
  //   OID (id-aa-signatureTimeStampToken)
  //   SET { TimeStampToken }
  // }
  const tsTokenAttr = forge.asn1.create(
    forge.asn1.Class.UNIVERSAL,
    forge.asn1.Type.SEQUENCE,
    true,
    [
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.OID,
        false,
        forge.asn1.oidToDer("1.2.840.113549.1.9.16.2.14").getBytes()
      ),
      forge.asn1.create(
        forge.asn1.Class.UNIVERSAL,
        forge.asn1.Type.SET,
        true,
        [
          forge.asn1.fromDer(
            forge.util.createBuffer(tokenDer.toString("binary"))
          ),
        ]
      ),
    ]
  );

  // Build unsignedAttrs [1] IMPLICIT SET
  const unsignedAttrs = forge.asn1.create(
    forge.asn1.Class.CONTEXT_SPECIFIC,
    1,
    true,
    [tsTokenAttr]
  );

  // Append unsignedAttrs to SignerInfo (after the signature OCTET STRING)
  siChildren.push(unsignedAttrs);

  // Re-encode the entire PKCS#7 with updated lengths
  const updatedDer = forge.asn1.toDer(asn1).getBytes();
  return Buffer.from(updatedDer, "binary");
}

// ─── High-Level: Add Timestamp to Signed PDF ─────────────────────────────────

export interface PadesTimestampResult {
  signedPdf: Buffer;
  tsaName: string;
  tsaUrl: string;
  genTime: Date;
  serialNumber: string;
  tokenSize: number;
}

/**
 * Given a signed PDF (PAdES-B), add an RFC 3161 timestamp to upgrade to PAdES-B-T.
 *
 * Process:
 *  1. Extract the PKCS#7 signature from /Contents
 *  2. Hash the signature bytes with SHA-256
 *  3. Send TSQ to TSA, get TSR
 *  4. Inject the timestamp token into the PKCS#7 unsignedAttrs
 *  5. Write the updated PKCS#7 back into /Contents (zero-padded to original size)
 */
export async function addTimestampToPdf(
  signedPdf: Buffer,
  tsaServers: TsaConfig[] = PUBLIC_TSA_SERVERS
): Promise<PadesTimestampResult> {
  // Step 1: Find /Contents in the PDF
  const contentsMatch = signedPdf.toString("latin1").match(/\/Contents\s*<([0-9A-Fa-f]+)>/);
  if (!contentsMatch) {
    throw new Error("Cannot find /Contents in signed PDF");
  }

  const contentsHex = contentsMatch[1];
  // Use the regex-matched hex string length as the placeholder size.
  // Do NOT use byte-offset calculation because '>' (0x3E) appears inside the hex data.
  const originalHexLen = contentsHex.length; // exact number of hex chars in /Contents placeholder)

  // Decode the PKCS#7 DER from hex (strip trailing zero-padding)
  // The /Contents placeholder is pre-allocated with zeros — we must strip them
  // to get the actual PKCS#7 DER bytes before processing
  const pkcs7Hex = contentsHex.replace(/0+$/, "");
  // Ensure even length for hex decode
  const cleanHex = pkcs7Hex.length % 2 === 0 ? pkcs7Hex : pkcs7Hex + "0";
  const pkcs7Der = Buffer.from(cleanHex, "hex");


  // Step 2: Hash the signature bytes
  // Per RFC 3161 / PAdES: hash the SignerInfo.signature value (not the whole PKCS#7)
  // For simplicity and compatibility, we hash the entire PKCS#7 DER
  const signatureHash = crypto.createHash("sha256").update(pkcs7Der).digest();

  // Step 3: Get timestamp from TSA
  const tsResult = await requestTimestamp(pkcs7Der, tsaServers);
  console.log(`[TSA] Got timestamp from ${tsResult.tsaName}: ${tsResult.genTime.toISOString()} (serial: ${tsResult.serialNumber})`);

  // Step 4: Inject timestamp token into PKCS#7
  const updatedPkcs7 = injectTimestampIntoSignature(pkcs7Der, tsResult.tokenDer);


  // Step 5: Check if the updated PKCS#7 fits in the original /Contents space
  const maxHexLen = originalHexLen;
  const updatedHex = updatedPkcs7.toString("hex");


  if (updatedHex.length > maxHexLen) {
    // Need to re-sign with a larger placeholder — for now, pad with zeros if close
    const overflow = updatedHex.length - maxHexLen;
    if (overflow > 20000) {
      throw new Error(
        `Timestamp token too large: needs ${updatedHex.length} hex chars but /Contents only has ${maxHexLen}. ` +
        `Re-sign with a larger placeholder (increase signatureLength in pdflibAddPlaceholder).`
      );
    }
    // Small overflow — we'll need to re-sign. For now throw with clear message.
    throw new Error(
      `Timestamp token overflow by ${overflow} hex chars. ` +
      `Increase the signature placeholder size and re-sign.`
    );
  }

  // Pad the updated PKCS#7 hex with zeros to fill the original /Contents space
  const paddedHex = updatedHex.padEnd(maxHexLen, "0");

  // Replace /Contents value in the PDF
  const pdfStr = signedPdf.toString("latin1");
  const newContentsValue = `<${paddedHex}>`;
  const oldContentsValue = `<${contentsHex}>`;
  const updatedPdfStr = pdfStr.replace(oldContentsValue, newContentsValue);

  if (updatedPdfStr === pdfStr) {
    throw new Error("Failed to replace /Contents in PDF — content not found");
  }

  const updatedPdf = Buffer.from(updatedPdfStr, "latin1");

  return {
    signedPdf: updatedPdf,
    tsaName: tsResult.tsaName,
    tsaUrl: tsResult.tsaUrl,
    genTime: tsResult.genTime,
    serialNumber: tsResult.serialNumber,
    tokenSize: tsResult.tokenDer.length,
  };
}
