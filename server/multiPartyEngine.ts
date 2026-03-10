/**
 * Multi-Party Signing Workflow Engine
 * ====================================
 * Manages sequential, parallel, and threshold signing workflows.
 * Each workflow has a set of signers with defined roles and order.
 *
 * Workflow Types:
 *   - sequential: Signers must sign in order (A → B → C)
 *   - parallel: All signers can sign simultaneously
 *   - threshold: N of M signers required (e.g., 2 of 3)
 *   - hierarchical: Department-level approval chains
 */

import crypto from "crypto";

// ─── Types ────────────────────────────────────────────────────────────────────

export type WorkflowType = "sequential" | "parallel" | "threshold" | "hierarchical";
export type SignerStatus = "pending" | "signed" | "rejected" | "skipped";
export type WorkflowStatus = "draft" | "active" | "completed" | "rejected" | "expired";

export interface WorkflowSigner {
  id: string;
  name: string;
  email: string;
  role: string;
  order: number;
  status: SignerStatus;
  signedAt?: Date;
  rejectedAt?: Date;
  rejectionReason?: string;
  signatureId?: string;
  required: boolean;
}

export interface SigningWorkflow {
  id: string;
  documentId: string;
  documentName: string;
  workflowType: WorkflowType;
  status: WorkflowStatus;
  signers: WorkflowSigner[];
  threshold?: number; // For threshold workflows: min signers required
  createdAt: Date;
  updatedAt: Date;
  expiresAt?: Date;
  completedAt?: Date;
  createdBy: string;
  title: string;
  description?: string;
  currentSignerIndex: number;
  totalRequired: number;
  totalSigned: number;
  auditTrail: WorkflowAuditEntry[];
}

export interface WorkflowAuditEntry {
  timestamp: Date;
  action: string;
  actorId: string;
  actorName: string;
  details: string;
}

export interface CreateWorkflowRequest {
  documentId: string;
  documentName: string;
  workflowType: WorkflowType;
  title: string;
  description?: string;
  signers: Array<{
    name: string;
    email: string;
    role: string;
    order: number;
    required?: boolean;
  }>;
  threshold?: number;
  expiryDays?: number;
  createdBy: string;
}

export interface SignActionRequest {
  workflowId: string;
  signerId: string;
  signerEmail: string;
  action: "sign" | "reject";
  rejectionReason?: string;
  signatureId?: string;
}

// ─── In-Memory Store (backed by DB in production) ─────────────────────────────

const workflows = new Map<string, SigningWorkflow>();

// ─── Create Workflow ──────────────────────────────────────────────────────────

export function createWorkflow(req: CreateWorkflowRequest): SigningWorkflow {
  const id = "WF-" + crypto.randomBytes(8).toString("hex").toUpperCase();
  const now = new Date();

  const signers: WorkflowSigner[] = req.signers.map((s) => ({
    id: "SGN-" + crypto.randomBytes(4).toString("hex").toUpperCase(),
    name: s.name,
    email: s.email,
    role: s.role,
    order: s.order,
    status: "pending",
    required: s.required !== false,
  }));

  // Sort by order
  signers.sort((a, b) => a.order - b.order);

  const totalRequired = req.workflowType === "threshold"
    ? (req.threshold || Math.ceil(signers.length / 2))
    : signers.filter((s) => s.required).length;

  const workflow: SigningWorkflow = {
    id,
    documentId: req.documentId,
    documentName: req.documentName,
    workflowType: req.workflowType,
    status: "active",
    signers,
    threshold: req.threshold,
    createdAt: now,
    updatedAt: now,
    expiresAt: req.expiryDays ? new Date(now.getTime() + req.expiryDays * 86400000) : undefined,
    createdBy: req.createdBy,
    title: req.title,
    description: req.description,
    currentSignerIndex: 0,
    totalRequired,
    totalSigned: 0,
    auditTrail: [{
      timestamp: now,
      action: "WORKFLOW_CREATED",
      actorId: req.createdBy,
      actorName: req.createdBy,
      details: `Workflow "${req.title}" created with ${signers.length} signers (${req.workflowType})`,
    }],
  };

  workflows.set(id, workflow);
  return workflow;
}

// ─── Get Workflow ─────────────────────────────────────────────────────────────

export function getWorkflow(id: string): SigningWorkflow | undefined {
  return workflows.get(id);
}

export function getAllWorkflows(): SigningWorkflow[] {
  return Array.from(workflows.values()).sort(
    (a, b) => b.createdAt.getTime() - a.createdAt.getTime()
  );
}

export function getWorkflowsByDocument(documentId: string): SigningWorkflow[] {
  return Array.from(workflows.values()).filter((w) => w.documentId === documentId);
}

// ─── Process Sign Action ──────────────────────────────────────────────────────

export function processSignAction(req: SignActionRequest): {
  success: boolean;
  workflow?: SigningWorkflow;
  error?: string;
  nextSigner?: WorkflowSigner;
  workflowCompleted?: boolean;
} {
  const workflow = workflows.get(req.workflowId);
  if (!workflow) return { success: false, error: "Workflow not found" };
  if (workflow.status !== "active") return { success: false, error: `Workflow is ${workflow.status}` };

  // Check expiry
  if (workflow.expiresAt && new Date() > workflow.expiresAt) {
    workflow.status = "expired";
    return { success: false, error: "Workflow has expired" };
  }

  // Find the signer
  const signer = workflow.signers.find(
    (s) => s.id === req.signerId || s.email === req.signerEmail
  );
  if (!signer) return { success: false, error: "Signer not found in workflow" };

  // For sequential workflows, check if it's this signer's turn
  if (workflow.workflowType === "sequential") {
    const currentSigner = workflow.signers[workflow.currentSignerIndex];
    if (currentSigner && currentSigner.id !== signer.id && currentSigner.email !== signer.email) {
      return {
        success: false,
        error: `Not your turn. Current signer: ${currentSigner.name} (${currentSigner.email})`,
      };
    }
  }

  const now = new Date();

  if (req.action === "sign") {
    signer.status = "signed";
    signer.signedAt = now;
    signer.signatureId = req.signatureId || "SIG-" + crypto.randomBytes(8).toString("hex").toUpperCase();
    workflow.totalSigned++;

    workflow.auditTrail.push({
      timestamp: now,
      action: "SIGNER_SIGNED",
      actorId: req.signerId,
      actorName: signer.name,
      details: `${signer.name} (${signer.email}) signed the document. Signature ID: ${signer.signatureId}`,
    });
  } else {
    signer.status = "rejected";
    signer.rejectedAt = now;
    signer.rejectionReason = req.rejectionReason;

    workflow.auditTrail.push({
      timestamp: now,
      action: "SIGNER_REJECTED",
      actorId: req.signerId,
      actorName: signer.name,
      details: `${signer.name} rejected. Reason: ${req.rejectionReason || "No reason provided"}`,
    });

    // If a required signer rejects, workflow is rejected
    if (signer.required) {
      workflow.status = "rejected";
      workflow.updatedAt = now;
      workflows.set(req.workflowId, workflow);
      return { success: true, workflow, workflowCompleted: true };
    }
  }

  // Advance sequential workflow
  if (workflow.workflowType === "sequential" && req.action === "sign") {
    workflow.currentSignerIndex++;
    // Skip non-required signers that are already done
    while (
      workflow.currentSignerIndex < workflow.signers.length &&
      workflow.signers[workflow.currentSignerIndex].status !== "pending"
    ) {
      workflow.currentSignerIndex++;
    }
  }

  // Check completion
  const isCompleted = checkWorkflowCompletion(workflow);
  if (isCompleted) {
    workflow.status = "completed";
    workflow.completedAt = now;
    workflow.auditTrail.push({
      timestamp: now,
      action: "WORKFLOW_COMPLETED",
      actorId: "system",
      actorName: "System",
      details: `All required signatures collected. Workflow completed successfully.`,
    });
  }

  workflow.updatedAt = now;
  workflows.set(req.workflowId, workflow);

  // Find next signer for sequential
  let nextSigner: WorkflowSigner | undefined;
  if (workflow.workflowType === "sequential" && !isCompleted) {
    nextSigner = workflow.signers.find((s) => s.status === "pending");
  }

  return {
    success: true,
    workflow,
    nextSigner,
    workflowCompleted: isCompleted,
  };
}

// ─── Check Completion ─────────────────────────────────────────────────────────

function checkWorkflowCompletion(workflow: SigningWorkflow): boolean {
  switch (workflow.workflowType) {
    case "sequential":
    case "parallel": {
      const requiredSigners = workflow.signers.filter((s) => s.required);
      return requiredSigners.every((s) => s.status === "signed");
    }
    case "threshold": {
      const threshold = workflow.threshold || Math.ceil(workflow.signers.length / 2);
      return workflow.totalSigned >= threshold;
    }
    case "hierarchical": {
      // All signers in each level must sign before next level
      const maxOrder = Math.max(...workflow.signers.map((s) => s.order));
      for (let level = 1; level <= maxOrder; level++) {
        const levelSigners = workflow.signers.filter((s) => s.order === level && s.required);
        if (!levelSigners.every((s) => s.status === "signed")) return false;
      }
      return true;
    }
    default:
      return false;
  }
}

// ─── Get Pending Signers ──────────────────────────────────────────────────────

export function getPendingSigners(workflowId: string): WorkflowSigner[] {
  const workflow = workflows.get(workflowId);
  if (!workflow) return [];

  if (workflow.workflowType === "sequential") {
    const next = workflow.signers.find((s) => s.status === "pending");
    return next ? [next] : [];
  }

  return workflow.signers.filter((s) => s.status === "pending");
}

// ─── Workflow Stats ───────────────────────────────────────────────────────────

export function getWorkflowStats(): {
  total: number;
  active: number;
  completed: number;
  rejected: number;
  expired: number;
  pendingSignatures: number;
} {
  const all = Array.from(workflows.values());
  return {
    total: all.length,
    active: all.filter((w) => w.status === "active").length,
    completed: all.filter((w) => w.status === "completed").length,
    rejected: all.filter((w) => w.status === "rejected").length,
    expired: all.filter((w) => w.status === "expired").length,
    pendingSignatures: all
      .filter((w) => w.status === "active")
      .reduce((sum, w) => sum + w.signers.filter((s) => s.status === "pending").length, 0),
  };
}

// ─── Delete Workflow ──────────────────────────────────────────────────────────

export function deleteWorkflow(id: string): boolean {
  return workflows.delete(id);
}
