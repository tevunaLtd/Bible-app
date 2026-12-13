import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { randomUUID } from 'node:crypto';
import { createHash, randomBytes } from 'node:crypto';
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

export function issueToken(user, expiresIn = '7d', sessionId = null) {
  return jwt.sign({ sub: user.id, email: user.email, ...(sessionId ? { sid: sessionId } : {}) }, JWT_SECRET, { expiresIn });
}

export function issueMobileAccessToken(user) { return issueToken(user, '15m'); }
export function newRefreshToken() { return randomBytes(48).toString('hex'); }
export function hashRefreshToken(token) { return createHash('sha256').update(String(token || '')).digest('hex'); }

export async function createWebSession(user, req) {
  const sessionId = newId();
  await db().execute(
    'INSERT INTO access_sessions (id, user_id, user_agent, ip_address) VALUES (?, ?, ?, ?)',
    [sessionId, user.id, String(req.headers['user-agent'] || '').slice(0, 512) || null, String(req.ip || '').slice(0, 64) || null],
  );
  return sessionId;
}

export async function userWithProfile(userId) {
  const [rows] = await db().execute(
    `SELECT u.id, u.email, u.phone, u.country, u.region, u.city, u.address, u.email_confirmed_at, u.account_status, u.last_login_at, u.created_at,
            p.org_id, p.church_id, p.role, p.full_name, p.last_workspace_id
       FROM users u
       LEFT JOIN profiles p ON p.id = u.id
      WHERE u.id = ?
      LIMIT 1`,
    [userId],
  );
  if (!rows[0]) return null;
  const [memberships] = await db().execute(
    `SELECT id AS membership_id, church_id, branch_id, member_id, membership_role, status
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
    if (decoded.sid) {
      const [sessions] = await db().execute('SELECT id FROM access_sessions WHERE id = ? AND user_id = ? AND revoked_at IS NULL LIMIT 1', [decoded.sid, decoded.sub]);
      if (!sessions[0]) return null;
      await db().execute('UPDATE access_sessions SET last_seen_at = NOW() WHERE id = ?', [decoded.sid]);
    }
    const user = await userWithProfile(decoded.sub);
    if (user?.account_status === 'suspended') return null;
    return user;
  } catch {
    return null;
  }
}

function workspaceError(message) {
  return Object.assign(new Error(message), { status: 403, code: 'WORKSPACE_NOT_AUTHORIZED' });
}

async function resolveWorkspace(user, requestedId = '') {
  const requested = String(requestedId || '').trim();
  const defaultId = user.role === 'super_admin'
    ? 'platform'
    : user.role === 'org_admin' && user.org_id
      ? `organisation:${user.org_id}`
    : user.role === 'branch_admin' && user.branch_ids?.[0]
      ? `branch:${user.branch_ids[0]}`
      : user.church_id
        ? `church:${user.church_id}`
          : '';
  const id = requested || defaultId;
  if (!id) return null;
  if (id === 'platform') {
    if (user.role !== 'super_admin') throw workspaceError('Platform workspace access is restricted to super administrators');
    return { id, type: 'platform', organisation_id: null, church_id: null, branch_id: null, read_only: false };
  }
  if (id.startsWith('personal_voice:')) {
    const workspaceId = id.slice('personal_voice:'.length);
    const [rows] = await db().execute(
      `SELECT id, name, status FROM personal_workspaces
        WHERE id = ? AND user_id = ? AND status = 'active' LIMIT 1`,
      [workspaceId, user.id],
    );
    if (!rows[0]) throw workspaceError('That personal workspace is not available to this account');
    return { id, type: 'personal_voice', name: rows[0].name, personal_workspace_id: rows[0].id, read_only: false, support_access: false };
  }
  if (id.startsWith('support:')) {
    if (user.role !== 'super_admin') throw workspaceError('Elevated support access is restricted to super administrators');
    const sessionId = id.slice('support:'.length);
    const [rows] = await db().execute(
      `SELECT s.id, s.organisation_id, s.church_id, s.branch_id, s.reason, s.expires_at,
              c.name AS church_name, c.logo_url, c.platform_status,
              o.name AS organisation_name, b.name AS branch_name
         FROM workspace_support_sessions s
         JOIN churches c ON c.id = s.church_id
         JOIN organizations o ON o.id = s.organisation_id
         LEFT JOIN church_branches b ON b.id = s.branch_id
        WHERE s.id = ? AND s.actor_id = ? AND s.ended_at IS NULL AND s.expires_at > NOW()
        LIMIT 1`,
      [sessionId, user.id],
    );
    const support = rows[0];
    if (!support) throw Object.assign(new Error('This support session has expired or is no longer available'), { status: 403, code: 'SUPPORT_SESSION_EXPIRED' });
    return {
      id,
      type: support.branch_id ? 'branch' : 'church',
      name: support.branch_id ? support.branch_name : support.church_name,
      church_name: support.church_name,
      organisation_name: support.organisation_name,
      organisation_id: support.organisation_id,
      church_id: support.church_id,
      branch_id: support.branch_id,
      logo_url: support.logo_url,
      status: support.platform_status,
      read_only: false,
      support_access: true,
      access_mode: 'elevated',
      support_session_id: support.id,
      support_reason: support.reason,
      session_expires_at: support.expires_at,
    };
  }
  if (id.startsWith('organisation:')) {
    const organisationId = id.slice('organisation:'.length);
    const [rows] = await db().execute('SELECT id, name, slug, platform_status FROM organizations WHERE id = ? LIMIT 1', [organisationId]);
    if (!rows[0] || (user.role !== 'super_admin' && user.org_id !== organisationId)) throw workspaceError('That organisation is outside your access scope');
    return { id, type: 'organisation', name: rows[0].name, organisation_id: rows[0].id, status: rows[0].platform_status, read_only: user.role === 'super_admin' };
  }
  if (id.startsWith('church:')) {
    const churchId = id.slice('church:'.length);
    const [rows] = await db().execute('SELECT id, org_id, name, slug, logo_url, platform_status FROM churches WHERE id = ? LIMIT 1', [churchId]);
    const church = rows[0];
    const allowed = church && (user.role === 'super_admin' || (user.role === 'org_admin' && user.org_id === church.org_id) || user.church_id === church.id);
    if (!allowed) throw workspaceError('That church is outside your access scope');
    return { id, type: 'church', name: church.name, organisation_id: church.org_id, church_id: church.id, logo_url: church.logo_url, status: church.platform_status, read_only: user.role === 'super_admin' };
  }
  if (id.startsWith('branch:')) {
    const branchId = id.slice('branch:'.length);
    const [rows] = await db().execute(
      `SELECT b.id, b.name, b.address, b.is_active, b.church_id, c.org_id, c.name AS church_name
         FROM church_branches b JOIN churches c ON c.id = b.church_id
        WHERE b.id = ? LIMIT 1`,
      [branchId],
    );
    const branch = rows[0];
    const allowed = branch && (user.role === 'super_admin' || (user.role === 'org_admin' && user.org_id === branch.org_id) || (user.role === 'church_admin' && user.church_id === branch.church_id) || (user.role === 'branch_admin' && user.branch_ids?.includes(branch.id)) || user.church_id === branch.church_id);
    if (!allowed) throw workspaceError('That branch is outside your access scope');
    return { id, type: 'branch', name: branch.name, organisation_id: branch.org_id, church_id: branch.church_id, branch_id: branch.id, church_name: branch.church_name, address: branch.address, status: branch.is_active ? 'active' : 'inactive', read_only: user.role === 'super_admin' };
  }
  throw workspaceError('Invalid workspace');
}

export async function applyWorkspaceContext(req, user) {
  const activeWorkspace = await resolveWorkspace(user, req.headers['x-shema-workspace-id']);
  user.active_workspace = activeWorkspace;
  user.workspace_read_only = Boolean(activeWorkspace?.read_only);
  user.platform_role = user.role;
  return user;
}

export async function requireAuth(req, res, next) {
  const user = await authUserFromRequest(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  try {
    req.user = await applyWorkspaceContext(req, user);
    next();
  } catch (error) {
    res.status(error.status || 403).json({ error: error.message, code: error.code });
  }
}

export function requireSuperAdmin(req, res, next) {
  if (req.user?.platform_role !== 'super_admin' || req.user?.active_workspace?.type !== 'platform') return res.status(403).json({ error: 'Platform workspace access required' });
  next();
}

export function newId() {
  return randomUUID();
}
