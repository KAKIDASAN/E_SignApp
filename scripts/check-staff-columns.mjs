import { getDb } from '../server/db.js';
import { staffMembers } from '../drizzle/schema.js';

const db = await getDb();
const staff = await db.select().from(staffMembers).limit(3);
for (const s of staff) {
  console.log('---');
  console.log('name:', s.name);
  console.log('department:', s.department);
  console.log('certificatePem:', s.certificatePem ? s.certificatePem.substring(0, 40) : 'NULL');
  console.log('publicKeyPem:', s.publicKeyPem ? s.publicKeyPem.substring(0, 40) : 'NULL');
  console.log('encryptedPrivateKey:', s.encryptedPrivateKey ? s.encryptedPrivateKey.substring(0, 30) : 'NULL');
  console.log('certStatus:', s.certStatus);
  console.log('certSerial:', s.certSerial);
  // Print all keys
  const keys = Object.keys(s).filter(k => s[k] !== null && s[k] !== undefined);
  console.log('Non-null columns:', keys.join(', '));
}
process.exit(0);
