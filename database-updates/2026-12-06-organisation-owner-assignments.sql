-- Shema Web: repair organisation-owner access assignments.
-- Safe and idempotent: inserts missing active organisation-scoped assignments
-- for existing organisation administrators without changing existing records.

INSERT INTO access_assignments
  (id, user_id, role_name, scope_type, org_id, church_id, branch_id, created_by)
SELECT UUID(), p.id, 'org_admin', 'organisation', p.org_id, NULL, NULL, p.id
FROM profiles p
WHERE p.role = 'org_admin'
  AND p.org_id IS NOT NULL
  AND NOT EXISTS (
    SELECT 1
    FROM access_assignments a
    WHERE a.user_id = p.id
      AND a.role_name = 'org_admin'
      AND a.scope_type = 'organisation'
      AND a.org_id = p.org_id
      AND a.status = 'active'
  );
