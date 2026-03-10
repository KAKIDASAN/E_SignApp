# Enterprise PKI + Digital Signature Platform TODO

## Phase 1: Database Schema (New Tables)
- [x] keyVault table (id, userId, keyName, keyType, publicKey, encryptedPrivateKey, algorithm, keySize, createdAt)
- [x] pkiCertificates table (id, userId, subject, issuer, serialNumber, certPem, keyVaultId, isCA, parentCaId, validFrom, validTo, status, certType, createdAt)
- [x] caRegistry table (id, name, type root/intermediate, certPem, encryptedPrivateKey, status, createdAt)
- [x] signedDocuments table (id, userId, originalFileUrl, signedFileUrl, certId, signerName, algorithm, timestampUsed, signedAt)
- [x] workflowTemplates table (id, name, type sequential/parallel, steps JSON, createdBy, createdAt)
- [x] workflowInstances table (id, templateId, documentId, status, currentStep, signers JSON, createdAt, completedAt)
- [x] apiKeys table (id, userId, name, keyHash, permissions JSON, lastUsed, expiresAt, createdAt)
- [x] webhooks table (id, userId, url, events JSON, secret, active, createdAt)
- [x] featureFlags table (id, featureName, enabled, updatedBy, updatedAt)
- [x] Run SQL migration for all new tables

## Phase 2: Backend Services
- [x] keyVaultService.ts — RSA/ECC key generation, AES-256 encryption, key listing/deletion
- [x] internalCaService.ts — Root CA creation, intermediate CA, user cert issuance, CRL generation
- [x] documentSigningService.ts — Sign PDF with cert (PKCS#7/PAdES), RFC3161 timestamp
- [x] Extended DB helpers for all new tables in db.ts

## Phase 3: tRPC Routers
- [x] keys router (generate, list, delete, export public key)
- [x] pki router (certificates list, import, delete, getDetails, CA create, issueCert, listCAs)
- [x] signing router (upload, sign, listSigned, download)
- [x] workflows router (createTemplate, startWorkflow, listInstances, getById, updateStatus)
- [x] compliance router (generateReport)
- [x] apiKeys router (create, list, revoke)
- [x] webhooks router (create, list, delete)
- [x] admin router (listFeatureFlags, updateFeatureFlag, listUsers, deleteUser)

## Phase 4: Frontend Pages
- [x] Dashboard — updated stats (total certs, signed docs, validated docs, active users)
- [x] Key Generator page — RSA/ECC key generation form with size selector
- [x] Key Vault page — list stored keys with role-based access
- [x] PkiCertificates page — list all certs with status badges
- [x] Internal CA page — Root CA + Intermediate CA creation, cert issuance
- [x] Sign Document page — upload PDF + select cert + sign
- [x] Signed Documents page — list and download signed documents
- [x] Workflows page — create/manage multi-party signing workflows
- [x] Compliance Reports page — generate and download reports
- [x] API Keys page — create/revoke API keys
- [x] Webhooks page — register/manage webhooks
- [x] Admin Settings page — feature flags, platform info, security policy
- [x] DashboardLayout — updated sidebar with PKI, Signing, and Admin navigation groups

## Phase 5: Tests & Delivery
- [x] 18 vitest tests passing (auth.logout + cryptoService)
- [x] Checkpoint saved

## Bug Fixes
- [x] Fix certificates.getMine query returning undefined data on /certificates page
- [x] Fix dashboard API errors: create new tables (validationDocuments, validationResults, signatureRecords)
- [x] Fix Home.tsx navigate-in-render React error
- [x] Fix Workflows.tsx type errors and procedure name mismatches
- [x] Fix ApiKeys.tsx field name mismatch (keyName → name)
- [x] Fix WebhooksPage.tsx field name mismatch (status → active)
- [x] Fix AdminSettings.tsx field name mismatch (flagName → featureName)

## Bug Fixes (Round 3)
- [x] Fix /certificates page: PEM header type error — added server-side PEM type validation with clear error messages and client-side inline pre-validation in PkiCertificates.tsx
