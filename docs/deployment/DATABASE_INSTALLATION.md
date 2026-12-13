# Database installation through phpMyAdmin

For a new Shema installation, select the cPanel database `jjmgscmu_shema` in phpMyAdmin and import `shema-database.sql` from the release folder.

The SQL is database-selected and does not create a database, run `USE`, drop tables, truncate data, create demo users, or contain development credentials. It creates all application tables, indexes, foreign keys, permission reference data, subscription plans and `schema_migrations`.

For an existing installation, export a backup first and import only the matching numbered file in `database-updates/`. Do not re-import the complete baseline over production data.

If the API reports that the database schema is incompatible, follow the exact update named in the error or in `RELEASE_NOTES.md`, then restart the Node.js application in cPanel.
