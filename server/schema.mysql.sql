CREATE DATABASE IF NOT EXISTS shema CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE shema;

CREATE TABLE IF NOT EXISTS users (
  id CHAR(36) PRIMARY KEY,
  email VARCHAR(255) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  email_confirmed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS organizations (
  id CHAR(36) PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  logo_url TEXT NULL,
  platform_status VARCHAR(32) NOT NULL DEFAULT 'active',
  suspended_at DATETIME NULL,
  suspended_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_organizations_status (platform_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS churches (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  slug VARCHAR(255) NOT NULL UNIQUE,
  logo_url TEXT NULL,
  primary_color VARCHAR(16) NOT NULL DEFAULT '#d4af37',
  bg_color VARCHAR(16) NOT NULL DEFAULT '#0d1b2a',
  text_color VARCHAR(16) NOT NULL DEFAULT '#f5ead6',
  default_translation VARCHAR(64) NOT NULL DEFAULT 'kjv',
  anthropic_key TEXT NULL,
  apibible_key TEXT NULL,
  platform_status VARCHAR(32) NOT NULL DEFAULT 'active',
  suspended_at DATETIME NULL,
  suspended_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_church_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE CASCADE,
  INDEX idx_churches_org (org_id),
  INDEX idx_churches_status (platform_status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS profiles (
  id CHAR(36) PRIMARY KEY,
  org_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  role VARCHAR(64) NOT NULL DEFAULT 'operator',
  full_name VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_profile_user FOREIGN KEY (id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_profile_org FOREIGN KEY (org_id) REFERENCES organizations(id) ON DELETE SET NULL,
  CONSTRAINT fk_profile_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL,
  INDEX idx_profiles_org (org_id),
  INDEX idx_profiles_church (church_id),
  INDEX idx_profiles_role (role)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS live_sessions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  verse_text LONGTEXT NULL,
  verse_reference VARCHAR(255) NULL,
  translation_name VARCHAR(128) NULL,
  verses JSON NULL,
  is_cleared TINYINT(1) NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_live_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_live_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  UNIQUE KEY uq_live_session_scope (church_id, branch_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermons (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL DEFAULT 'Untitled Sermon',
  preacher VARCHAR(255) NULL,
  sermon_date DATE NOT NULL,
  notes LONGTEXT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  reviewed_by CHAR(36) NULL,
  reviewed_at DATETIME NULL,
  published_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_sermon_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_sermon_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_sermon_reviewer FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_sermons_church_date (church_id, sermon_date, created_at),
  INDEX idx_sermons_status (status, published_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS sermon_verses (
  id CHAR(36) PRIMARY KEY,
  sermon_id CHAR(36) NOT NULL,
  reference VARCHAR(255) NOT NULL,
  book VARCHAR(128) NULL,
  chapter INT NULL,
  verse_start INT NULL,
  verse_end INT NULL,
  verse_text LONGTEXT NULL,
  verses JSON NULL,
  translation_name VARCHAR(128) NULL,
  displayed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_verse_sermon FOREIGN KEY (sermon_id) REFERENCES sermons(id) ON DELETE CASCADE,
  INDEX idx_sermon_verses_sermon (sermon_id, displayed_at)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_branches (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  name VARCHAR(255) NOT NULL,
  code VARCHAR(64) NULL,
  address TEXT NULL,
  phone VARCHAR(64) NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_branch_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  INDEX idx_branches_church (church_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_memberships (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  user_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  membership_role VARCHAR(64) NOT NULL DEFAULT 'member',
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  joined_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_membership (church_id, user_id),
  CONSTRAINT fk_membership_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_membership_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_members (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  membership_number VARCHAR(64) NULL,
  first_name VARCHAR(128) NOT NULL,
  last_name VARCHAR(128) NOT NULL,
  other_names VARCHAR(255) NULL,
  gender VARCHAR(32) NULL,
  date_of_birth DATE NULL,
  phone VARCHAR(64) NULL,
  email VARCHAR(255) NULL,
  address TEXT NULL,
  household_name VARCHAR(255) NULL,
  emergency_contact_name VARCHAR(255) NULL,
  emergency_contact_phone VARCHAR(64) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  join_date DATE NULL,
  notes LONGTEXT NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_member_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_member_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_member_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_members_church_status (church_id, status),
  INDEX idx_members_branch_status (branch_id, status),
  INDEX idx_members_name (last_name, first_name),
  INDEX idx_members_email (email)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_events (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  description LONGTEXT NULL,
  event_type VARCHAR(64) NOT NULL DEFAULT 'service',
  starts_at DATETIME NOT NULL,
  ends_at DATETIME NULL,
  location VARCHAR(255) NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'scheduled',
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_event_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_event_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_event_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_events_church_start (church_id, starts_at),
  INDEX idx_events_branch_start (branch_id, starts_at),
  INDEX idx_events_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_announcements (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  branch_id CHAR(36) NULL,
  title VARCHAR(255) NOT NULL,
  body LONGTEXT NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'draft',
  publish_at DATETIME NULL,
  expires_at DATETIME NULL,
  created_by CHAR(36) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_announcement_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_announcement_branch FOREIGN KEY (branch_id) REFERENCES church_branches(id) ON DELETE SET NULL,
  CONSTRAINT fk_announcement_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_announcements_church_publish (church_id, publish_at),
  INDEX idx_announcements_branch_publish (branch_id, publish_at),
  INDEX idx_announcements_status (status)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS permissions (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(128) NOT NULL UNIQUE,
  description VARCHAR(255) NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS role_permissions (
  role_name VARCHAR(64) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  PRIMARY KEY (role_name, permission_id),
  CONSTRAINT fk_role_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS user_permissions (
  user_id CHAR(36) NOT NULL,
  permission_id CHAR(36) NOT NULL,
  effect VARCHAR(16) NOT NULL DEFAULT 'allow',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, permission_id),
  CONSTRAINT fk_user_permission_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_user_permission_permission FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_plans (
  id CHAR(36) PRIMARY KEY,
  code VARCHAR(64) NOT NULL UNIQUE,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  price_minor INT NOT NULL DEFAULT 0,
  currency CHAR(3) NOT NULL DEFAULT 'NGN',
  billing_interval VARCHAR(32) NOT NULL DEFAULT 'month',
  limits_json JSON NULL,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_subscriptions (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  plan_id CHAR(36) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'incomplete',
  provider VARCHAR(64) NULL,
  provider_customer_id VARCHAR(255) NULL,
  provider_subscription_id VARCHAR(255) NULL,
  current_period_start DATETIME NULL,
  current_period_end DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_church_subscription (church_id),
  CONSTRAINT fk_subscription_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_subscription_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS subscription_events (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NULL,
  provider VARCHAR(64) NOT NULL,
  event_type VARCHAR(128) NOT NULL,
  provider_event_id VARCHAR(255) NULL UNIQUE,
  payload_json JSON NULL,
  processed_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_subscription_event_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS church_usage_counters (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NOT NULL,
  metric_key VARCHAR(128) NOT NULL,
  period_start DATE NOT NULL,
  period_end DATE NOT NULL,
  used_value INT NOT NULL DEFAULT 0,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_usage_counter (church_id, metric_key, period_start),
  CONSTRAINT fk_usage_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS activity_logs (
  id CHAR(36) PRIMARY KEY,
  church_id CHAR(36) NULL,
  actor_id CHAR(36) NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(128) NULL,
  entity_id CHAR(36) NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_activity_church_created (church_id, created_at),
  CONSTRAINT fk_activity_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE SET NULL,
  CONSTRAINT fk_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS platform_settings (
  id INT PRIMARY KEY,
  subscription_enforcement_enabled TINYINT(1) NOT NULL DEFAULT 0,
  updated_by CHAR(36) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_platform_setting_user FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS platform_activity_logs (
  id CHAR(36) PRIMARY KEY,
  actor_id CHAR(36) NULL,
  action VARCHAR(128) NOT NULL,
  entity_type VARCHAR(128) NULL,
  entity_id CHAR(36) NULL,
  metadata_json JSON NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_platform_activity_created (created_at),
  CONSTRAINT fk_platform_activity_actor FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
) ENGINE=InnoDB;

INSERT IGNORE INTO platform_settings (id, subscription_enforcement_enabled) VALUES (1, 0);

INSERT IGNORE INTO permissions (id, code, description) VALUES
  (UUID(), 'platform.view', 'View the platform command centre'),
  (UUID(), 'platform.manage_users', 'Create users and manage user access'),
  (UUID(), 'platform.manage_roles', 'Assign roles and role permissions'),
  (UUID(), 'organizations.manage', 'Create and manage organizations'),
  (UUID(), 'churches.manage', 'Create and manage churches'),
  (UUID(), 'bible.operator', 'Operate live Bible and sermon display'),
  (UUID(), 'sermons.manage', 'Create and manage sermon sessions'),
  (UUID(), 'archive.view', 'View and export sermon archive'),
  (UUID(), 'sermons.review', 'Review and publish sermon records'),
  (UUID(), 'subscriptions.manage', 'View subscription plans and tenant billing'),
  (UUID(), 'platform.settings', 'Manage platform settings'),
  (UUID(), 'branches.manage', 'Manage assigned church branches'),
  (UUID(), 'branch.members.manage', 'Assign users within a branch'),
  (UUID(), 'members.view', 'View church member records'),
  (UUID(), 'members.manage', 'Create and manage church member records'),
  (UUID(), 'events.view', 'View church events'),
  (UUID(), 'events.manage', 'Create and manage church events'),
  (UUID(), 'announcements.view', 'View church announcements'),
  (UUID(), 'announcements.manage', 'Create and manage church announcements');

INSERT IGNORE INTO subscription_plans (id, code, name, description, price_minor, currency, billing_interval)
VALUES
  (UUID(), 'starter', 'Starter', 'For a single church team', 0, 'NGN', 'month'),
  (UUID(), 'growth', 'Growth', 'For growing church networks', 0, 'NGN', 'month'),
  (UUID(), 'enterprise', 'Enterprise', 'For multi-church organizations', 0, 'NGN', 'month');
