# phpMyAdmin database package

Use `shema-database.sql` for a new empty cPanel Shema database. Select `jjmgscmu_shema` in phpMyAdmin before importing.

For an existing production database, use only the numbered files under `database-updates/` after taking a backup. The SQL is additive and does not drop or truncate production records.
