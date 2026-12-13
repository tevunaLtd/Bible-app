import path from 'node:path';
import { initDatabase, db } from './db.mjs';

// Production migrations are explicit. The API does not apply schema changes at startup.
process.env.SHEMA_SCHEMA_AUTO_APPLY = 'true';
process.env.MYSQL_CREATE_DATABASE = 'false';
process.env.SHEMA_SCHEMA_PATH = process.env.SHEMA_SCHEMA_PATH || path.resolve('server/schema.mysql.sql');

try {
  await initDatabase();
  await db().end();
  console.log('Shema database installation/migration completed.');
} catch (error) {
  console.error(`Shema database migration failed: ${error.message}`);
  process.exitCode = 1;
}
