/**
 * Multi-Level Sequential Signing Workflow Tests
 */
import { describe, it, expect } from "vitest";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

type AuthenticatedUser = NonNullable<TrpcContext["user"]>;

function makeCtx(overrides: Partial<AuthenticatedUser> = {}): TrpcContext {
  const user: AuthenticatedUser = {
    id: 180033,
    openId: "test-admin",
    name: "Test Admin",
    email: "admin@test.com",
    loginMethod: "local",
    role: "admin",
    createdAt: new Date(),
    updatedAt: new Date(),
    lastSignedIn: new Date(),
    ...overrides,
  };
  return {
    user,
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: { clearCookie: () => {} } as unknown as TrpcContext["res"],
  };
}

const adminCtx = makeCtx({ role: "admin" });
const signerCtx = makeCtx({ id: 180034, openId: "test-signer", name: "Test Signer", email: "signer@test.com", role: "user" });

const fakePdf = Buffer.from("%PDF-1.4 test document").toString("base64");

describe("Multi-Level Workflow — Sequential Signing", () => {
  let workflowId: number;
  let step1Id: number;
  let step2Id: number;

  it("creates a 3-step approval workflow", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const result = await caller.workflows.createWithSteps({
      name: "Approval Test Workflow",
      documentName: "contract.pdf",
      fileBase64: fakePdf,
      steps: [
        { stepOrder: 1, assignedUserId: 180034, assignedDesignation: "Assistant Manager", assignedName: "Test Signer" },
        { stepOrder: 2, assignedDesignation: "Manager", assignedName: "Manager User" },
        { stepOrder: 3, assignedDesignation: "Senior Manager", assignedName: "Senior Manager User" },
      ],
    });
    expect(result).toHaveProperty("id");
    workflowId = result.id;
  });

  it("retrieves workflow detail with 3 steps", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const detail = await caller.workflows.getDetail({ id: workflowId });
    expect(detail.steps).toHaveLength(3);
    expect(detail.steps[0].assignedDesignation).toBe("Assistant Manager");
    expect(detail.status).toBe("pending");
    step1Id = detail.steps[0].id;
    step2Id = detail.steps[1].id;
  });

  it("lists workflow in listAll with correct step counts", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const list = await caller.workflows.listAll();
    const found = list.find(w => w.id === workflowId);
    expect(found).toBeDefined();
    expect(found?.totalSteps).toBe(3);
    expect(found?.completedSteps).toBe(0);
  });

  it("blocks signing step 2 before step 1 is complete", async () => {
    const caller = appRouter.createCaller(signerCtx);
    await expect(
      caller.workflows.signStep({ instanceId: workflowId, stepId: step2Id, useSimpleApproval: true })
    ).rejects.toThrow();
  });

  it("allows assigned user to sign step 1 with simple approval", async () => {
    const caller = appRouter.createCaller(signerCtx);
    const result = await caller.workflows.signStep({
      instanceId: workflowId,
      stepId: step1Id,
      useSimpleApproval: true,
      comment: "Reviewed and approved",
    });
    expect(result.success).toBe(true);
    expect(result.isCompleted).toBe(false);
  });

  it("advances workflow to step 2 after step 1 is signed", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const detail = await caller.workflows.getDetail({ id: workflowId });
    expect(detail.currentStep).toBe(2);
    expect(detail.steps[0].status).toBe("signed");
    expect(detail.steps[1].status).toBe("pending");
  });

  it("verifies signatures — step 1 valid, steps 2 & 3 not yet signed", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const v = await caller.workflows.verifySignatures({ instanceId: workflowId });
    expect(v.signedSteps).toBe(1);
    expect(v.totalSteps).toBe(3);
    expect(v.results[0].isValid).toBe(true);
    expect(v.results[1].isValid).toBe(false);
  });

  it("allows rejecting the current step (step 2)", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const detail = await caller.workflows.getDetail({ id: workflowId });
    const result = await caller.workflows.rejectStep({
      instanceId: workflowId,
      stepId: detail.steps[1].id,
      comment: "Document needs revision — please update section 3",
    });
    expect(result.success).toBe(true);
  });

  it("marks workflow as rejected after step rejection", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const detail = await caller.workflows.getDetail({ id: workflowId });
    expect(detail.status).toBe("rejected");
  });

  it("has a complete audit trail with signed, advanced, and rejected actions", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const detail = await caller.workflows.getDetail({ id: workflowId });
    const actions = detail.audit.map((a: { action: string }) => a.action);
    expect(actions).toContain("signed");
    expect(actions).toContain("advanced");
    expect(actions).toContain("rejected");
  });

  it("deletes the workflow", async () => {
    const caller = appRouter.createCaller(adminCtx);
    const result = await caller.workflows.delete({ id: workflowId });
    expect(result.success).toBe(true);
  });
});

describe("Workflow — Permission Enforcement", () => {
   it("blocks non-assigned user from signing an assigned step", async () => {
    const adminCaller = appRouter.createCaller(adminCtx);
    const { id } = await adminCaller.workflows.createWithSteps({
      name: "Permission Test",
      documentName: "perm.pdf",
      fileBase64: fakePdf,
      steps: [{ stepOrder: 1, assignedUserId: 99999, assignedDesignation: "Other User", assignedName: "Other" }],
    });
    const detail = await adminCaller.workflows.getDetail({ id });
    const stepId = detail.steps[0].id;
    const signerCaller = appRouter.createCaller(signerCtx); // id=180034, not 99999
    await expect(
      signerCaller.workflows.signStep({ instanceId: id, stepId, useSimpleApproval: true })
    ).rejects.toThrow();
    await adminCaller.workflows.delete({ id });
  }, 15000);
});
