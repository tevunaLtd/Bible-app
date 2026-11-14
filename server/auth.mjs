import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import dotenv from 'dotenv';
import { db } from './db.mjs';

dotenv.config();

const JWT_SECRET = process.env.JWT_SECRET || 'change-this-local-secret-before-deployment';

export async function passwordHash(password) {
  return bcrypt.hash(password, 12);
}

export async function passwordMatches(password, hash) {
  return bcrypt.compare(password, hash);
}

export function issueToken(user) {
  return jwt.sign({ sub: user.id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
}

export async function userWithProfile(userId) {
  const [rows] = await db().execute(
    `SELECT u.id, u.email, u.email_confirmed_at, u.created_at,
            p.org_id, p.church_id, p.role, p.full_name
       FROM users u
       LEFT JOIN profiles p ON p.id = u.id
      WHERE u.id = ?
      LIMIT 1`,
    [userId],
  );
  if (!rows[0]) return null;
  const [memberships] = await db().execute(
    `SELECT church_id, branch_id, membership_role, status
       FROM church_memberships
      WHERE user_id = ? AND status = 'active'`,
    [userId],
  );
  return {
    ...rows[0],
    memberships,
    branch_ids: memberships.map(item => item.branch_id).filter(Boolean),
  };
}

export async function authUserFromRequest(req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  try {
    const decoded = jwt.verify(header.slice(7), JWT_SECRET);
    return userWithProfile(decoded.sub);
  } catch {
    return null;
  }
}

export async function requireAuth(req, res, next) {
  const user = await authUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.user = user;
  next();
}

export function requireSuperAdmin(req, res, next) {
  if (req.user?.role !== 'super_admin') return res.status(403).json({ error: 'Super administrator access required' });
  next();
}

export function newId() {
  return randomUUID();
}
