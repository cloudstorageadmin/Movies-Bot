-- ============================================================
-- Bluray Remux Movies Bot v2.0.0 - Cloudflare D1 Schema (SQLite)
-- Safe to run repeatedly on new databases.
-- Note: worker.js also runs auto-migration for missing tables/columns.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY,
  first_name TEXT,
  username TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  balance REAL NOT NULL DEFAULT 0,
  vip_plan TEXT,
  vip_expires INTEGER NOT NULL DEFAULT 0,
  movies_per_page INTEGER NOT NULL DEFAULT 15,
  default_quality TEXT NOT NULL DEFAULT 'all',
  audio_pref TEXT NOT NULL DEFAULT 'all',
  subtitle_pref TEXT NOT NULL DEFAULT 'english',
  delivery_mode TEXT NOT NULL DEFAULT 'all',
  catalog_view TEXT NOT NULL DEFAULT 'card',
  currency TEXT NOT NULL DEFAULT 'USD',
  alerts INTEGER NOT NULL DEFAULT 1,
  is_banned INTEGER NOT NULL DEFAULT 0,
  is_restricted INTEGER NOT NULL DEFAULT 0,
  admin_note TEXT NOT NULL DEFAULT '',
  referred_by INTEGER NOT NULL DEFAULT 0,
  ref_paid INTEGER NOT NULL DEFAULT 0,
  referral_count INTEGER NOT NULL DEFAULT 0,
  referral_earned REAL NOT NULL DEFAULT 0,
  total_downloads INTEGER NOT NULL DEFAULT 0,
  views_count INTEGER NOT NULL DEFAULT 0,
  search_history TEXT NOT NULL DEFAULT '[]',
  recently_viewed TEXT NOT NULL DEFAULT '[]',
  active_filters TEXT NOT NULL DEFAULT '{}',
  joined_at INTEGER NOT NULL DEFAULT 0,
  last_seen INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS user_states (
  user_id INTEGER PRIMARY KEY,
  state TEXT,
  temp_data TEXT NOT NULL DEFAULT '{}',
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS temp_parts (
  user_id INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  PRIMARY KEY (user_id, message_id)
);

CREATE TABLE IF NOT EXISTS movies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  original_title TEXT NOT NULL DEFAULT '',
  year INTEGER,
  release_date TEXT NOT NULL DEFAULT '',
  quality TEXT,
  quality_tags TEXT NOT NULL DEFAULT '',
  size_text TEXT,
  total_parts INTEGER NOT NULL DEFAULT 0,
  audio TEXT,
  language TEXT NOT NULL DEFAULT '',
  genres TEXT NOT NULL DEFAULT '',
  industry TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '',
  subtitles TEXT,
  codec TEXT,
  runtime TEXT NOT NULL DEFAULT '',
  director TEXT NOT NULL DEFAULT '',
  cast_crew TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  imdb_id TEXT NOT NULL DEFAULT '',
  imdb_rating REAL NOT NULL DEFAULT 0,
  tmdb_id TEXT NOT NULL DEFAULT '',
  overview TEXT NOT NULL DEFAULT '',
  trailer_url TEXT NOT NULL DEFAULT '',
  poster TEXT,
  backdrop TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL DEFAULT 0,
  franchise TEXT,
  is_vip_free INTEGER NOT NULL DEFAULT 1,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_pinned INTEGER NOT NULL DEFAULT 0,
  availability TEXT NOT NULL DEFAULT 'available',
  status TEXT NOT NULL DEFAULT 'published',
  downloads INTEGER NOT NULL DEFAULT 0,
  views INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  deleted_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

-- Supports multiple qualities per movie (removed old UNIQUE (movie_id, part_no))
CREATE TABLE IF NOT EXISTS movie_parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movie_id INTEGER NOT NULL,
  quality_label TEXT NOT NULL DEFAULT 'default',
  part_no INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  file_size TEXT NOT NULL DEFAULT '',
  file_format TEXT NOT NULL DEFAULT 'zip',
  audio_lang TEXT NOT NULL DEFAULT '',
  subtitles TEXT NOT NULL DEFAULT '',
  link_url TEXT NOT NULL DEFAULT '',
  is_available INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  movie_id INTEGER NOT NULL,
  price REAL NOT NULL DEFAULT 0,
  method TEXT,
  created_at INTEGER NOT NULL DEFAULT 0,
  UNIQUE (user_id, movie_id)
);

CREATE TABLE IF NOT EXISTS deposits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  method TEXT NOT NULL,
  amount REAL NOT NULL DEFAULT 0,
  amount_usd REAL NOT NULL DEFAULT 0,
  currency TEXT,
  txid TEXT,
  purpose TEXT NOT NULL DEFAULT 'wallet',
  plan_code TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL DEFAULT 0,
  resolved_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vip_plans (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  days INTEGER NOT NULL DEFAULT 30,
  price REAL NOT NULL DEFAULT 0,
  benefits TEXT NOT NULL DEFAULT '',
  member_limit INTEGER NOT NULL DEFAULT 0,
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS vip_purchases (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  plan_code TEXT,
  plan_name TEXT,
  price REAL NOT NULL DEFAULT 0,
  method TEXT,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS coupons (
  code TEXT PRIMARY KEY,
  type TEXT NOT NULL DEFAULT 'balance',
  value REAL NOT NULL DEFAULT 0,
  vip_days INTEGER NOT NULL DEFAULT 0,
  max_uses INTEGER NOT NULL DEFAULT 1,
  used_count INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS coupon_uses (
  code TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  used_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (code, user_id)
);

CREATE TABLE IF NOT EXISTS wishlist (
  user_id INTEGER NOT NULL,
  movie_id INTEGER NOT NULL,
  added_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, movie_id)
);

CREATE TABLE IF NOT EXISTS movie_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  request_text TEXT NOT NULL,
  year INTEGER,
  poster TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  priority TEXT NOT NULL DEFAULT 'normal',
  assigned_admin_id INTEGER NOT NULL DEFAULT 0,
  admin_reply TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS admins (
  user_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'support_staff',
  permissions TEXT NOT NULL DEFAULT '{}',
  is_active INTEGER NOT NULL DEFAULT 1,
  added_by INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0,
  last_login INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL,
  admin_role TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL,
  target_type TEXT NOT NULL DEFAULT '',
  target_id TEXT NOT NULL DEFAULT '',
  details TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS backups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  type TEXT NOT NULL DEFAULT 'manual',
  summary TEXT NOT NULL DEFAULT '',
  payload TEXT NOT NULL DEFAULT '{}',
  created_by INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_movies_active ON movies (active, id);
CREATE INDEX IF NOT EXISTS idx_movies_franchise ON movies (franchise);
CREATE INDEX IF NOT EXISTS idx_movies_year ON movies (year);
CREATE INDEX IF NOT EXISTS idx_movie_parts_movie ON movie_parts (movie_id, part_no);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, id);
CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits (user_id, id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_txid ON deposits (method, txid) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id);
CREATE INDEX IF NOT EXISTS idx_requests_status ON movie_requests (status);
CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at);
CREATE INDEX IF NOT EXISTS idx_audit_admin ON audit_logs (admin_id);

-- Default VIP Plans
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1m', '1 Month VIP Pass', 30, 4.99, 1);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('3m', '3 Months VIP Pass', 90, 12.99, 2);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('6m', '6 Months VIP Pass', 180, 22.99, 3);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1y', '1 Year VIP Pass', 365, 39.99, 4);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('life', 'Lifetime VIP Pass', 0, 79.99, 5);

-- Default Settings
INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_bdt', '120');
INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_inr', '84');
INSERT OR IGNORE INTO settings (key, value) VALUES ('min_deposit', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_enabled', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_bonus', '0.25');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_min_invites', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bundle_discount', '10');
INSERT OR IGNORE INTO settings (key, value) VALUES ('protect_content', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('maintenance_mode', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('maintenance_msg', '🛠️ The bot is currently under scheduled maintenance. Please check back shortly.');
INSERT OR IGNORE INTO settings (key, value) VALUES ('registration_open', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_downloads', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_requests', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_payments', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('force_join_channel', '');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_name', 'BluRay Remux Movies');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_desc', 'High-bitrate 4K UHD & 1080p Blu-ray Remux movies. Lossless audio, HDR & Dolby Vision.');
INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup', '0');
INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_new_movie', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_request_status', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_payment', '1');