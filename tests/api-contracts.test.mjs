import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const BASE = process.env.API_BASE_URL || 'http://localhost:4000';
const password = 'ShemaContractTest123!';
const ids = { user: randomUUID(), admin: randomUUID(), accessUser: randomUUID(), org: randomUUID(), church: randomUUID(), branch: randomUUID(), member: randomUUID(), event: randomUUID(), selfRegistrationUser: randomUUID(), selfRegistrationOrg: null };
const tenantLifecycle = { org: null };
let connection;
let accessToken;
let refreshToken;
let adminAccessToken;

async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  const response = await fetch(`${BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  return { response, payload };
}

async function waitForApi() {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    try {
      const { response } = await api('/api/health');
      if (response.ok) return;
    } catch { /* API process is still starting. */ }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  throw new Error(`API did not become healthy at ${BASE}`);
}

function authHeaders(token = accessToken) { return { Authorization: `Bearer ${token}` }; }

before(async () => {
  await waitForApi();
  connection = await mysql.createConnection({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    user: process.env.MYSQL_USER || 'root',
    password: process.env.MYSQL_PASSWORD ?? 'root',
    database: process.env.MYSQL_DATABASE || 'shema',
  });
  await connection.execute('INSERT INTO organizations (id, name, slug) VALUES (?, ?, ?)', [ids.org, 'Contract Test Organisation', `contract-test-${ids.org.slice(0, 8)}`]);
  await connection.execute('INSERT INTO churches (id, org_id, name, slug) VALUES (?, ?, ?, ?)', [ids.church, ids.org, 'Contract Test Church', `contract-church-${ids.church.slice(0, 8)}`]);
  await connection.execute('INSERT INTO church_mobile_settings (church_id, public_discoverable, discovery_code) VALUES (?, 1, ?) ON DUPLICATE KEY UPDATE public_discoverable = 1, discovery_code = VALUES(discovery_code)', [ids.church, `CT${ids.church.slice(0, 6).toUpperCase()}`]);
  await connection.execute('INSERT INTO church_branches (id, church_id, name, code, country, city, discoverable, is_active) VALUES (?, ?, ?, ?, ?, ?, 1, 1)', [ids.branch, ids.church, 'Contract Main Branch', `CT${ids.church.slice(0, 6).toUpperCase()}-MAIN`, 'Nigeria', 'Lagos']);
  await connection.execute('INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())', [ids.user, `contract-${ids.user.slice(0, 8)}@example.test`, await bcrypt.hash(password, 4)]);
  await connection.execute('INSERT INTO profiles (id, org_id, church_id, role, full_name) VALUES (?, ?, ?, ?, ?)', [ids.user, ids.org, ids.church, 'church_member', 'Contract Test Member']);
  await connection.execute('INSERT INTO users (id, email, password_hash, email_confirmed_at) VALUES (?, ?, ?, NOW())', [ids.admin, `contract-admin-${ids.admin.slice(0, 8)}@example.test`, await bcrypt.hash(password, 4)]);
  await connection.execute('INSERT INTO profiles (id, role, full_name) VALUES (?, ?, ?)', [ids.admin, 'super_admin', 'Contract Test Superadmin']);
  await connection.execute('INSERT INTO church_members (id, church_id, membership_number, first_name, last_name, email, status) VALUES (?, ?, ?, ?, ?, ?, ?)', [ids.member, ids.church, `CT-${ids.member.slice(0, 8)}`, 'Contract', 'Member', `contract-${ids.user.slice(0, 8)}@example.test`, 'active']);
  await connection.execute("INSERT INTO church_events (id, church_id, title, event_type, starts_at, status, registration_enabled, registration_capacity, waitlist_enabled) VALUES (?, ?, ?, 'conference', DATE_ADD(NOW(), INTERVAL 7 DAY), 'scheduled', 1, 1, 1)", [ids.event, ids.church, 'Contract Test Event']);
  const login = await api('/api/mobile/auth/login', { method: 'POST', body: JSON.stringify({ email: `contract-${ids.user.slice(0, 8)}@example.test`, password, device_name: 'Contract runner', platform: 'test' }) });
  assert.equal(login.response.status, 200);
  accessToken = login.payload.data.access_token;
  refreshToken = login.payload.data.refresh_token;
  const adminLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: `contract-admin-${ids.admin.slice(0, 8)}@example.test`, password }) });
  assert.equal(adminLogin.response.status, 200);
  adminAccessToken = adminLogin.payload.data.session.access_token;
});

test('church self-registration provisions a scoped church administrator', async () => {
  const email = `church-owner-${ids.selfRegistrationUser.slice(0, 8)}@example.test`;
  const result = await api('/api/auth/church-register', {
    method: 'POST',
    body: JSON.stringify({
      organisation_name: 'Self Registration Organisation',
      church_name: 'Self Registration Church',
      full_name: 'Self Registration Administrator',
      email,
      password: 'SelfRegistration123!',
      confirm_password: 'SelfRegistration123!',
      country: 'Nigeria',
      region: 'Lagos',
      city: 'Ikeja',
      billing_currency: 'NGN',
    }),
  });
  assert.equal(result.response.status, 201, JSON.stringify(result.payload));
  ids.selfRegistrationOrg = result.payload.data.organisation.id;
  assert.equal(result.payload.data.verification_required, true);
  assert.equal(result.payload.data.delivery_sent, false);
  assert.equal(result.payload.data.branch.name, 'Main Branch');
  assert.match(result.payload.data.church_code, /^[A-Z0-9-]+$/);

  const pendingLogin = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'SelfRegistration123!' }) });
  assert.equal(pendingLogin.response.status, 403, JSON.stringify(pendingLogin.payload));
  assert.equal(pendingLogin.payload.code, 'EMAIL_NOT_CONFIRMED');

  const verify = await api('/api/auth/verify-email', { method: 'POST', body: JSON.stringify({ token: result.payload.data.development_token }) });
  assert.equal(verify.response.status, 200, JSON.stringify(verify.payload));

  const [userRows] = await connection.execute('SELECT id FROM users WHERE email = ? LIMIT 1', [email]);
  ids.selfRegistrationUser = userRows[0].id;
  const login = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email, password: 'SelfRegistration123!' }) });
  assert.equal(login.response.status, 200, JSON.stringify(login.payload));
  assert.equal(login.payload.data.user.role, 'church_admin');
  assert.equal(login.payload.data.user.church_id, result.payload.data.church.id);
});

after(async () => {
  if (!connection) return;
  if (tenantLifecycle.org) await connection.execute('DELETE FROM organizations WHERE id = ?', [tenantLifecycle.org]);
  await connection.execute('DELETE FROM organizations WHERE id = ?', [ids.org]);
  await connection.execute('DELETE FROM users WHERE id = ?', [ids.user]);
  await connection.execute('DELETE FROM users WHERE id = ?', [ids.admin]);
  if (ids.selfRegistrationOrg) await connection.execute('DELETE FROM organizations WHERE id = ?', [ids.selfRegistrationOrg]);
  await connection.execute('DELETE FROM users WHERE id = ?', [ids.selfRegistrationUser]);
  await connection.end();
});

test('platform tenant management supports organisation, church and branch lifecycle', async () => {
  const headers = authHeaders(adminAccessToken);
  const org = await api('/api/admin/platform/organisations', { method: 'POST', headers, body: JSON.stringify({ name: `Lifecycle Organisation ${ids.org.slice(0, 6)}`, organization_type: 'ministry_network', country: 'Nigeria', city: 'Lagos', contact_email: `tenant-${ids.org.slice(0, 8)}@example.test` }) });
  assert.equal(org.response.status, 201, JSON.stringify(org.payload)); tenantLifecycle.org = org.payload.data.id;
  const orgDetails = await api(`/api/admin/platform/organisations/${tenantLifecycle.org}`, { headers });
  assert.equal(orgDetails.response.status, 200, JSON.stringify(orgDetails.payload));
  const plans = await api('/api/admin/platform/subscription-plans', { headers });
  assert.equal(plans.response.status, 200, JSON.stringify(plans.payload)); assert.ok(plans.payload.data.length > 0);
  const currencies = await api('/api/admin/platform/billing-currencies', { headers });
  assert.equal(currencies.response.status, 200, JSON.stringify(currencies.payload)); assert.ok(currencies.payload.data.some(item => item.code === 'USD')); assert.ok(currencies.payload.data.some(item => item.code === 'NGN'));
  const church = await api('/api/admin/platform/churches', { method: 'POST', headers, body: JSON.stringify({ organisation_id: tenantLifecycle.org, name: `Lifecycle Church ${ids.church.slice(0, 6)}`, country: 'Nigeria', city: 'Lagos', subscription_plan_id: plans.payload.data[0].id, trial_days: 30, branch: { name: 'Main Campus', code: 'LIFE-MAIN', country: 'Nigeria', city: 'Lagos', latitude: 6.5244, longitude: 3.3792 } }) });
  assert.equal(church.response.status, 201, JSON.stringify(church.payload));
  assert.equal(church.payload.data.subscription.status, 'trialing');
  const trialUpdate = await api(`/api/admin/platform/churches/${church.payload.data.church_id}/subscription`, { method: 'PUT', headers, body: JSON.stringify({ plan_id: plans.payload.data[0].id, trial_days: 14 }) });
  assert.equal(trialUpdate.response.status, 200, JSON.stringify(trialUpdate.payload));
  assert.equal(trialUpdate.payload.data.status, 'trialing');
  const branch = await api('/api/admin/platform/branches', { method: 'POST', headers, body: JSON.stringify({ church_id: church.payload.data.church_id, name: 'North Campus', code: 'LIFE-NORTH', country: 'Nigeria', city: 'Abuja', discoverable: false }) });
  assert.equal(branch.response.status, 201, JSON.stringify(branch.payload));
  const churchDetails = await api(`/api/admin/platform/churches/${church.payload.data.church_id}`, { headers });
  assert.equal(churchDetails.response.status, 200, JSON.stringify(churchDetails.payload)); assert.equal(churchDetails.payload.data.branches.length, 2);
  const organisationTabs = await api(`/api/admin/platform/organisations/${tenantLifecycle.org}/tabs/churches?page=1&page_size=10`, { headers });
  assert.equal(organisationTabs.response.status, 200, JSON.stringify(organisationTabs.payload));
  assert.equal(organisationTabs.payload.data.page, 1); assert.equal(organisationTabs.payload.data.page_size, 10);
  assert.equal(organisationTabs.payload.data.items.some(item => item.id === church.payload.data.church_id), true);
  const organisationOverview = await api(`/api/admin/platform/organisations/${tenantLifecycle.org}/tabs/overview`, { headers });
  assert.equal(organisationOverview.response.status, 200, JSON.stringify(organisationOverview.payload));
  assert.equal(Number(organisationOverview.payload.data.stats.churches), 1);
  const churchMembers = await api(`/api/admin/platform/churches/${church.payload.data.church_id}/tabs/members?page=1&page_size=5`, { headers });
  assert.equal(churchMembers.response.status, 200, JSON.stringify(churchMembers.payload));
  assert.equal(churchMembers.payload.data.page_size, 5); assert.ok(Array.isArray(churchMembers.payload.data.items));
  const churchSubscription = await api(`/api/admin/platform/churches/${church.payload.data.church_id}/tabs/subscription`, { headers });
  assert.equal(churchSubscription.response.status, 200, JSON.stringify(churchSubscription.payload));
  assert.equal(churchSubscription.payload.data.subscription.status, 'trialing');
  const branches = await api(`/api/admin/platform/branches?church_id=${church.payload.data.church_id}`, { headers });
  assert.equal(branches.response.status, 200, JSON.stringify(branches.payload)); assert.equal(branches.payload.data.total, 2);
  const updated = await api(`/api/admin/platform/organisations/${tenantLifecycle.org}`, { method: 'PUT', headers, body: JSON.stringify({ ...org.payload.data, name: `${org.payload.data.name} Updated` }) });
  assert.equal(updated.response.status, 200, JSON.stringify(updated.payload)); assert.match(updated.payload.data.name, /Updated$/);
});

test('tenant profile sections are protected from non-platform users', async () => {
  const organisationTab = await api(`/api/admin/platform/organisations/${ids.org}/tabs/churches`, { headers: authHeaders() });
  assert.equal(organisationTab.response.status, 403);
  const churchTab = await api(`/api/admin/platform/churches/${ids.church}/tabs/members`, { headers: authHeaders() });
  assert.equal(churchTab.response.status, 403);
});

test('health endpoint returns MySQL status', async () => {
  const { response, payload } = await api('/api/health');
  assert.equal(response.status, 200);
  assert.deepEqual(payload, { ok: true, database: 'mysql' });
});

test('mobile profile is scoped to the member church', async () => {
  const { response, payload } = await api('/api/mobile/v1/me', { headers: authHeaders() });
  assert.equal(response.status, 200);
  assert.equal(payload.data.user.church_id, ids.church);
  assert.equal(payload.data.church.id, ids.church);
  assert.equal(payload.meta.api_version, 'v1');
});

test('public church discovery and configuration are available for the mobile shell', async () => {
  const discovery = await api('/api/mobile/v1/churches?q=Contract%20Test');
  assert.equal(discovery.response.status, 200);
  assert.equal(discovery.payload.data.some(item => item.id === ids.church), true);
  const config = await api('/api/mobile/v1/config');
  assert.equal(config.response.status, 200);
  assert.equal(config.payload.success, true);
});

test('mobile users can keep multiple church relationships and submit a membership application', async () => {
  const followed = await api(`/api/mobile/v1/churches/${ids.church}/relationships`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ relationship_type: 'follow', branch_id: ids.branch }) });
  assert.equal(followed.response.status, 201, JSON.stringify(followed.payload));
  assert.equal(followed.payload.data.relationship_type, 'follow');

  const visited = await api(`/api/mobile/v1/churches/${ids.church}/relationships`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({ relationship_type: 'visitor', notes: 'Contract test visit' }) });
  assert.equal(visited.response.status, 201, JSON.stringify(visited.payload));

  const relationships = await api('/api/mobile/v1/me/relationships', { headers: authHeaders() });
  assert.equal(relationships.response.status, 200, JSON.stringify(relationships.payload));
  assert.equal(relationships.payload.data.some(item => item.relationship_type === 'follow'), true);
  assert.equal(relationships.payload.data.some(item => item.relationship_type === 'visitor'), true);

  const removed = await api(`/api/mobile/v1/churches/${ids.church}/relationships/follow`, { method: 'DELETE', headers: authHeaders() });
  assert.equal(removed.response.status, 200, JSON.stringify(removed.payload));

  const application = await api('/api/mobile/v1/memberships/apply', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ church_id: ids.church, branch_id: ids.branch, application_type: 'associate', information: { reason: 'Contract test application' } }) });
  assert.equal(application.response.status, 201, JSON.stringify(application.payload));
  assert.equal(application.payload.data.application_type, 'associate');
  assert.equal(application.payload.data.relationship_type, 'associate');
});

test('church and branch discovery codes return a complete resolved context', async () => {
  const churchCode = `CT${ids.church.slice(0, 6).toUpperCase()}`;
  const churchResult = await api('/api/mobile/v1/churches/resolve-code', { method: 'POST', body: JSON.stringify({ code: `  ${churchCode.toLowerCase()} ` }) });
  assert.equal(churchResult.response.status, 200, JSON.stringify(churchResult.payload));
  assert.equal(churchResult.payload.data.discovery_match_type, 'church');
  assert.equal(Number(churchResult.payload.data.branch_count), 1);
  assert.equal(churchResult.payload.data.resolved_branch_id, ids.branch);
  assert.equal(churchResult.payload.data.resolved_branch_name, 'Contract Main Branch');
  assert.equal(churchResult.payload.data.branch_selection_required, false);
  assert.equal(churchResult.payload.data.registration_enabled, true);

  const branchResult = await api('/api/mobile/v1/churches/resolve-code', { method: 'POST', body: JSON.stringify({ code: `CT${ids.church.slice(0, 6).toUpperCase()}-MAIN` }) });
  assert.equal(branchResult.response.status, 200, JSON.stringify(branchResult.payload));
  assert.equal(branchResult.payload.data.discovery_match_type, 'branch');
  assert.equal(branchResult.payload.data.id, ids.church);
  assert.equal(branchResult.payload.data.resolved_branch_id, ids.branch);
  assert.equal(branchResult.payload.data.resolved_branch_name, 'Contract Main Branch');
});

test('mobile dashboard and event detail are tenant-scoped', async () => {
  const dashboard = await api('/api/mobile/v1/dashboard', { headers: authHeaders() });
  assert.equal(dashboard.response.status, 200);
  assert.equal(dashboard.payload.data.context.church.id, ids.church);
  const detail = await api(`/api/mobile/v1/events/${ids.event}`, { headers: authHeaders() });
  assert.equal(detail.response.status, 200);
  assert.equal(detail.payload.data.id, ids.event);
});

test('mobile feed returns upcoming events and pagination metadata', async () => {
  const { response, payload } = await api('/api/mobile/v1/events?page=1&pageSize=10', { headers: authHeaders() });
  assert.equal(response.status, 200);
  assert.equal(payload.meta.page, 1);
  assert.equal(payload.meta.pageSize, 10);
  assert.equal(payload.data.some(item => item.id === ids.event), true);
});

test('mobile member registration enforces duplicate protection', async () => {
  const first = await api(`/api/mobile/v1/events/${ids.event}/register`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({}) });
  assert.equal(first.response.status, 201, JSON.stringify(first.payload));
  assert.equal(first.payload.data.status, 'registered');
  const duplicate = await api(`/api/mobile/v1/events/${ids.event}/register`, { method: 'POST', headers: authHeaders(), body: JSON.stringify({}) });
  assert.equal(duplicate.response.status, 409);
});

test('public event registration uses the waitlist when capacity is full', async () => {
  const result = await api(`/api/public/events/${ids.event}/register`, { method: 'POST', body: JSON.stringify({ guest_name: 'Waitlist Guest', guest_email: `waitlist-${ids.event.slice(0, 8)}@example.test` }) });
  assert.equal(result.response.status, 201, JSON.stringify(result.payload));
  assert.equal(result.payload.data.status, 'waitlisted');
});

test('member requests can be created and are returned only to the requester', async () => {
  const created = await api('/api/mobile/v1/requests', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ request_type: 'prayer', subject: 'Contract test prayer request', details: 'Please pray for this automated test.', priority: 'normal' }) });
  assert.equal(created.response.status, 201);
  const listed = await api('/api/mobile/v1/requests', { headers: authHeaders() });
  assert.equal(listed.response.status, 200);
  assert.equal(listed.payload.data.some(item => item.id === created.payload.data.id), true);
});

test('notifications can be read and marked as read through the mobile contract', async () => {
  const notificationId = randomUUID();
  await connection.execute('INSERT INTO notifications (id, church_id, recipient_user_id, notification_type, title, body) VALUES (?, ?, ?, ?, ?, ?)', [notificationId, ids.church, ids.user, 'general', 'Contract notification', 'Notification contract test']);
  const listed = await api('/api/mobile/v1/notifications', { headers: authHeaders() });
  assert.equal(listed.response.status, 200);
  assert.equal(listed.payload.data.some(item => item.id === notificationId), true);
  const marked = await api(`/api/mobile/v1/notifications/${notificationId}/read`, { method: 'POST', headers: authHeaders(), body: '{}' });
  assert.equal(marked.response.status, 200);
  const [rows] = await connection.execute('SELECT read_at FROM notifications WHERE id = ?', [notificationId]);
  assert.ok(rows[0].read_at);
});

test('mobile device registration and revocation are owner-scoped', async () => {
  const created = await api('/api/mobile/v1/me/devices', { method: 'POST', headers: authHeaders(), body: JSON.stringify({ device_name: 'Contract phone', platform: 'test', push_token: `push-${ids.user}` }) });
  assert.equal(created.response.status, 201);
  const revoked = await api(`/api/mobile/v1/me/devices/${created.payload.data.id}`, { method: 'DELETE', headers: authHeaders() });
  assert.equal(revoked.response.status, 200);
});

test('refresh tokens rotate and cannot be replayed', async () => {
  const refreshed = await api('/api/mobile/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) });
  assert.equal(refreshed.response.status, 200);
  assert.notEqual(refreshed.payload.data.refresh_token, refreshToken);
  const replay = await api('/api/mobile/auth/refresh', { method: 'POST', body: JSON.stringify({ refresh_token: refreshToken }) });
  assert.equal(replay.response.status, 401);
  accessToken = refreshed.payload.data.access_token;
});

test('protected mobile routes reject missing authentication', async () => {
  const { response } = await api('/api/mobile/v1/me');
  assert.equal(response.status, 401);
});

test('administrative workspace context is role-scoped and platform dashboard is database-backed', async () => {
  const headers = authHeaders(adminAccessToken);
  const current = await api('/api/admin/workspaces/current', { headers });
  assert.equal(current.response.status, 200, JSON.stringify(current.payload));
  assert.equal(current.payload.data.active.id, 'platform');
  assert.ok(current.payload.data.workspaces.some(item => item.id === `organisation:${ids.org}`));

  const switched = await api('/api/admin/workspaces/switch', { method: 'POST', headers, body: JSON.stringify({ workspace_id: `church:${ids.church}` }) });
  assert.equal(switched.response.status, 200, JSON.stringify(switched.payload));
  assert.equal(switched.payload.data.active.church_id, ids.church);
  assert.equal(switched.payload.data.active.read_only, true);

  const churchDashboard = await api('/api/workspace/dashboard', { headers: { ...headers, 'X-Shema-Workspace-Id': `church:${ids.church}` } });
  assert.equal(churchDashboard.response.status, 200, JSON.stringify(churchDashboard.payload));
  assert.equal(churchDashboard.payload.data.context.church_id, ids.church);
  assert.equal(churchDashboard.payload.data.context.access_mode, 'read_only');
  assert.equal(typeof churchDashboard.payload.data.metrics.total_members, 'number');
  const supportStarted = await api('/api/admin/workspaces/support/start', { method: 'POST', headers, body: JSON.stringify({ church_id: ids.church, reason: 'Verify audited tenant support access', duration_minutes: 15 }) });
  assert.equal(supportStarted.response.status, 200, JSON.stringify(supportStarted.payload));
  assert.equal(supportStarted.payload.data.active.access_mode, 'elevated');
  assert.equal(supportStarted.payload.data.active.read_only, false);
  const elevatedDashboard = await api('/api/workspace/dashboard', { headers: { ...headers, 'X-Shema-Workspace-Id': supportStarted.payload.data.active.id } });
  assert.equal(elevatedDashboard.response.status, 200, JSON.stringify(elevatedDashboard.payload));
  assert.equal(elevatedDashboard.payload.data.context.access_mode, 'elevated');
  const supportEnded = await api('/api/admin/workspaces/support/end', { method: 'POST', headers, body: JSON.stringify({ support_session_id: supportStarted.payload.data.active.support_session_id }) });
  assert.equal(supportEnded.response.status, 200, JSON.stringify(supportEnded.payload));
  const expiredSupport = await api('/api/admin/workspaces/current?workspace_id=' + encodeURIComponent(supportStarted.payload.data.active.id), { headers });
  assert.equal(expiredSupport.response.status, 403);
  const memberDashboard = await api('/api/workspace/dashboard', { headers: { ...authHeaders(), 'X-Shema-Workspace-Id': `church:${ids.church}` } });
  assert.equal(memberDashboard.response.status, 403);

  const dashboard = await api('/api/admin/platform/dashboard', { headers });
  assert.equal(dashboard.response.status, 200, JSON.stringify(dashboard.payload));
  assert.equal(typeof dashboard.payload.data.metrics.churches.total, 'number');
  assert.equal(dashboard.payload.data.revenue.available, false);
  assert.equal(dashboard.payload.data.recent_churches.length <= 5, true);
  assert.equal(dashboard.payload.data.recent_activity.length <= 5, true);
  assert.equal(dashboard.payload.data.period.range, 'this_month');
  assert.equal(dashboard.payload.data.period.period, 'this_month');
  assert.equal(dashboard.payload.data.period.aggregation_interval, 'daily');
  assert.ok(dashboard.payload.data.growth.churches.length >= 1);
  assert.ok(dashboard.payload.data.growth.churches.every(item => Object.prototype.hasOwnProperty.call(item, 'total')));
  assert.ok(Array.isArray(dashboard.payload.data.registration_analytics.churches.cumulative));
  assert.ok(Array.isArray(dashboard.payload.data.registration_analytics.churches.new_registrations));
  const cumulativeChurches = dashboard.payload.data.registration_analytics.churches.cumulative.filter(item => item.total !== null).map(item => Number(item.total));
  assert.ok(cumulativeChurches.every((value, index) => index === 0 || value >= cumulativeChurches[index - 1]));
  const filteredDashboard = await api('/api/admin/platform/dashboard?range=7d', { headers });
  assert.equal(filteredDashboard.response.status, 200, JSON.stringify(filteredDashboard.payload));
  assert.equal(filteredDashboard.payload.data.period.range, '7d');
  assert.ok(Array.isArray(filteredDashboard.payload.data.growth.churches));
  assert.equal(filteredDashboard.payload.data.period.range, '7d');
  assert.equal(filteredDashboard.payload.data.period.period, 'last_week');
  assert.equal(filteredDashboard.payload.data.period.aggregation_interval, 'daily');
  const lastMonthDashboard = await api('/api/admin/platform/dashboard?period=last_month', { headers });
  assert.equal(lastMonthDashboard.response.status, 200, JSON.stringify(lastMonthDashboard.payload));
  assert.equal(lastMonthDashboard.payload.data.period.period, 'last_month');
  assert.equal(lastMonthDashboard.payload.data.period.aggregation_interval, 'weekly');
  assert.equal(typeof lastMonthDashboard.payload.data.period_metrics.current.active_members, 'number');
  const customDashboard = await api('/api/admin/platform/dashboard?period=custom&startDate=2026-01-01&endDate=2026-01-03', { headers });
  assert.equal(customDashboard.response.status, 200, JSON.stringify(customDashboard.payload));
  assert.equal(customDashboard.payload.data.period.range, 'custom');
  assert.equal(customDashboard.payload.data.growth.churches.length, 3);
  const platformAudit = await api('/api/admin/platform/audit?page=1&page_size=5', { headers });
  assert.equal(platformAudit.response.status, 200, JSON.stringify(platformAudit.payload));
  assert.equal(platformAudit.payload.data.items.length <= 5, true);
  const mobileAnalytics = await api('/api/admin/platform/analytics/mobile?range=30d', { headers });
  assert.equal(mobileAnalytics.response.status, 200, JSON.stringify(mobileAnalytics.payload));
  assert.equal(typeof mobileAnalytics.payload.data.snapshot.activation_percentage, 'number');
  const subscriptionAnalytics = await api('/api/admin/platform/analytics/subscriptions', { headers });
  assert.equal(subscriptionAnalytics.response.status, 200, JSON.stringify(subscriptionAnalytics.payload));
  assert.equal(typeof subscriptionAnalytics.payload.data.revenue.actual_collected_available, 'boolean');
  const geographyAnalytics = await api('/api/admin/platform/analytics/geography', { headers });
  assert.equal(geographyAnalytics.response.status, 200, JSON.stringify(geographyAnalytics.payload));
  assert.equal(typeof geographyAnalytics.payload.data.summary.missing_coordinates, 'number');
  assert.ok(Array.isArray(geographyAnalytics.payload.data.countries));
  assert.ok(Array.isArray(geographyAnalytics.payload.data.top_countries));
  assert.equal(geographyAnalytics.payload.data.mode, 'current_footprint');
  const newGeography = await api('/api/admin/platform/analytics/geography?mode=new_registrations&metric=members&period=this_month&page=1&page_size=5', { headers });
  assert.equal(newGeography.response.status, 200, JSON.stringify(newGeography.payload));
  assert.equal(newGeography.payload.data.mode, 'new_registrations');
  assert.equal(newGeography.payload.data.metric, 'members');
  assert.equal(newGeography.payload.data.pagination.page_size, 5);
  const resourceAnalytics = await api('/api/admin/platform/analytics/resources?range=30d', { headers });
  assert.equal(resourceAnalytics.response.status, 200, JSON.stringify(resourceAnalytics.payload));
  assert.equal(typeof resourceAnalytics.payload.data.bandwidth.available, 'boolean');
  const moduleAnalytics = await api('/api/admin/platform/analytics/modules?range=30d', { headers });
  assert.equal(moduleAnalytics.response.status, 200, JSON.stringify(moduleAnalytics.payload));
  assert.equal(moduleAnalytics.payload.data.entitlement_available, false);
  assert.ok(moduleAnalytics.payload.data.modules.some(item => item.code === 'members'));
  const desktopAnalytics = await api('/api/admin/platform/analytics/desktop', { headers });
  assert.equal(desktopAnalytics.response.status, 200, JSON.stringify(desktopAnalytics.payload));
  assert.equal(desktopAnalytics.payload.data.available, false);
  const memberAnalytics = await api('/api/admin/platform/analytics/mobile', { headers: authHeaders(accessToken) });
  assert.equal(memberAnalytics.response.status, 403);
  const memberGeography = await api('/api/admin/platform/analytics/geography', { headers: authHeaders(accessToken) });
  assert.equal(memberGeography.response.status, 403);

  const organisations = await api('/api/admin/platform/organisations?q=Contract', { headers });
  assert.equal(organisations.response.status, 200, JSON.stringify(organisations.payload));
  assert.equal(organisations.payload.data.items.some(item => item.id === ids.org), true);
  const churches = await api(`/api/admin/platform/churches?organisation_id=${ids.org}`, { headers });
  assert.equal(churches.response.status, 200, JSON.stringify(churches.payload));
  assert.equal(churches.payload.data.items.some(item => item.id === ids.church), true);
  const detail = await api(`/api/admin/platform/churches/${ids.church}`, { headers });
  assert.equal(detail.response.status, 200, JSON.stringify(detail.payload));
  assert.equal(detail.payload.data.church.id, ids.church);

  const tenantHeaders = { ...headers, 'X-Shema-Workspace-Id': `church:${ids.church}` };
  const scopedChurches = await api('/api/data/churches', { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ operation: 'select', columns: '*', filters: [], orders: [], limit: 50, offset: 0 }) });
  assert.equal(scopedChurches.response.status, 200, JSON.stringify(scopedChurches.payload));
  assert.equal(scopedChurches.payload.data.length, 1);
  assert.equal(scopedChurches.payload.data[0].id, ids.church);
  const readOnlyWrite = await api('/api/data/church_members', { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ operation: 'insert', payload: { church_id: ids.church, first_name: 'Read', last_name: 'Only' } }) });
  assert.equal(readOnlyWrite.response.status, 403);
  const scopedRegistrations = await api(`/api/events/${ids.event}/registrations`, { headers: tenantHeaders });
  assert.equal(scopedRegistrations.response.status, 200, JSON.stringify(scopedRegistrations.payload));
  const readOnlyRegistration = await api(`/api/events/${ids.event}/registrations`, { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ guest_name: 'Read Only Guest', guest_email: `readonly-${ids.event.slice(0, 8)}@example.test` }) });
  assert.equal(readOnlyRegistration.response.status, 403);
  const scopedSettings = await api(`/api/churches/${ids.church}/mobile-settings`, { headers: tenantHeaders });
  assert.equal(scopedSettings.response.status, 200, JSON.stringify(scopedSettings.payload));
  const readOnlySettings = await api(`/api/churches/${ids.church}/mobile-settings`, { method: 'PUT', headers: tenantHeaders, body: JSON.stringify({ public_description: 'Read-only test' }) });
  assert.equal(readOnlySettings.response.status, 403);
  const readOnlyNotification = await api('/api/notifications/send', { method: 'POST', headers: tenantHeaders, body: JSON.stringify({ recipient_user_id: ids.user, title: 'Read-only test', body: 'Should not send' }) });
  assert.equal(readOnlyNotification.response.status, 403);

  const memberDenied = await api('/api/admin/workspaces', { headers: authHeaders(accessToken) });
  assert.equal(memberDenied.response.status, 403);
});

test('access control provides scoped directories, roles and administrator workflows', async () => {
  const overview = await api('/api/admin/access/overview', { headers: authHeaders(adminAccessToken) });
  assert.equal(overview.response.status, 200);
  assert.equal(typeof overview.payload.data.counts.total, 'number');

  const directory = await api('/api/admin/access/administrators?q=contract-admin', { headers: authHeaders(adminAccessToken) });
  assert.equal(directory.response.status, 200);
  assert.equal(directory.payload.data.items.some(item => item.id === ids.admin), true);

  const roles = await api('/api/admin/access/roles', { headers: authHeaders(adminAccessToken) });
  assert.equal(roles.response.status, 200);
  assert.equal(roles.payload.data.some(item => item.name === 'super_admin'), true);

  const permissions = await api('/api/admin/access/permissions', { headers: authHeaders(adminAccessToken) });
  assert.equal(permissions.response.status, 200);
  assert.equal(permissions.payload.data.some(item => item.code === 'access.manage'), true);

  const created = await api('/api/admin/access/administrators', {
    method: 'POST', headers: authHeaders(adminAccessToken),
    body: JSON.stringify({ email: `access-${ids.accessUser.slice(0, 8)}@example.test`, full_name: 'Access Workflow User', role_name: 'church_admin', scope_type: 'church', org_id: ids.org, church_id: ids.church }),
  });
  assert.equal(created.response.status, 201);
  assert.equal(Boolean(created.payload.data.invitation.token), true);

  const accepted = await api('/api/auth/accept-admin-invitation', {
    method: 'POST',
    body: JSON.stringify({ token: created.payload.data.invitation.token, password, confirm_password: password }),
  });
  assert.equal(accepted.response.status, 200, JSON.stringify(accepted.payload));

  const detail = await api(`/api/admin/access/administrators/${created.payload.data.user_id}`, { headers: authHeaders(adminAccessToken) });
  assert.equal(detail.response.status, 200);
  assert.equal(detail.payload.data.assignments[0].church_id, ids.church);
  assert.equal(detail.payload.data.sessions.length > 0, true);

  const assignments = await api('/api/admin/access/assignments', { headers: authHeaders(adminAccessToken) });
  assert.equal(assignments.response.status, 200);
  assert.equal(assignments.payload.data.some(item => item.user_id === created.payload.data.user_id), true);

  await connection.execute('DELETE FROM access_invitations WHERE email = ?', [`access-${ids.accessUser.slice(0, 8)}@example.test`]);
  await connection.execute('DELETE FROM users WHERE id = ?', [created.payload.data.user_id]);
});
