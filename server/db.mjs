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

export async function initDatabase() {
  const connection = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    multipleStatements: true,
  });
  await connection.query(`CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await connection.end();

  pool = mysql.createPool(config);
  const schema = await fs.readFile(path.resolve('server/schema.mysql.sql'), 'utf8');
  await pool.query(schema);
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
  const defaults = {
    super_admin: ['platform.view', 'platform.manage_users', 'platform.manage_roles', 'organizations.manage', 'churches.manage', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'subscriptions.manage', 'platform.settings'],
    org_admin: ['organizations.manage', 'churches.manage', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'members.view', 'members.manage', 'events.view', 'events.manage', 'announcements.view', 'announcements.manage'],
    church_admin: ['churches.manage', 'bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'branches.manage', 'branch.members.manage', 'members.view', 'members.manage', 'events.view', 'events.manage', 'announcements.view', 'announcements.manage'],
    branch_admin: ['bible.operator', 'sermons.manage', 'sermons.review', 'archive.view', 'branches.manage', 'branch.members.manage', 'members.view', 'members.manage', 'events.view', 'events.manage', 'announcements.view', 'announcements.manage'],
    operator: ['bible.operator', 'archive.view'],
    pastor: ['bible.operator', 'archive.view'],
    sermon_editor: ['sermons.manage', 'sermons.review', 'archive.view'],
    finance_admin: ['subscriptions.manage'],
    event_manager: ['events.view', 'events.manage'],
    media_manager: [],
    church_member: [],
  };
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
