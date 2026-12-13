# cPanel database update process

This deployment does not run schema migrations automatically at application startup.

For a new database, import `shema-database.sql` once through phpMyAdmin.

For a later release:

1. Export the production database in phpMyAdmin.
2. Read that release's `RELEASE_NOTES.md`.
3. Import only the specified file from `database-updates/`.
4. Confirm the new record exists in `schema_migrations`.
5. Restart the Node.js application.

Updates are additive and must never drop or truncate production tables. If an update fails, stop and restore the backup rather than retrying an unknown SQL statement.
