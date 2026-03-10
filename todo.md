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
