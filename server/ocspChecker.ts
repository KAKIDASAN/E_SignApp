/**
 * OCSP Revocation Checker
 * Builds and sends OCSP requests to check certificate revocation status.
 * Returns Good, Revoked, or Unknown status.
 */
import forgeLib from "node-forge";
const forge = forgeLib;
import axios from "axios";

export type OcspStatus = "good" | "revoked" | "unknown" | "error";

export interface OcspResult {
  status: OcspStatus;
  responderUrl: string;
  checkedAt: string;
  revokedAt?: string;
  revokedReason?: string;
  error?: string;
}

/**
 * Check certificate revocation status via OCSP.
 * @param certPem - The certificate to check (PEM)
 * @param issuerPem - The issuer certificate (PEM)
 * @param ocspUrl - The OCSP responder URL
 */
export async function checkOcsp(
  certPem: string,
  issuerPem: string,
  ocspUrl: string
): Promise<OcspResult> {
  const checkedAt = new Date().toISOString();

  try {
    const cert = forge.pki.certificateFromPem(certPem);
    const issuer = forge.pki.certificateFromPem(issuerPem);

    // Build OCSP request using ASN.1
    const ocspRequest = buildOcspRequest(cert, issuer);
    const requestDer = forge.asn1.toDer(ocspRequest).getBytes();
    const requestBuffer = Buffer.from(requestDer, "binary");

    const response = await axios.post(ocspUrl, requestBuffer, {
      headers: {
        "Content-Type": "application/ocsp-request",
        "Accept": "application/ocsp-response",
      },
      responseType: "arraybuffer",
      timeout: 8000,
    });

    const responseBuffer = Buffer.from(response.data as ArrayBuffer);
    return parseOcspResponse(responseBuffer, checkedAt, ocspUrl);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return {
      status: "unknown",
      responderUrl: ocspUrl,
      checkedAt,
      error: `OCSP check failed: ${msg}`,
    };
  }
}

function buildOcspRequest(cert: forge.pki.Certificate, issuer: forge.pki.Certificate): forge.asn1.Asn1 {
  // Compute issuer name hash and issuer key hash using SHA-1
  const issuerNameDer = forge.asn1.toDer(forge.pki.distinguishedNameToAsn1(issuer.subject)).getBytes();
  const issuerKeyDer = forge.asn1.toDer(
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.BITSTRING, false,
      "\x00" + forge.asn1.toDer(forge.pki.publicKeyToAsn1(issuer.publicKey as forge.pki.rsa.PublicKey)).getBytes()
    )
  ).getBytes();

  const sha1 = forge.md.sha1.create();
  sha1.update(issuerNameDer);
  const issuerNameHash = sha1.digest().getBytes();

  const sha1Key = forge.md.sha1.create();
  sha1Key.update(issuerKeyDer.slice(2)); // skip tag+length of BIT STRING
  const issuerKeyHash = sha1Key.digest().getBytes();

  // CertID ::= SEQUENCE { hashAlgorithm, issuerNameHash, issuerKeyHash, serialNumber }
  const certId = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OID, false,
        forge.asn1.oidToDer("1.3.14.3.2.26").getBytes() // SHA-1
      ),
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.NULL, false, ""),
    ]),
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OCTETSTRING, false, issuerNameHash),
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.OCTETSTRING, false, issuerKeyHash),
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.INTEGER, false,
      forge.util.hexToBytes(cert.serialNumber)
    ),
  ]);

  // Request ::= SEQUENCE { reqCert CertID }
  const request = forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [certId]);

  // OCSPRequest ::= SEQUENCE { tbsRequest TBSRequest }
  // TBSRequest ::= SEQUENCE { requestList SEQUENCE OF Request }
  return forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
    forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [
      forge.asn1.create(forge.asn1.Class.UNIVERSAL, forge.asn1.Type.SEQUENCE, true, [request]),
    ]),
  ]);
}

function parseOcspResponse(buffer: Buffer, checkedAt: string, responderUrl: string): OcspResult {
  try {
    const asn1 = forge.asn1.fromDer(forge.util.createBuffer(buffer.toString("binary")));
    const values = asn1.value as forge.asn1.Asn1[];

    // OCSPResponse ::= SEQUENCE { responseStatus, responseBytes [0] EXPLICIT OPTIONAL }
    if (!values || values.length < 1) {
      return { status: "unknown", responderUrl, checkedAt, error: "Empty OCSP response" };
    }

    const responseStatus = (values[0]?.value as string)?.charCodeAt(0) ?? -1;
    // 0 = successful
    if (responseStatus !== 0) {
      return { status: "unknown", responderUrl, checkedAt, error: `OCSP response status: ${responseStatus}` };
    }

    if (values.length < 2) {
      return { status: "unknown", responderUrl, checkedAt, error: "No response bytes" };
    }

    // responseBytes [0] EXPLICIT SEQUENCE { responseType OID, response OCTET STRING }
    const responseBytes = values[1];
    const rbContent = (responseBytes?.value as forge.asn1.Asn1[])?.[0];
    if (!rbContent) return { status: "unknown", responderUrl, checkedAt };

    const rbValues = rbContent.value as forge.asn1.Asn1[];
    if (!rbValues || rbValues.length < 2) return { status: "unknown", responderUrl, checkedAt };

    // The second element is the OCTET STRING containing BasicOCSPResponse
    const basicResponseDer = rbValues[1]?.value as string;
    if (!basicResponseDer) return { status: "unknown", responderUrl, checkedAt };

    const basicAsn1 = forge.asn1.fromDer(forge.util.createBuffer(basicResponseDer));
    const basicValues = basicAsn1.value as forge.asn1.Asn1[];
    if (!basicValues) return { status: "unknown", responderUrl, checkedAt };

    // BasicOCSPResponse ::= SEQUENCE { tbsResponseData, signatureAlgorithm, signature, certs }
    const tbsData = basicValues[0];
    if (!tbsData) return { status: "unknown", responderUrl, checkedAt };

    // TBSResponseData ::= SEQUENCE { version, responderID, producedAt, responses, ... }
    const tbsValues = tbsData.value as forge.asn1.Asn1[];
    if (!tbsValues) return { status: "unknown", responderUrl, checkedAt };

    // Find responses (SEQUENCE OF SingleResponse)
    let responsesSeq: forge.asn1.Asn1 | undefined;
    for (const v of tbsValues) {
      if (v.tagClass === forge.asn1.Class.UNIVERSAL && v.type === forge.asn1.Type.SEQUENCE) {
        const inner = (v.value as forge.asn1.Asn1[])?.[0];
        if (inner?.tagClass === forge.asn1.Class.UNIVERSAL && inner.type === forge.asn1.Type.SEQUENCE) {
          responsesSeq = v;
          break;
        }
      }
    }

    if (!responsesSeq) return { status: "unknown", responderUrl, checkedAt };

    const singleResponse = (responsesSeq.value as forge.asn1.Asn1[])?.[0];
    if (!singleResponse) return { status: "unknown", responderUrl, checkedAt };

    // SingleResponse ::= SEQUENCE { certID, certStatus, thisUpdate, nextUpdate }
    const srValues = singleResponse.value as forge.asn1.Asn1[];
    if (!srValues || srValues.length < 2) return { status: "unknown", responderUrl, checkedAt };

    const certStatus = srValues[1];
    // certStatus: [0] good, [1] revoked, [2] unknown
    const statusTag = certStatus?.type ?? -1;

    if (certStatus?.tagClass === forge.asn1.Class.CONTEXT_SPECIFIC) {
      if (statusTag === 0) {
        return { status: "good", responderUrl, checkedAt };
      } else if (statusTag === 1) {
        // RevokedInfo ::= SEQUENCE { revocationTime, revocationReason [0] OPTIONAL }
        let revokedAt: string | undefined;
        try {
          const revokedValues = certStatus.value as forge.asn1.Asn1[];
          const revTimeRaw = revokedValues?.[0]?.value as string;
          if (revTimeRaw) {
            revokedAt = `${revTimeRaw.slice(0, 4)}-${revTimeRaw.slice(4, 6)}-${revTimeRaw.slice(6, 8)}T${revTimeRaw.slice(8, 10)}:${revTimeRaw.slice(10, 12)}:${revTimeRaw.slice(12, 14)}Z`;
          }
        } catch { /* ignore */ }
        return { status: "revoked", responderUrl, checkedAt, revokedAt };
      } else {
        return { status: "unknown", responderUrl, checkedAt };
      }
    }

    return { status: "unknown", responderUrl, checkedAt };
  } catch (err) {
    return {
      status: "unknown",
      responderUrl,
      checkedAt,
      error: `OCSP parse error: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
