/**
 * bpmnEngine.ts — WBS 2: BPMN2 Workflow Engine
 * Tables: bpmn_process_master, bpmn_process_version, bpmn_process_instance,
 *         bpmn_task_instance, bpmn_task_comment
 * No constraints or indexes for prototyping
 */

import { getPool } from "./db.js";
import { logAudit } from "./logEngine.js";

// ─── Schema Init ─────────────────────────────────────────────────────────────

export async function initBpmnSchema(): Promise<void> {
  const pool = await getPool();

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='bpmn_process_master' AND xtype='U')
    CREATE TABLE bpmn_process_master (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      name          NVARCHAR(256) NOT NULL,
      version       INT NOT NULL DEFAULT 1,
      description   NVARCHAR(1024) NULL,
      bpmnXml       NVARCHAR(MAX) NOT NULL,
      status        NVARCHAR(32) NOT NULL DEFAULT 'draft',
      documentTypes NVARCHAR(1024) NULL,
      createdBy     INT NULL,
      universeId    NVARCHAR(64) NULL,
      companyId     NVARCHAR(64) NULL,
      createdAt     DATETIME NOT NULL DEFAULT GETDATE(),
      updatedAt     DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='bpmn_process_version' AND xtype='U')
    CREATE TABLE bpmn_process_version (
      id            INT IDENTITY(1,1) PRIMARY KEY,
      processId     INT NOT NULL,
      versionNumber INT NOT NULL,
      bpmnXml       NVARCHAR(MAX) NOT NULL,
      changeNotes   NVARCHAR(1024) NULL,
      publishedBy   INT NULL,
      publishedAt   DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='bpmn_process_instance' AND xtype='U')
    CREATE TABLE bpmn_process_instance (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      processMasterId INT NOT NULL,
      documentId      NVARCHAR(128) NULL,
      documentType    NVARCHAR(64) NULL,
      currentNodeId   NVARCHAR(128) NULL,
      status          NVARCHAR(32) NOT NULL DEFAULT 'running',
      startedBy       INT NULL,
      startedAt       DATETIME NOT NULL DEFAULT GETDATE(),
      completedAt     DATETIME NULL,
      slaDueAt        DATETIME NULL,
      universeId      NVARCHAR(64) NULL,
      companyId       NVARCHAR(64) NULL
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='bpmn_task_instance' AND xtype='U')
    CREATE TABLE bpmn_task_instance (
      id                INT IDENTITY(1,1) PRIMARY KEY,
      processInstanceId INT NOT NULL,
      nodeId            NVARCHAR(128) NOT NULL,
      nodeType          NVARCHAR(64) NOT NULL,
      nodeName          NVARCHAR(256) NULL,
      assigneeId        INT NULL,
      assigneeRole      NVARCHAR(64) NULL,
      status            NVARCHAR(32) NOT NULL DEFAULT 'pending',
      actionTaken       NVARCHAR(32) NULL,
      comment           NVARCHAR(MAX) NULL,
      startedAt         DATETIME NOT NULL DEFAULT GETDATE(),
      completedAt       DATETIME NULL,
      durationMs        INT NULL,
      slaDueAt          DATETIME NULL
    )
  `);

  await pool.request().query(`
    IF NOT EXISTS (SELECT * FROM sysobjects WHERE name='bpmn_task_comment' AND xtype='U')
    CREATE TABLE bpmn_task_comment (
      id              INT IDENTITY(1,1) PRIMARY KEY,
      taskInstanceId  INT NOT NULL,
      authorId        INT NULL,
      authorName      NVARCHAR(256) NULL,
      commentText     NVARCHAR(MAX) NOT NULL,
      attachmentUrl   NVARCHAR(1024) NULL,
      createdAt       DATETIME NOT NULL DEFAULT GETDATE()
    )
  `);

  console.log("[BpmnEngine] BPMN2 tables ready");
}

// ─── Process Master CRUD ─────────────────────────────────────────────────────

export async function createProcessMaster(data: {
  name: string; description?: string; bpmnXml: string;
  documentTypes?: string[]; createdBy?: number;
}) {
  const pool = await getPool();
  const result = await pool.request()
    .input("name", data.name)
    .input("description", data.description ?? null)
    .input("bpmnXml", data.bpmnXml)
    .input("documentTypes", data.documentTypes ? JSON.stringify(data.documentTypes) : null)
    .input("createdBy", data.createdBy ?? null)
    .query(`
      INSERT INTO bpmn_process_master (name, description, bpmnXml, documentTypes, createdBy)
      OUTPUT INSERTED.id
      VALUES (@name, @description, @bpmnXml, @documentTypes, @createdBy)
    `);
  return result.recordset[0].id as number;
}

export async function updateProcessMaster(id: number, data: {
  name?: string; description?: string; bpmnXml?: string;
  status?: string; documentTypes?: string[];
}) {
  const pool = await getPool();
  await pool.request()
    .input("id", id)
    .input("name", data.name ?? null)
    .input("description", data.description ?? null)
    .input("bpmnXml", data.bpmnXml ?? null)
    .input("status", data.status ?? null)
    .input("documentTypes", data.documentTypes ? JSON.stringify(data.documentTypes) : null)
    .query(`
      UPDATE bpmn_process_master SET
        name = COALESCE(@name, name),
        description = COALESCE(@description, description),
        bpmnXml = COALESCE(@bpmnXml, bpmnXml),
        status = COALESCE(@status, status),
        documentTypes = COALESCE(@documentTypes, documentTypes),
        updatedAt = GETDATE()
      WHERE id = @id
    `);
}

export async function listProcessMasters() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT id, name, version, description, status, documentTypes, createdBy, createdAt, updatedAt
    FROM bpmn_process_master ORDER BY updatedAt DESC
  `);
  return result.recordset;
}

export async function getProcessMaster(id: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", id)
    .query(`SELECT * FROM bpmn_process_master WHERE id = @id`);
  return result.recordset[0] ?? null;
}

// ─── Instance Management ─────────────────────────────────────────────────────

export async function startProcessInstance(data: {
  processMasterId: number; documentId?: string; documentType?: string;
  startedBy?: number; slaDueAt?: Date;
}) {
  const pool = await getPool();
  const result = await pool.request()
    .input("processMasterId", data.processMasterId)
    .input("documentId", data.documentId ?? null)
    .input("documentType", data.documentType ?? null)
    .input("startedBy", data.startedBy ?? null)
    .input("slaDueAt", data.slaDueAt ?? null)
    .query(`
      INSERT INTO bpmn_process_instance
        (processMasterId, documentId, documentType, startedBy, slaDueAt)
      OUTPUT INSERTED.id
      VALUES (@processMasterId, @documentId, @documentType, @startedBy, @slaDueAt)
    `);
  const instanceId = result.recordset[0].id as number;

  await logAudit({
    eventType: "workflow_start",
    entityType: "bpmn_instance",
    entityId: String(instanceId),
    actorId: data.startedBy,
    description: `Started workflow instance for document ${data.documentId ?? "N/A"}`,
  });

  return instanceId;
}

export async function getProcessInstance(id: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("id", id)
    .query(`
      SELECT i.*, m.name as processName, m.bpmnXml
      FROM bpmn_process_instance i
      JOIN bpmn_process_master m ON i.processMasterId = m.id
      WHERE i.id = @id
    `);
  return result.recordset[0] ?? null;
}

export async function listInstances(opts: {
  status?: string; documentId?: string; startedBy?: number;
  page?: number; pageSize?: number;
}) {
  const pool = await getPool();
  const { page = 1, pageSize = 50, status, documentId, startedBy } = opts;
  const offset = (page - 1) * pageSize;
  let where = "WHERE 1=1";
  const req = pool.request().input("offset", offset).input("pageSize", pageSize);
  if (status) { where += " AND i.status = @status"; req.input("status", status); }
  if (documentId) { where += " AND i.documentId = @documentId"; req.input("documentId", documentId); }
  if (startedBy) { where += " AND i.startedBy = @startedBy"; req.input("startedBy", startedBy); }
  const result = await req.query(`
    SELECT i.*, m.name as processName
    FROM bpmn_process_instance i
    JOIN bpmn_process_master m ON i.processMasterId = m.id
    ${where}
    ORDER BY i.startedAt DESC
    OFFSET @offset ROWS FETCH NEXT @pageSize ROWS ONLY
  `);
  return result.recordset;
}

// ─── Task Management ─────────────────────────────────────────────────────────

export async function createTaskInstance(data: {
  processInstanceId: number; nodeId: string; nodeType: string;
  nodeName?: string; assigneeId?: number; assigneeRole?: string; slaDueAt?: Date;
}) {
  const pool = await getPool();
  const result = await pool.request()
    .input("processInstanceId", data.processInstanceId)
    .input("nodeId", data.nodeId)
    .input("nodeType", data.nodeType)
    .input("nodeName", data.nodeName ?? null)
    .input("assigneeId", data.assigneeId ?? null)
    .input("assigneeRole", data.assigneeRole ?? null)
    .input("slaDueAt", data.slaDueAt ?? null)
    .query(`
      INSERT INTO bpmn_task_instance
        (processInstanceId, nodeId, nodeType, nodeName, assigneeId, assigneeRole, slaDueAt)
      OUTPUT INSERTED.id
      VALUES (@processInstanceId, @nodeId, @nodeType, @nodeName, @assigneeId, @assigneeRole, @slaDueAt)
    `);
  return result.recordset[0].id as number;
}

export async function completeTask(taskId: number, data: {
  actionTaken: "approved" | "rejected" | "signed" | "delegated" | "reviewed";
  comment?: string; actorId?: number;
}) {
  const pool = await getPool();
  const startResult = await pool.request()
    .input("taskId", taskId)
    .query(`SELECT startedAt, processInstanceId, nodeId FROM bpmn_task_instance WHERE id = @taskId`);
  const task = startResult.recordset[0];
  const durationMs = task ? Date.now() - new Date(task.startedAt).getTime() : 0;

  await pool.request()
    .input("taskId", taskId)
    .input("actionTaken", data.actionTaken)
    .input("comment", data.comment ?? null)
    .input("durationMs", durationMs)
    .query(`
      UPDATE bpmn_task_instance SET
        status = 'completed', actionTaken = @actionTaken,
        comment = @comment, completedAt = GETDATE(), durationMs = @durationMs
      WHERE id = @taskId
    `);

  if (task) {
    // Update process instance current node
    await pool.request()
      .input("instanceId", task.processInstanceId)
      .input("nodeId", task.nodeId)
      .query(`UPDATE bpmn_process_instance SET currentNodeId = @nodeId WHERE id = @instanceId`);

    // If rejected, mark instance as rejected
    if (data.actionTaken === "rejected") {
      await pool.request()
        .input("instanceId", task.processInstanceId)
        .query(`UPDATE bpmn_process_instance SET status = 'rejected', completedAt = GETDATE() WHERE id = @instanceId`);
    }
  }

  await logAudit({
    eventType: data.actionTaken === "approved" ? "approve" : data.actionTaken === "rejected" ? "reject" : "task_complete",
    entityType: "bpmn_task",
    entityId: String(taskId),
    actorId: data.actorId,
    description: `Task ${taskId} ${data.actionTaken}: ${data.comment ?? ""}`,
  });
}

export async function addTaskComment(data: {
  taskInstanceId: number; authorId?: number; authorName?: string;
  commentText: string; attachmentUrl?: string;
}) {
  const pool = await getPool();
  await pool.request()
    .input("taskInstanceId", data.taskInstanceId)
    .input("authorId", data.authorId ?? null)
    .input("authorName", data.authorName ?? null)
    .input("commentText", data.commentText)
    .input("attachmentUrl", data.attachmentUrl ?? null)
    .query(`
      INSERT INTO bpmn_task_comment (taskInstanceId, authorId, authorName, commentText, attachmentUrl)
      VALUES (@taskInstanceId, @authorId, @authorName, @commentText, @attachmentUrl)
    `);
}

export async function getMyTasks(assigneeId: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("assigneeId", assigneeId)
    .query(`
      SELECT t.*, i.documentId, i.documentType, i.slaDueAt as instanceSlaDue,
             m.name as processName
      FROM bpmn_task_instance t
      JOIN bpmn_process_instance i ON t.processInstanceId = i.id
      JOIN bpmn_process_master m ON i.processMasterId = m.id
      WHERE t.assigneeId = @assigneeId AND t.status = 'pending'
      ORDER BY t.slaDueAt ASC
    `);
  return result.recordset;
}

export async function getTasksByInstance(instanceId: number) {
  const pool = await getPool();
  const result = await pool.request()
    .input("instanceId", instanceId)
    .query(`
      SELECT t.*, c.commentText, c.authorName, c.createdAt as commentAt
      FROM bpmn_task_instance t
      LEFT JOIN bpmn_task_comment c ON c.taskInstanceId = t.id
      WHERE t.processInstanceId = @instanceId
      ORDER BY t.startedAt ASC
    `);
  return result.recordset;
}

export async function getBpmnStats() {
  const pool = await getPool();
  const result = await pool.request().query(`
    SELECT
      COUNT(*) as totalInstances,
      SUM(CASE WHEN status = 'running' THEN 1 ELSE 0 END) as running,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed,
      SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) as rejected,
      SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END) as cancelled
    FROM bpmn_process_instance
  `);
  return result.recordset[0];
}
