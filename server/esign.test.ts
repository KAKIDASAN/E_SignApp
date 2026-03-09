import { describe, expect, it } from "vitest";
import {
  generateSHA256,
  generateKeyPair,
  encryptPrivateKey,
  decryptPrivateKey,
  signDocumentHash,
  verifySignature,
  generateFingerprint,
  generateCertificateData,
} from "./cryptoService";
import { appRouter } from "./routers";
import type { TrpcContext } from "./_core/context";

// ─── Crypto Service Tests ─────────────────────────────────────────────────────

describe("cryptoService", () => {
  describe("generateSHA256", () => {
    it("generates a 64-character hex hash from a string", () => {
      const hash = generateSHA256("hello world");
      expect(hash).toHaveLength(64);
      expect(hash).toMatch(/^[a-f0-9]+$/);
    });

    it("generates a deterministic hash for the same input", () => {
      const hash1 = generateSHA256("test document content");
      const hash2 = generateSHA256("test document content");
      expect(hash1).toBe(hash2);
    });

    it("generates different hashes for different inputs", () => {
      const hash1 = generateSHA256("document A");
      const hash2 = generateSHA256("document B");
      expect(hash1).not.toBe(hash2);
    });

    it("generates hash from Buffer", () => {
      const buf = Buffer.from("binary content");
      const hash = generateSHA256(buf);
      expect(hash).toHaveLength(64);
    });
  });

  describe("generateKeyPair", () => {
    it("generates a valid RSA key pair", () => {
      const { publicKey, privateKey } = generateKeyPair();
      expect(publicKey).toContain("BEGIN PUBLIC KEY");
      expect(privateKey).toContain("BEGIN PRIVATE KEY");
    });

    it("generates unique key pairs each time", () => {
      const kp1 = generateKeyPair();
      const kp2 = generateKeyPair();
      expect(kp1.publicKey).not.toBe(kp2.publicKey);
    });
  });

  describe("encryptPrivateKey / decryptPrivateKey", () => {
    it("encrypts and decrypts a private key correctly", () => {
      const { privateKey } = generateKeyPair();
      const passphrase = "test-passphrase-123";
      const encrypted = encryptPrivateKey(privateKey, passphrase);
      const decrypted = decryptPrivateKey(encrypted, passphrase);
      expect(decrypted).toBe(privateKey);
    });

    it("produces different ciphertext each time (random IV)", () => {
      const { privateKey } = generateKeyPair();
      const enc1 = encryptPrivateKey(privateKey, "pass");
      const enc2 = encryptPrivateKey(privateKey, "pass");
      expect(enc1).not.toBe(enc2);
    });

    it("fails to decrypt with wrong passphrase", () => {
      const { privateKey } = generateKeyPair();
      const encrypted = encryptPrivateKey(privateKey, "correct-pass");
      expect(() => decryptPrivateKey(encrypted, "wrong-pass")).toThrow();
    });
  });

  describe("signDocumentHash / verifySignature", () => {
    it("signs and verifies a document hash successfully", () => {
      const { publicKey, privateKey } = generateKeyPair();
      const docHash = generateSHA256("important document content");
      const signature = signDocumentHash(docHash, privateKey);
      const isValid = verifySignature(docHash, signature, publicKey);
      expect(isValid).toBe(true);
    });

    it("rejects a tampered document hash", () => {
      const { publicKey, privateKey } = generateKeyPair();
      const docHash = generateSHA256("original content");
      const signature = signDocumentHash(docHash, privateKey);
      const tamperedHash = generateSHA256("tampered content");
      const isValid = verifySignature(tamperedHash, signature, publicKey);
      expect(isValid).toBe(false);
    });

    it("rejects a signature verified with wrong public key", () => {
      const kp1 = generateKeyPair();
      const kp2 = generateKeyPair();
      const docHash = generateSHA256("document");
      const signature = signDocumentHash(docHash, kp1.privateKey);
      const isValid = verifySignature(docHash, signature, kp2.publicKey);
      expect(isValid).toBe(false);
    });
  });

  describe("generateFingerprint", () => {
    it("generates a 40-character fingerprint", () => {
      const { publicKey } = generateKeyPair();
      const fp = generateFingerprint(publicKey);
      expect(fp).toHaveLength(40);
      expect(fp).toMatch(/^[a-f0-9]+$/);
    });
  });

  describe("generateCertificateData", () => {
    it("generates valid JSON certificate data", () => {
      const { publicKey } = generateKeyPair();
      const certData = generateCertificateData(1, "Test User", publicKey);
      const parsed = JSON.parse(certData);
      expect(parsed.subject.userId).toBe(1);
      expect(parsed.subject.commonName).toBe("Test User");
      expect(parsed.issuer).toBe("E-Sign Internal CA");
      expect(parsed.publicKey).toBe(publicKey);
    });
  });
});

// ─── Auth Router Tests ────────────────────────────────────────────────────────

function createMockContext(role: "user" | "admin" = "user"): TrpcContext {
  const clearedCookies: Array<{ name: string; options: Record<string, unknown> }> = [];
  return {
    user: {
      id: 1,
      openId: "test-open-id",
      email: "test@example.com",
      name: "Test User",
      loginMethod: "manus",
      role,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
    },
    req: { protocol: "https", headers: {} } as TrpcContext["req"],
    res: {
      clearCookie: (name: string, options: Record<string, unknown>) => {
        clearedCookies.push({ name, options });
      },
    } as TrpcContext["res"],
  };
}

describe("auth router", () => {
  it("returns the current user from auth.me", async () => {
    const ctx = createMockContext();
    const caller = appRouter.createCaller(ctx);
    const user = await caller.auth.me();
    expect(user?.email).toBe("test@example.com");
    expect(user?.role).toBe("user");
  });

  it("clears session cookie on logout", async () => {
    const clearedCookies: Array<{ name: string; options: Record<string, unknown> }> = [];
    const ctx: TrpcContext = {
      ...createMockContext(),
      res: {
        clearCookie: (name: string, options: Record<string, unknown>) => {
          clearedCookies.push({ name, options });
        },
      } as TrpcContext["res"],
    };
    const caller = appRouter.createCaller(ctx);
    const result = await caller.auth.logout();
    expect(result.success).toBe(true);
    expect(clearedCookies).toHaveLength(1);
    expect(clearedCookies[0]?.options).toMatchObject({ maxAge: -1 });
  });
});

describe("users router (admin guard)", () => {
  it("throws FORBIDDEN for non-admin users", async () => {
    const ctx = createMockContext("user");
    const caller = appRouter.createCaller(ctx);
    await expect(caller.users.list({ limit: 10, offset: 0 })).rejects.toThrow("Admin access required");
  });
});
