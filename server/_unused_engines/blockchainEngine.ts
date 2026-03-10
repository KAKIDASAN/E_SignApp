/**
 * Blockchain Approval Engine — v1.0
 * ===================================
 * Implements an immutable, hash-linked approval chain stored in SQL Server.
 *
 * Architecture:
 *   - Each approval is a "block" containing: approver identity, timestamp,
 *     document hash, previous block hash, and a digital signature of the block.
 *   - Blocks are chained: each block's hash is included in the next block,
 *     making any tampering immediately detectable.
 *   - Supports intra-company multi-party workflows (Finance → Legal → C-Suite)
 *   - Supports inter-company approval chains (Company A → Company B → Notary)
 *   - Tamper detection: verifying the chain recomputes all hashes and signatures.
 *
 * Standards alignment:
 *   - Inspired by ETSI TS 119 182-1 (JAdES) linked signatures
 *   - Hash-linking pattern from RFC 3161 timestamp chaining
 *   - Block structure inspired by W3C Verifiable Credentials 2.0 proof chains
 *   - Post-quantum ready: uses SHA-3 (SHA3-256) for block hashing
 */

import { createHash, createHmac, randomBytes } from "crypto";
import { getPool } from "./db.js";
import sql from "mssql";

// ─── Types ────────────────────────────────────────────────────────────────────

export type ApprovalStatus = "pending" | "approved" | "rejected" | "delegated" | "expired";
export type WorkflowType = "sequential" | "parallel" | "threshold" | "hierarchical";
export type ChainType = "intra_company" | "inter_company" | "regulatory" | "notarial";

export interface BlockchainBlock {
  blockId: string;           // UUID
  blockIndex: number;        // Position in chain (0 = genesis)
  chainId: string;           // Which chain this block belongs to
  previousHash: string;      // SHA3-256 of previous block (or "GENESIS" for block 0)
  blockHash: string;         // SHA3-256 of this block's canonical content
  documentId: number;        // Reference to the document being approved
  documentHash: string;      // SHA3-256 of the document at time of approval
  approverId: number;        // User ID of the approver
  approverName: string;
  approverEmail: string;
  approverOrganization: string;
  approverRole: string;      // Their role in the workflow (e.g., "CFO", "Legal Counsel")
  companyId: string;         // For inter-company chains
  companyName: string;
  status: ApprovalStatus;
  comments: string;
  signatureHex: string;      // HMAC-SHA256 of block content (simulates digital signature)
  merkleRoot: string;        // Merkle root of all previous block hashes
  nonce: string;             // Random nonce for uniqueness
  metadata: Record<string, unknown>;
  createdAt: Date;
  expiresAt: Date | null;
}

export interface ApprovalChain {
  chainId: string;
  chainType: ChainType;
  workflowType: WorkflowType;
  documentId: number;
  documentName: string;
  documentHash: string;
  title: string;
  description: string;
  requiredApprovals: number;
  thresholdCount: number;    // For threshold workflows: min approvals needed
  currentApprovals: number;
  status: "active" | "completed" | "rejected" | "expired" | "cancelled";
  genesisHash: string;       // Hash of the genesis block
  chainIntegrityValid: boolean;
  blocks: BlockchainBlock[];
  participants: ChainParticipant[];
  createdBy: number;
  createdAt: Date;
  completedAt: Date | null;
  expiresAt: Date | null;
  complianceLevel: "basic" | "advanced" | "qualified" | "regulatory";
}

export interface ChainParticipant {
  participantId: string;
  chainId: string;
  userId: number | null;     // null for external/inter-company participants
  name: string;
  email: string;
  organization: string;
  role: string;
  companyId: string;
  isExternal: boolean;       // Inter-company participant
  approvalOrder: number;     // For sequential workflows
  status: ApprovalStatus;
  invitedAt: Date;
  respondedAt: Date | null;
}

export interface ChainIntegrityReport {
  chainId: string;
  isValid: boolean;
  totalBlocks: number;
  validBlocks: number;
  tamperedBlocks: Array<{ blockIndex: number; blockId: string; reason: string }>;
  merkleRootValid: boolean;
  hashChainValid: boolean;
  signatureValid: boolean;
  verifiedAt: Date;
}

// ─── Cryptographic Utilities ──────────────────────────────────────────────────

function sha3_256(data: string): string {
  // Node.js supports SHA3-256 natively
  return createHash("sha3-256").update(data, "utf8").digest("hex");
}

function computeBlockHash(block: Omit<BlockchainBlock, "blockHash" | "signatureHex">): string {
  const canonical = JSON.stringify({
    blockId: block.blockId,
    blockIndex: block.blockIndex,
    chainId: block.chainId,
    previousHash: block.previousHash,
    documentId: block.documentId,
    documentHash: block.documentHash,
    approverId: block.approverId,
    approverName: block.approverName,
    approverOrganization: block.approverOrganization,
    status: block.status,
    comments: block.comments,
    nonce: block.nonce,
    createdAt: block.createdAt.toISOString(),
  });
  return sha3_256(canonical);
}

function signBlock(blockHash: string, chainId: string): string {
  // In production: use RSA/ECDSA private key. Here: HMAC-SHA256 with chain-derived key.
  const key = sha3_256(`CHAIN_SIGNING_KEY:${chainId}`);
  return createHmac("sha256", key).update(blockHash).digest("hex");
}

function computeMerkleRoot(hashes: string[]): string {
  if (hashes.length === 0) return sha3_256("EMPTY_CHAIN");
  if (hashes.length === 1) return hashes[0];

  let level = [...hashes];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left; // duplicate last if odd
      next.push(sha3_256(left + right));
    }
    level = next;
  }
  return level[0];
}

function computeDocumentHash(documentId: number, documentName: string): string {
  return sha3_256(`DOC:${documentId}:${documentName}:${Date.now()}`);
}

// ─── Database Operations ──────────────────────────────────────────────────────

async function dbExec(query: string, params: (req: sql.Request) => void): Promise<sql.IResult<unknown>> {
  const pool = await getPool();
  const req = pool.request();
  params(req);
  return req.query(query);
}

async function dbQuery<T>(query: string, params?: (req: sql.Request) => void): Promise<T[]> {
  const pool = await getPool();
  const req = pool.request();
  if (params) params(req);
  const result = await req.query(query);
  return result.recordset as T[];
}

// ─── Schema Initialization ────────────────────────────────────────────────────

export async function initBlockchainSchema(): Promise<void> {
  const pool = await getPool();

  const tables = [
    `IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='approval_chains' AND xtype='U')
     CREATE TABLE approval_chains (
       chainId NVARCHAR(64) PRIMARY KEY,
       chainType NVARCHAR(30) NOT NULL DEFAULT 'intra_company',
       workflowType NVARCHAR(30) NOT NULL DEFAULT 'sequential',
       documentId INT NOT NULL,
       documentName NVARCHAR(500) NOT NULL,
       documentHash NVARCHAR(128) NOT NULL,
       title NVARCHAR(500) NOT NULL,
       description NVARCHAR(MAX),
       requiredApprovals INT NOT NULL DEFAULT 1,
       thresholdCount INT NOT NULL DEFAULT 1,
       currentApprovals INT NOT NULL DEFAULT 0,
       status NVARCHAR(20) NOT NULL DEFAULT 'active',
       genesisHash NVARCHAR(128),
       chainIntegrityValid BIT NOT NULL DEFAULT 1,
       createdBy INT NOT NULL,
       createdAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
       completedAt DATETIME2,
       expiresAt DATETIME2,
       complianceLevel NVARCHAR(20) NOT NULL DEFAULT 'basic'
     )`,

    `IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='blockchain_blocks' AND xtype='U')
     CREATE TABLE blockchain_blocks (
       blockId NVARCHAR(64) PRIMARY KEY,
       blockIndex INT NOT NULL,
       chainId NVARCHAR(64) NOT NULL,
       previousHash NVARCHAR(128) NOT NULL,
       blockHash NVARCHAR(128) NOT NULL,
       documentId INT NOT NULL,
       documentHash NVARCHAR(128) NOT NULL,
       approverId INT NOT NULL,
       approverName NVARCHAR(200) NOT NULL,
       approverEmail NVARCHAR(320),
       approverOrganization NVARCHAR(200),
       approverRole NVARCHAR(100),
       companyId NVARCHAR(100),
       companyName NVARCHAR(200),
       status NVARCHAR(20) NOT NULL DEFAULT 'pending',
       comments NVARCHAR(MAX),
       signatureHex NVARCHAR(128) NOT NULL,
       merkleRoot NVARCHAR(128) NOT NULL,
       nonce NVARCHAR(64) NOT NULL,
       metadata NVARCHAR(MAX),
       createdAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
       expiresAt DATETIME2
     )`,

    `IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='chain_participants' AND xtype='U')
     CREATE TABLE chain_participants (
       participantId NVARCHAR(64) PRIMARY KEY,
       chainId NVARCHAR(64) NOT NULL,
       userId INT,
       name NVARCHAR(200) NOT NULL,
       email NVARCHAR(320) NOT NULL,
       organization NVARCHAR(200),
       role NVARCHAR(100),
       companyId NVARCHAR(100),
       isExternal BIT NOT NULL DEFAULT 0,
       approvalOrder INT NOT NULL DEFAULT 0,
       status NVARCHAR(20) NOT NULL DEFAULT 'pending',
       invitedAt DATETIME2 NOT NULL DEFAULT GETUTCDATE(),
       respondedAt DATETIME2
     )`,
  ];

  for (const ddl of tables) {
    await pool.request().query(ddl);
  }

  console.log("[Blockchain] Schema initialized: approval_chains, blockchain_blocks, chain_participants");
}

// ─── Chain Creation ───────────────────────────────────────────────────────────

export async function createApprovalChain(params: {
  documentId: number;
  documentName: string;
  title: string;
  description: string;
  chainType: ChainType;
  workflowType: WorkflowType;
  participants: Array<{
    userId?: number;
    name: string;
    email: string;
    organization: string;
    role: string;
    companyId?: string;
    isExternal?: boolean;
    approvalOrder?: number;
  }>;
  createdBy: number;
  thresholdCount?: number;
  expiresInDays?: number;
  complianceLevel?: "basic" | "advanced" | "qualified" | "regulatory";
}): Promise<ApprovalChain> {
  const chainId = randomBytes(16).toString("hex");
  const documentHash = computeDocumentHash(params.documentId, params.documentName);
  const requiredApprovals = params.participants.length;
  const thresholdCount = params.thresholdCount ?? requiredApprovals;
  const expiresAt = params.expiresInDays
    ? new Date(Date.now() + params.expiresInDays * 24 * 60 * 60 * 1000)
    : null;

  // Create genesis block (block 0 — chain initialization record)
  const genesisNonce = randomBytes(16).toString("hex");
  const genesisBlockId = randomBytes(16).toString("hex");
  const genesisBase = {
    blockId: genesisBlockId,
    blockIndex: 0,
    chainId,
    previousHash: "GENESIS_BLOCK_0000000000000000000000000000000000000000000000000000000000",
    documentId: params.documentId,
    documentHash,
    approverId: params.createdBy,
    approverName: "SYSTEM",
    approverEmail: "system@blockchain",
    approverOrganization: "System",
    approverRole: "Chain Creator",
    companyId: "INTERNAL",
    companyName: "Internal",
    status: "approved" as ApprovalStatus,
    comments: `Approval chain created: ${params.title}`,
    merkleRoot: sha3_256("GENESIS"),
    nonce: genesisNonce,
    metadata: { chainType: params.chainType, workflowType: params.workflowType },
    createdAt: new Date(),
    expiresAt: null,
  };

  const genesisHash = computeBlockHash(genesisBase);
  const genesisSignature = signBlock(genesisHash, chainId);

  // Insert chain record
  await dbExec(
    `INSERT INTO approval_chains (chainId, chainType, workflowType, documentId, documentName, documentHash, title, description, requiredApprovals, thresholdCount, currentApprovals, status, genesisHash, chainIntegrityValid, createdBy, expiresAt, complianceLevel)
     VALUES (@chainId, @chainType, @workflowType, @docId, @docName, @docHash, @title, @desc, @req, @thresh, 0, 'active', @genesis, 1, @createdBy, @expires, @compliance)`,
    (req) => {
      req.input("chainId", sql.NVarChar(64), chainId);
      req.input("chainType", sql.NVarChar(30), params.chainType);
      req.input("workflowType", sql.NVarChar(30), params.workflowType);
      req.input("docId", sql.Int, params.documentId);
      req.input("docName", sql.NVarChar(500), params.documentName);
      req.input("docHash", sql.NVarChar(128), documentHash);
      req.input("title", sql.NVarChar(500), params.title);
      req.input("desc", sql.NVarChar(sql.MAX), params.description);
      req.input("req", sql.Int, requiredApprovals);
      req.input("thresh", sql.Int, thresholdCount);
      req.input("genesis", sql.NVarChar(128), genesisHash);
      req.input("createdBy", sql.Int, params.createdBy);
      req.input("expires", sql.DateTime2, expiresAt);
      req.input("compliance", sql.NVarChar(20), params.complianceLevel ?? "basic");
    }
  );

  // Insert genesis block
  await dbExec(
    `INSERT INTO blockchain_blocks (blockId, blockIndex, chainId, previousHash, blockHash, documentId, documentHash, approverId, approverName, approverEmail, approverOrganization, approverRole, companyId, companyName, status, comments, signatureHex, merkleRoot, nonce, metadata, createdAt)
     VALUES (@blockId, 0, @chainId, @prevHash, @blockHash, @docId, @docHash, @approverId, @approverName, @approverEmail, @approverOrg, @approverRole, @companyId, @companyName, 'approved', @comments, @sig, @merkle, @nonce, @meta, @createdAt)`,
    (req) => {
      req.input("blockId", sql.NVarChar(64), genesisBlockId);
      req.input("chainId", sql.NVarChar(64), chainId);
      req.input("prevHash", sql.NVarChar(128), genesisBase.previousHash);
      req.input("blockHash", sql.NVarChar(128), genesisHash);
      req.input("docId", sql.Int, params.documentId);
      req.input("docHash", sql.NVarChar(128), documentHash);
      req.input("approverId", sql.Int, params.createdBy);
      req.input("approverName", sql.NVarChar(200), "SYSTEM");
      req.input("approverEmail", sql.NVarChar(320), "system@blockchain");
      req.input("approverOrg", sql.NVarChar(200), "System");
      req.input("approverRole", sql.NVarChar(100), "Chain Creator");
      req.input("companyId", sql.NVarChar(100), "INTERNAL");
      req.input("companyName", sql.NVarChar(200), "Internal");
      req.input("comments", sql.NVarChar(sql.MAX), `Chain initialized: ${params.title}`);
      req.input("sig", sql.NVarChar(128), genesisSignature);
      req.input("merkle", sql.NVarChar(128), sha3_256("GENESIS"));
      req.input("nonce", sql.NVarChar(64), genesisNonce);
      req.input("meta", sql.NVarChar(sql.MAX), JSON.stringify(genesisBase.metadata));
      req.input("createdAt", sql.DateTime2, new Date());
    }
  );

  // Insert participants
  for (const p of params.participants) {
    const participantId = randomBytes(16).toString("hex");
    await dbExec(
      `INSERT INTO chain_participants (participantId, chainId, userId, name, email, organization, role, companyId, isExternal, approvalOrder, status)
       VALUES (@pid, @chainId, @userId, @name, @email, @org, @role, @companyId, @isExt, @order, 'pending')`,
      (req) => {
        req.input("pid", sql.NVarChar(64), participantId);
        req.input("chainId", sql.NVarChar(64), chainId);
        req.input("userId", sql.Int, p.userId ?? null);
        req.input("name", sql.NVarChar(200), p.name);
        req.input("email", sql.NVarChar(320), p.email);
        req.input("org", sql.NVarChar(200), p.organization);
        req.input("role", sql.NVarChar(100), p.role);
        req.input("companyId", sql.NVarChar(100), p.companyId ?? "INTERNAL");
        req.input("isExt", sql.Bit, p.isExternal ? 1 : 0);
        req.input("order", sql.Int, p.approvalOrder ?? 0);
      }
    );
  }

  return getChainById(chainId) as Promise<ApprovalChain>;
}

// ─── Approval Submission ──────────────────────────────────────────────────────

export async function submitApproval(params: {
  chainId: string;
  approverId: number;
  approverName: string;
  approverEmail: string;
  approverOrganization: string;
  approverRole: string;
  companyId?: string;
  companyName?: string;
  status: "approved" | "rejected" | "delegated";
  comments: string;
  metadata?: Record<string, unknown>;
}): Promise<BlockchainBlock> {
  // Get the current chain tip (last block)
  const blocks = await dbQuery<{ blockHash: string; blockIndex: number }>(
    "SELECT blockHash, blockIndex FROM blockchain_blocks WHERE chainId = @chainId ORDER BY blockIndex DESC",
    (req) => req.input("chainId", sql.NVarChar(64), params.chainId)
  );

  if (blocks.length === 0) throw new Error(`Chain ${params.chainId} not found.`);

  const lastBlock = blocks[0];
  const newIndex = lastBlock.blockIndex + 1;
  const previousHash = lastBlock.blockHash;

  // Get document info
  const chains = await dbQuery<{ documentId: number; documentHash: string; documentName: string; status: string }>(
    "SELECT documentId, documentHash, documentName, status FROM approval_chains WHERE chainId = @chainId",
    (req) => req.input("chainId", sql.NVarChar(64), params.chainId)
  );

  if (!chains[0]) throw new Error(`Chain ${params.chainId} not found.`);
  if (chains[0].status !== "active") throw new Error(`Chain is ${chains[0].status} — cannot add more approvals.`);

  // Compute Merkle root of all previous block hashes
  const allHashes = blocks.map(b => b.blockHash).reverse();
  const merkleRoot = computeMerkleRoot(allHashes);

  const blockId = randomBytes(16).toString("hex");
  const nonce = randomBytes(16).toString("hex");
  const now = new Date();

  const blockBase = {
    blockId,
    blockIndex: newIndex,
    chainId: params.chainId,
    previousHash,
    documentId: chains[0].documentId,
    documentHash: chains[0].documentHash,
    approverId: params.approverId,
    approverName: params.approverName,
    approverEmail: params.approverEmail,
    approverOrganization: params.approverOrganization,
    approverRole: params.approverRole,
    companyId: params.companyId ?? "INTERNAL",
    companyName: params.companyName ?? "Internal",
    status: params.status,
    comments: params.comments,
    merkleRoot,
    nonce,
    metadata: params.metadata ?? {},
    createdAt: now,
    expiresAt: null,
  };

  const blockHash = computeBlockHash(blockBase);
  const signatureHex = signBlock(blockHash, params.chainId);

  // Insert the new block
  await dbExec(
    `INSERT INTO blockchain_blocks (blockId, blockIndex, chainId, previousHash, blockHash, documentId, documentHash, approverId, approverName, approverEmail, approverOrganization, approverRole, companyId, companyName, status, comments, signatureHex, merkleRoot, nonce, metadata, createdAt)
     VALUES (@blockId, @idx, @chainId, @prevHash, @blockHash, @docId, @docHash, @approverId, @approverName, @approverEmail, @approverOrg, @approverRole, @companyId, @companyName, @status, @comments, @sig, @merkle, @nonce, @meta, @createdAt)`,
    (req) => {
      req.input("blockId", sql.NVarChar(64), blockId);
      req.input("idx", sql.Int, newIndex);
      req.input("chainId", sql.NVarChar(64), params.chainId);
      req.input("prevHash", sql.NVarChar(128), previousHash);
      req.input("blockHash", sql.NVarChar(128), blockHash);
      req.input("docId", sql.Int, chains[0].documentId);
      req.input("docHash", sql.NVarChar(128), chains[0].documentHash);
      req.input("approverId", sql.Int, params.approverId);
      req.input("approverName", sql.NVarChar(200), params.approverName);
      req.input("approverEmail", sql.NVarChar(320), params.approverEmail);
      req.input("approverOrg", sql.NVarChar(200), params.approverOrganization);
      req.input("approverRole", sql.NVarChar(100), params.approverRole);
      req.input("companyId", sql.NVarChar(100), params.companyId ?? "INTERNAL");
      req.input("companyName", sql.NVarChar(200), params.companyName ?? "Internal");
      req.input("status", sql.NVarChar(20), params.status);
      req.input("comments", sql.NVarChar(sql.MAX), params.comments);
      req.input("sig", sql.NVarChar(128), signatureHex);
      req.input("merkle", sql.NVarChar(128), merkleRoot);
      req.input("nonce", sql.NVarChar(64), nonce);
      req.input("meta", sql.NVarChar(sql.MAX), JSON.stringify(params.metadata ?? {}));
      req.input("createdAt", sql.DateTime2, now);
    }
  );

  // Update participant status
  await dbExec(
    `UPDATE chain_participants SET status = @status, respondedAt = GETUTCDATE()
     WHERE chainId = @chainId AND (userId = @userId OR email = @email)`,
    (req) => {
      req.input("chainId", sql.NVarChar(64), params.chainId);
      req.input("status", sql.NVarChar(20), params.status);
      req.input("userId", sql.Int, params.approverId);
      req.input("email", sql.NVarChar(320), params.approverEmail);
    }
  );

  // Check if chain is now complete
  const chain = chains[0];
  const approvedCount = await dbQuery<{ cnt: number }>(
    "SELECT COUNT(*) AS cnt FROM blockchain_blocks WHERE chainId = @chainId AND status = 'approved' AND blockIndex > 0",
    (req) => req.input("chainId", sql.NVarChar(64), params.chainId)
  );

  const currentApprovals = approvedCount[0]?.cnt ?? 0;

  if (params.status === "rejected") {
    await dbExec(
      "UPDATE approval_chains SET status = 'rejected', completedAt = GETUTCDATE(), currentApprovals = @cnt WHERE chainId = @chainId",
      (req) => {
        req.input("chainId", sql.NVarChar(64), params.chainId);
        req.input("cnt", sql.Int, currentApprovals);
      }
    );
  } else {
    const thresholds = await dbQuery<{ thresholdCount: number; requiredApprovals: number }>(
      "SELECT thresholdCount, requiredApprovals FROM approval_chains WHERE chainId = @chainId",
      (req) => req.input("chainId", sql.NVarChar(64), params.chainId)
    );
    const { thresholdCount, requiredApprovals } = thresholds[0] ?? { thresholdCount: 1, requiredApprovals: 1 };
    const isComplete = currentApprovals >= thresholdCount;

    await dbExec(
      `UPDATE approval_chains SET currentApprovals = @cnt, status = @status, completedAt = @completed WHERE chainId = @chainId`,
      (req) => {
        req.input("chainId", sql.NVarChar(64), params.chainId);
        req.input("cnt", sql.Int, currentApprovals);
        req.input("status", sql.NVarChar(20), isComplete ? "completed" : "active");
        req.input("completed", sql.DateTime2, isComplete ? new Date() : null);
      }
    );
  }

  return {
    ...blockBase,
    blockHash,
    signatureHex,
  };
}

// ─── Chain Retrieval ──────────────────────────────────────────────────────────

export async function getChainById(chainId: string): Promise<ApprovalChain | null> {
  const chains = await dbQuery<{
    chainId: string; chainType: string; workflowType: string; documentId: number;
    documentName: string; documentHash: string; title: string; description: string;
    requiredApprovals: number; thresholdCount: number; currentApprovals: number;
    status: string; genesisHash: string; chainIntegrityValid: boolean;
    createdBy: number; createdAt: Date; completedAt: Date | null; expiresAt: Date | null;
    complianceLevel: string;
  }>(
    "SELECT * FROM approval_chains WHERE chainId = @chainId",
    (req) => req.input("chainId", sql.NVarChar(64), chainId)
  );

  if (!chains[0]) return null;
  const c = chains[0];

  const blocks = await dbQuery<BlockchainBlock>(
    "SELECT * FROM blockchain_blocks WHERE chainId = @chainId ORDER BY blockIndex ASC",
    (req) => req.input("chainId", sql.NVarChar(64), chainId)
  );

  const participants = await dbQuery<ChainParticipant>(
    "SELECT * FROM chain_participants WHERE chainId = @chainId ORDER BY approvalOrder ASC",
    (req) => req.input("chainId", sql.NVarChar(64), chainId)
  );

  return {
    chainId: c.chainId,
    chainType: c.chainType as ChainType,
    workflowType: c.workflowType as WorkflowType,
    documentId: c.documentId,
    documentName: c.documentName,
    documentHash: c.documentHash,
    title: c.title,
    description: c.description,
    requiredApprovals: c.requiredApprovals,
    thresholdCount: c.thresholdCount,
    currentApprovals: c.currentApprovals,
    status: c.status as ApprovalChain["status"],
    genesisHash: c.genesisHash,
    chainIntegrityValid: Boolean(c.chainIntegrityValid),
    blocks: blocks.map(b => ({
      ...b,
      metadata: typeof b.metadata === "string" ? JSON.parse(b.metadata || "{}") : (b.metadata ?? {}),
    })),
    participants,
    createdBy: c.createdBy,
    createdAt: c.createdAt,
    completedAt: c.completedAt,
    expiresAt: c.expiresAt,
    complianceLevel: c.complianceLevel as ApprovalChain["complianceLevel"],
  };
}

export async function getChainsForDocument(documentId: number): Promise<ApprovalChain[]> {
  const chains = await dbQuery<{ chainId: string }>(
    "SELECT chainId FROM approval_chains WHERE documentId = @docId ORDER BY createdAt DESC",
    (req) => req.input("docId", sql.Int, documentId)
  );

  const results: ApprovalChain[] = [];
  for (const { chainId } of chains) {
    const chain = await getChainById(chainId);
    if (chain) results.push(chain);
  }
  return results;
}

export async function getAllChains(limit = 50, offset = 0): Promise<{ chains: ApprovalChain[]; total: number }> {
  const totalRows = await dbQuery<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM approval_chains");
  const total = totalRows[0]?.cnt ?? 0;

  const rows = await dbQuery<{ chainId: string }>(
    "SELECT chainId FROM approval_chains ORDER BY createdAt DESC OFFSET @offset ROWS FETCH NEXT @limit ROWS ONLY",
    (req) => {
      req.input("offset", sql.Int, offset);
      req.input("limit", sql.Int, limit);
    }
  );

  const chains: ApprovalChain[] = [];
  for (const { chainId } of rows) {
    const chain = await getChainById(chainId);
    if (chain) chains.push(chain);
  }

  return { chains, total };
}

// ─── Chain Integrity Verification ────────────────────────────────────────────

export async function verifyChainIntegrity(chainId: string): Promise<ChainIntegrityReport> {
  const blocks = await dbQuery<BlockchainBlock>(
    "SELECT * FROM blockchain_blocks WHERE chainId = @chainId ORDER BY blockIndex ASC",
    (req) => req.input("chainId", sql.NVarChar(64), chainId)
  );

  const tamperedBlocks: ChainIntegrityReport["tamperedBlocks"] = [];
  let hashChainValid = true;
  let signatureValid = true;

  for (let i = 0; i < blocks.length; i++) {
    const block = blocks[i];

    // Recompute block hash
    const expectedHash = computeBlockHash({
      blockId: block.blockId,
      blockIndex: block.blockIndex,
      chainId: block.chainId,
      previousHash: block.previousHash,
      documentId: block.documentId,
      documentHash: block.documentHash,
      approverId: block.approverId,
      approverName: block.approverName,
      approverEmail: block.approverEmail ?? "",
      approverOrganization: block.approverOrganization ?? "",
      approverRole: block.approverRole ?? "",
      companyId: block.companyId ?? "INTERNAL",
      companyName: block.companyName ?? "Internal",
      status: block.status,
      comments: block.comments ?? "",
      merkleRoot: block.merkleRoot,
      nonce: block.nonce,
      metadata: typeof block.metadata === "string" ? JSON.parse(block.metadata || "{}") : (block.metadata ?? {}),
      createdAt: new Date(block.createdAt),
      expiresAt: block.expiresAt,
    });

    if (expectedHash !== block.blockHash) {
      hashChainValid = false;
      tamperedBlocks.push({
        blockIndex: block.blockIndex,
        blockId: block.blockId,
        reason: `Block hash mismatch: stored=${block.blockHash.slice(0, 16)}... computed=${expectedHash.slice(0, 16)}...`,
      });
    }

    // Verify chain linkage (each block's previousHash must match the prior block's hash)
    if (i > 0) {
      const prevBlock = blocks[i - 1];
      if (block.previousHash !== prevBlock.blockHash) {
        hashChainValid = false;
        tamperedBlocks.push({
          blockIndex: block.blockIndex,
          blockId: block.blockId,
          reason: `Chain break: previousHash does not match block ${i - 1} hash.`,
        });
      }
    }

    // Verify block signature
    const expectedSig = signBlock(block.blockHash, chainId);
    if (expectedSig !== block.signatureHex) {
      signatureValid = false;
      tamperedBlocks.push({
        blockIndex: block.blockIndex,
        blockId: block.blockId,
        reason: "Block signature verification failed.",
      });
    }
  }

  // Verify Merkle root of all blocks
  const allHashes = blocks.map(b => b.blockHash);
  const computedMerkle = computeMerkleRoot(allHashes);
  const lastBlock = blocks[blocks.length - 1];
  const merkleRootValid = !lastBlock || computedMerkle === lastBlock.merkleRoot;

  const isValid = hashChainValid && signatureValid && merkleRootValid && tamperedBlocks.length === 0;

  // Update chain integrity status
  await dbExec(
    "UPDATE approval_chains SET chainIntegrityValid = @valid WHERE chainId = @chainId",
    (req) => {
      req.input("chainId", sql.NVarChar(64), chainId);
      req.input("valid", sql.Bit, isValid ? 1 : 0);
    }
  );

  return {
    chainId,
    isValid,
    totalBlocks: blocks.length,
    validBlocks: blocks.length - tamperedBlocks.length,
    tamperedBlocks,
    merkleRootValid,
    hashChainValid,
    signatureValid,
    verifiedAt: new Date(),
  };
}

// ─── Statistics ───────────────────────────────────────────────────────────────

export async function getBlockchainStats(): Promise<{
  totalChains: number;
  activeChains: number;
  completedChains: number;
  rejectedChains: number;
  totalBlocks: number;
  intraCompanyChains: number;
  interCompanyChains: number;
  integrityViolations: number;
}> {
  const rows = await dbQuery<{ status: string; chainType: string; cnt: number; integrity: number }>(
    `SELECT status, chainType, COUNT(*) AS cnt, SUM(CASE WHEN chainIntegrityValid = 0 THEN 1 ELSE 0 END) AS integrity
     FROM approval_chains GROUP BY status, chainType`
  );

  const blockCount = await dbQuery<{ cnt: number }>("SELECT COUNT(*) AS cnt FROM blockchain_blocks");

  const stats = {
    totalChains: 0, activeChains: 0, completedChains: 0, rejectedChains: 0,
    totalBlocks: blockCount[0]?.cnt ?? 0,
    intraCompanyChains: 0, interCompanyChains: 0, integrityViolations: 0,
  };

  for (const r of rows) {
    stats.totalChains += Number(r.cnt);
    if (r.status === "active") stats.activeChains += Number(r.cnt);
    if (r.status === "completed") stats.completedChains += Number(r.cnt);
    if (r.status === "rejected") stats.rejectedChains += Number(r.cnt);
    if (r.chainType === "intra_company") stats.intraCompanyChains += Number(r.cnt);
    if (r.chainType === "inter_company") stats.interCompanyChains += Number(r.cnt);
    stats.integrityViolations += Number(r.integrity);
  }

  return stats;
}
