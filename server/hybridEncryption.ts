/**
 * hybridEncryption.ts — Node.js 18 crypto (forge-free)
 * RSA-OAEP + AES-256-GCM hybrid encryption for secure document storage.
 */
import crypto from "crypto";

export interface WrappedKey {
  adminId: string;
  adminName: string;
  wrappedKeyBase64: string;
  addedAt: string;
}
export interface EncryptedDocument {
  version: number;
  algorithm: string;
  ciphertextBase64: string;
  ivBase64: string;
  authTagBase64: string;
  wrappedKeys: WrappedKey[];
  encryptedAt: string;
  documentType: string;
  description: string;
}
export interface AdminPublicKeyInput {
  adminId: string;
  adminName: string;
  publicKeyPem: string;
}

function rsaOaepEncrypt(publicKeyPem: string, data: Buffer): Buffer {
  return crypto.publicEncrypt(
    { key: publicKeyPem, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    data
  );
}

function rsaOaepDecrypt(privateKeyPem: string, passphrase: string, data: Buffer): Buffer {
  return crypto.privateDecrypt(
    { key: privateKeyPem, passphrase: passphrase || undefined, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    data
  );
}

export function encryptDocument(
  plaintext: string,
  admins: AdminPublicKeyInput[],
  documentType = "document",
  description = ""
): EncryptedDocument {
  if (admins.length === 0) throw new Error("At least one admin public key is required");
  const sessionKey = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", sessionKey, iv);
  const ciphertextBuf = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const wrappedKeys: WrappedKey[] = admins.map((admin) => ({
    adminId: admin.adminId,
    adminName: admin.adminName,
    wrappedKeyBase64: rsaOaepEncrypt(admin.publicKeyPem, sessionKey).toString("base64"),
    addedAt: new Date().toISOString(),
  }));
  return {
    version: 1, algorithm: "AES-256-GCM + RSA-OAEP-SHA256",
    ciphertextBase64: ciphertextBuf.toString("base64"),
    ivBase64: iv.toString("base64"),
    authTagBase64: authTag.toString("base64"),
    wrappedKeys, encryptedAt: new Date().toISOString(),
    documentType, description,
  };
}

export function decryptDocument(
  doc: EncryptedDocument,
  adminId: string,
  privateKeyPem: string,
  passphrase: string
): string {
  const wrappedKeyEntry = doc.wrappedKeys.find((wk) => wk.adminId === adminId);
  if (!wrappedKeyEntry) throw new Error(`Admin '${adminId}' is not authorised for this document`);
  let sessionKey: Buffer;
  try {
    sessionKey = rsaOaepDecrypt(privateKeyPem, passphrase, Buffer.from(wrappedKeyEntry.wrappedKeyBase64, "base64"));
  } catch (e: any) {
    throw new Error(`Failed to unwrap session key: ${e.message}`);
  }
  const iv = Buffer.from(doc.ivBase64, "base64");
  const ciphertext = Buffer.from(doc.ciphertextBase64, "base64");
  const authTag = Buffer.from(doc.authTagBase64, "base64");
  const decipher = crypto.createDecipheriv("aes-256-gcm", sessionKey, iv);
  decipher.setAuthTag(authTag);
  try {
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8");
  } catch (e: any) {
    throw new Error(`AES-GCM decryption failed — document may be tampered: ${e.message}`);
  }
}

export function addAdminToDocument(
  doc: EncryptedDocument,
  existingAdminId: string,
  existingPrivateKeyPem: string,
  existingPassphrase: string,
  newAdmin: AdminPublicKeyInput
): EncryptedDocument {
  if (doc.wrappedKeys.some((wk) => wk.adminId === newAdmin.adminId))
    throw new Error(`Admin '${newAdmin.adminName}' is already authorised`);
  const existingWrappedEntry = doc.wrappedKeys.find((wk) => wk.adminId === existingAdminId);
  if (!existingWrappedEntry) throw new Error(`Existing admin '${existingAdminId}' not found`);
  const sessionKey = rsaOaepDecrypt(existingPrivateKeyPem, existingPassphrase, Buffer.from(existingWrappedEntry.wrappedKeyBase64, "base64"));
  const newWrappedKey: WrappedKey = {
    adminId: newAdmin.adminId,
    adminName: newAdmin.adminName,
    wrappedKeyBase64: rsaOaepEncrypt(newAdmin.publicKeyPem, sessionKey).toString("base64"),
    addedAt: new Date().toISOString(),
  };
  return { ...doc, wrappedKeys: [...doc.wrappedKeys, newWrappedKey] };
}

export function removeAdminFromDocument(doc: EncryptedDocument, adminIdToRemove: string): EncryptedDocument {
  const remaining = doc.wrappedKeys.filter((wk) => wk.adminId !== adminIdToRemove);
  if (remaining.length === 0) throw new Error("Cannot remove the last admin");
  return { ...doc, wrappedKeys: remaining };
}

export function serialiseEncryptedDocument(doc: EncryptedDocument): string {
  return JSON.stringify(doc, null, 0);
}

export function deserialiseEncryptedDocument(json: string): EncryptedDocument {
  const doc = JSON.parse(json) as EncryptedDocument;
  if (doc.version !== 1) throw new Error(`Unsupported encrypted document version: ${doc.version}`);
  return doc;
}
