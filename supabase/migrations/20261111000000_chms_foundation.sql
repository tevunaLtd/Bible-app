-- Shema Church Management System foundation
-- Additive migration: preserves the existing Bible Voice tables and routes.

-- ── Role and permission foundation ──────────────────────────────────────────

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'profiles_role_check'
      AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles DROP CONSTRAINT profiles_role_check;
  END IF;
END $$;

ALTER TABLE public.profiles
  ADD CONSTRAINT profiles_role_check CHECK (
    role IN (
      'super_admin', 'org_admin', 'church_admin', 'operator',
      'pastor', 'sermon_editor', 'finance_admin', 'event_manager',
      'media_manager', 'church_member'
    )
  );

CREATE TABLE IF NOT EXISTS public.church_branches (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id   UUID NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  slug        TEXT NOT NULL,
  address     TEXT,
  timezone    TEXT DEFAULT 'Africa/Lagos',
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (church_id, slug)
);

CREATE TABLE IF NOT EXISTS public.church_memberships (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  church_id   UUID NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  branch_id   UUID REFERENCES public.church_branches(id) ON DELETE SET NULL,
  role        TEXT NOT NULL DEFAULT 'church_member',
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('invited', 'active', 'suspended', 'removed')),
  joined_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, church_id),
  CONSTRAINT church_membership_role_check CHECK (
    role IN (
      'church_admin', 'pastor', 'sermon_editor', 'finance_admin',
      'event_manager', 'media_manager', 'church_member', 'operator'
    )
  )
);

CREATE INDEX IF NOT EXISTS church_memberships_church_idx
  ON public.church_memberships(church_id, status);
CREATE INDEX IF NOT EXISTS church_memberships_user_idx
  ON public.church_memberships(user_id, status);

CREATE TABLE IF NOT EXISTS public.permissions (
  key         TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  role            TEXT NOT NULL,
  permission_key  TEXT NOT NULL REFERENCES public.permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role, permission_key)
);

INSERT INTO public.permissions (key, description) VALUES
  ('dashboard.read', 'View church dashboard'),
  ('church.manage', 'Manage church profile and branches'),
  ('members.read', 'View church members'),
  ('members.manage', 'Manage church members'),
  ('sermons.read', 'View sermons'),
  ('sermons.manage', 'Create and edit sermons'),
  ('sermons.review', 'Review and approve sermons'),
  ('sermons.publish', 'Publish and schedule sermons'),
  ('events.manage', 'Manage events and event sessions'),
  ('finance.read', 'View financial records'),
  ('finance.manage', 'Manage payment and giving settings'),
  ('notifications.manage', 'Create and send notifications'),
  ('audit.read', 'View activity history')
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.role_permissions (role, permission_key)
SELECT roles.role, permissions.key
FROM (VALUES
  ('super_admin'), ('org_admin'), ('church_admin')
) AS roles(role)
CROSS JOIN public.permissions
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role, permission_key) VALUES
  ('operator', 'dashboard.read'),
  ('operator', 'sermons.read'),
  ('pastor', 'dashboard.read'),
  ('pastor', 'sermons.read'),
  ('pastor', 'sermons.manage'),
  ('sermon_editor', 'dashboard.read'),
  ('sermon_editor', 'sermons.read'),
  ('sermon_editor', 'sermons.manage'),
  ('sermon_editor', 'sermons.review'),
  ('media_manager', 'dashboard.read'),
  ('media_manager', 'sermons.read'),
  ('media_manager', 'sermons.manage'),
  ('event_manager', 'dashboard.read'),
  ('event_manager', 'events.manage'),
  ('finance_admin', 'dashboard.read'),
  ('finance_admin', 'finance.read'),
  ('finance_admin', 'finance.manage'),
  ('church_member', 'dashboard.read')
ON CONFLICT DO NOTHING;

-- ── Subscription foundation ─────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT UNIQUE NOT NULL,
  name            TEXT NOT NULL,
  description     TEXT,
  currency        TEXT NOT NULL DEFAULT 'NGN',
  price_minor     INTEGER NOT NULL DEFAULT 0 CHECK (price_minor >= 0),
  billing_interval TEXT NOT NULL DEFAULT 'month'
                    CHECK (billing_interval IN ('month', 'year', 'one_time')),
  features        JSONB NOT NULL DEFAULT '{}'::jsonb,
  limits          JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.church_subscriptions (
  id                       UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id                UUID NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  plan_id                  UUID NOT NULL REFERENCES public.subscription_plans(id),
  provider                 TEXT,
  provider_customer_id     TEXT,
  provider_subscription_id TEXT,
  status                   TEXT NOT NULL DEFAULT 'incomplete'
                           CHECK (status IN ('trialing', 'active', 'past_due', 'paused', 'cancelled', 'expired', 'incomplete')),
  trial_ends_at            TIMESTAMPTZ,
  current_period_start     TIMESTAMPTZ,
  current_period_end       TIMESTAMPTZ,
  cancel_at_period_end      BOOLEAN NOT NULL DEFAULT FALSE,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS church_one_live_subscription_idx
  ON public.church_subscriptions(church_id)
  WHERE status IN ('trialing', 'active', 'past_due', 'paused', 'incomplete');

CREATE INDEX IF NOT EXISTS church_subscriptions_provider_idx
  ON public.church_subscriptions(provider, provider_subscription_id);

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  provider          TEXT NOT NULL,
  provider_event_id TEXT NOT NULL,
  event_type        TEXT NOT NULL,
  payload           JSONB NOT NULL,
  processed_at      TIMESTAMPTZ,
  processing_error  TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, provider_event_id)
);

CREATE TABLE IF NOT EXISTS public.church_usage_counters (
  church_id        UUID NOT NULL REFERENCES public.churches(id) ON DELETE CASCADE,
  metric           TEXT NOT NULL,
  period_start     DATE NOT NULL,
  period_end       DATE NOT NULL,
  quantity         BIGINT NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (church_id, metric, period_start)
);

-- ── Activity logging ─────────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.activity_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  church_id   UUID REFERENCES public.churches(id) ON DELETE CASCADE,
  actor_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   UUID,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS activity_logs_church_created_idx
  ON public.activity_logs(church_id, created_at DESC);

-- ── Tenant helper functions ──────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION public.is_church_member(target_church_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    WHERE p.id = auth.uid()
      AND (p.church_id = target_church_id OR p.role IN ('super_admin', 'org_admin'))
  )
  OR EXISTS (
    SELECT 1
    FROM public.church_memberships m
    WHERE m.user_id = auth.uid()
      AND m.church_id = target_church_id
      AND m.status = 'active'
  );
$$;

CREATE OR REPLACE FUNCTION public.has_church_permission(target_church_id UUID, required_permission TEXT)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles p
    JOIN public.role_permissions rp ON rp.role = p.role
    WHERE p.id = auth.uid()
      AND rp.permission_key = required_permission
      AND (p.church_id = target_church_id OR p.role IN ('super_admin', 'org_admin'))
  )
  OR EXISTS (
    SELECT 1
    FROM public.church_memberships m
    JOIN public.role_permissions rp ON rp.role = m.role
    WHERE m.user_id = auth.uid()
      AND m.church_id = target_church_id
      AND m.status = 'active'
      AND rp.permission_key = required_permission
  );
$$;

CREATE OR REPLACE FUNCTION public.is_platform_super_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'super_admin'
  );
$$;

-- ── Platform control plane ───────────────────────────────────────────────────

ALTER TABLE public.organizations
  ADD COLUMN IF NOT EXISTS platform_status TEXT NOT NULL DEFAULT 'active'
  CHECK (platform_status IN ('active', 'suspended'));

ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS platform_status TEXT NOT NULL DEFAULT 'active'
  CHECK (platform_status IN ('active', 'suspended'));
ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ;
ALTER TABLE public.churches
  ADD COLUMN IF NOT EXISTS suspended_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE TABLE IF NOT EXISTS public.platform_settings (
  id                              SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  subscription_enforcement_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  updated_by                      UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at                      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.platform_settings (id, subscription_enforcement_enabled)
VALUES (1, FALSE)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.platform_activity_logs (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id    UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   UUID,
  metadata    JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS platform_activity_created_idx
  ON public.platform_activity_logs(created_at DESC);

-- ── RLS for new tables ───────────────────────────────────────────────────────

ALTER TABLE public.church_branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.church_usage_counters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.platform_activity_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS branches_read ON public.church_branches;
CREATE POLICY branches_read ON public.church_branches FOR SELECT TO authenticated
  USING (public.is_church_member(church_id));

DROP POLICY IF EXISTS branches_manage ON public.church_branches;
CREATE POLICY branches_manage ON public.church_branches FOR ALL TO authenticated
  USING (public.has_church_permission(church_id, 'church.manage'))
  WITH CHECK (public.has_church_permission(church_id, 'church.manage'));

DROP POLICY IF EXISTS memberships_read ON public.church_memberships;
CREATE POLICY memberships_read ON public.church_memberships FOR SELECT TO authenticated
  USING (public.is_church_member(church_id));

DROP POLICY IF EXISTS memberships_manage ON public.church_memberships;
CREATE POLICY memberships_manage ON public.church_memberships FOR ALL TO authenticated
  USING (public.has_church_permission(church_id, 'members.manage'))
  WITH CHECK (public.has_church_permission(church_id, 'members.manage'));

DROP POLICY IF EXISTS permissions_read ON public.permissions;
CREATE POLICY permissions_read ON public.permissions FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS role_permissions_read ON public.role_permissions;
CREATE POLICY role_permissions_read ON public.role_permissions FOR SELECT TO authenticated USING (TRUE);

DROP POLICY IF EXISTS plans_read ON public.subscription_plans;
CREATE POLICY plans_read ON public.subscription_plans FOR SELECT TO authenticated
  USING (is_active = TRUE);

DROP POLICY IF EXISTS subscriptions_read ON public.church_subscriptions;
CREATE POLICY subscriptions_read ON public.church_subscriptions FOR SELECT TO authenticated
  USING (
    public.has_church_permission(church_id, 'finance.read')
    OR public.has_church_permission(church_id, 'church.manage')
  );

DROP POLICY IF EXISTS usage_read ON public.church_usage_counters;
CREATE POLICY usage_read ON public.church_usage_counters FOR SELECT TO authenticated
  USING (public.is_church_member(church_id));

DROP POLICY IF EXISTS activity_read ON public.activity_logs;
CREATE POLICY activity_read ON public.activity_logs FOR SELECT TO authenticated
  USING (public.has_church_permission(church_id, 'audit.read'));

DROP POLICY IF EXISTS activity_insert ON public.activity_logs;
CREATE POLICY activity_insert ON public.activity_logs FOR INSERT TO authenticated
  WITH CHECK (
    actor_id = auth.uid()
    AND public.is_church_member(church_id)
  );

DROP POLICY IF EXISTS platform_settings_super_admin ON public.platform_settings;
CREATE POLICY platform_settings_super_admin ON public.platform_settings FOR ALL TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS platform_activity_read ON public.platform_activity_logs;
CREATE POLICY platform_activity_read ON public.platform_activity_logs FOR SELECT TO authenticated
  USING (public.is_platform_super_admin());

DROP POLICY IF EXISTS platform_activity_insert ON public.platform_activity_logs;
CREATE POLICY platform_activity_insert ON public.platform_activity_logs FOR INSERT TO authenticated
  WITH CHECK (public.is_platform_super_admin() AND actor_id = auth.uid());

DROP POLICY IF EXISTS organizations_super_admin_update ON public.organizations;
CREATE POLICY organizations_super_admin_update ON public.organizations FOR UPDATE TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS churches_super_admin_update ON public.churches;
CREATE POLICY churches_super_admin_update ON public.churches FOR UPDATE TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

DROP POLICY IF EXISTS profiles_super_admin_update ON public.profiles;
CREATE POLICY profiles_super_admin_update ON public.profiles FOR UPDATE TO authenticated
  USING (public.is_platform_super_admin())
  WITH CHECK (public.is_platform_super_admin());

-- Provider webhooks and subscription writes must use an Edge Function/service
-- role. There is intentionally no client policy for subscription_events or
-- client-side subscription mutation.
