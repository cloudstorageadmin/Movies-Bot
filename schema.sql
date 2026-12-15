-- ============================================================
-- Bluray Remux Movies Bot - Cloudflare D1 schema (SQLite)
-- Safe to run repeatedly. worker.js also runs this automatically.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  user_id INTEGER PRIMARY KEY,
  first_name TEXT,
  username TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  balance REAL NOT NULL DEFAULT 0,
  vip_plan TEXT,
  vip_expires INTEGER NOT NULL DEFAULT 0,
  movies_per_page INTEGER NOT NULL DEFAULT 10,
  default_quality TEXT NOT NULL DEFAULT 'all',
  audio_pref TEXT NOT NULL DEFAULT 'all',
  subtitle_pref TEXT NOT NULL DEFAULT 'english',
  delivery_mode TEXT NOT NULL DEFAULT 'all',
  catalog_view TEXT NOT NULL DEFAULT 'card',
  currency TEXT NOT NULL DEFAULT 'USD',
  alerts INTEGER NOT NULL DEFAULT 1,
  referred_by INTEGER NOT NULL DEFAULT 0,
  ref_paid INTEGER NOT NULL DEFAULT 0,
  referral_count INTEGER NOT NULL DEFAULT 0,
  referral_earned REAL NOT NULL DEFAULT 0,
  total_downloads INTEGER NOT NULL DEFAULT 0,
  search_history TEXT NOT NULL DEFAULT '[]',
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
  year INTEGER,
  quality TEXT,
  size_text TEXT,
  total_parts INTEGER NOT NULL DEFAULT 0,
  audio TEXT,
  subtitles TEXT,
  codec TEXT,
  poster TEXT,
  price REAL NOT NULL DEFAULT 0,
  franchise TEXT,
  is_vip_free INTEGER NOT NULL DEFAULT 1,
  downloads INTEGER NOT NULL DEFAULT 0,
  rating REAL NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS movie_parts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  movie_id INTEGER NOT NULL,
  part_no INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  UNIQUE (movie_id, part_no)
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
  status TEXT NOT NULL DEFAULT 'pending',
  created_at INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_movies_active ON movies (active, id);
CREATE INDEX IF NOT EXISTS idx_movies_franchise ON movies (franchise);
CREATE INDEX IF NOT EXISTS idx_movie_parts_movie ON movie_parts (movie_id, part_no);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, id);
CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits (user_id, id);
CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits (status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_txid ON deposits (method, txid) WHERE status IN ('pending', 'approved');
CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id);
CREATE INDEX IF NOT EXISTS idx_requests_status ON movie_requests (status);

INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1m', '1 Month VIP Pass', 30, 4.99, 1);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('3m', '3 Months VIP Pass', 90, 12.99, 2);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('6m', '6 Months VIP Pass', 180, 22.99, 3);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1y', '1 Year VIP Pass', 365, 39.99, 4);
INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('life', 'Lifetime VIP Pass', 0, 79.99, 5);

INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_bdt', '120');
INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_inr', '84');
INSERT OR IGNORE INTO settings (key, value) VALUES ('min_deposit', '1');
INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_bonus', '0.25');
INSERT OR IGNORE INTO settings (key, value) VALUES ('bundle_discount', '10');
INSERT OR IGNORE INTO settings (key, value) VALUES ('protect_content', '0');
