import fs from 'node:fs/promises';
import path from 'node:path';
import mysql from 'mysql2/promise';
import dotenv from 'dotenv';

dotenv.config();

const config = {
  host: process.env.MYSQL_HOST || '127.0.0.1',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD ?? 'root',
  database: process.env.MYSQL_DATABASE || 'shema',
  waitForConnections: true,
  connectionLimit: 10,
  multipleStatements: true,
  dateStrings: true,
};

let pool;

const REQUIRED_PRODUCTION_TABLES = [
  'users', 'onboarding_purposes', 'personal_workspaces', 'voice_songs', 'voice_song_sections', 'voice_song_sequences', 'voice_song_collections', 'voice_song_collection_items', 'voice_song_favourites', 'voice_song_imports', 'voice_media_folders', 'voice_media_assets', 'user_product_entitlements', 'organizations', 'churches', 'profiles', 'auth_rate_limits', 'live_sessions', 'sermons', 'sermon_verses',
  'sermon_media', 'sermon_transcripts', 'sermon_processing_jobs', 'sermon_ai_outputs', 'church_branches',
  'voice_services', 'voice_service_items', 'voice_service_recurrence_exceptions', 'voice_service_templates', 'voice_service_template_items', 'voice_presentation_sessions', 'voice_presentation_themes',
  'church_memberships', 'church_mobile_settings', 'church_invitations', 'membership_applications',
  'mobile_church_relationships',
  'membership_activation_challenges', 'church_members', 'member_families', 'member_family_members',
  'church_groups', 'church_group_members', 'church_events', 'event_program_items', 'event_volunteer_assignments',
  'event_registrations', 'giving_categories', 'giving_records', 'finance_accounts', 'finance_transactions',
  'finance_budgets', 'member_requests', 'member_request_messages', 'notifications', 'notification_preferences',
  'notification_deliveries', 'mobile_devices', 'mobile_sessions', 'mobile_auth_tokens', 'member_account_deletion_requests',
  'church_facilities', 'church_assets', 'asset_maintenance', 'attendance_sessions', 'attendance_entries',
  'discipleship_tracks', 'discipleship_enrollments', 'pastoral_care_cases', 'church_announcements', 'permissions',
  'role_permissions', 'user_permissions', 'access_roles', 'access_assignments', 'access_invitations',
  'password_reset_tokens', 'email_verification_tokens', 'access_sessions', 'workspace_support_sessions', 'subscription_plans',
  'church_subscriptions', 'subscription_events', 'church_usage_counters', 'activity_logs', 'platform_settings',
  'platform_integrations', 'platform_activity_logs', 'communications', 'communication_audiences',
  'communication_recipients', 'communication_templates', 'schema_migrations',
];

async function assertProductionSchemaCompatibility() {
  const placeholders = REQUIRED_PRODUCTION_TABLES.map(() => '?').join(', ');
  const [tableRows] = await pool.execute(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = ? AND table_name IN (${placeholders})`,
    [config.database, ...REQUIRED_PRODUCTION_TABLES],
  );
  const present = new Set(tableRows.map(row => row.table_name));
  const missingTables = REQUIRED_PRODUCTION_TABLES.filter(table => !present.has(table));
  const [columnRows] = await pool.execute(
    `SELECT column_name FROM information_schema.columns
       WHERE table_schema = ? AND table_name = 'users' AND column_name IN ('account_status', 'last_login_at')`,
    [config.database],
  );
  const presentColumns = new Set(columnRows.map(row => row.column_name));
  const missingColumns = ['account_status', 'last_login_at'].filter(column => !presentColumns.has(column));
  const voiceTables = ['voice_songs', 'voice_song_collections', 'voice_song_imports', 'voice_media_folders', 'voice_media_assets', 'voice_services', 'voice_service_templates'];
  const voicePlaceholders = voiceTables.map(() => '?').join(', ');
  const [voiceColumnRows] = await pool.execute(
    `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema = ? AND column_name = 'organisation_id' AND table_name IN (${voicePlaceholders})`,
    [config.database, ...voiceTables],
  );
  const presentVoiceColumns = new Set(voiceColumnRows.map(row => row.table_name));
  const missingVoiceColumns = voiceTables.filter(table => !presentVoiceColumns.has(table));
  const [songColumnRows] = await pool.execute(
    `SELECT column_name FROM information_schema.columns
       WHERE table_schema = ? AND table_name = 'voice_songs'
         AND column_name IN ('first_line', 'tune_name', 'copyright_owner', 'copyright_notice', 'ccli_song_number', 'rights_status')`,
    [config.database],
  );
  const presentSongColumns = new Set(songColumnRows.map(row => row.column_name));
  const missingSongColumns = ['first_line', 'tune_name', 'copyright_owner', 'copyright_notice', 'ccli_song_number', 'rights_status'].filter(column => !presentSongColumns.has(column));
  if (missingTables.length || missingColumns.length || missingVoiceColumns.length || missingSongColumns.length) {
    const details = [
      missingTables.length ? `missing tables: ${missingTables.join(', ')}` : '',
      missingColumns.length ? `missing users columns: ${missingColumns.join(', ')}` : '',
      missingVoiceColumns.length ? `missing organisation Voice columns in: ${missingVoiceColumns.join(', ')}` : '',
      missingSongColumns.length ? `missing voice_songs columns: ${missingSongColumns.join(', ')}` : '',
    ].filter(Boolean).join('; ');
    throw new Error(`Database schema is incompatible with this Shema release (${details}). Import shema-database.sql or apply the documented incremental SQL update through phpMyAdmin; no automatic schema changes are made at startup.`);
  }
}

export async function initDatabase() {
  const autoApplySchema = String(process.env.SHEMA_SCHEMA_AUTO_APPLY || '').toLowerCase() === 'true' || process.env.NODE_ENV !== 'production';
  if (String(process.env.MYSQL_CREATE_DATABASE || 'true').toLowerCase() !== 'false') {
    const connection = await mysql.createConnection({
      host: config.host,
      port: config.port,
      user: config.user,
      password: config.password,
      multipleStatements: true,
    });
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
    await connection.end();
  }

  pool = mysql.createPool(config);
  if (!autoApplySchema) {
    if (process.env.NODE_ENV === 'production') await assertProductionSchemaCompatibility();
    return pool;
  }
  const schemaPath = process.env.SHEMA_SCHEMA_PATH || 'server/schema.mysql.sql';
  const schema = await fs.readFile(path.resolve(schemaPath), 'utf8');
  await pool.query(schema);
  // Organisation Voice ownership is additive. Existing personal and church
  // records keep their current owner columns; new organisation records use
  // organisation_id without requiring a destructive table rebuild.
  for (const table of ['voice_songs', 'voice_song_collections', 'voice_song_imports', 'voice_media_folders', 'voice_media_assets', 'voice_services', 'voice_service_templates']) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = 'organisation_id'`,
      [config.database, table],
    );
    if (!Number(columnRows[0]?.count)) {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN organisation_id CHAR(36) NULL`);
      await pool.query(`ALTER TABLE ${table} ADD INDEX idx_${table}_organisation (organisation_id)`);
    }
  }
  for (const [column, definition] of [
    ['account_status', "ADD COLUMN account_status VARCHAR(32) NOT NULL DEFAULT 'active'"],
    ['last_login_at', 'ADD COLUMN last_login_at DATETIME NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'users' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE users ${definition}`);
  }
  for (const [column, definition] of [
    ['last_workspace_id', 'ADD COLUMN last_workspace_id VARCHAR(255) NULL'],
  ]) {
    const [columnRows] = await pool.execute(`SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'profiles' AND column_name = ?`, [config.database, column]);
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE profiles ${definition}`);
  }
  for (const [column, definition] of [
    ['organization_type', "ADD COLUMN organization_type VARCHAR(64) NOT NULL DEFAULT 'church'"],
    ['description', 'ADD COLUMN description TEXT NULL'],
    ['country_code', 'ADD COLUMN country_code CHAR(2) NULL'],
    ['country', 'ADD COLUMN country VARCHAR(128) NULL'],
    ['region', 'ADD COLUMN region VARCHAR(128) NULL'],
    ['city', 'ADD COLUMN city VARCHAR(128) NULL'],
    ['address', 'ADD COLUMN address TEXT NULL'],
    ['postal_code', 'ADD COLUMN postal_code VARCHAR(32) NULL'],
    ['timezone', 'ADD COLUMN timezone VARCHAR(64) NULL'],
    ['contact_email', 'ADD COLUMN contact_email VARCHAR(255) NULL'],
    ['phone', 'ADD COLUMN phone VARCHAR(64) NULL'],
    ['website_url', 'ADD COLUMN website_url VARCHAR(512) NULL'],
    ['primary_contact_name', 'ADD COLUMN primary_contact_name VARCHAR(255) NULL'],
    ['primary_contact_email', 'ADD COLUMN primary_contact_email VARCHAR(255) NULL'],
    ['primary_contact_phone', 'ADD COLUMN primary_contact_phone VARCHAR(64) NULL'],
    ['billing_currency', "ADD COLUMN billing_currency CHAR(3) NOT NULL DEFAULT 'NGN'"],
  ]) {
    const [columnRows] = await pool.execute(`SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'organizations' AND column_name = ?`, [config.database, column]);
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE organizations ${definition}`);
  }
  for (const [column, definition] of [
    ['description', 'ADD COLUMN description TEXT NULL'],
    ['country_code', 'ADD COLUMN country_code CHAR(2) NULL'],
    ['contact_email', 'ADD COLUMN contact_email VARCHAR(255) NULL'],
    ['phone', 'ADD COLUMN phone VARCHAR(64) NULL'],
    ['website_url', 'ADD COLUMN website_url VARCHAR(512) NULL'],
    ['country', 'ADD COLUMN country VARCHAR(128) NULL'],
    ['region', 'ADD COLUMN region VARCHAR(128) NULL'],
    ['city', 'ADD COLUMN city VARCHAR(128) NULL'],
    ['address', 'ADD COLUMN address TEXT NULL'],
    ['postal_code', 'ADD COLUMN postal_code VARCHAR(32) NULL'],
    ['timezone', 'ADD COLUMN timezone VARCHAR(64) NULL'],
    ['billing_currency', 'ADD COLUMN billing_currency CHAR(3) NULL'],
  ]) {
    const [columnRows] = await pool.execute(`SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'churches' AND column_name = ?`, [config.database, column]);
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE churches ${definition}`);
  }
  await pool.query('INSERT IGNORE INTO church_mobile_settings (church_id) SELECT id FROM churches');
  const [membershipColumns] = await pool.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.columns
      WHERE table_schema = ? AND table_name = 'church_memberships' AND column_name = 'branch_id'`,
    [config.database],
  );
  if (!Number(membershipColumns[0]?.count)) {
    await pool.query(
      `ALTER TABLE church_memberships
         ADD COLUMN branch_id CHAR(36) NULL,
         ADD CONSTRAINT fk_membership_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL`,
    );
  }
  const [membershipMemberColumns] = await pool.execute(
    `SELECT COUNT(*) AS count
       FROM information_schema.columns
      WHERE table_schema = ? AND table_name = 'church_memberships' AND column_name = 'member_id'`,
    [config.database],
  );
  if (!Number(membershipMemberColumns[0]?.count)) {
    await pool.query('ALTER TABLE church_memberships ADD COLUMN member_id CHAR(36) NULL');
  }
  for (const [table, constraint, definition] of [
    ['live_sessions', 'branch_id', 'ADD COLUMN branch_id CHAR(36) NULL, ADD CONSTRAINT fk_live_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL'],
    ['sermons', 'branch_id', 'ADD COLUMN branch_id CHAR(36) NULL, ADD CONSTRAINT fk_sermon_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
      [config.database, table, constraint],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE ${table} ${definition}`);
  }
  for (const [column, definition] of [
    ['country_code', 'ADD COLUMN country_code CHAR(2) NULL'],
    ['country', 'ADD COLUMN country VARCHAR(128) NULL'],
    ['region', 'ADD COLUMN region VARCHAR(128) NULL'],
    ['city', 'ADD COLUMN city VARCHAR(128) NULL'],
    ['postal_code', 'ADD COLUMN postal_code VARCHAR(32) NULL'],
    ['latitude', 'ADD COLUMN latitude DECIMAL(10,7) NULL'],
    ['longitude', 'ADD COLUMN longitude DECIMAL(10,7) NULL'],
    ['timezone', 'ADD COLUMN timezone VARCHAR(64) NULL'],
    ['contact_email', 'ADD COLUMN contact_email VARCHAR(255) NULL'],
    ['discoverable', 'ADD COLUMN discoverable TINYINT(1) NOT NULL DEFAULT 1'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'church_branches' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE church_branches ${definition}`);
  }
  const [branchCodeIndexRows] = await pool.execute(
    `SELECT COUNT(*) AS count FROM information_schema.statistics
      WHERE table_schema = ? AND table_name = 'church_branches' AND index_name = 'idx_branches_code'`,
    [config.database],
  );
  if (!Number(branchCodeIndexRows[0]?.count)) await pool.query('ALTER TABLE church_branches ADD INDEX idx_branches_code (code)');
  for (const [column, definition] of [
    ['status', "ADD COLUMN status VARCHAR(32) NOT NULL DEFAULT 'draft'"],
    ['reviewed_by', 'ADD COLUMN reviewed_by CHAR(36) NULL'],
    ['reviewed_at', 'ADD COLUMN reviewed_at DATETIME NULL'],
    ['published_at', 'ADD COLUMN published_at DATETIME NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'sermons' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE sermons ${definition}`);
  }
  for (const [column, definition] of [
    ['registration_enabled', "ADD COLUMN registration_enabled TINYINT(1) NOT NULL DEFAULT 0"],
    ['registration_capacity', 'ADD COLUMN registration_capacity INT NULL'],
    ['waitlist_enabled', "ADD COLUMN waitlist_enabled TINYINT(1) NOT NULL DEFAULT 1"],
    ['registration_deadline', 'ADD COLUMN registration_deadline DATETIME NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'church_events' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE church_events ${definition}`);
  }
  const [reviewerForeignKey] = await pool.execute(
    `SELECT COUNT(*) AS count FROM information_schema.table_constraints
      WHERE table_schema = ? AND table_name = 'sermons'
        AND constraint_type = 'FOREIGN KEY' AND constraint_name = 'fk_sermon_reviewer'`,
    [config.database],
  );
  if (!Number(reviewerForeignKey[0]?.count)) await pool.query('ALTER TABLE sermons ADD CONSTRAINT fk_sermon_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL');
  const [sermonStatusIndex] = await pool.execute(
    `SELECT COUNT(*) AS count FROM information_schema.statistics
      WHERE table_schema = ? AND table_name = 'sermons' AND index_name = 'idx_sermons_status'`,
    [config.database],
  );
  if (!Number(sermonStatusIndex[0]?.count)) await pool.query('ALTER TABLE sermons ADD INDEX idx_sermons_status (status, published_at)');
  const [liveUniqueRows] = await pool.execute(
    `SELECT DISTINCT index_name FROM information_schema.statistics
      WHERE table_schema = ? AND table_name = 'live_sessions' AND non_unique = 0
        AND column_name = 'church_id' AND index_name <> 'PRIMARY'`,
    [config.database],
  );
  const legacyLiveIndexes = liveUniqueRows.filter(row => row.index_name !== 'uq_live_session_scope');
  if (legacyLiveIndexes.length) {
    const [liveForeignKeys] = await pool.execute(
      `SELECT constraint_name FROM information_schema.table_constraints
        WHERE table_schema = ? AND table_name = 'live_sessions'
          AND constraint_type = 'FOREIGN KEY' AND constraint_name = 'fk_live_church'`,
      [config.database],
    );
    if (liveForeignKeys.length) await pool.query('ALTER TABLE live_sessions DROP FOREIGN KEY fk_live_church');
  }
  for (const row of liveUniqueRows) {
    if (row.index_name !== 'uq_live_session_scope') await pool.query(`ALTER TABLE live_sessions DROP INDEX \`${row.index_name}\``);
  }
  const [scopedIndexRows] = await pool.execute(
    `SELECT COUNT(*) AS count FROM information_schema.statistics
      WHERE table_schema = ? AND table_name = 'live_sessions' AND index_name = 'uq_live_session_scope'`,
    [config.database],
  );
  if (!Number(scopedIndexRows[0]?.count)) await pool.query('ALTER TABLE live_sessions ADD UNIQUE KEY uq_live_session_scope (church_id, branch_id)');
  const [liveForeignKeysAfter] = await pool.execute(
    `SELECT COUNT(*) AS count FROM information_schema.table_constraints
      WHERE table_schema = ? AND table_name = 'live_sessions'
        AND constraint_type = 'FOREIGN KEY' AND constraint_name = 'fk_live_church'`,
    [config.database],
  );
  if (!Number(liveForeignKeysAfter[0]?.count)) await pool.query('ALTER TABLE live_sessions ADD CONSTRAINT fk_live_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE');
  for (const [column, definition] of [
    ['transcription_enabled', "ADD COLUMN transcription_enabled TINYINT(1) NOT NULL DEFAULT 0"],
    ['transcription_model', "ADD COLUMN transcription_model VARCHAR(64) NOT NULL DEFAULT 'gpt-transcribe'"],
    ['openai_transcription_ciphertext', 'ADD COLUMN openai_transcription_ciphertext TEXT NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'platform_integrations' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE platform_integrations ${definition}`);
  }
  for (const [column, definition] of [
    ['publication_status', "ADD COLUMN publication_status VARCHAR(32) NOT NULL DEFAULT 'private'"],
    ['published_at', 'ADD COLUMN published_at DATETIME NULL'],
    ['published_by', 'ADD COLUMN published_by CHAR(36) NULL'],
  ]) {
    const [columnRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.columns WHERE table_schema = ? AND table_name = 'sermon_media' AND column_name = ?`,
      [config.database, column],
    );
    if (!Number(columnRows[0]?.count)) await pool.query(`ALTER TABLE sermon_media ${definition}`);
  }
  for (const [table, index, columns] of [
    ['organizations', 'idx_analytics_organizations_created', 'created_at'],
    ['organizations', 'idx_organizations_country', 'country_code, country'],
    ['churches', 'idx_analytics_churches_created', 'created_at'],
    ['churches', 'idx_churches_country', 'country_code, country'],
    ['church_branches', 'idx_analytics_branches_created', 'created_at'],
    ['church_branches', 'idx_branches_country', 'country_code, country, region, city'],
    ['church_members', 'idx_analytics_members_created', 'created_at'],
    ['profiles', 'idx_analytics_profiles_created_role', 'created_at, role'],
    ['church_subscriptions', 'idx_analytics_subscriptions_status_period', 'status, current_period_end, created_at'],
    ['subscription_events', 'idx_analytics_subscription_events_type_created', 'event_type, created_at'],
    ['platform_activity_logs', 'idx_analytics_platform_activity_created', 'created_at'],
    ['mobile_devices', 'idx_analytics_mobile_devices_created', 'created_at, revoked_at'],
    ['sermon_processing_jobs', 'idx_analytics_sermon_jobs_status_created', 'status, created_at'],
  ]) {
    const [indexRows] = await pool.execute(
      `SELECT COUNT(*) AS count FROM information_schema.statistics WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
      [config.database, table, index],
    );
    if (!Number(indexRows[0]?.count)) await pool.query(`ALTER TABLE ${table} ADD INDEX ${index} (${columns})`);
  }
  const defaults = {
    super_admin: ['platform.view', 'platform.support_access', 'platform.manage_users', 'platform.manage_roles', 'access.view', 'access.manage', 'access.roles.manage', 'access.audit.view', 'organizations.manage', 'churches.manage', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'subscriptions.manage', 'platform.settings'],
    org_admin: ['organizations.manage', 'churches.manage', 'access.view', 'access.manage', 'access.roles.manage', 'access.audit.view', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'members.view', 'members.manage', 'events.view', 'events.manage', 'attendance.view', 'attendance.manage', 'discipleship.view', 'discipleship.manage', 'care.view', 'care.manage', 'giving.view', 'giving.manage', 'finance.view', 'finance.manage', 'requests.view', 'requests.manage', 'operations.view', 'operations.manage', 'audit.view', 'audit.manage', 'announcements.view', 'announcements.manage', 'notifications.view', 'notifications.manage'],
    church_admin: ['churches.manage', 'access.view', 'access.manage', 'access.roles.manage', 'access.audit.view', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'branches.manage', 'branch.members.manage', 'members.view', 'members.manage', 'events.view', 'events.manage', 'attendance.view', 'attendance.manage', 'discipleship.view', 'discipleship.manage', 'care.view', 'care.manage', 'giving.view', 'giving.manage', 'finance.view', 'finance.manage', 'requests.view', 'requests.manage', 'operations.view', 'operations.manage', 'audit.view', 'audit.manage', 'announcements.view', 'announcements.manage', 'notifications.view', 'notifications.manage'],
    branch_admin: ['access.view', 'access.manage', 'access.audit.view', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'branches.manage', 'branch.members.manage', 'members.view', 'members.manage', 'events.view', 'events.manage', 'attendance.view', 'attendance.manage', 'discipleship.view', 'discipleship.manage', 'care.view', 'care.manage', 'giving.view', 'giving.manage', 'finance.view', 'finance.manage', 'requests.view', 'requests.manage', 'operations.view', 'operations.manage', 'audit.view', 'announcements.view', 'announcements.manage', 'notifications.view', 'notifications.manage'],
    operator: ['bible.operator', 'archive.view'],
    pastor: ['bible.operator', 'archive.view', 'members.view', 'discipleship.view', 'discipleship.manage', 'care.view', 'care.manage', 'requests.view', 'requests.manage', 'audit.view', 'notifications.view'],
    sermon_editor: ['sermons.manage', 'sermons.review', 'archive.view'],
    finance_admin: ['subscriptions.manage', 'giving.view', 'giving.manage', 'finance.view', 'finance.manage', 'operations.view'],
    event_manager: ['events.view', 'events.manage', 'attendance.view', 'attendance.manage'],
    media_manager: ['archive.view', 'sermons.manage'],
    church_member: ['requests.view', 'requests.manage', 'notifications.view'],
  };
  const accessRoles = [
    ['super_admin', 'Super administrator', 'Full platform administration', 'platform', 1],
    ['org_admin', 'Organisation administrator', 'Manage authorised organisations and their churches', 'organisation', 1],
    ['church_admin', 'Church administrator', 'Manage an entire church and its branches', 'church', 1],
    ['branch_admin', 'Branch administrator', 'Manage an assigned branch', 'branch', 1],
    ['operator', 'Bible operator', 'Operate Bible and projection tools', 'church', 1],
    ['pastor', 'Pastor', 'Pastoral and discipleship access', 'church', 1],
    ['sermon_editor', 'Sermon editor', 'Manage sermon content and review', 'church', 1],
    ['finance_admin', 'Finance administrator', 'Manage giving and finance', 'church', 1],
    ['event_manager', 'Event manager', 'Manage events and attendance', 'church', 1],
    ['media_manager', 'Media manager', 'Manage sermon media', 'church', 1],
    ['church_member', 'Church member', 'Member access only', 'church', 1],
  ];
  for (const [name, displayName, description, scopeType, isSystem] of accessRoles) {
    await pool.execute(
      `INSERT INTO access_roles (name, display_name, description, scope_type, is_system)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE display_name = VALUES(display_name), description = VALUES(description), scope_type = VALUES(scope_type), is_system = VALUES(is_system)`,
      [name, displayName, description, scopeType, isSystem],
    );
  }
  for (const [role, codes] of Object.entries(defaults)) {
    for (const code of codes) {
      await pool.execute(
        `INSERT IGNORE INTO role_permissions (role_name, permission_id)
         SELECT ?, id FROM permissions WHERE code = ?`,
        [role, code],
      );
    }
  }
  return pool;
}

export function db() {
  if (!pool) throw new Error('Database has not been initialized');
  return pool;
}
