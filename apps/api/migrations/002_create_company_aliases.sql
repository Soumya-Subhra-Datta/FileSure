CREATE TABLE IF NOT EXISTS company_aliases (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  company_id BIGINT UNSIGNED NOT NULL,
  alias_name VARCHAR(255) NOT NULL,
  alias_normalized VARCHAR(255) NOT NULL,
  alias_canonical VARCHAR(255) NOT NULL,
  alias_type VARCHAR(32) NOT NULL DEFAULT 'previous_name',
  source_row_number INT UNSIGNED NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_company_alias (company_id, alias_type, alias_normalized),
  KEY idx_aliases_normalized (alias_normalized),
  KEY idx_aliases_canonical (alias_canonical),
  CONSTRAINT fk_company_aliases_company FOREIGN KEY (company_id) REFERENCES companies (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
