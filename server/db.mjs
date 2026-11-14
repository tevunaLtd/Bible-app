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
  const defaults = {
    super_admin: ['platform.view', 'platform.manage_users', 'platform.manage_roles', 'organizations.manage', 'churches.manage', 'bible.operator', 'sermons.manage', 'archive.view', 'subscriptions.manage', 'platform.settings'],
    org_admin: ['organizations.manage', 'churches.manage', 'bible.operator', 'sermons.manage', 'archive.view'],
    church_admin: ['churches.manage', 'bible.operator', 'sermons.manage', 'archive.view', 'branches.manage', 'branch.members.manage'],
    branch_admin: ['bible.operator', 'sermons.manage', 'archive.view', 'branches.manage', 'branch.members.manage'],
    operator: ['bible.operator', 'archive.view'],
    pastor: ['bible.operator', 'archive.view'],
    sermon_editor: ['sermons.manage', 'archive.view'],
    finance_admin: ['subscriptions.manage'],
    event_manager: [],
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
