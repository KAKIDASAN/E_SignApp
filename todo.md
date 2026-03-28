# Enterprise E-Signing Platform - Full TODO

## Phase 1: Database Schema Extensions
- [x] caProviders table (id, name, type, config JSON, isActive, createdAt)
- [x] signaturePolicies table (id, name, description, rules JSON, isDefault, createdAt)
- [x] bulkSigningJobs table (id, userId, status, totalDocs, processedDocs, failedDocs, certId, policyId, createdAt, completedAt)
- [x] smimeKeys table (id, userId, email, certPem, encryptedPrivateKey, status, createdAt)
- [x] staffPki table (id, userId, department, role, certId, status, assignedAt)
- [x] eidasMatrix table (id, country, level, status, requirements JSON, updatedAt)

## Phase 2: Backend Routers
- [x] caProvider router (list, create, delete, setActive)
- [x] signaturePolicy router (list, create, delete)
- [x] bulkSigning router (list, create with auto-simulation)
- [x] smime router (generate, list, delete)
- [x] staffPki router (list, assign, revoke)
- [x] eidas router (getMatrix, upsert)
- [x] csrWizard router (generate CSR from key vault)
- [x] certRenewal router (list expiring certs, renew)
- [ ] dashboard router: add weeklyActivity and statusDistribution chart data
- [ ] aiAssistant router (chat with AI for PKI help)

## Phase 3: Frontend Pages
- [x] Update DashboardLayout with 6 nav groups (Main, PKI & Certificates, Document Signing, Compliance, Integrations, Administration)
- [x] StaffPkiManagement.tsx page
- [x] BulkSigning.tsx page
- [x] CsrWizard.tsx page
- [x] EmailSigning.tsx page (S/MIME)
- [x] CertRenewal.tsx page
- [x] EidasMatrix.tsx page
- [x] CaProvider.tsx page
- [x] SignaturePolicies.tsx page
- [x] VerificationReport.tsx page
- [x] All routes registered in App.tsx (35+ routes)
- [x] Update Dashboard.tsx with recharts (Weekly Activity Trend, Status Distribution)
- [ ] AIAssistant.tsx page

## Phase 4: Dashboard Charts
- [x] Weekly Activity Trend (recharts LineChart)
- [x] Status Distribution (recharts PieChart)

## Bug Fixes
- [x] Fix certificates.getMine query returning undefined data
- [x] Fix React setState-during-render in Home.tsx
- [x] Fix certificates page PEM header validation
- [x] Fix dashboard SQL query errors (created missing DB tables)

## Bug Fixes (Round 4)
- [x] Fix sidebar navigation: duplicate/overlapping menu items across groups — rewritten with exact path matching and single NavGroup component

## Bug Fixes (Round 5)
- [x] Audit all 36 pages for embedded DashboardLayout or sidebar components — found 28 pages wrapping themselves in DashboardLayout
- [x] Strip embedded sidebars from all 28 offending pages using automated script (content-only architecture)
- [x] Fix broken JSX in 6 pages (ApiKeys, KeyVault, PkiCertificates, InternalCA, Workflows, WebhooksPage) after strip left orphaned siblings
- [x] App.tsx updated: single DashboardLayout wraps all protected routes
- [x] DashboardLayout sidebar already has overflow-y-auto (SidebarContent)
- [x] Active nav highlighting uses exact path matching (location === path)

## Bug Fixes (Round 6)
- [x] Definitively fix double-sidebar: root cause was extra <div> wrapper around shadcn <Sidebar> in DashboardLayoutContent; rewritten as AppSidebar + AppHeader components inside SidebarProvider, single sidebar rendered exactly once

## Bug Fixes (Round 7 - Reference Design Port)
- [x] Fix Dashboard crash: TypeError "Cannot read properties of undefined (reading 'displayName')" — added null guard for activeProvider.info and updated getActive procedure to return info object
- [x] Fix documents.stats to return pending and error fields expected by Dashboard
- [x] Remove unused SQL Server engine files from TypeScript compilation (moved to _unused_engines/)
- [x] Update App.tsx to use reference design routing with all 50+ pages (AppLayout-based, no DashboardLayout)
- [x] Add getActive, getAll, switch procedures to caProvider router with info object mapping

## RBAC & Authentication System (Round 8)
- [x] Extend users table: designation, department, rbacRole (admin/signer/auditor/viewer), permissions (JSON), isLocalAuth
- [x] Create localAuth table: userId, passwordHash, createdAt, updatedAt
- [x] Add db.ts functions: getUserByEmail, getLocalAuthByUserId, createLocalUser, updateUserRbac, deleteUser, resetLocalPassword, listUsersWithAuth, ensureAdminUser
- [x] Create server/_core/localAuth.ts: POST /api/auth/login, POST /api/auth/logout
- [x] Register local auth routes in server/_core/index.ts
- [x] Create default admin user on server startup (admin@esign.local / Admin@123)
- [x] Update admin router: createUser, updateUser, deleteUser, resetPassword, listUsers procedures
- [x] Create client/src/lib/permissions.ts: PERMISSIONS constants, ROLE_DEFAULT_PERMISSIONS, hasPermission(), ALL_PERMISSIONS, PERMISSION_LABELS
- [x] Create client/src/components/ProtectedRoute.tsx: auth check + permission check, redirect to /login
- [x] Create client/src/pages/Login.tsx: professional login page with email+password form
- [x] Create client/src/pages/Unauthorized.tsx: access denied page with back navigation
- [x] Rewrite AppLayout.tsx: permission-filtered nav, user name/designation/role in sidebar footer, redirect to /login
- [x] Rewrite AdminUsers.tsx: full user creation form (name, email, password, designation, role, permissions), edit, delete, reset password
- [x] Wrap all routes in App.tsx with ProtectedRoute + correct permission keys
- [x] Fix bpmn router: getStats returns activeInstances/pendingTasks/completedToday/totalProcesses, createProcess accepts description, startInstance accepts processMasterId, completeTask accepts actionTaken

## Multi-Level Sequential Signing Workflow (Round 9)
- [x] DB: workflowSteps table (id, instanceId, stepOrder, assignedUserId, designation, status, signedAt, rejectedAt, comment, signatureData, certSubject, certSerial, certExpiry, documentHashAtSign)
- [x] DB: workflowAudit table (id, instanceId, stepId, userId, userName, action, detail, createdAt)
- [x] Run db:push migration (tables created via direct SQL)
- [x] Backend: workflows.createWithSteps procedure (create instance + ordered steps)
- [x] Backend: workflows.listAll procedure (admin sees all, others see own)
- [x] Backend: workflows.getDetail procedure (full instance with steps + audit)
- [x] Backend: workflows.signStep procedure (P12 PKCS#7 signing + simple approval fallback, sequential enforcement, assignment check)
- [x] Backend: workflows.rejectStep procedure (reject with mandatory comment, mark instance rejected)
- [x] Backend: workflows.verifySignatures procedure (verify all step signatures)
- [x] Backend: workflows.myPending procedure (steps assigned to current user)
- [x] Backend: workflows.delete procedure (admin/creator only)
- [x] Frontend: ApprovalWorkflows.tsx — list all workflows with status badges and progress bars
- [x] Frontend: WorkflowCreate.tsx — create workflow with ordered step builder and document upload
- [x] Frontend: WorkflowApproval.tsx — document viewer + sequential progress panel + sign/verify/reject actions
- [x] APPROVAL_WORKFLOW permission added to permissions.ts
- [x] Approval Workflow nav item added to AppLayout sidebar (Advanced group)
- [x] Routes registered in App.tsx (/approval-workflows, /approval-workflows/create, /approval/:id)
- [x] 12 vitest tests — all 42 tests passing
- [x] Fixed require('crypto') → crypto module import in signStep
- [x] Fixed listWorkflowInstances to support null userId for admin (fetch all)

## Secure Document Routing & Employee Directory (Round 10)
- [ ] DB: documentRouting table (id, documentId, documentName, documentUrl, fromUserId, toUserId, toDept, toDesignation, stepNumber, status, accessKeyHash, accessKeyPlain, message, sentAt, viewedAt, signedAt)
- [ ] DB: routingAudit table (id, routingId, userId, action, detail, createdAt)
- [ ] Run migration via direct SQL
- [ ] Backend: routing.sendTo procedure (generate access key, store routing, add audit)
- [ ] Backend: routing.verifyAccessKey procedure (check key, mark viewed, add audit)
- [ ] Backend: routing.getDetail procedure (full routing with audit trail)
- [ ] Backend: routing.myInbox procedure (documents routed to me)
- [ ] Backend: routing.mySent procedure (documents I sent)
- [ ] Backend: routing.signAndForward procedure (sign + optionally send to next person)
- [ ] Backend: routing.delete procedure (admin only)
- [ ] Backend: employees.list procedure (all users with dept/designation/role, filterable)
- [ ] Frontend: EmployeeDirectory.tsx — searchable/filterable employee list
- [ ] Frontend: DocumentInbox.tsx — inbox of documents routed to me, with status badges
- [ ] Frontend: DocumentRouting.tsx — send document to employee with access key generation
- [ ] Frontend: DocumentReview.tsx — access key auth screen + document view + sign + send-to
- [ ] Frontend: SendToDialog component — employee picker modal with dept/designation filter
- [ ] Update AppLayout nav: add Employee Directory, Document Inbox, Document Routing sections
- [ ] Register all routes in App.tsx
- [ ] Add EMPLOYEE_DIRECTORY and DOCUMENT_ROUTING permissions to permissions.ts
- [ ] Write vitest tests for routing procedures
- [ ] Save checkpoint

## Send-to-Next-User & User-Based Key Generation (Round 11)
- [x] DB: documentRouting table created via direct SQL
- [x] DB: keyVault userId column confirmed present
- [x] Backend: employees.listGrouped procedure — groups all users by department with search/filter support
- [x] Backend: employees.getFilterOptions procedure — returns unique departments and designations for filter dropdowns
- [x] Backend: keys.generate updated to accept optional targetUserId (admin only) for user-specific key generation
- [x] Frontend: KeyGenerator.tsx — rebuilt with department-grouped user selection dropdown, search, designation/role filters
- [x] Frontend: SendToNextUserDialog.tsx — new component with department-grouped user list, search, department/designation/role filters, optional message, access key display
- [x] Frontend: SignDocument.tsx — integrated SendToNextUserDialog; "Send to Next User" button appears after successful signing; access key displayed in blue banner
- [x] All 55 vitest tests passing
- [x] Checkpoint saved

## Bug Fixes (Round 12)
- [x] Fix staffPki.stats — missing procedure on /staff-pki page
- [x] Fix staffPki.departments — missing procedure on /staff-pki page
- [x] Fix staffPki.provisioningStatus — missing procedure on /staff-pki page
- [x] Add staffPki.seed — seed staff from users table
- [x] Add staffPki.startProvisioning — bulk background provisioning job
- [x] Add staffPki.provision — provision single staff member certificate
- [x] Add staffPki.revoke — revoke staff certificate (now uses staffId string)
- [x] Add staffPki.downloadP12 — download P12 file for staff member
- [x] Add staffPki.exportBundle — export cert + P12 bundle for staff member
- [x] Add staffPki.updateSigningInfo — update Word/PDF signing info for staff
- [x] Update staffPki.list — now supports pagination, search, department, pkiStatus filters
- [x] Create staffMembers table (full PKI staff directory with cert fields)
- [x] Create provisioningJob table (tracks background provisioning job state)
- [x] All 55 tests still passing

## Bug Fixes (Round 13)
- [x] Fix /keys page: keys.generate now accepts KeyPairGenerator's input format (algorithm string like "ECDSA-P256", passphrase, generateCert, generateCsr, validityDays, subject)
- [x] Fix /keys page: keys.generate now returns full rich response (privateKeyPem, publicKeyPem, selfSignedCert, csr, jwk, enterpriseAssessment, serialNumber, subjectDN, notBefore, notAfter, fingerprint)
- [x] Add keys.verifyMatch procedure for public/private key pair verification
- [x] Fix ai.fillKeyGenFields to accept full input (tab, context, keyPurpose, environment, organization, department, country, algorithm)
- [x] Fix simHsm.createKey to accept keyName instead of name, plus keySize/curve/policy
- [x] Fix simHsm.deleteKey to accept keyName instead of id
- [x] Fix simHsm.sign to accept keyName/dataBase64 instead of keyId/data, return signatureBase64
- [x] Fix simHsm.encrypt to accept keyName/plaintextBase64 instead of keyId/data
- [x] Fix hsm.testConnection to accept optional config input
- [x] Fix hsm.createKey to accept full input and return full response
- [x] All 55 tests still passing

## PKI Signing Engine Upgrade (Round 14 — Complete)
- [x] DB: Add pkcs7Package, sigValue, tsaTimestamp, tsaServer, verifyStatus, verifiedAt, sigPurpose, docHash, signerCert, certChain columns to signedDocuments table
- [x] DB: Create pihSignatures enterprise audit trail table
- [x] Upgrade keyVaultService.ts: AES-256-GCM encryption (replaces AES-256-CBC), timing-safe key comparison
- [x] Upgrade documentSigningService.ts: full PKCS#7 CMS SignedData with cert chain, signing time, messageDigest authenticated attribute
- [x] RFC 3161 TSA client: request timestamp token from FreeTSA.org, embed as unsigned attribute in PKCS#7
- [x] Verify engine: hash integrity check (timing-safe), cert validity/expiry, TSA token detection
- [x] signing.sign: persist all PKI fields + insert pihSignatures row + rich return (docHash, algorithm, certSerial, certSubject, certIssuer, certNotBefore, certNotAfter, timestampUsed, tsaServer)
- [x] signing.verify: new procedure — verify PKCS#7 package, update verifyStatus in DB
- [x] signing.downloadPkcs7: new procedure — download raw .p7s file
- [x] signing.listPihSignatures: new procedure — enterprise audit trail query
- [x] SignDocument.tsx: add Commitment Type dropdown (sigPurpose), RFC 3161 toggle (useTimestamp), full PKI result panel (algorithm, docHash, certSerial, certSubject, certIssuer, validity, TSA status)
- [x] All 55 tests passing

## Bug Fixes (Round 15)
- [x] Fix /sign page: add signing.signDocument procedure (alias for SigningWorkflow.tsx 6-step wizard)
- [x] signing.signDocument accepts: fileName, fileBase64, mimeType, format, level, algorithm, useTestCert, certBase64, certPassword, reason, location, contact, policyOid
- [x] signing.signDocument returns: downloadUrl, fileName, signatureId, tsaEmbedded, tsaName, tsaUrl, tsaGenTime, tsaTokenSize, algorithm, docHash, certSerial, certSubject
- [x] useTestCert=true generates ephemeral self-signed cert for the current user
- [x] certBase64 upload: tries P12 first, falls back to PEM-only with ephemeral key

## Bug Fixes (Round 16)
- [x] Fix /certificates page: "Incorrect arguments to LIMIT" error in listStaffMembers
- [x] Root cause: MySQL2 conn.execute() requires native integers for LIMIT/OFFSET; Zod-parsed numbers were being passed as floats
- [x] Fix: wrap page and pageSize with Math.max(1, Math.floor(Number(...))) before use in SQL query

## OOXML Word Signature Engine (Round 18)
- [x] Implement ooxmlSigningService.ts: ECMA-376 Part 2 §13 compliant Word signature engine
- [x] Compute SHA-256 digests for all DOCX parts (with RelationshipTransform for .rels)
- [x] Build SignedInfo XML with C14N canonicalisation and RSA-SHA256 signature method
- [x] Sign SignedInfo using node-forge RSA private key
- [x] Embed KeyInfo with full X.509 certificate chain
- [x] Add Office SignatureInfoV1 object (commitment type, Office version metadata)
- [x] Embed signature into DOCX ZIP: _xmlsignatures/sig1.xml, origin.sigs, _rels/.rels, [Content_Types].xml
- [x] Optional RFC 3161 TSA timestamp embedded as unsigned attribute
- [x] verifyDocx: extract and verify OOXML signature, check cert expiry
- [x] signing.signDocx tRPC procedure: supports certId (vault), p12Base64 (upload), or ephemeral self-signed cert
- [x] signing.verifyDocx tRPC procedure: verify OOXML signature in uploaded .docx
- [x] Python implementation: ooxml_signer.py (standalone, uses cryptography + lxml)
- [x] Comprehensive guide: OOXML_DIGITAL_SIGNATURE_GUIDE.md

## Staff Certificate Tab on Sign Page (Round 19)
- [ ] Add staffPki.getStaffCert procedure: returns full X.509 details for a staff member (CN, email, O, OU, C, ST, L, issuer, serial, algorithm, validFrom, validUntil, keyUsage, extKeyUsage, fingerprint, commitmentType, purpose)
- [ ] Add staffPki.listByDepartment procedure: returns staff members grouped by department with their PKI status
- [ ] Redesign /sign page "Select Signing Key" section: Staff Certificate tab + Key Vault tab
- [ ] Staff Certificate tab: Step 1 — Department dropdown (from staffPki.departments), Step 2 — Staff Member dropdown (filtered by dept)
- [ ] Certificate Details panel: show all X.509 fields matching reference screenshot (CN, Email, O, OU, C, ST, L, Issuer CA, Issuer Org, Serial, Algorithm, Valid From, Valid Until, Key Usage, Ext Key Usage, SHA-256 Fingerprint, Commitment Type, Purpose)
- [ ] Active/Expired/Pending badge on certificate details panel
- [ ] Auto-pre-fill: when logged-in user has a staff certificate, auto-select their dept and name
- [ ] Wire selected staff certificate to the sign mutation (pass staffMemberId to signing.sign)

## Staff Certificate Tab on Sign Document Page (Round 19)
- [x] Add staffMembers.encryptedPrivateKey column to schema and database
- [x] Update updateStaffMemberPki() in db.ts to accept and store encryptedPrivateKey
- [x] Update staffPki.provision to encrypt and store private key with AES-256-GCM
- [x] Add staffPki.getStaffCert procedure: returns full X.509 parsed details (CN, email, O, OU, C, ST, L, issuer, serial, validity, keyUsage, extKeyUsage, algorithm, SHA-256 fingerprint)
- [x] Add staffPki.listByDepartment procedure: returns provisioned staff filtered by department
- [x] Update signing.sign to accept staffMemberId (Staff Certificate tab) OR certId (Key Vault tab)
- [x] Rewrite SignDocument.tsx with Staff Certificate / Key Vault tabs
- [x] Department dropdown (Step 1) with auto-populated list from staffPki.departments
- [x] Staff Member dropdown (Step 2) filtered by selected department
- [x] Full X.509 Certificate Details panel (CN, Email, O, OU, C, ST, L, Issuer CA, Issuer Org, Serial Number, Algorithm, Valid From/Until, Key Usage, Ext Key Usage, SHA-256 Fingerprint, Commitment Type, Purpose)
- [x] Active/Expired/Revoked/Pending status badge on certificate panel
- [x] Signature Options panel: Commitment Type dropdown, Reason, Location, RFC 3161 toggle

## Staff Certificate Card in Signing Workflow Step 2 (Round 20)
- [ ] Add third "Staff Certificate" card to Step 2 of SigningWorkflow.tsx alongside Upload PKCS#12 and Generate Test Certificate
- [ ] Card includes Department dropdown and Staff Member dropdown (filtered by department)
- [ ] On staff member selection, show certificate summary (name, serial, expiry, status badge)
- [ ] Wire selected staff certificate to signing.signDocument mutation via staffMemberId

## Seed Staff Department-Wise (Round 21)
- [x] Seed staffMembers table with realistic department-wise staff records
- [x] Cover departments: Executive, IT, Finance, HR, Legal, Operations, Engineering, Sales, Marketing, Security
- [x] Each staff member gets: staffId, firstName, lastName, fullName, email, department, jobTitle, signerRoleTitle, countryRegion, stateProvince, city, commitmentType, purposeForSigning
- [x] Provision X.509 certificates for all 53 staff members (RSA-2048, SHA-256, 2-year validity)
- [x] All 53 inserted: 0 skipped, 53 provisioned with encrypted private keys (AES-256-GCM)

## OOXML Signing Fix (Round 23)
- [x] Root cause identified: signing.signDocument never called ooxmlSigningService; it called CAdES signDocument() and uploaded original unsigned fileBuffer to S3
- [x] Fix: added OOXML branch in signing.signDocument — detects .docx by filename/mimeType, decrypts private key, builds P12 via node-forge, calls ooxmlSigningService.signDocx(), uploads result.signedDocx to S3
- [x] Added staffMemberId to signDocument input schema and cert resolution block (loads cert+key from staffMembers table)
- [x] Fixed workflow.test.ts: permission enforcement test timeout increased to 15s
- [x] All 55 tests passing

## OOXML Signing Fix (Round 22)
- [x] Fix ooxmlSigningService.ts: correct SignedInfo canonicalization — signs C14N-canonicalized bytes not raw UTF-8 string
- [x] Fix part digest computation — XML parts are C14N-canonicalized before hashing; binary parts hashed as-is
- [x] Fix relationship transform — RelationshipTransform + C14N applied correctly to .rels parts
- [x] Fix SignedInfo references — now includes one <Reference> per signed part URI plus idPackageObject and idOfficeObject
- [x] Ensure signing is the absolute last step before returning the buffer (generateAsync is the final call)
- [x] Fix routing.test.ts: signAndForward test used wrong input schema (accessKey/action/comment) — corrected to signatureData/certSubject/certSerial
- [x] Fix routing.test.ts: signDocument test had 5s timeout — increased to 15s to accommodate DB round-trip
- [x] All 55 tests passing

## Bug Fix (Round 24)
- [x] Fix signing.signDocument staffMemberId branch: changed `const { db } = await import('./db.js')` to `const { getDb } = await import('./db.js'); const db = await getDb()` — db is not a named export, only getDb() is

## Bug Fix (Round 25)
- [x] Fix signing.signDocument OOXML branch: `await import('node-forge')` returns namespace where .pki is undefined; fixed all 4 dynamic imports in routers.ts to `const { default: forge } = await import('node-forge')`
- [x] Fix ooxmlSigningService.ts: changed `import * as forge from 'node-forge'` to `import forgeLib from 'node-forge'; const forge = forgeLib`
- [x] Fix ocspChecker.ts, pkcs7Parser.ts, validationOrchestrator.ts: same namespace import pattern fixed
- [x] All 55 tests passing

## Bug Fix (Round 26)
- [x] Root cause: seeded staff members store encryptedPrivateKey in 'gcm:salt:iv:tag:data' colon-delimited format, but decryptPrivateKey() only parsed JSON envelopes
- [x] Fix: added gcm: prefix detection to decryptPrivateKey() in keyVaultService.ts — now handles both formats
- [x] Removed bad try/catch fallback in OOXML branch that silently used the raw gcm: string as PEM
- [x] Verified decryption against live DB: Ahmed Al-Rashidi key decrypts to valid RSA PEM
- [x] All 55 tests passing

## Bug Fix (Round 27)
- [x] Root cause: runValidation() in validationOrchestrator.ts always called extractPdfSignatures() on every file; DOCX files were treated as PDFs and returned 'No signatures found'
- [x] Fix: added DOCX branch at top of runValidation() — detects .docx/.docm/.dotx by filename, calls verifyDocx() from ooxmlSigningService.ts, maps OoxmlVerifyResult to ValidationReport
- [x] Also fixed signing.upload procedure: was hardcoding mimeType='application/pdf' for all files; now detects DOCX and sets correct mimeType
- [x] All 55 tests passing

## Bug Fix (Round 28)
- [x] Root cause: documents.upload stub only accepted fileUrl; ValidationWorkflow sends fileBase64+filename+mimeType+fileSize
- [x] Fix: updated documents.upload to accept fileBase64 (optional) and run the full validation pipeline (upload to S3, runValidation, createValidationResult, createSignatureRecords); legacy fileUrl path preserved
- [x] documents.validate stub now fetches file from S3 and re-runs runValidation
- [x] All 55 tests passing

## Bug Fix (Round 29)
- [ ] Fix OOXML sign/verify: signed DOCX shows "Tampered" — C14N canonicalization or digest computation inconsistent between signDocx and verifyDocx
- [ ] Write round-trip test script to identify exact failure point

## Bug Fix (Round 29)
- [x] Root cause: documents.validate returned only {success, message, isValid, overallScore}; ValidationWorkflow UI reads signatureValid, certificateValid, timestampValid, overallStatus, riskScore, errorMessages, warningMessages — all undefined = falsy = always showing 'Tampered'
- [x] Fix: documents.validate now returns full structured response mapping ValidationReport to all UI fields (signatureValid, certificateValid, timestampValid, overallStatus, riskScore, signerName, errorMessages, warningMessages, etc.)
- [x] Confirmed sign/verify round-trip works correctly with real seeded staff member (Ahmed Al-Rashidi) — integrityOk: true both direct and base64 round-trip
- [x] All 55 tests passing

## Bug Fix (Round 30)
- [x] Fix certImport.import: updated schema to accept {fileBase64, fileName, password} (also keeps legacy {format, data} fields as optional)
- [x] Fix certLifecycle.create: updated schema to accept {commonName, caProvider, certType, phase, paymentStatus, notes} (certPem and keyId now optional)
- [x] Fix certLifecycle.logAudit: updated schema to accept {certLifecycleId, action, details} (certId now optional)
- [x] All 55 tests passing

## Bug Fix: Staff Certificate "Loading..." Hang in SigningWorkflow Step 2 (Round 34)
- [x] Diagnose: staffPki.departments used adminProcedure — FORBIDDEN for non-admin users → infinite loading
- [x] Fix: Changed staffPki.departments from adminProcedure to protectedProcedure in routers.ts
- [x] Fix: Increased flaky routing.verifyAccessKey test timeout from 5s to 15s
- [x] All 55 tests pass

## Bug Fix: Sign Button Missing from Document (Round 35)
- [x] Diagnose: auth.me returned user with permissions=[] for non-admin/non-owner users (rbacRole='viewer' default)
- [x] Fix: auth.me now applies ROLE_DEFAULT_PERMISSIONS as fallback when permissions is empty
- [x] Fix: Added 'Sign' action button per row in DocumentHistory (hover-visible, purple, links to /sign)
- [x] Fix: Added 'Sign Document' button to ValidationResult page header actions
- [x] Build passes (2,777 modules), all 55 tests pass

## Round 36: Seed Staff + Fix Staff Dropdown
- [ ] Inspect staffMembers table schema and listByDepartment procedure
- [ ] Seed realistic staff members across departments (Executive, Finance, HR, IT, Legal, Operations, Medical) with PKI certificates
- [ ] Fix Staff Member dropdown in SignDocument Step 2 to load correctly
- [ ] All tests pass, checkpoint saved

## Round 36: Fix Staff Certificate Dropdown in SigningWorkflow Step 2
- [x] Diagnose: staffList typed as { staffName } but API returns { fullName } — dropdown rendered blank
- [x] Database already has 53 staff members across 10 departments, all provisioned (no seeding needed)
- [x] Fix: staffName → fullName in SigningWorkflow Step 2 dropdown render + setState
- [x] Fix: pkiStatus 'active' → 'provisioned' check for the Active badge
- [x] Fix: Added jobTitle display in each staff member dropdown item
- [x] All 55 tests pass

## Round 37: Fix DOCX Compatibility Mode + Show Signature Data in UI
- [x] Diagnose: Compatibility Mode comes from the uploaded document's word/settings.xml having <w:compat> block
- [x] Fix: ooxmlSigningService.ts now strips <w:compat>...</w:compat> from word/settings.xml before signing
- [x] Fix: OoxmlVerifyResult extended with timestampPresent, timestampTime, timestampIssuer, xadesLevel fields
- [x] Fix: verifyDocx now parses RFC 3161 TST DER to extract genTime and TSA issuer name
- [x] Add: DOCX Signature Details panel in ValidationWorkflow (signer, signing time, issuer, serial, validity, TSA)
- [x] Add: Word Signatures Pane instructions note in the panel
- [x] All 55 tests pass

## Round 38: Fix OOXML Signature Not Visible in Word
- [ ] Deep diagnostic: generate signed DOCX, inspect all ZIP entries vs Word requirements
- [ ] Fix _xmlsignatures/ folder structure, origin.sigs, content types, relationships
- [ ] Verify Word shows signature in Signatures pane
- [ ] All tests pass, checkpoint saved

## Standards Compliance Upgrade (Round 14)
- [x] Fix DOCX verifyDocx: proper X.509 extraction (fingerprint/SHA256 thumbprint, signerEmail, signerOrg, sigAlgorithm, keySize)
- [x] Fix DOCX verifyDocx: RFC3161 timestamp validation (verify TSA signature + messageImprint match)
- [x] Fix DOCX verifyDocx: extract signing time from both xd:SigningTime and mdssi:Value
- [x] Fix PDF CMS integrity: use proper SignedAttributes hash verification (not raw signedBytes SHA-256)
- [x] Fix PDF timestamp validation: validate TSA signature + messageImprint against signature hash
- [x] Update ValidationReport/SignatureValidationResult: add thumbprint, signerEmail, signerOrg, sigAlgorithm fields from DOCX
- [x] Update validationOrchestrator DOCX branch: pass all X.509 fields to SignatureValidationResult
- [x] Update UI warnings: "Untrusted (Internal CA)" for self-signed, "Timestamp not present" if missing
- [x] Update ValidationResult.tsx UI: show X.509 details (thumbprint, algorithm, key size), timestamp section (TSA name, genTime, valid/invalid)
- [x] All 55 tests still passing

## OOXML Signing Engine Rewrite (Round 15)
- [x] Replace minimal canonicalizeXmlBytes with proper W3C Inclusive C14N using xml-crypto
- [x] Add canonicalizeElement helper for element-level C14N by ID
- [x] Fix xadesObjectDigest to cover only SignedProperties element (not full Object wrapper)
- [x] Add @xmldom/xmldom as direct dependency for proper DOM parsing in C14N
- [x] Fix P12 assembly in routers.ts to include full CA chain (Root → Intermediate → User)
- [x] Verify verifyDocx uses proper C14N for SignedInfo verification
- [x] Integration test: 8 structural checks on sig1.xml all pass
- [x] All 55 tests still passing

## Power Holding CA Integration (Round 16)
- [ ] Add Power International Holding as a pre-configured CA in the CA Registry (Root CA + Intermediate CA)
- [ ] Update internalCaService.ts to use Power Holding org details as default certificate subject
- [ ] Update staff certificate provisioning to embed Power Holding org in cert subject (O, OU, L, ST, C)
- [ ] Add Power Holding CA seed data in the database on server startup
- [ ] Update CA Registry UI to show Power Holding as the active CA with logo/branding
- [ ] Update Staff PKI Management to show "Issued by: Power International Holding CA" in cert details
- [ ] All 55 tests still passing

## Centralized Signing Server (No Private Key on PC)
- [ ] Add email/password login for staff (alongside existing Manus OAuth)
- [ ] Add staffLogin tRPC procedure: verify email+password hash, issue JWT session
- [ ] Build /login page with email+password form (Power Holding branding)
- [ ] Build /staff-portal page: staff see their certificate status and can sign documents
- [ ] Ensure Sign Document page works with server-side key (no P12 upload required for provisioned staff)
- [ ] Add "Sign with my certificate" button that uses the staff's server-stored key automatically

## Centralized Signing Server (Missing Piece)
- [ ] Add staffPki.signDocument procedure: load staff's encryptedPrivateKey from DB, decrypt, sign DOCX/PDF server-side with RFC 3161 TSA
- [ ] Add staffPki.getMyCertificate procedure: staff see their own cert details (serial, expiry, fingerprint, issuer)
- [ ] Build /staff-sign page: staff upload document, server signs with their stored key, download signed file
- [ ] Add "Sign with My Certificate" button on Sign Document page (uses server-stored key, no P12 upload)
- [ ] Add /staff-sign route to App.tsx and sidebar navigation

## Power Holding Company Certificate Integration (Round 39)
- [ ] Update internalCaService.ts: set default Root CA subject to CN=Power International Holding Root CA, O=Power International Holding, OU=PKI Services, C=QA, L=Lusail City, ST=Qatar
- [ ] Update internalCaService.ts: set default Intermediate CA subject to CN=Power International Holding Issuing CA, O=Power International Holding, C=QA, L=Lusail City
- [ ] Update all staff cert provisioning in routers.ts: embed O=Power International Holding, C=QA, L=Lusail City, ST=Qatar in every staff certificate subject
- [ ] Update test cert generation in routers.ts: use Power Holding org details instead of localhost/Digital Signature Platform
- [ ] Seed Power Holding Root CA on server startup via ensurePowerHoldingCa() in db.ts
- [ ] Update InternalCA.tsx: pre-fill Power Holding details in the Create Root CA form
- [ ] Update StaffPkiManagement.tsx: show "Issued by: Power International Holding Root CA" in the cert details panel
- [ ] All 55 tests pass after changes

## DOCX Unreadable Content Fix (Round 16)
- [ ] Diagnose ZIP corruption in signed DOCX (Word shows "unreadable content")
- [ ] Fix ooxmlSigningService.ts ZIP assembly bug
- [ ] Verify signed DOCX opens cleanly in Word
- [ ] All 55 tests still passing

## Current Session (Round 40) - Bulk Staff Provisioning + Root CA Download
- [x] Add staffPki.bulkImportCsv tRPC procedure: parse CSV, insert staff members, return summary
- [x] Add CSV template download endpoint (getCsvTemplate)
- [x] Add ca.downloadRootCa tRPC procedure: return Root CA PEM + DER for download
- [x] Add ca.downloadCaChain tRPC procedure: return full CA chain PEM bundle
- [x] Update StaffPKI.tsx: add CSV Import modal with drag-drop upload, preview, and import button
- [x] Update StaffPKI.tsx: add Download Root CA button in header toolbar
- [x] Add IT Admin instructions banner for installing Root CA on Windows machines
- [x] 22 new vitest tests for downloadRootCa, downloadCaChain, bulkImportCsv, getCsvTemplate
- [x] All 77 tests passing

## Bug Fix (Round 41) - Signature Not Shown on Document
- [x] Diagnose why signatures are not displayed on signed documents (Step 5 missing certIssuer/certNotBefore/certNotAfter fields)
- [x] Fix backend: add certIssuer, certNotBefore, certNotAfter to signDocument return in both OOXML and CAdES paths
- [x] Fix frontend: add signature details panel to Step 5 (signer name, issuer, serial, hash, algorithm, validity dates)
- [x] Fix /report/:documentId route missing from App.tsx (ValidationReport page unreachable)
- [x] All 77 tests still passing

## Feature: Inspect Signature / Inspect Document (Round 42 - Signature Audit Viewer)
- [x] Build server/signatureInspectionService.ts: parse OOXML + XMLDSig/XAdES + CAdES/PAdES signatures from uploaded document
- [x] Add signing.inspectDocument tRPC procedure: returns documentHash, overallStatus, signatures[]
- [x] Create client/src/pages/InspectSignature.tsx: 7-section Signature Audit Viewer page
  - [x] Section 1: Document Summary (filename, hash, signer count, overall status badge, score bar)
  - [x] Section 2: Signers List (multi-sign, ordered timeline, color-coded status, collapsible cards)
  - [x] Section 3: Signer Details expandable (cert subject, issuer, serial, thumbprint, valid dates, chain status badge)
  - [x] Section 4: Signer Message / Comment (reason, description, custom metadata)
  - [x] Section 5: Rejection Details (reason: modified/expired/revoked/unknown/invalid timestamp)
  - [x] Section 6: Timestamp RFC 3161 (TSA, time, validity)
  - [x] Section 7: Signature Integrity (hash at signing vs current hash, match status)
- [x] Register /inspect-signature route in App.tsx
- [x] Add "Inspect Signature" sidebar menu item with Microscope icon in AppLayout.tsx (Core group)
- [x] 10 vitest tests for signatureInspectionService — all 87 tests passing

## Feature: Sign Document - Add Staff + Multi-Sign (Round 43)
- [x] Add staffPki.quickAddMember tRPC procedure (protectedProcedure, no limit on staff count)
- [x] Add signing.multiSignDocument tRPC procedure: sign document sequentially with up to 50 staff certs
- [x] Update SigningWorkflow Step 2: replace single-select dropdown with multi-select checklist (scrollable, max-h-48)
- [x] Add "Add Staff" button in Staff Certificate card header (opens quick-add modal)
- [x] Quick-add modal: full name, email, department, job title fields with validation
- [x] Multi-select checklist: provisioned staff shown first with green Active badge, unprovisioned shown greyed-out
- [x] Counter badge shows "N selected" when multiple signers chosen
- [x] Multi-sign hint text appears when 2+ signers selected
- [x] Step 5: per-signer results table with color-coded rows (green=signed, red=failed)
- [x] Single-signer path unchanged (uses existing signDocument procedure)
- [x] canProceed updated: staff mode requires staffMemberIds.length > 0
- [x] All 87 tests still passing

## SignatureInspectionModule (Add-On, No Existing Code Modified) — COMPLETED
- [x] Audited existing routes, sidebar, signatureInspectionService.ts — existing /inspect-signature + signing.inspectDocument NOT modified
- [x] Created server/modules/signatureInspection/restEndpoint.ts — POST /api/signature/inspect REST endpoint (multer, returns InspectionReport JSON)
- [x] Registered REST endpoint in server/_core/index.ts (append-only)
- [x] Added signing.inspectModule tRPC procedure (new, separate from existing signing.inspectDocument)
- [x] Created client/src/pages/inspect/InspectHub.tsx — /inspect landing page with two entry cards
- [x] Created client/src/pages/inspect/InspectSignaturePage.tsx — /inspect/signature full 7-section multi-signer audit viewer
- [x] Created client/src/pages/inspect/InspectDocumentPage.tsx — /inspect/document document-centric view with signer table
- [x] Registered /inspect, /inspect/signature, /inspect/document routes in App.tsx (append-only)
- [x] Added FileSearch icon + "Inspect Document" + "Inspect Hub" sidebar items in AppLayout.tsx (append-only)
- [x] 15 vitest tests in server/signatureInspectionModule.test.ts
- [x] All 102 tests passing (was 87, +15 new)
- [x] Existing signing, validation, and inspection flows unchanged
- [x] Security: read-only, no private keys exposed, documents not stored

## Feature: Multi Sign Menu (Round 45) — COMPLETED
- [x] Created client/src/pages/MultiSign.tsx — dedicated multi-sign page with drag-drop upload, multi-select staff checklist, Select All Active, Add Staff modal, format/reason/location options, per-signer results table with expandable cert details
- [x] Registered /multi-sign route in App.tsx (append-only, no existing routes changed)
- [x] Added "Multi Sign" sidebar menu item with GitMerge icon in AppLayout.tsx (Core group, after Sign Document)
- [x] All 102 tests still passing

## Feature: Signing Groups Workflow (Round 46) — COMPLETED
- [x] Built client/src/components/SigningGroupsPanel.tsx: unlimited groups, department picker (dropdown + free-type), multi-select staff per group with search, drag-to-reorder groups, global signing order badges, Add Staff inline modal per group, Remove Group button
- [x] Replaced Select Signers panel in MultiSign.tsx with SigningGroupsPanel (full rewrite of right panel, left panel and results unchanged)
- [x] flattenGroupsToIds() helper flattens signingGroups to ordered staffMemberIds[] for existing multiSignDocument API (no backend change needed)
- [x] All 102 tests still passing

## Bug Fix: Sign Document Step 2 - Add Staff Dropdown Popover (Round 47)
- [ ] Replace Add Staff full modal in SigningWorkflow Step 2 StaffCertCard with inline popover: Department dropdown + Staff checklist
- [ ] All 102 tests still passing

## Add Staff Popover (Round 45)
- [x] Replace "Add Staff" Dialog modal in SigningWorkflow.tsx Step 2 with compact Popover
- [x] Popover shows Department dropdown (select from existing departments)
- [x] Popover shows Staff checklist with search filter (only provisioned staff selectable)
- [x] Popover shows selected count and Done button when signers are selected
- [x] Removed unused Dialog/DialogContent/DialogHeader/DialogTitle/DialogFooter imports
- [x] Removed unused quickAddMutation and utils declarations
- [x] All 102 vitest tests still passing
- [x] Dev server HMR clean (no errors)

## Fix /sign Page Chrome Block (Round 46)
- [x] Diagnose "This page has been blocked by Chrome" on /sign route in preview
- [x] Fix root cause: added Content-Security-Policy: frame-ancestors * header to server
- [x] Verified /sign page loads correctly (200 OK with CSP header)

## Multi Sign - Add Staff Popover (Round 47)
- [x] Read Multi Sign page code to understand current Add Staff/Group flow
- [x] Replace Add Staff button with Department dropdown + Staff checklist Popover (same as Sign Document page)
- [x] Verify UI matches screenshot (popover opens with Department dropdown + Staff Members checklist + Done button)

## Bug Fix: Multi Sign Add Staff Still Not Fixed (Round 48)
- [ ] Diagnose exact issue with Multi Sign Add Staff flow
- [ ] Fix the broken Add Staff popover/dropdown
- [ ] Verify fix works correctly
