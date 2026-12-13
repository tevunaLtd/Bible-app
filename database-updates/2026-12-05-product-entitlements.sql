-- Shema Web: independent product access for Shema Voice and Shema Church Management.
-- Safe to run through phpMyAdmin. It does not remove or alter existing tenant data.

CREATE TABLE IF NOT EXISTS user_product_entitlements (
  id CHAR(36) PRIMARY KEY,
  user_id CHAR(36) NOT NULL,
  product_code VARCHAR(64) NOT NULL,
  status VARCHAR(32) NOT NULL DEFAULT 'active',
  source VARCHAR(64) NOT NULL DEFAULT 'registration',
  starts_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ends_at DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_product_entitlement_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  UNIQUE KEY uq_product_entitlement_user_product (user_id, product_code),
  INDEX idx_product_entitlement_user_status (user_id, status)
) ENGINE=InnoDB;

INSERT IGNORE INTO schema_migrations (version, description)
VALUES ('2026-12-05-product-entitlements', 'Add independent Voice and Church Management product entitlements');
