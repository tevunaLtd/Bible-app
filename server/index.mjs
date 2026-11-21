import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { randomUUID } from 'node:crypto';
import { db, initDatabase } from './db.mjs';
import { authUserFromRequest, newId, issueToken, passwordHash, passwordMatches, requireAuth, requireSuperAdmin, userWithProfile } from './auth.mjs';

dotenv.config();

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

const TABLE_COLUMNS = {
  users: ['id', 'email', 'email_confirmed_at', 'created_at'],
  organizations: ['id', 'name', 'slug', 'logo_url', 'platform_status', 'suspended_at', 'suspended_by', 'created_at'],
  churches: ['id', 'org_id', 'name', 'slug', 'logo_url', 'primary_color', 'bg_color', 'text_color', 'default_translation', 'anthropic_key', 'apibible_key', 'platform_status', 'suspended_at', 'suspended_by', 'created_at'],
  profiles: ['id', 'org_id', 'church_id', 'role', 'full_name', 'created_at'],
  live_sessions: ['id', 'church_id', 'branch_id', 'verse_text', 'verse_reference', 'translation_name', 'verses', 'is_cleared', 'updated_at'],
  sermons: ['id', 'church_id', 'branch_id', 'title', 'preacher', 'sermon_date', 'notes', 'status', 'reviewed_by', 'reviewed_at', 'published_at', 'created_at'],
  sermon_verses: ['id', 'sermon_id', 'reference', 'book', 'chapter', 'verse_start', 'verse_end', 'verse_text', 'verses', 'translation_name', 'displayed_at'],
  church_branches: ['id', 'church_id', 'name', 'code', 'address', 'phone', 'is_active', 'created_at'],
  church_memberships: ['id', 'church_id', 'user_id', 'branch_id', 'membership_role', 'status', 'joined_at'],
  church_members: ['id', 'church_id', 'branch_id', 'membership_number', 'first_name', 'last_name', 'other_names', 'gender', 'date_of_birth', 'phone', 'email', 'address', 'household_name', 'emergency_contact_name', 'emergency_contact_phone', 'status', 'join_date', 'notes', 'created_by', 'created_at', 'updated_at'],
  church_events: ['id', 'church_id', 'branch_id', 'title', 'description', 'event_type', 'starts_at', 'ends_at', 'location', 'status', 'created_by', 'created_at', 'updated_at'],
  church_announcements: ['id', 'church_id', 'branch_id', 'title', 'body', 'status', 'publish_at', 'expires_at', 'created_by', 'created_at', 'updated_at'],
  permissions: ['id', 'code', 'description'],
  role_permissions: ['role_name', 'permission_id'],
  user_permissions: ['user_id', 'permission_id', 'effect', 'created_at'],
  subscription_plans: ['id', 'code', 'name', 'description', 'price_minor', 'currency', 'billing_interval', 'limits_json', 'is_active', 'created_at'],
  church_subscriptions: ['id', 'church_id', 'plan_id', 'status', 'provider', 'provider_customer_id', 'provider_subscription_id', 'current_period_start', 'current_period_end', 'created_at', 'updated_at'],
  subscription_events: ['id', 'church_id', 'provider', 'event_type', 'provider_event_id', 'payload_json', 'processed_at', 'created_at'],
  church_usage_counters: ['id', 'church_id', 'metric_key', 'period_start', 'period_end', 'used_value', 'updated_at'],
  activity_logs: ['id', 'church_id', 'actor_id', 'action', 'entity_type', 'entity_id', 'metadata_json', 'created_at'],
  platform_settings: ['id', 'subscription_enforcement_enabled', 'updated_by', 'updated_at'],
  platform_activity_logs: ['id', 'actor_id', 'action', 'entity_type', 'entity_id', 'metadata_json', 'created_at'],
};

const PUBLIC_READ_TABLES = new Set(['churches', 'live_sessions', 'church_announcements', 'church_events', 'sermons']);
const ADMIN_ROLES = new Set(['super_admin', 'org_admin', 'church_admin']);
const VALID_ROLES = new Set(['super_admin', 'org_admin', 'church_admin', 'branch_admin', 'operator', 'pastor', 'sermon_editor', 'finance_admin', 'event_manager', 'media_manager', 'church_member']);

function permissionFor(table, operation, user) {
  if (!user || user.role === 'super_admin') return null;
  if ((table === 'organizations' || table === 'churches' || table === 'live_sessions') && !user.org_id && operation !== 'select') return null;
  if (table === 'users') return 'platform.manage_users';
  if (['permissions', 'role_permissions', 'user_permissions'].includes(table)) return 'platform.manage_roles';
  if (table === 'profiles') return operation === 'select' && (user.role === 'operator' || user.role === 'pastor') ? null : 'platform.manage_users';
  if (table === 'organizations') return 'organizations.manage';
  if (table === 'church_branches') return operation === 'select' ? null : (user.role === 'branch_admin' ? 'branches.manage' : 'churches.manage');
  if (table === 'church_memberships') return operation === 'select' ? null : (user.role === 'branch_admin' ? 'branch.members.manage' : 'churches.manage');
  if (table === 'church_members') return operation === 'select' ? 'members.view' : 'members.manage';
  if (table === 'church_events') return operation === 'select' ? 'events.view' : 'events.manage';
  if (table === 'church_announcements') return operation === 'select' ? 'announcements.view' : 'announcements.manage';
  if (table === 'churches') return operation === 'select' ? null : 'churches.manage';
  if (['live_sessions'].includes(table)) return 'bible.operator';
  if (['sermons', 'sermon_verses'].includes(table)) return operation === 'select' ? 'archive.view' : 'sermons.manage';
  if (['subscription_plans', 'church_subscriptions', 'subscription_events', 'church_usage_counters'].includes(table)) return 'subscriptions.manage';
  if (table === 'platform_settings' || table === 'platform_activity_logs') return 'platform.settings';
  return null;
}

async function hasPermission(user, code) {
  if (!code || user.role === 'super_admin') return true;
  const [rows] = await db().execute(
    `SELECT CASE
       WHEN EXISTS (
         SELECT 1 FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
        WHERE up.user_id = ? AND p.code = ? AND up.effect = 'deny'
       ) THEN 0
       WHEN EXISTS (
         SELECT 1 FROM user_permissions up
         JOIN permissions p ON p.id = up.permission_id
        WHERE up.user_id = ? AND p.code = ? AND up.effect = 'allow'
       ) THEN 1
       WHEN EXISTS (
         SELECT 1 FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
        WHERE rp.role_name = ? AND p.code = ?
       ) THEN 1
       ELSE 0 END AS allowed`,
    [user.id, code, user.id, code, user.role, code],
  );
  return Boolean(rows[0]?.allowed);
}

function jsonValue(value) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object') return value;
  return JSON.stringify(value);
}

function publicColumns(table, requested = '*') {
  const allowed = TABLE_COLUMNS[table];
  if (!allowed) throw new Error(`Unsupported table: ${table}`);
  if (requested === '*' || !requested) return allowed.map(column => `\`${column}\``).join(', ');
  const columns = requested.split(',').map(value => value.trim()).filter(Boolean);
  if (columns.some(column => !allowed.includes(column))) throw new Error('Unsupported column in query');
  return columns.map(column => `\`${column}\``).join(', ');
}

function filtersFor(body, table) {
  const allowed = TABLE_COLUMNS[table];
  const filters = Array.isArray(body.filters) ? body.filters : [];
  const clauses = [];
  const params = [];
  for (const filter of filters) {
    if (!allowed.includes(filter.column) || filter.operator !== 'eq') throw new Error('Only equality filters are supported');
    clauses.push(`\`${filter.column}\` = ?`);
    params.push(jsonValue(filter.value));
  }
  return { clauses, params };
}

function scopeFor(table, user, method) {
  if (!user) {
    if (method === 'select' && table === 'church_announcements') {
      return { sql: "`status` = 'published' AND (`publish_at` IS NULL OR `publish_at` <= NOW()) AND (`expires_at` IS NULL OR `expires_at` > NOW())", params: [] };
    }
    if (method === 'select' && table === 'church_events') {
      return { sql: "`status` = 'scheduled' AND `starts_at` >= NOW()", params: [] };
    }
    if (method === 'select' && table === 'sermons') {
      return { sql: "`status` = 'published'", params: [] };
    }
    if (method === 'select' && PUBLIC_READ_TABLES.has(table)) return { sql: '1=1', params: [] };
    throw Object.assign(new Error('Authentication required'), { status: 401 });
  }

  if (user.role === 'super_admin') return { sql: '1=1', params: [] };
  // First-run setup creates the organization and church before the profile is
  // linked to either one. The API still requires an authenticated account.
  if (method === 'insert' && (table === 'organizations' || table === 'churches' || table === 'live_sessions') && !user.org_id) {
    return { sql: '1=1', params: [] };
  }
  if (['platform_settings', 'platform_activity_logs', 'permissions', 'role_permissions', 'user_permissions'].includes(table)) {
    throw Object.assign(new Error('Super administrator access required'), { status: 403 });
  }

  if (table === 'profiles') {
    if (user.role === 'branch_admin') {
      const ids = user.branch_ids || [];
      if (!ids.length) return { sql: '`id` = ?', params: [user.id] };
      return { sql: `(\`id\` = ? OR \`id\` IN (SELECT user_id FROM church_memberships WHERE branch_id IN (${ids.map(() => '?').join(', ')})))`, params: [user.id, ...ids] };
    }
    return ADMIN_ROLES.has(user.role) && user.org_id
      ? { sql: '`org_id` = ?', params: [user.org_id] }
      : { sql: '`id` = ?', params: [user.id] };
  }
  if (table === 'organizations') return user.org_id
    ? { sql: '`id` = ?', params: [user.org_id] }
    : { sql: '1=0', params: [] };
  if (table === 'church_members') {
    if (!user.org_id) return { sql: '1=0', params: [] };
    if (user.role === 'branch_admin') {
      const ids = user.branch_ids || [];
      return ids.length
        ? { sql: '`branch_id` IN (' + ids.map(() => '?').join(', ') + ')', params: ids }
        : { sql: '1=0', params: [] };
    }
    if (user.role === 'org_admin') return { sql: '`church_id` IN (SELECT id FROM churches WHERE org_id = ?)', params: [user.org_id] };
    return user.church_id
      ? { sql: '`church_id` = ?', params: [user.church_id] }
      : { sql: '1=0', params: [] };
  }
  if (table === 'church_events') {
    if (!user.org_id) return { sql: '1=0', params: [] };
    if (['branch_admin', 'event_manager'].includes(user.role) && user.branch_ids?.length) {
      return { sql: '`branch_id` IN (' + user.branch_ids.map(() => '?').join(', ') + ')', params: user.branch_ids };
    }
    if (user.role === 'org_admin') return { sql: '`church_id` IN (SELECT id FROM churches WHERE org_id = ?)', params: [user.org_id] };
    return user.church_id
      ? { sql: '`church_id` = ?', params: [user.church_id] }
      : { sql: '1=0', params: [] };
  }
  if (table === 'church_announcements') {
    if (!user.org_id) return { sql: '1=0', params: [] };
    if (user.role === 'branch_admin' && user.branch_ids?.length) return { sql: '`branch_id` IN (' + user.branch_ids.map(() => '?').join(', ') + ')', params: user.branch_ids };
    if (user.role === 'org_admin') return { sql: '`church_id` IN (SELECT id FROM churches WHERE org_id = ?)', params: [user.org_id] };
    return user.church_id
      ? { sql: '`church_id` = ?', params: [user.church_id] }
      : { sql: '1=0', params: [] };
  }
  if (['churches', 'church_branches', 'church_memberships', 'church_subscriptions', 'church_usage_counters', 'activity_logs'].includes(table)) {
    if (!user.org_id) return { sql: '1=0', params: [] };
    if (['branch_admin', 'event_manager'].includes(user.role) && table === 'church_branches') {
      const ids = user.branch_ids || [];
      return ids.length ? { sql: `id IN (${ids.map(() => '?').join(', ')})`, params: ids } : { sql: '1=0', params: [] };
    }
    if (user.role === 'branch_admin' && table === 'church_memberships') {
      const ids = user.branch_ids || [];
      return ids.length ? { sql: `branch_id IN (${ids.map(() => '?').join(', ')})`, params: ids } : { sql: '1=0', params: [] };
    }
    if (['branch_admin', 'event_manager'].includes(user.role) && table === 'churches') return user.church_id
      ? { sql: '`id` = ?', params: [user.church_id] }
      : { sql: '1=0', params: [] };
    return { sql: table === 'churches' ? '`org_id` = ?' : '`church_id` IN (SELECT id FROM churches WHERE org_id = ?)', params: [user.org_id] };
  }
  if (table === 'live_sessions' || table === 'sermons') return user.church_id
    ? (user.branch_ids?.length && !['org_admin', 'church_admin'].includes(user.role)
      ? { sql: '`church_id` = ? AND `branch_id` IN (' + user.branch_ids.map(() => '?').join(', ') + ')', params: [user.church_id, ...user.branch_ids] }
      : { sql: '`church_id` = ?', params: [user.church_id] })
    : { sql: '1=0', params: [] };
  if (table === 'sermon_verses') return user.church_id
    ? (user.branch_ids?.length && !['org_admin', 'church_admin'].includes(user.role)
      ? { sql: 'EXISTS (SELECT 1 FROM sermons scoped_sermon WHERE scoped_sermon.id = sermon_verses.sermon_id AND scoped_sermon.church_id = ? AND scoped_sermon.branch_id IN (' + user.branch_ids.map(() => '?').join(', ') + '))', params: [user.church_id, ...user.branch_ids] }
      : { sql: 'EXISTS (SELECT 1 FROM sermons scoped_sermon WHERE scoped_sermon.id = sermon_verses.sermon_id AND scoped_sermon.church_id = ?)', params: [user.church_id] })
    : { sql: '1=0', params: [] };
  if (['permissions', 'role_permissions', 'user_permissions', 'subscription_plans', 'subscription_events'].includes(table)) {
    if (table === 'subscription_plans') return { sql: '1=1', params: [] };
    throw Object.assign(new Error('Insufficient permissions'), { status: 403 });
  }
  return { sql: '1=0', params: [] };
}

function appendWhere(clauses, params, scope) {
  const all = [...clauses, scope.sql];
  return { sql: all.length ? ` WHERE ${all.join(' AND ')}` : '', params: [...params, ...scope.params] };
}

function normalizeRow(row) {
  for (const [key, value] of Object.entries(row)) {
    if (typeof value === 'string' && ['verses', 'limits_json', 'payload_json', 'metadata_json'].includes(key)) {
      try { row[key] = JSON.parse(value); } catch { /* keep plain text */ }
    }
  }
  return row;
}

async function queryRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'select');
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const requested = body.columns || '*';
  let select = String(requested).includes('sermon_verses(count)')
    ? null
    : publicColumns(table, requested);
  let from = `\`${table}\``;
  let groupBy = '';

  if (table === 'sermons' && String(requested).includes('sermon_verses(count)')) {
    select = `s.*, JSON_ARRAY(JSON_OBJECT('count', COUNT(sv.id))) AS sermon_verses`;
    from = '`sermons` s LEFT JOIN `sermon_verses` sv ON sv.sermon_id = s.id';
    groupBy = ' GROUP BY s.id';
  }

  const order = (body.orders || []).map(item => {
    if (!TABLE_COLUMNS[table].includes(item.column)) throw new Error('Unsupported order column');
    return `\`${item.column}\` ${item.ascending === false ? 'DESC' : 'ASC'}`;
  }).join(', ');
  const limit = Number.isInteger(body.limit) ? Math.max(0, Math.min(body.limit, 500)) : 500;
  const offset = Number.isInteger(body.offset) ? Math.max(0, body.offset) : 0;
  const sql = `SELECT ${select} FROM ${from}${where.sql}${groupBy}${order ? ` ORDER BY ${order}` : ''} LIMIT ${limit} OFFSET ${offset}`;
  const [rows] = await db().execute(sql, where.params);
  return rows.map(normalizeRow);
}

async function countRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'select');
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const [rows] = await db().execute(`SELECT COUNT(*) AS count FROM \`${table}\`${where.sql}`, where.params);
  return Number(rows[0]?.count || 0);
}

const MEMBER_STATUSES = new Set(['active', 'visitor', 'inactive']);

async function validateMemberPayload(row, fallbackChurchId = null, user = null) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId) throw Object.assign(new Error('A church is required for every member'), { status: 400 });
  if (row.status !== undefined && row.status !== null && !MEMBER_STATUSES.has(String(row.status))) {
    throw Object.assign(new Error('Invalid member status'), { status: 400 });
  }
  if (user?.role === 'org_admin') {
    const [churchRows] = await db().execute('SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1', [churchId, user.org_id]);
    if (!churchRows[0]) throw Object.assign(new Error('The selected church is outside your organization'), { status: 403 });
  } else if (user?.role === 'branch_admin') {
    const ids = user.branch_ids || [];
    if (!row.branch_id || !ids.includes(row.branch_id)) throw Object.assign(new Error('A member must be assigned to one of your branches'), { status: 403 });
  } else if (user?.role !== 'super_admin' && user?.church_id !== churchId) {
    throw Object.assign(new Error('The selected church is outside your access scope'), { status: 403 });
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute(
      'SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1',
      [row.branch_id, churchId],
    );
    if (!branchRows[0]) throw Object.assign(new Error('The selected branch does not belong to this church'), { status: 400 });
  }
}

const EVENT_STATUSES = new Set(['draft', 'scheduled', 'completed', 'cancelled']);
const EVENT_TYPES = new Set(['service', 'meeting', 'outreach', 'conference', 'other']);
const SERMON_STATUSES = new Set(['draft', 'in_review', 'published', 'archived']);

async function validateSermonPayload(row, user) {
  const status = String(row.status || 'draft');
  if (!SERMON_STATUSES.has(status)) throw Object.assign(new Error('Invalid sermon status'), { status: 400 });
  if (status !== 'draft' && !(await hasPermission(user, 'sermons.review'))) {
    throw Object.assign(new Error('Permission required: sermons.review'), { status: 403 });
  }
}

async function validateEventPayload(row, fallbackChurchId = null, user = null) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId) throw Object.assign(new Error('A church is required for every event'), { status: 400 });
  if (!row.title || !String(row.title).trim()) throw Object.assign(new Error('An event title is required'), { status: 400 });
  if (!row.starts_at) throw Object.assign(new Error('An event start time is required'), { status: 400 });
  if (row.status !== undefined && row.status !== null && !EVENT_STATUSES.has(String(row.status))) throw Object.assign(new Error('Invalid event status'), { status: 400 });
  if (row.event_type !== undefined && row.event_type !== null && !EVENT_TYPES.has(String(row.event_type))) throw Object.assign(new Error('Invalid event type'), { status: 400 });
  if (user?.role === 'org_admin') {
    const [churchRows] = await db().execute('SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1', [churchId, user.org_id]);
    if (!churchRows[0]) throw Object.assign(new Error('The selected church is outside your organization'), { status: 403 });
  } else if (user?.role === 'branch_admin' || user?.role === 'event_manager') {
    const ids = user.branch_ids || [];
    if (ids.length && (!row.branch_id || !ids.includes(row.branch_id))) throw Object.assign(new Error('This event must be assigned to one of your branches'), { status: 403 });
    if (!ids.length && user.church_id !== churchId) throw Object.assign(new Error('The selected church is outside your access scope'), { status: 403 });
  } else if (user?.role !== 'super_admin' && user?.church_id !== churchId) {
    throw Object.assign(new Error('The selected church is outside your access scope'), { status: 403 });
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute('SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1', [row.branch_id, churchId]);
    if (!branchRows[0]) throw Object.assign(new Error('The selected branch does not belong to this church'), { status: 400 });
  }
}

const ANNOUNCEMENT_STATUSES = new Set(['draft', 'published', 'archived']);

async function validateAnnouncementPayload(row, fallbackChurchId = null, user = null) {
  const churchId = row.church_id || fallbackChurchId;
  if (!churchId) throw Object.assign(new Error('A church is required for every announcement'), { status: 400 });
  if (!row.title || !String(row.title).trim()) throw Object.assign(new Error('An announcement title is required'), { status: 400 });
  if (!row.body || !String(row.body).trim()) throw Object.assign(new Error('Announcement content is required'), { status: 400 });
  if (row.status !== undefined && row.status !== null && !ANNOUNCEMENT_STATUSES.has(String(row.status))) throw Object.assign(new Error('Invalid announcement status'), { status: 400 });
  if (user?.role === 'org_admin') {
    const [churchRows] = await db().execute('SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1', [churchId, user.org_id]);
    if (!churchRows[0]) throw Object.assign(new Error('The selected church is outside your organization'), { status: 403 });
  } else if (user?.role === 'branch_admin' && user.branch_ids?.length) {
    if (!row.branch_id || !user.branch_ids.includes(row.branch_id)) throw Object.assign(new Error('This announcement must be assigned to one of your branches'), { status: 403 });
  } else if (user?.role !== 'super_admin' && user?.church_id !== churchId) {
    throw Object.assign(new Error('The selected church is outside your access scope'), { status: 403 });
  }
  if (row.branch_id) {
    const [branchRows] = await db().execute('SELECT id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1', [row.branch_id, churchId]);
    if (!branchRows[0]) throw Object.assign(new Error('The selected branch does not belong to this church'), { status: 400 });
  }
}

async function insertRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'insert');
  if (scope.sql === '1=0') throw Object.assign(new Error('You cannot insert into this scope'), { status: 403 });
  const source = Array.isArray(body.payload) ? body.payload : [body.payload];
  const rows = [];
  for (const input of source) {
    const row = { ...input };
    if (!row.id && TABLE_COLUMNS[table].includes('id')) row.id = newId();
    if (table === 'sermons' && !row.sermon_date) row.sermon_date = new Date().toISOString().slice(0, 10);
    if (table === 'sermons') {
      row.status = row.status || 'draft';
      await validateSermonPayload(row, req.user);
      if (row.status !== 'draft') {
        row.reviewed_by = req.user.id;
        row.reviewed_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
        if (row.status === 'published') row.published_at = row.published_at || row.reviewed_at;
      }
    }
    if (table === 'church_members') {
      await validateMemberPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    if (table === 'church_events') {
      await validateEventPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    if (table === 'church_announcements') {
      await validateAnnouncementPayload(row, null, req.user);
      row.created_by = req.user.id;
    }
    const keys = Object.keys(row).filter(key => TABLE_COLUMNS[table].includes(key));
    const values = keys.map(key => jsonValue(row[key]));
    const placeholders = keys.map(() => '?').join(', ');
    await db().execute(`INSERT INTO \`${table}\` (${keys.map(key => `\`${key}\``).join(', ')}) VALUES (${placeholders})`, values);
    rows.push(row);
  }
  return rows.length === 1 ? rows[0] : rows;
}

async function updateRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'update');
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const payload = { ...(body.payload || {}) };
  if (table === 'sermons' && payload.status !== undefined) {
    await validateSermonPayload(payload, req.user);
    if (payload.status !== 'draft') {
      payload.reviewed_by = req.user.id;
      payload.reviewed_at = new Date().toISOString().slice(0, 19).replace('T', ' ');
      if (payload.status === 'published') payload.published_at = payload.published_at || payload.reviewed_at;
    } else {
      payload.published_at = null;
    }
  }
  if (table === 'church_members') {
    const idFilter = (body.filters || []).find(filter => filter.column === 'id' && filter.operator === 'eq');
    let existingMember = {};
    if (idFilter) {
      const [memberRows] = await db().execute('SELECT church_id, branch_id FROM church_members WHERE id = ? LIMIT 1', [idFilter.value]);
      existingMember = memberRows[0] || {};
    }
    await validateMemberPayload({ ...existingMember, ...payload }, existingMember.church_id || null, req.user);
  }
  if (table === 'church_events') {
    const idFilter = (body.filters || []).find(filter => filter.column === 'id' && filter.operator === 'eq');
    let existingEvent = {};
    if (idFilter) {
      const [eventRows] = await db().execute('SELECT church_id, branch_id, title, starts_at, event_type, status FROM church_events WHERE id = ? LIMIT 1', [idFilter.value]);
      existingEvent = eventRows[0] || {};
    }
    await validateEventPayload({ ...existingEvent, ...payload }, existingEvent.church_id || null, req.user);
  }
  if (table === 'church_announcements') {
    const idFilter = (body.filters || []).find(filter => filter.column === 'id' && filter.operator === 'eq');
    let existingAnnouncement = {};
    if (idFilter) {
      const [announcementRows] = await db().execute('SELECT church_id, branch_id, title, body, status FROM church_announcements WHERE id = ? LIMIT 1', [idFilter.value]);
      existingAnnouncement = announcementRows[0] || {};
    }
    await validateAnnouncementPayload({ ...existingAnnouncement, ...payload }, existingAnnouncement.church_id || null, req.user);
  }
  const keys = Object.keys(payload).filter(key => TABLE_COLUMNS[table].includes(key) && key !== 'id' && !(['church_members', 'church_events', 'church_announcements'].includes(table) && key === 'created_by'));
  if (!keys.length) return [];
  const values = keys.map(key => jsonValue(payload[key]));
  const [result] = await db().execute(`UPDATE \`${table}\` SET ${keys.map(key => `\`${key}\` = ?`).join(', ')}${where.sql}`, [...values, ...where.params]);
  return { count: result.affectedRows };
}

async function deleteRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'delete');
  const { clauses, params } = filtersFor(body, table);
  const where = appendWhere(clauses, params, scope);
  const [result] = await db().execute(`DELETE FROM \`${table}\`${where.sql}`, where.params);
  return { count: result.affectedRows };
}

async function upsertRows(req, table, body) {
  const scope = scopeFor(table, req.user, 'insert');
  if (scope.sql === '1=0') throw Object.assign(new Error('You cannot write into this scope'), { status: 403 });
  const payload = { ...(body.payload || {}) };
  if (!payload.id && TABLE_COLUMNS[table].includes('id')) payload.id = newId();
  if (table === 'live_sessions') {
    const [existing] = await db().execute(
      'SELECT id FROM live_sessions WHERE church_id = ? AND ((branch_id IS NULL AND ? IS NULL) OR branch_id = ?) LIMIT 1',
      [payload.church_id, payload.branch_id ?? null, payload.branch_id ?? null],
    );
    if (existing[0]) {
      const updateBody = { ...body, filters: [{ column: 'id', operator: 'eq', value: existing[0].id }], payload };
      await updateRows(req, table, updateBody);
      const rows = await queryRows(req, table, { columns: '*', filters: [{ column: 'id', operator: 'eq', value: existing[0].id }], orders: [], limit: 1, offset: 0 });
      return rows[0] || null;
    }
  }
  if (body.onConflict && body.onConflict !== 'church_id') {
    const conflictColumn = String(body.onConflict).split(',')[0].trim();
    if (TABLE_COLUMNS[table].includes(conflictColumn) && payload[conflictColumn] !== undefined) {
      const [existing] = await db().execute(`SELECT ${publicColumns(table, '*')} FROM \`${table}\` WHERE \`${conflictColumn}\` = ? LIMIT 1`, [payload[conflictColumn]]);
      if (existing[0]) {
        await updateRows(req, table, { ...body, filters: [{ column: conflictColumn, operator: 'eq', value: payload[conflictColumn] }], payload });
        const rows = await queryRows(req, table, { columns: '*', filters: [{ column: conflictColumn, operator: 'eq', value: payload[conflictColumn] }], orders: [], limit: 1, offset: 0 });
        return rows[0] || null;
      }
    }
  }
  return insertRows(req, table, { ...body, payload });
}

app.get('/api/health', (_req, res) => res.json({ ok: true, database: 'mysql' }));

app.post('/api/auth/signup', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const fullName = String(req.body.options?.data?.full_name || '').trim() || email;
    if (!email || password.length < 8) return res.status(400).json({ error: 'A valid email and an 8-character password are required' });
    const [existing] = await db().execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing[0]) return res.status(409).json({ error: 'User already registered' });
    const id = newId();
    const hash = await passwordHash(password);
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())', [id, email, hash]);
      await connection.execute('INSERT INTO profiles (id, full_name, role) VALUES (?, ?, ?)', [id, fullName, 'operator']);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    const user = await userWithProfile(id);
    res.status(201).json({ data: { user, session: { access_token: issueToken(user), user } } });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const [rows] = await db().execute('SELECT * FROM users WHERE email = ? LIMIT 1', [email]);
    const userRow = rows[0];
    if (!userRow || !(await passwordMatches(String(req.body.password || ''), userRow.password_hash))) {
      return res.status(401).json({ error: 'Email or password is incorrect' });
    }
    const user = await userWithProfile(userRow.id);
    res.json({ data: { user, session: { access_token: issueToken(user), user } } });
  } catch (error) { res.status(500).json({ error: error.message }); }
});

app.post('/api/admin/users', requireAuth, requireSuperAdmin, async (req, res) => {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const fullName = String(req.body.full_name || '').trim() || email;
    const password = String(req.body.password || '');
    const role = String(req.body.role || 'operator');
    const orgId = req.body.org_id || null;
    const churchId = req.body.church_id || null;
    const branchId = req.body.branch_id || null;
    if (!email || password.length < 8) return res.status(400).json({ error: 'Email and an 8-character password are required' });
    if (!VALID_ROLES.has(role)) return res.status(400).json({ error: 'That role is not available' });
    if (churchId && !orgId) return res.status(400).json({ error: 'A church must belong to an organization' });
    if (churchId) {
      const [churchRows] = await db().execute('SELECT id FROM churches WHERE id = ? AND org_id = ? LIMIT 1', [churchId, orgId]);
      if (!churchRows[0]) return res.status(400).json({ error: 'The selected church does not belong to the selected organization' });
    }
    if (branchId) {
      const [branchRows] = await db().execute('SELECT id, church_id FROM church_branches WHERE id = ? AND church_id = ? LIMIT 1', [branchId, churchId]);
      if (!branchRows[0]) return res.status(400).json({ error: 'The selected branch does not belong to the selected church' });
    }
    const [existing] = await db().execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
    if (existing[0]) return res.status(409).json({ error: 'A user with this email already exists' });
    const id = newId();
    const connection = await db().getConnection();
    try {
      await connection.beginTransaction();
      await connection.execute('INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())', [id, email, await passwordHash(password)]);
      await connection.execute('INSERT INTO profiles (id, full_name, role, org_id, church_id) VALUES (?, ?, ?, ?, ?)', [id, fullName, role, orgId, churchId]);
      if (branchId) await connection.execute('INSERT INTO church_memberships (id, church_id, user_id, branch_id, membership_role, status) VALUES (?, ?, ?, ?, ?, ?)', [newId(), churchId, id, branchId, role, 'active']);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally { connection.release(); }
    res.status(201).json({ data: { user: await userWithProfile(id) }, error: null });
  } catch (error) { res.status(error.code === 'ER_DUP_ENTRY' ? 409 : 400).json({ error: error.message }); }
});

app.get('/api/auth/me', requireAuth, (req, res) => res.json({ data: { user: req.user, session: { user: req.user } } }));
app.post('/api/auth/signout', (_req, res) => res.json({ data: {} }));

app.post('/api/auth/password', requireAuth, async (req, res) => {
  if (String(req.body.password || '').length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
  await db().execute('UPDATE users SET password_hash = ? WHERE id = ?', [await passwordHash(req.body.password), req.user.id]);
  res.json({ data: { user: await userWithProfile(req.user.id) } });
});

app.post('/api/auth/reset-password', (_req, res) => res.status(501).json({ error: 'Password reset email is not configured for local MySQL yet. A signed-in administrator can reset this password.' }));

app.post('/api/data/:table', async (req, res) => {
  const table = req.params.table;
  if (!TABLE_COLUMNS[table]) return res.status(404).json({ error: 'Unknown table' });
  const user = await (async () => {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return null;
    try { return await authUserFromRequest(req); } catch { return null; }
  })();
  req.user = user;
  try {
    const operation = req.body.operation || 'select';
    if (operation !== 'select' && !user) return res.status(401).json({ error: 'Authentication required' });
    const requiredPermission = permissionFor(table, operation, user);
    if (requiredPermission && !(await hasPermission(user, requiredPermission))) {
      return res.status(403).json({ error: `Permission required: ${requiredPermission}` });
    }
    if (operation === 'select') {
      const count = req.body.head ? await countRows(req, table, req.body) : undefined;
      const data = req.body.head ? null : await queryRows(req, table, req.body);
      return res.json({ data, count, error: null });
    }
    if (operation === 'insert') return res.status(201).json({ data: await insertRows(req, table, req.body), error: null });
    if (operation === 'update') return res.json({ data: await updateRows(req, table, req.body), error: null });
    if (operation === 'delete') return res.json({ data: await deleteRows(req, table, req.body), error: null });
    if (operation === 'upsert') return res.json({ data: await upsertRows(req, table, req.body), error: null });
    return res.status(400).json({ error: 'Unsupported data operation' });
  } catch (error) {
    res.status(error.status || 400).json({ error: error.message, code: error.code });
  }
});

const port = Number(process.env.API_PORT || 4000);
initDatabase()
  .then(() => app.listen(port, () => console.log(`Shema MySQL API listening on http://localhost:${port}`)))
  .catch(error => { console.error('Unable to start Shema MySQL API:', error); process.exit(1); });
