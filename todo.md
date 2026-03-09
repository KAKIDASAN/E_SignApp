# E-Sign System TODO

## Database Schema
- [x] Users table (extended with role, department)
- [x] Documents table (title, file_path, file_url, hash_value, status, uploaded_by)
- [x] Signatures table (document_id, signed_by, signature_hash, certificate_data, signature_time)
- [x] AuditLogs table (user_id, action, document_id, details, ip_address, timestamp)
- [x] Certificates table (user_id, certificate_data, public_key, private_key_enc, created_at)

## Backend (tRPC Routers)
- [x] Auth router: me, logout, user management
- [x] Documents router: upload, list, get, delete, verify integrity
- [x] Signatures router: sign document, get signatures, verify signature
- [x] Audit logs router: list logs, get by document, get by user
- [x] Users router (admin): list users, update role, delete user
- [x] Certificates router: generate cert, get cert for user
- [x] Dashboard stats router

## Frontend Pages
- [x] Dashboard layout with sidebar navigation
- [x] Home / Landing page with feature overview
- [x] Dashboard page with stats overview and quick actions
- [x] Document Upload page with drag-and-drop and SHA-256 hash display
- [x] Document Management page (list, search, filter by status)
- [x] Document Preview/Detail page with signature status and verification
- [x] Digital Signatures page (list signed documents)
- [x] Audit Logs page (searchable, filterable, admin/user toggle)
- [x] User Management page (admin only, role assignment)
- [x] Certificates page (view/generate RSA-2048 certificates)

## Security & Utilities
- [x] SHA256 hash generation on upload
- [x] Cryptographic signing with RSA-2048 keys
- [x] Certificate generation per user
- [x] Role-based access control (admin/user)
- [x] Audit logging for all operations

## Testing
- [x] Vitest tests for crypto service (SHA256, RSA key pair, sign/verify)
- [x] Vitest tests for auth router (me, logout)
- [x] Vitest tests for admin guard (FORBIDDEN for non-admin)

## Bug Fixes
- [x] Fix certificates.getMine query returning undefined data on /certificates page (root cause: tRPC superjson serializes `undefined` as `[Max Depth]`; fixed by returning `null` from all db query helpers and the router)
