CREATE TABLE IF NOT EXISTS import_runs (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  source_filename VARCHAR(255) NOT NULL,
  source_sha256 CHAR(64) NOT NULL,
  mode VARCHAR(16) NOT NULL,
  total_rows INT UNSIGNED NOT NULL,
  inserted_rows INT UNSIGNED NOT NULL,
  updated_rows INT UNSIGNED NOT NULL,
  unchanged_rows INT UNSIGNED NOT NULL,
  skipped_rows INT UNSIGNED NOT NULL,
  failed_rows INT UNSIGNED NOT NULL,
  status VARCHAR(16) NOT NULL,
  report_json JSON NOT NULL,
  started_at TIMESTAMP NOT NULL,
  finished_at TIMESTAMP NULL,
  PRIMARY KEY (id),
  KEY idx_import_runs_started_at (started_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin;
