import bcrypt from 'bcryptjs';
import { randomUUID } from 'node:crypto';
import { db, initDatabase } from './db.mjs';

const email = String(process.env.SHEMA_ADMIN_EMAIL || '').trim().toLowerCase();
const password = String(process.env.SHEMA_ADMIN_PASSWORD || '');
const fullName = String(process.env.SHEMA_ADMIN_NAME || 'Administrator').trim();
if (!email || !/^\S+@\S+\.\S+$/.test(email) || password.length < 12) {
  console.error('Set SHEMA_ADMIN_EMAIL and a SHEMA_ADMIN_PASSWORD of at least 12 characters for this one-time command.');
  process.exit(1);
}

try {
  await initDatabase();
  const id = randomUUID(); const hash = await bcrypt.hash(password, 12);
  const [existing] = await db().execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  if (existing[0]) throw new Error('A user with this email already exists; use the password reset process instead.');
  await db().execute('INSERT INTO users (id, email, password_hash, email_confirmed_at, account_status) VALUES (?, ?, ?, NOW(), \'active\')', [id, email, hash]);
  await db().execute('INSERT INTO profiles (id, role, full_name) VALUES (?, \'super_admin\', ?)', [id, fullName]);
  await db().execute('INSERT INTO access_assignments (id, user_id, role_name, scope_type, status, created_by) VALUES (?, ?, \'super_admin\', \'platform\', \'active\', ?)', [randomUUID(), id, id]);
  console.log(`Superadmin created: ${email}`);
  await db().end();
} catch (error) {
  console.error(`Unable to create Superadmin: ${error.message}`);
  process.exitCode = 1;
}
