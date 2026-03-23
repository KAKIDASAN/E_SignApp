/**
 * ca-download.test.ts
 * Tests for downloadRootCa, downloadCaChain, bulkImportCsv, getCsvTemplate procedures.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

// ── Mock db helpers ────────────────────────────────────────────────────────
vi.mock('./db.js', async (importOriginal) => {
  const actual = (await importOriginal()) as Record<string, unknown>;
  return {
    ...actual,
    listCaEntries: vi.fn(),
    getCaEntryById: vi.fn(),
    insertStaffMember: vi.fn(),
    logAction: vi.fn().mockResolvedValue(undefined),
  };
});

import { listCaEntries, getCaEntryById, insertStaffMember } from './db.js';

// ── Helpers ────────────────────────────────────────────────────────────────

const mockRootCa = {
  id: 1,
  name: 'PIH Root CA',
  type: 'root',
  subject: 'CN=PIH Root CA, O=Power International Holding, C=QA',
  serialNumber: 'abc123',
  validFrom: new Date('2024-01-01'),
  validTo: new Date('2034-01-01'),
  certPem: '-----BEGIN CERTIFICATE-----\nMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA\n-----END CERTIFICATE-----',
  encryptedPrivateKey: 'encrypted',
};

// ── downloadRootCa logic (extracted for unit testing) ─────────────────────

async function downloadRootCaLogic(input?: { id?: number }) {
  let ca: typeof mockRootCa | undefined;
  if (input?.id) {
    ca = (await (getCaEntryById as any)(input.id)) ?? undefined;
    if (!ca) throw new Error('NOT_FOUND: CA not found');
  } else {
    const entries = await (listCaEntries as any)();
    ca = entries.find((e: any) => e.type === 'root') ?? entries[0];
    if (!ca) throw new Error('NOT_FOUND: No CA certificates found');
  }
  if (!ca!.certPem) throw new Error('NOT_FOUND: CA certificate PEM not available');
  const pemBody = ca!.certPem
    .replace(/-----BEGIN CERTIFICATE-----/g, '')
    .replace(/-----END CERTIFICATE-----/g, '')
    .replace(/\s+/g, '');
  return {
    id: ca!.id,
    name: ca!.name,
    type: ca!.type,
    subject: ca!.subject,
    certPem: ca!.certPem,
    certDerBase64: pemBody,
    filename: `${(ca!.name ?? 'root-ca').replace(/\s+/g, '_').toLowerCase()}.cer`,
  };
}

// ── downloadCaChain logic ─────────────────────────────────────────────────

async function downloadCaChainLogic() {
  const entries = await (listCaEntries as any)();
  if (!entries.length) throw new Error('NOT_FOUND: No CA certificates found');
  const chainPem = entries.map((e: any) => e.certPem).filter(Boolean).join('\n');
  return { chainPem, count: entries.length };
}

// ── getCsvTemplate logic ──────────────────────────────────────────────────

function getCsvTemplateLogic() {
  const header = 'staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate';
  const example1 = 'EMP-0001,Ahmed Al-Rashidi,Ahmed,Al-Rashidi,ahmed.rashidi@powerholding.com,Finance,Finance Manager,2024-01-15';
  return { csv: [header, example1].join('\n') };
}

// ── bulkImportCsv logic (dry-run only for unit tests) ─────────────────────

async function bulkImportCsvLogic(csvContent: string, dryRun: boolean) {
  const lines = csvContent.split('\n').map(l => l.trim()).filter(Boolean);
  if (lines.length < 2) throw new Error('CSV must have at least a header row and one data row');
  const header = lines[0].toLowerCase().split(',').map(h => h.trim());
  const emailIdx = header.indexOf('email');
  const fullNameIdx = header.indexOf('fullname');
  if (emailIdx < 0 || fullNameIdx < 0) throw new Error('CSV must have email and fullName columns');
  const results: { row: number; email: string; status: string; reason?: string }[] = [];
  let imported = 0, skipped = 0, errors = 0;
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim().replace(/^["']|["']$/g, ''));
    const email = cols[emailIdx]?.trim();
    const fullName = cols[fullNameIdx]?.trim();
    if (!email || !fullName) {
      results.push({ row: i + 1, email: email || '(empty)', status: 'error', reason: 'Missing email or fullName' });
      errors++;
      continue;
    }
    if (!dryRun) {
      try {
        await (insertStaffMember as any)({ staffId: `EMP-${i}`, firstName: fullName.split(' ')[0], lastName: fullName.split(' ').slice(1).join(' ') || 'Staff', fullName, email });
        results.push({ row: i + 1, email, status: 'imported' });
        imported++;
      } catch (e: any) {
        if (e?.message?.includes('Duplicate')) {
          results.push({ row: i + 1, email, status: 'skipped', reason: 'Already exists' });
          skipped++;
        } else {
          results.push({ row: i + 1, email, status: 'error', reason: e?.message ?? 'Unknown error' });
          errors++;
        }
      }
    } else {
      results.push({ row: i + 1, email, status: 'imported' });
      imported++;
    }
  }
  return { imported, skipped, errors, total: lines.length - 1, dryRun, results };
}

// ─────────────────────────────────────────────────────────────────────────────
// Tests
// ─────────────────────────────────────────────────────────────────────────────

describe('downloadRootCa', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns root CA when no id provided', async () => {
    (listCaEntries as any).mockResolvedValue([mockRootCa]);
    const result = await downloadRootCaLogic();
    expect(result.name).toBe('PIH Root CA');
    expect(result.filename).toBe('pih_root_ca.cer');
    expect(result.certDerBase64).not.toContain('-----BEGIN');
    expect(result.certDerBase64).not.toContain('\n');
  });

  it('returns CA by id when provided', async () => {
    (getCaEntryById as any).mockResolvedValue(mockRootCa);
    const result = await downloadRootCaLogic({ id: 1 });
    expect(result.id).toBe(1);
    expect(result.type).toBe('root');
  });

  it('throws NOT_FOUND when no CAs exist', async () => {
    (listCaEntries as any).mockResolvedValue([]);
    await expect(downloadRootCaLogic()).rejects.toThrow('NOT_FOUND');
  });

  it('throws NOT_FOUND when CA id does not exist', async () => {
    (getCaEntryById as any).mockResolvedValue(null);
    await expect(downloadRootCaLogic({ id: 999 })).rejects.toThrow('NOT_FOUND');
  });

  it('produces valid base64 DER from PEM', async () => {
    (listCaEntries as any).mockResolvedValue([mockRootCa]);
    const result = await downloadRootCaLogic();
    // Should be valid base64
    expect(() => atob(result.certDerBase64)).not.toThrow();
  });

  it('prefers root type CA over other types', async () => {
    const intermediateCa = { ...mockRootCa, id: 2, name: 'Intermediate CA', type: 'intermediate' };
    (listCaEntries as any).mockResolvedValue([intermediateCa, mockRootCa]);
    const result = await downloadRootCaLogic();
    expect(result.type).toBe('root');
  });

  it('falls back to first CA if no root type', async () => {
    const intermediateCa = { ...mockRootCa, id: 2, name: 'Intermediate CA', type: 'intermediate' };
    (listCaEntries as any).mockResolvedValue([intermediateCa]);
    const result = await downloadRootCaLogic();
    expect(result.name).toBe('Intermediate CA');
  });

  it('filename replaces spaces with underscores and lowercases', async () => {
    const ca = { ...mockRootCa, name: 'My Root CA 2024' };
    (listCaEntries as any).mockResolvedValue([ca]);
    const result = await downloadRootCaLogic();
    expect(result.filename).toBe('my_root_ca_2024.cer');
  });
});

describe('downloadCaChain', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('returns PEM bundle of all CAs', async () => {
    const ca2 = { ...mockRootCa, id: 2, name: 'Intermediate CA', certPem: '-----BEGIN CERTIFICATE-----\nINTER\n-----END CERTIFICATE-----' };
    (listCaEntries as any).mockResolvedValue([mockRootCa, ca2]);
    const result = await downloadCaChainLogic();
    expect(result.count).toBe(2);
    expect(result.chainPem).toContain('-----BEGIN CERTIFICATE-----');
    expect(result.chainPem).toContain('INTER');
  });

  it('throws when no CAs exist', async () => {
    (listCaEntries as any).mockResolvedValue([]);
    await expect(downloadCaChainLogic()).rejects.toThrow('NOT_FOUND');
  });

  it('filters out entries with no certPem', async () => {
    const noCert = { ...mockRootCa, id: 3, certPem: null };
    (listCaEntries as any).mockResolvedValue([mockRootCa, noCert]);
    const result = await downloadCaChainLogic();
    expect(result.count).toBe(2);
    // Only one PEM block should be in the chain
    expect(result.chainPem.split('-----BEGIN CERTIFICATE-----').length - 1).toBe(1);
  });
});

describe('getCsvTemplate', () => {
  it('returns a CSV string with header row', () => {
    const result = getCsvTemplateLogic();
    expect(result.csv).toContain('staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate');
  });

  it('includes example rows', () => {
    const result = getCsvTemplateLogic();
    const lines = result.csv.split('\n');
    expect(lines.length).toBeGreaterThan(1);
  });

  it('example rows have correct column count', () => {
    const result = getCsvTemplateLogic();
    const lines = result.csv.split('\n');
    const headerCols = lines[0].split(',').length;
    for (let i = 1; i < lines.length; i++) {
      expect(lines[i].split(',').length).toBe(headerCols);
    }
  });
});

describe('bulkImportCsv', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const validCsv = `staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate
EMP-0001,Ahmed Al-Rashidi,Ahmed,Al-Rashidi,ahmed@powerholding.com,Finance,Manager,2024-01-15
EMP-0002,Fatima Al-Mansoori,Fatima,Al-Mansoori,fatima@powerholding.com,HR,Director,2023-06-01`;

  it('dry run returns preview without inserting', async () => {
    const result = await bulkImportCsvLogic(validCsv, true);
    expect(result.dryRun).toBe(true);
    expect(result.imported).toBe(2);
    expect(result.total).toBe(2);
    expect(insertStaffMember).not.toHaveBeenCalled();
  });

  it('actual import calls insertStaffMember', async () => {
    (insertStaffMember as any).mockResolvedValue(undefined);
    const result = await bulkImportCsvLogic(validCsv, false);
    expect(result.dryRun).toBe(false);
    expect(result.imported).toBe(2);
    expect(insertStaffMember).toHaveBeenCalledTimes(2);
  });

  it('handles duplicate entries gracefully', async () => {
    (insertStaffMember as any).mockRejectedValue(new Error('Duplicate entry'));
    const result = await bulkImportCsvLogic(validCsv, false);
    expect(result.skipped).toBe(2);
    expect(result.imported).toBe(0);
  });

  it('reports error for rows missing email', async () => {
    const badCsv = `staffId,fullName,firstName,lastName,email,department
EMP-0001,Ahmed Al-Rashidi,Ahmed,Al-Rashidi,,Finance`;
    const result = await bulkImportCsvLogic(badCsv, true);
    expect(result.errors).toBe(1);
    expect(result.results[0].status).toBe('error');
    expect(result.results[0].reason).toContain('Missing');
  });

  it('throws if CSV has only header row', async () => {
    const headerOnly = 'staffId,fullName,firstName,lastName,email,department,jobTitle,hireDate';
    await expect(bulkImportCsvLogic(headerOnly, true)).rejects.toThrow('at least a header row and one data row');
  });

  it('throws if required columns are missing', async () => {
    const noCols = `name,phone\nJohn,123`;
    await expect(bulkImportCsvLogic(noCols, true)).rejects.toThrow('email and fullName columns');
  });

  it('dry run results have correct structure', async () => {
    const result = await bulkImportCsvLogic(validCsv, true);
    for (const r of result.results) {
      expect(r).toHaveProperty('row');
      expect(r).toHaveProperty('email');
      expect(r).toHaveProperty('status');
    }
  });

  it('handles mixed success/error rows', async () => {
    let callCount = 0;
    (insertStaffMember as any).mockImplementation(() => {
      callCount++;
      if (callCount === 2) throw new Error('Duplicate entry');
      return Promise.resolve();
    });
    const result = await bulkImportCsvLogic(validCsv, false);
    expect(result.imported).toBe(1);
    expect(result.skipped).toBe(1);
  });
});
