# Shema incremental database updates

Use these files only when updating an existing Shema production database. Select the correct cPanel database in phpMyAdmin, import one release update at a time in filename order, and record the update in `schema_migrations`.

The updates are additive and preserve production records. They do not drop tables, truncate data, create demo users, or contain passwords. Always take a phpMyAdmin export backup before applying an update.

The complete first-install file is `shema-database.sql`. Do not import the complete baseline over an existing production database unless you are provisioning a new empty database.
