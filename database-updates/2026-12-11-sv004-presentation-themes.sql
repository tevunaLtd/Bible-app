-- SV-004: tenant-scoped presentation themes.
-- Additive and non-destructive. Existing services, media and presentation sessions are preserved.

CREATE TABLE IF NOT EXISTS voice_presentation_themes (
  id CHAR(36) PRIMARY KEY,
  personal_workspace_id CHAR(36) NULL,
  church_id CHAR(36) NULL,
  organisation_id CHAR(36) NULL,
  created_by CHAR(36) NULL,
  name VARCHAR(255) NOT NULL,
  description TEXT NULL,
  background_color VARCHAR(32) NOT NULL DEFAULT '#0D1B2A',
  text_color VARCHAR(32) NOT NULL DEFAULT '#F5EAD6',
  accent_color VARCHAR(32) NOT NULL DEFAULT '#83D3E7',
  font_family VARCHAR(128) NOT NULL DEFAULT 'system-ui',
  font_size VARCHAR(32) NOT NULL DEFAULT '3',
  text_alignment VARCHAR(16) NOT NULL DEFAULT 'center',
  reference_position VARCHAR(16) NOT NULL DEFAULT 'top',
  background_url TEXT NULL,
  overlay_color VARCHAR(32) NULL,
  safe_margin VARCHAR(32) NOT NULL DEFAULT '8vw',
  is_global TINYINT(1) NOT NULL DEFAULT 0,
  is_default TINYINT(1) NOT NULL DEFAULT 0,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_voice_theme_personal FOREIGN KEY (personal_workspace_id) REFERENCES personal_workspaces(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_church FOREIGN KEY (church_id) REFERENCES churches(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_organisation FOREIGN KEY (organisation_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fk_voice_theme_creator FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  INDEX idx_voice_themes_scope (organisation_id, personal_workspace_id, church_id, status, name),
  INDEX idx_voice_themes_global (is_global, status, name)
) ENGINE=InnoDB;

INSERT IGNORE INTO voice_presentation_themes
  (id, is_global, name, description, background_color, text_color, accent_color, font_family, font_size, text_alignment, reference_position, overlay_color, safe_margin)
VALUES
  ('00000000-0000-0000-0200-000000000001', 1, 'Classic Worship', 'Warm, traditional worship presentation.', '#0D1B2A', '#F5EAD6', '#D4AF37', 'Georgia, serif', '3', 'center', 'top', '#00000066', '8vw'),
  ('00000000-0000-0000-0200-000000000002', 1, 'Minimal Dark', 'Quiet, distraction-free dark presentation.', '#08131F', '#F3F5F8', '#83D3E7', 'system-ui', '3', 'center', 'top', '#00000000', '8vw'),
  ('00000000-0000-0000-0200-000000000003', 1, 'Elegant Scripture', 'Serif-led scripture and hymn display.', '#172A3B', '#FFF9EE', '#A9DFF0', 'Georgia, serif', '3', 'center', 'top', '#00000044', '9vw'),
  ('00000000-0000-0000-0200-000000000004', 1, 'Royal Worship', 'Deep blue with a gold worship accent.', '#101735', '#FFF7D6', '#D4AF37', 'Palatino Linotype, serif', '3', 'center', 'top', '#00000055', '8vw'),
  ('00000000-0000-0000-0200-000000000005', 1, 'Modern Church', 'Clean cyan modern ministry display.', '#0B202A', '#F2FCFF', '#83D3E7', 'system-ui', '3', 'center', 'top', '#00000033', '8vw'),
  ('00000000-0000-0000-0200-000000000006', 1, 'High Contrast', 'Maximum readability for bright rooms and long distance.', '#000000', '#FFFFFF', '#FFFFFF', 'Arial', '4', 'center', 'top', '#00000000', '7vw');

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-11-sv004-presentation-themes', 'SV-004 tenant-scoped presentation themes and built-in theme library');
