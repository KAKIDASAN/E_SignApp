# Complete Sign Document Code Reference

This document contains the full source code for the digital signing engine.

---

## Architecture Overview

The signing system has two main services:

| Service | File | Purpose |
|---|---|---|
| **OOXML Signing** | `server/ooxmlSigningService.ts` | Signs `.docx` Word files using ECMA-376 XMLDSig + XAdES-EPES |
| **PDF/CMS Signing** | `server/documentSigningService.ts` | Signs any file using PKCS#7 CMS SignedData |
| **Staff Sign Portal** | `server/routers.ts` → `staffPki.signWithStoredKey` | Server-side signing using stored encrypted private key |

**Key principle:** All private keys are stored **server-side**, AES-256 encrypted. They are decrypted in memory only during signing and never sent to the client.

---

## Part 1: OOXML Signing Engine (`ooxmlSigningService.ts`)

### How it works (15 steps)

```
STEP 1:  Load P12 → extract certificate chain (User → Intermediate → Root)
STEP 2:  Open DOCX ZIP and apply ALL pre-sign mutations:
           2a. Strip w:compat from word/settings.xml
           2b. Add digital-signature/origin to _rels/.rels
           2c. Add sig content types to [Content_Types].xml
           2d. Add _xmlsignatures/origin.sigs (empty)
           2e. Add _xmlsignatures/_rels/.rels
STEP 3:  Parse [Content_Types].xml → build part → ContentType map
STEP 4:  Compute per-part SHA-256 digests for the Manifest
           - .rels parts: RelationshipTransform + W3C C14N
           - XML parts: W3C C14N only
           - Binary parts: raw bytes
           - EXCLUDE: [Content_Types].xml, _xmlsignatures/*
STEP 5:  Build idPackageObject (Manifest + SignatureProperties/mdssi:SignatureTime)
STEP 6:  Build idOfficeObject (dssi:SignatureInfoV1 with signer details)
STEP 7:  Build XAdES QualifyingProperties Object (xd:SignedProperties)
STEP 8:  Compute Object digests:
           - #idPackageObject: C14N of entire <Object>
           - #idOfficeObject:  C14N of entire <Object>
           - #idSignedProperties: C14N of <xd:SignedProperties> ONLY (not the wrapper)
STEP 9:  Build SignedInfo with EXACTLY 3 References
STEP 10: Sign C14N-canonicalized SignedInfo with RSA-SHA256
STEP 11: Build KeyInfo with full X.509 chain (User → Intermediate → Root)
STEP 12: Request RFC 3161 timestamp from FreeTSA → embed in UnsignedProperties
STEP 13: Assemble sig1.xml
STEP 14: Add sig1.xml to _xmlsignatures/ (LAST ZIP operation — no more changes)
STEP 15: Generate signed DOCX buffer
```

### sig1.xml Structure

```xml
<?xml version="1.0" encoding="UTF-8"?>
<Signature Id="idPackageSignature"
  xmlns="http://www.w3.org/2000/09/xmldsig#"
  xmlns:dssi="http://schemas.microsoft.com/office/2006/digsig"
  xmlns:mdssi="http://schemas.openxmlformats.org/package/2006/digital-signature"
  xmlns:xd="http://uri.etsi.org/01903/v1.3.2#">

  <!-- EXACTLY 3 References — part digests go in Manifest, NOT here -->
  <SignedInfo>
    <CanonicalizationMethod Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/>
    <SignatureMethod Algorithm="http://www.w3.org/2001/04/xmldsig-more#rsa-sha256"/>
    <Reference Type="...Object" URI="#idPackageObject">
      <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
      <DigestValue>BASE64_DIGEST</DigestValue>
    </Reference>
    <Reference Type="...Object" URI="#idOfficeObject">
      <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
      <DigestValue>BASE64_DIGEST</DigestValue>
    </Reference>
    <Reference Type="http://uri.etsi.org/01903#SignedProperties" URI="#idSignedProperties">
      <Transforms><Transform Algorithm="http://www.w3.org/TR/2001/REC-xml-c14n-20010315"/></Transforms>
      <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
      <DigestValue>BASE64_DIGEST</DigestValue>
    </Reference>
  </SignedInfo>

  <SignatureValue Id="idPackageSignature-signature-value">BASE64_RSA_SIGNATURE</SignatureValue>

  <!-- Full certificate chain: User → Intermediate → Root -->
  <KeyInfo>
    <X509Data>
      <X509Certificate>USER_CERT_BASE64</X509Certificate>
      <X509Certificate>INTERMEDIATE_CERT_BASE64</X509Certificate>
      <X509Certificate>ROOT_CERT_BASE64</X509Certificate>
    </X509Data>
  </KeyInfo>

  <!-- Object 1: Part digests (Manifest) + signing time -->
  <Object Id="idPackageObject">
    <Manifest>
      <Reference URI="/word/document.xml?ContentType=...">
        <Transforms><Transform Algorithm="c14n"/></Transforms>
        <DigestMethod Algorithm="sha256"/>
        <DigestValue>BASE64</DigestValue>
      </Reference>
      <!-- ... one Reference per signed part ... -->
    </Manifest>
    <SignatureProperties>
      <SignatureProperty Id="idSignatureTime" Target="#idPackageSignature">
        <mdssi:SignatureTime>
          <mdssi:Format>YYYY-MM-DDThh:mm:ssTZD</mdssi:Format>
          <mdssi:Value>2026-03-20T10:30:00+00:00</mdssi:Value>
        </mdssi:SignatureTime>
      </SignatureProperty>
    </SignatureProperties>
  </Object>

  <!-- Object 2: Office signer details (shown in Word's Details dialog) -->
  <Object Id="idOfficeObject">
    <SignatureProperties>
      <SignatureProperty Id="idOfficeV1Details" Target="#idPackageSignature">
        <dssi:SignatureInfoV1>
          <dssi:SetupID>{00000000-0000-0000-0000-000000000000}</dssi:SetupID>
          <dssi:SignatureText>John Smith</dssi:SignatureText>
          <dssi:SignatureImage/>
          <dssi:SignatureComments>Approved this document</dssi:SignatureComments>
          <dssi:SignatureType>1</dssi:SignatureType>
          <dssi:SignerInfo>
            <dssi:Name>John Smith</dssi:Name>
            <dssi:Title>Senior Engineer</dssi:Title>
            <dssi:EMail>john.smith@powerholding.com</dssi:EMail>
            <dssi:Organization>Power International Holding</dssi:Organization>
            <dssi:Location>Lusail City</dssi:Location>
          </dssi:SignerInfo>
          <dssi:ManifestHashAlgorithm>http://www.w3.org/2001/04/xmlenc#sha256</dssi:ManifestHashAlgorithm>
        </dssi:SignatureInfoV1>
      </SignatureProperty>
    </SignatureProperties>
  </Object>

  <!-- Object 3: XAdES QualifyingProperties (required for Word to show signature) -->
  <Object>
    <xd:QualifyingProperties Target="#idPackageSignature">
      <xd:SignedProperties Id="idSignedProperties">
        <xd:SignedSignatureProperties>
          <xd:SigningTime>2026-03-20T10:30:00+00:00</xd:SigningTime>
          <xd:SigningCertificate>
            <xd:Cert>
              <xd:CertDigest>
                <DigestMethod Algorithm="http://www.w3.org/2001/04/xmlenc#sha256"/>
                <DigestValue>SHA256_OF_CERT_DER_BASE64</DigestValue>
              </xd:CertDigest>
              <xd:IssuerSerial>
                <X509IssuerName>CN=Power International Holding CA</X509IssuerName>
                <X509SerialNumber>123456789</X509SerialNumber>
              </xd:IssuerSerial>
            </xd:Cert>
          </xd:SigningCertificate>
          <xd:SignaturePolicyIdentifier>
            <xd:SignaturePolicyImplied/>
          </xd:SignaturePolicyIdentifier>
          <xd:SignatureProductionPlace>
            <xd:City>Lusail City</xd:City>
          </xd:SignatureProductionPlace>
          <xd:SignerRole>
            <xd:ClaimedRoles>
              <xd:ClaimedRole>Senior Engineer</xd:ClaimedRole>
            </xd:ClaimedRoles>
          </xd:SignerRole>
        </xd:SignedSignatureProperties>
        <xd:SignedDataObjectProperties>
          <xd:CommitmentTypeIndication>
            <xd:CommitmentTypeId>
              <xd:Identifier>http://uri.etsi.org/01903/v1.2.2#ProofOfOrigin</xd:Identifier>
              <xd:Description>Approved this document</xd:Description>
            </xd:CommitmentTypeId>
            <xd:AllSignedDataObjects/>
          </xd:CommitmentTypeIndication>
        </xd:SignedDataObjectProperties>
      </xd:SignedProperties>
    </xd:QualifyingProperties>
  </Object>

  <!-- Object 4: RFC 3161 Timestamp (XAdES-T — only present if TSA responded) -->
  <Object>
    <xd:QualifyingProperties Target="#idPackageSignature">
      <xd:UnsignedProperties>
        <xd:UnsignedSignatureProperties>
          <xd:SignatureTimeStamp Id="idSignatureTimeStamp">
            <xd:EncapsulatedTimeStamp Encoding="http://uri.etsi.org/01903/v1.2.2#DER">
              BASE64_RFC3161_TOKEN
            </xd:EncapsulatedTimeStamp>
          </xd:SignatureTimeStamp>
        </xd:UnsignedSignatureProperties>
      </xd:UnsignedProperties>
    </xd:QualifyingProperties>
  </Object>

</Signature>
```

---

## Part 2: PDF/CMS Signing Engine (`documentSigningService.ts`)

### How it works

```
1. Decrypt private key from AES-256 encrypted storage
2. Load X.509 certificate from PEM
3. Compute SHA-256 hash of document
4. Create PKCS#7 SignedData with:
   - Certificate (+ CA chain)
   - Authenticated attributes: contentType, messageDigest, signingTime
   - RSA-SHA256 signature over authenticated attributes
5. Request RFC 3161 timestamp from FreeTSA
6. Embed timestamp as unsigned attribute (OID 1.2.840.113549.1.9.16.2.14)
7. Return PKCS#7 base64 + metadata
```

---

## Part 3: Server-Side Signing Procedure (`staffPki.signWithStoredKey`)

This is the **centralized signing server** endpoint. Staff submit a document, the server signs it using their stored certificate and encrypted private key. **The private key never leaves the server.**

### Flow

```
1. Authenticate user (protectedProcedure — requires valid session)
2. Look up staff member by ctx.user.id
3. Load encryptedPrivateKey + certificatePem from database
4. Look up active CA from caRegistry → get CA cert PEM
5. Build P12 in memory: forge.pkcs12.toPkcs12Asn1(privKey, [userCert, caCert], password)
6. Download document from S3 using fileKey
7. Sign:
   - DOCX → signDocx() from ooxmlSigningService
   - PDF/other → signDocument() from documentSigningService
8. Upload signed document to S3
9. Record signing event in documentSignatures table
10. Return signed file download URL
```

### API Usage

```typescript
// From the client (StaffSignPortal.tsx):
const result = await trpc.staffPki.signWithStoredKey.mutate({
  fileKey: "uploads/document.docx",
  fileName: "contract.docx",
  fileType: "docx",
  reason: "Approved this document",
  location: "Lusail City, Qatar",
  tsaUrl: "https://freetsa.org/tsr",
});
// result.signedUrl — download URL for the signed document
// result.signerName — name from certificate CN
// result.certSerial — certificate serial number
// result.timestamped — true if RFC 3161 timestamp was embedded
```

---

## Part 4: Certificate Chain Structure

```
Power International Holding Root CA
  └── Power International Holding Intermediate CA (optional)
        └── Staff User Certificate (CN=John Smith, O=Power International Holding, C=QA)
```

All three certificates are embedded in the `<KeyInfo>/<X509Data>` section of sig1.xml. Word uses this chain to validate the certificate path. To make Word show "Valid Signature" (green), the Root CA certificate must be installed in the Windows **Trusted Root Certification Authorities** store on each user's machine.

---

## Part 5: Algorithms Used

| Component | Algorithm | Standard |
|---|---|---|
| Document hash | SHA-256 | NIST FIPS 180-4 |
| Signature | RSA-SHA256 | PKCS#1 v1.5 |
| Canonicalization | W3C Inclusive C14N | W3C REC-xml-c14n-20010315 |
| Certificate digest (XAdES) | SHA-256 | ETSI EN 319 132 |
| Timestamp hash | SHA-256 | RFC 3161 |
| Key encryption (storage) | AES-256-CBC | NIST FIPS 197 |
| Key size | RSA-2048 | NIST SP 800-57 |

---

## Part 6: Standards Compliance

| Standard | Status |
|---|---|
| ECMA-376 Part 2 §13 (OPC Digital Signatures) | ✅ Implemented |
| W3C XMLDSig (XML-Signature Syntax and Processing) | ✅ Implemented |
| ETSI EN 319 132 XAdES-EPES (XAdES Baseline B) | ✅ Implemented |
| ETSI EN 319 132 XAdES-T (with RFC 3161 timestamp) | ✅ Implemented |
| RFC 3161 (Internet X.509 PKI Time-Stamp Protocol) | ✅ Implemented |
| PKCS#7 / CMS (RFC 5652) | ✅ Implemented |
| X.509 v3 (RFC 5280) | ✅ Implemented |
| PKCS#12 (RFC 7292) | ✅ Implemented |
