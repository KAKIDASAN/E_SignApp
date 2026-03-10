# Digital Signature Validation Platform TODO

## Phase 1: Database Schema
- [x] validationDocuments table (id, filename, fileUrl, fileKey, fileSize, mimeType, uploadedBy, createdAt)
- [x] validationResults table (id, documentId, overallScore, isValid, signerCount, validatedAt, rawReport JSON)
- [x] signatureRecords table (id, validationId, signerName, signerEmail, issuer, serialNumber, validFrom, validTo, sigAlgorithm, ocspStatus, timestampPresent, timestampTime, tsaName, integrityValid, certTrusted, certChain JSON)
- [x] auditLogs table (reuse existing)
- [x] Run SQL migration to CREATE new tables in the live database (validationDocuments, validationResults, signatureRecords)

## Phase 2: Backend Validation Engine
- [ ] pdfSignatureExtractor.ts — extract /ByteRange + /Contents from PDF, return raw PKCS#7 DER buffers
- [ ] pkcs7Parser.ts — parse PKCS#7 CMS SignedData using node-forge, extract SignerInfo, certificates, timestamps
- [ ] x509Analyzer.ts — parse X.509 cert: subject, issuer, serial, validity, algorithm, AIA, SAN, key usage
- [ ] ocspChecker.ts — build OCSP request, send to responder URL, parse response (Good/Revoked/Unknown)
- [ ] timestampValidator.ts — extract RFC 3161 TSTInfo from unsigned attributes, validate TSA signature
- [ ] signatureIntegrityChecker.ts — recompute document hash over ByteRange, verify PKCS#7 signature
- [ ] certChainBuilder.ts — build certificate chain from embedded certs, check trust anchors
- [ ] validationOrchestrator.ts — orchestrate all checks, compute score 0-100, return full report

## Phase 3: tRPC Routers
- [ ] validation router: upload, validate, getReport, listReports, deleteReport
- [ ] certificates router: getCertDetails, getChain
- [ ] auditLogs router: list with filters

## Phase 4: Frontend Pages
- [ ] Dashboard — stats cards, recent validations, score distribution chart
- [ ] Upload & Validate — drag-drop PDF, live progress steps, immediate result
- [ ] Validation Report — full professional report with all sections
- [ ] Certificate Viewer — X.509 details, chain visualization, trust status
- [ ] Signature Details — per-signature breakdown with OCSP and timestamp
- [ ] Audit Logs — filterable/sortable grid
- [ ] Alt+F1 help overlay across all pages

## Phase 5: Tests
- [ ] Vitest tests for pdfSignatureExtractor
- [ ] Vitest tests for pkcs7Parser
- [ ] Vitest tests for x509Analyzer
- [ ] Vitest tests for ocspChecker
- [ ] Vitest tests for validationOrchestrator scoring
