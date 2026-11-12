# Supabase backup and recovery

The frontend contains only a publishable anon key. That key is intentionally
not sufficient to export the whole project. A complete backup needs privileged
Supabase access and must be performed before applying production migrations.

## What must be backed up

1. PostgreSQL schema, functions, policies, and data.
2. Storage bucket definitions and the actual objects in every bucket.
3. Auth user metadata and provider configuration.
4. Supabase project settings, URL configuration, Edge Function secrets, and
   the migration history.

Database dumps do not contain the bytes stored in Supabase Storage. Auth
passwords and provider secrets must not be exported into the repository.

## Recommended process

Use the Supabase CLI from a trusted machine after logging in and linking the
project. The project reference is `hwiqhcqpqqooxkxlsciz`.

```powershell
supabase login
supabase link --project-ref hwiqhcqpqqooxkxlsciz
supabase db dump --remote -f backups/supabase/schema.sql
supabase db dump --remote --data-only --use-copy -f backups/supabase/data.sql
```

Copy Storage objects separately with an authenticated Storage/admin process.
Do not commit the resulting backup files or any service-role key. Store the
backup in encrypted off-site storage and test restoring it to a second
Supabase project before applying new migrations.

For projects with managed backups, also confirm the retention and recovery
window in the Supabase Dashboard. A second project is the safest destination
for a restore test because restoring in place can cause downtime.

## Current repository status

The new subscription migration and billing functions are safe to deploy only
after the database backup is complete. Subscription enforcement remains off;
the billing functions return explicit configuration/adapter errors until a
provider secret and verified provider adapter are installed.
