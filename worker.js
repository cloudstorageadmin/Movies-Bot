/* ==========================================================================
   BLURAY REMUX MOVIES — Telegram Store Bot
   Cloudflare Workers (ES Module) + D1 + TMDB API
   Bot: @BluRayRemuxMoviesBot   Support: @Maruf_Support
   Secrets: BOT_TOKEN, ADMIN_ID, CHANNEL_ID, WEBHOOK_SECRET, TMDB_API_KEY
   Binding: DB (D1)
   ========================================================================== */

const BOT_USERNAME = 'BluRayRemuxMoviesBot';
const SUPPORT_USERNAME = 'Maruf_Support';
const BOT_VERSION = '2.1.0';
const DEFAULT_SECRET = 'BlurayRemuxMoviesKey24X7';
const WORKER_STARTED_AT = Math.floor(Date.now() / 1000);
const TMDB_BASE = 'https://api.themoviedb.org/3';
const TMDB_IMG = 'https://image.tmdb.org/t/p/w500';

/* ---------- Database Schema & Safe Auto-Migration ---------- */
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users ( user_id INTEGER PRIMARY KEY, first_name TEXT, username TEXT, language TEXT NOT NULL DEFAULT 'en', balance REAL NOT NULL DEFAULT 0, vip_plan TEXT, vip_expires INTEGER NOT NULL DEFAULT 0, movies_per_page INTEGER NOT NULL DEFAULT 15, default_quality TEXT NOT NULL DEFAULT 'all', audio_pref TEXT NOT NULL DEFAULT 'all', subtitle_pref TEXT NOT NULL DEFAULT 'english', delivery_mode TEXT NOT NULL DEFAULT 'all', catalog_view TEXT NOT NULL DEFAULT 'card', currency TEXT NOT NULL DEFAULT 'USD', alerts INTEGER NOT NULL DEFAULT 1, is_banned INTEGER NOT NULL DEFAULT 0, is_restricted INTEGER NOT NULL DEFAULT 0, admin_note TEXT NOT NULL DEFAULT '', referred_by INTEGER NOT NULL DEFAULT 0, ref_paid INTEGER NOT NULL DEFAULT 0, referral_count INTEGER NOT NULL DEFAULT 0, referral_earned REAL NOT NULL DEFAULT 0, total_downloads INTEGER NOT NULL DEFAULT 0, views_count INTEGER NOT NULL DEFAULT 0, search_history TEXT NOT NULL DEFAULT '[]', recently_viewed TEXT NOT NULL DEFAULT '[]', active_filters TEXT NOT NULL DEFAULT '{}', joined_at INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS user_states ( user_id INTEGER PRIMARY KEY, state TEXT, temp_data TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS temp_parts ( user_id INTEGER NOT NULL, message_id INTEGER NOT NULL, PRIMARY KEY (user_id, message_id) )",
  "CREATE TABLE IF NOT EXISTS movies ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, original_title TEXT NOT NULL DEFAULT '', year INTEGER, release_date TEXT NOT NULL DEFAULT '', quality TEXT, quality_tags TEXT NOT NULL DEFAULT '', size_text TEXT, total_parts INTEGER NOT NULL DEFAULT 0, audio TEXT, language TEXT NOT NULL DEFAULT '', genres TEXT NOT NULL DEFAULT '', industry TEXT NOT NULL DEFAULT '', tags TEXT NOT NULL DEFAULT '', subtitles TEXT, codec TEXT, runtime TEXT NOT NULL DEFAULT '', director TEXT NOT NULL DEFAULT '', cast_crew TEXT NOT NULL DEFAULT '', country TEXT NOT NULL DEFAULT '', imdb_id TEXT NOT NULL DEFAULT '', imdb_rating REAL NOT NULL DEFAULT 0, tmdb_id TEXT NOT NULL DEFAULT '', overview TEXT NOT NULL DEFAULT '', trailer_url TEXT NOT NULL DEFAULT '', poster TEXT, backdrop TEXT NOT NULL DEFAULT '', price REAL NOT NULL DEFAULT 0, franchise TEXT, is_vip_free INTEGER NOT NULL DEFAULT 1, is_featured INTEGER NOT NULL DEFAULT 0, is_pinned INTEGER NOT NULL DEFAULT 0, availability TEXT NOT NULL DEFAULT 'available', status TEXT NOT NULL DEFAULT 'published', downloads INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, rating REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, deleted_at INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS movie_parts ( id INTEGER PRIMARY KEY AUTOINCREMENT, movie_id INTEGER NOT NULL, quality_label TEXT NOT NULL DEFAULT 'default', part_no INTEGER NOT NULL, message_id INTEGER NOT NULL, file_size TEXT NOT NULL DEFAULT '', file_format TEXT NOT NULL DEFAULT 'zip', audio_lang TEXT NOT NULL DEFAULT '', subtitles TEXT NOT NULL DEFAULT '', link_url TEXT NOT NULL DEFAULT '', is_available INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS orders ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, movie_id INTEGER NOT NULL, price REAL NOT NULL DEFAULT 0, method TEXT, created_at INTEGER NOT NULL DEFAULT 0, UNIQUE (user_id, movie_id) )",
  "CREATE TABLE IF NOT EXISTS deposits ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, method TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, amount_usd REAL NOT NULL DEFAULT 0, currency TEXT, txid TEXT, purpose TEXT NOT NULL DEFAULT 'wallet', plan_code TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL DEFAULT 0, resolved_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS vip_plans ( code TEXT PRIMARY KEY, name TEXT NOT NULL, days INTEGER NOT NULL DEFAULT 30, price REAL NOT NULL DEFAULT 0, benefits TEXT NOT NULL DEFAULT '', member_limit INTEGER NOT NULL DEFAULT 0, is_active INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS vip_purchases ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plan_code TEXT, plan_name TEXT, price REAL NOT NULL DEFAULT 0, method TEXT, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS coupons ( code TEXT PRIMARY KEY, type TEXT NOT NULL DEFAULT 'balance', value REAL NOT NULL DEFAULT 0, vip_days INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 1, used_count INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS coupon_uses ( code TEXT NOT NULL, user_id INTEGER NOT NULL, used_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (code, user_id) )",
  "CREATE TABLE IF NOT EXISTS wishlist ( user_id INTEGER NOT NULL, movie_id INTEGER NOT NULL, added_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, movie_id) )",
  "CREATE TABLE IF NOT EXISTS movie_requests ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, request_text TEXT NOT NULL, year INTEGER, poster TEXT, status TEXT NOT NULL DEFAULT 'pending', priority TEXT NOT NULL DEFAULT 'normal', assigned_admin_id INTEGER NOT NULL DEFAULT 0, admin_reply TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS admins ( user_id INTEGER PRIMARY KEY, name TEXT NOT NULL DEFAULT '', role TEXT NOT NULL DEFAULT 'support_staff', permissions TEXT NOT NULL DEFAULT '{}', is_active INTEGER NOT NULL DEFAULT 1, added_by INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0, last_login INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS audit_logs ( id INTEGER PRIMARY KEY AUTOINCREMENT, admin_id INTEGER NOT NULL, admin_role TEXT NOT NULL DEFAULT '', action TEXT NOT NULL, target_type TEXT NOT NULL DEFAULT '', target_id TEXT NOT NULL DEFAULT '', details TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS backups ( id INTEGER PRIMARY KEY AUTOINCREMENT, type TEXT NOT NULL DEFAULT 'manual', summary TEXT NOT NULL DEFAULT '', payload TEXT NOT NULL DEFAULT '{}', created_by INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT )",
  "CREATE INDEX IF NOT EXISTS idx_movies_active ON movies (active, id)",
  "CREATE INDEX IF NOT EXISTS idx_movies_franchise ON movies (franchise)",
  "CREATE INDEX IF NOT EXISTS idx_movies_year ON movies (year)",
  "CREATE INDEX IF NOT EXISTS idx_movie_parts_movie ON movie_parts (movie_id, part_no)",
  "CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, id)",
  "CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits (user_id, id)",
  "CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits (status)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_txid ON deposits (method, txid) WHERE status IN ('pending', 'approved')",
  "CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id)",
  "CREATE INDEX IF NOT EXISTS idx_requests_status ON movie_requests (status)",
  "CREATE INDEX IF NOT EXISTS idx_audit_created ON audit_logs (created_at)",
  "CREATE INDEX IF NOT EXISTS idx_audit_admin ON audit_logs (admin_id)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1m', '1 Month VIP Pass', 30, 4.99, 1)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('3m', '3 Months VIP Pass', 90, 12.99, 2)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('6m', '6 Months VIP Pass', 180, 22.99, 3)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1y', '1 Year VIP Pass', 365, 39.99, 4)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('life', 'Lifetime VIP Pass', 0, 79.99, 5)",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_bdt', '120')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_inr', '84')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('min_deposit', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_enabled', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_bonus', '0.25')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_min_invites', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('bundle_discount', '10')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('protect_content', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('maintenance_mode', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('maintenance_msg', '🛠️ The bot is currently under scheduled maintenance. Please check back shortly.')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('registration_open', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_downloads', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_requests', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('stop_payments', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('force_join_channel', '')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_name', 'BluRay Remux Movies')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('bot_desc', 'High-bitrate 4K UHD & 1080p Blu-ray Remux movies. Lossless audio, HDR & Dolby Vision.')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('auto_backup', '0')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_new_movie', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_request_status', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('notify_payment', '1')"
];

/* Columns added incrementally to support live migration without data loss */
const EXTRA_COLUMNS = [
  ['users', 'is_banned', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'is_restricted', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'admin_note', "TEXT NOT NULL DEFAULT ''"],
  ['users', 'views_count', 'INTEGER NOT NULL DEFAULT 0'],
  ['users', 'recently_viewed', "TEXT NOT NULL DEFAULT '[]'"],
  ['users', 'active_filters', "TEXT NOT NULL DEFAULT '{}'"],
  ['movies', 'original_title', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'release_date', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'quality_tags', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'language', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'genres', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'industry', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'tags', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'runtime', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'director', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'cast_crew', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'country', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'imdb_id', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'imdb_rating', 'REAL NOT NULL DEFAULT 0'],
  ['movies', 'tmdb_id', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'overview', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'trailer_url', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'backdrop', "TEXT NOT NULL DEFAULT ''"],
  ['movies', 'is_featured', 'INTEGER NOT NULL DEFAULT 0'],
  ['movies', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0'],
  ['movies', 'availability', "TEXT NOT NULL DEFAULT 'available'"],
  ['movies', 'status', "TEXT NOT NULL DEFAULT 'published'"],
  ['movies', 'views', 'INTEGER NOT NULL DEFAULT 0'],
  ['movies', 'deleted_at', 'INTEGER NOT NULL DEFAULT 0'],
  ['movies', 'updated_at', 'INTEGER NOT NULL DEFAULT 0'],
  ['movie_parts', 'quality_label', "TEXT NOT NULL DEFAULT 'default'"],
  ['movie_parts', 'file_size', "TEXT NOT NULL DEFAULT ''"],
  ['movie_parts', 'file_format', "TEXT NOT NULL DEFAULT 'zip'"],
  ['movie_parts', 'audio_lang', "TEXT NOT NULL DEFAULT ''"],
  ['movie_parts', 'subtitles', "TEXT NOT NULL DEFAULT ''"],
  ['movie_parts', 'link_url', "TEXT NOT NULL DEFAULT ''"],
  ['movie_parts', 'is_available', 'INTEGER NOT NULL DEFAULT 1'],
  ['movie_parts', 'created_at', 'INTEGER NOT NULL DEFAULT 0'],
  ['vip_plans', 'benefits', "TEXT NOT NULL DEFAULT ''"],
  ['vip_plans', 'member_limit', 'INTEGER NOT NULL DEFAULT 0'],
  ['vip_plans', 'is_active', 'INTEGER NOT NULL DEFAULT 1'],
  ['movie_requests', 'year', 'INTEGER'],
  ['movie_requests', 'poster', 'TEXT'],
  ['movie_requests', 'priority', "TEXT NOT NULL DEFAULT 'normal'"],
  ['movie_requests', 'assigned_admin_id', 'INTEGER NOT NULL DEFAULT 0'],
  ['movie_requests', 'admin_reply', "TEXT NOT NULL DEFAULT ''"],
  ['movie_requests', 'updated_at', 'INTEGER NOT NULL DEFAULT 0'],
];

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  const cache = {};
  for (const [tbl, col, def] of EXTRA_COLUMNS) {
    if (!cache[tbl]) {
      const info = await env.DB.prepare(`PRAGMA table_info(${tbl})`).all();
      cache[tbl] = new Set((info.results || []).map((r) => r.name));
    }
    if (!cache[tbl].has(col)) {
      await env.DB.prepare(`ALTER TABLE ${tbl} ADD COLUMN ${col} ${def}`).run();
      cache[tbl].add(col);
    }
  }
  schemaReady = true;
}

/* ---------- Generic Helpers ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const fmtDate = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : '—');
const fmtDateTime = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ') : '—');
const usd = (v) => '$' + num(v).toFixed(2);
const b = (text, data) => ({ text, callback_data: data });
const ub = (text, url) => ({ text, url });
const HOME_ROW = [b('🏠 Home', 'home')];
const BACK_HOME_ROW = [b('🏠 Back to Home', 'home')];
const SET_HOME_ROW = [b('🔙 Settings', 'setm'), b('🏠 Home', 'home')];

function parseJson(s, fallback) {
  try { const v = JSON.parse(s || ''); return v == null ? fallback : v; } catch (e) { return fallback; }
}
function splitCsv(s) { return String(s || '').split(',').map((x) => x.trim()).filter(Boolean); }
function toggleInList(list, val) {
  const s = new Set(list || []);
  if (s.has(val)) s.delete(val); else s.add(val);
  return Array.from(s);
}
function pager(base, page, pages) {
  if (typeof base === "number" && typeof pages === "string") { const tmp = pages; pages = page; page = base; base = tmp; }
  const row = [];
  if (page > 1) row.push(b('« Prev', `${base}:${page - 1}`));
  row.push(b(`${page} / ${pages}`, 'noop'));
  if (page < pages) row.push(b('Next »', `${base}:${page + 1}`));
  return row;
}
function fmtUptime(sec) {
  if (sec == null) sec = Math.max(0, now() - WORKER_STARTED_AT);
  const d = Math.floor(sec / 86400);
  const h = Math.floor((sec % 86400) / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return (d ? `${d}d ` : '') + (h ? `${h}h ` : '') + `${m}m`;
}

/* ---------- TMDB API Auto-Fetch Helpers ---------- */
function inferIndustry(countries = [], lang = '') {
  const names = (countries || []).map((c) => c.iso_3166_1 || c.name || '').join(',').toUpperCase();
  const l = (lang || '').toLowerCase();
  if (l === 'bn' || names.includes('BD')) return 'Bangladeshi Cinema';
  if (l === 'hi' || names.includes('IN')) return 'Bollywood';
  if (['ta', 'te', 'ml', 'kn'].includes(l)) return 'South Indian';
  if (l === 'ko' || names.includes('KR')) return 'Korean Cinema';
  if (l === 'ja' || names.includes('JP')) return 'Japanese Cinema';
  if (l === 'zh' || names.includes('CN') || names.includes('HK')) return 'Chinese Cinema';
  if (names.includes('US') || names.includes('GB') || l === 'en') return 'Hollywood';
  return (countries && countries[0] && countries[0].name) || 'International Cinema';
}

async function fetchTMDBMovie(env, query, year = null) {
  const apiKey = env.TMDB_API_KEY;
  if (!apiKey || !query) return null;
  try {
    let searchUrl = `${TMDB_BASE}/search/movie?api_key=${encodeURIComponent(apiKey)}&query=${encodeURIComponent(query)}&language=en-US`;
    if (year) searchUrl += `&year=${encodeURIComponent(year)}`;
    const sRes = await fetch(searchUrl);
    if (!sRes.ok) return null;
    const sData = await sRes.json();
    if (!sData.results || !sData.results.length) return null;
    const movieId = sData.results[0].id;
    const dRes = await fetch(`${TMDB_BASE}/movie/${movieId}?api_key=${encodeURIComponent(apiKey)}&language=en-US&append_to_response=credits`);
    if (!dRes.ok) return sData.results[0];
    return await dRes.json();
  } catch (e) {
    console.log('TMDB_FETCH_ERR', String(e));
    return null;
  }
}

/* ---------- Taxonomy Constants ---------- */
const GENRES = [
  'Action', 'Adventure', 'Animation',
  'Comedy', 'Crime', 'Documentary',
  'Drama', 'Family', 'Fantasy',
  'History', 'Horror', 'Music',
  'Mystery', 'Romance', 'Sci-Fi',
  'Thriller', 'War', 'Western',
];
const INDUSTRIES = [
  'Hollywood', 'Bollywood', 'South Indian',
  'Tollywood', 'Kollywood', 'Mollywood',
  'Sandalwood', 'Korean Cinema', 'Japanese Cinema',
  'Chinese Cinema', 'Bangladeshi Cinema', 'International Cinema',
  'Others Cinema',
];
const AUDIO_LANGUAGES = [
  'English', 'Hindi', 'Bengali',
  'Tamil', 'Telugu', 'Malayalam',
  'Kannada', 'Korean', 'Japanese',
  'Chinese', 'Spanish', 'French',
  'German', 'Arabic', 'Russian',
];
const QUALITIES = [
  '4K BluRay', '4K Remux', '4K WEB-DL', '4K 60FPS',
  '1080p BluRay', '1080p Remux', '1080p WEB-DL', '1080p 60FPS',
  '720p BluRay', '720p WEB-DL', '480p', 'HDR / Dolby Vision',
];
const MOVIE_TAGS = [
  ['imdb_top', '⭐ IMDb Top'],
  ['award_winner', '🏆 Award Winner'],
];
const MIN_YEAR = 1915;

/* ---------- Payment Methods ---------- */
const PAY_METHODS = [
  { code: 'binance', id: 'binance', key: 'pay_binance', label: 'Binance Pay', cur: 'USDT', kind: 'crypto', field: 'Binance Pay UID', idl: 'Binance Pay Order ID / Transaction ID' },
  { code: 'bybit', id: 'bybit', key: 'pay_bybit', label: 'Bybit Pay', cur: 'USDT', kind: 'crypto', field: 'Bybit Pay UID', idl: 'Bybit Pay Order ID / Transaction ID' },
  { code: 'usdt_bep20', id: 'usdt_bep20', key: 'pay_usdt_bep20', label: 'USDT (BEP20)', cur: 'USDT', kind: 'crypto', net: 'BEP20 (BNB Smart Chain)', field: 'USDT BEP20 address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_polygon', id: 'usdt_polygon', key: 'pay_usdt_polygon', label: 'USDT (Polygon)', cur: 'USDT', kind: 'crypto', net: 'Polygon', field: 'USDT Polygon address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_arbitrum', id: 'usdt_arbitrum', key: 'pay_usdt_arbitrum', label: 'USDT (Arbitrum)', cur: 'USDT', kind: 'crypto', net: 'Arbitrum One', field: 'USDT Arbitrum address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_optimism', id: 'usdt_optimism', key: 'pay_usdt_optimism', label: 'USDT (Optimism)', cur: 'USDT', kind: 'crypto', net: 'Optimism', field: 'USDT Optimism address', idl: 'Transaction Hash (TxID)' },
  { code: 'btc', id: 'btc', key: 'pay_btc', label: 'Bitcoin (BTC)', cur: 'BTC', kind: 'crypto', net: 'Bitcoin', field: 'Bitcoin address', idl: 'Transaction Hash (TxID)' },
  { code: 'bkash', id: 'bkash', key: 'pay_bkash', label: 'bKash', cur: 'BDT', kind: 'fiat', rateKey: 'rate_bdt', sym: '৳', field: 'bKash number', idl: 'bKash TrxID' },
  { code: 'nagad', id: 'nagad', key: 'pay_nagad', label: 'Nagad', cur: 'BDT', kind: 'fiat', rateKey: 'rate_bdt', sym: '৳', field: 'Nagad number', idl: 'Nagad TrxID' },
  { code: 'upi', id: 'upi', key: 'pay_upi', label: 'UPI', cur: 'INR', kind: 'fiat', rateKey: 'rate_inr', sym: '₹', field: 'UPI ID', idl: 'UPI Transaction / UTR Number' },
  { code: 'gpay', id: 'gpay', key: 'pay_gpay', label: 'Google Pay', cur: 'INR', kind: 'fiat', rateKey: 'rate_inr', sym: '₹', field: 'Google Pay number / UPI ID', idl: 'Google Pay Transaction ID' },
];
const payMethod = (code) => PAY_METHODS.find((m) => m.code === code || m.id === code);
const DELIVERY_LABEL = { all: 'All Parts at Once', part: 'Part-by-Part Interactive' };
const SUB_LABEL = { english: 'English', multi: 'Multi' };

/* ---------- UI Languages ---------- */
const LANGS = [
  ['en', 'English'], ['bn', 'বাংলা'], ['hi', 'हिन्दी'], ['ar', 'العربية'], ['es', 'Español'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'], ['ru', 'Русский'], ['tr', 'Türkçe'],
  ['id', 'Indonesia'], ['ur', 'اردو'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'],
  ['it', 'Italiano'], ['th', 'ไทย'], ['vi', 'Tiếng Việt'], ['fa', 'فارسی'], ['ne', 'नेपाली'],
];
const langName = (code) => (LANGS.find((l) => l[0] === code) || LANGS[0])[1];

const T = {
  dep_ok: {
    en: '✅ Deposit approved — funds added to your wallet.',
    bn: '✅ ডিপোজিট অনুমোদিত — আপনার ওয়ালেটে টাকা যোগ হয়েছে।',
    hi: '✅ डिपॉज़िट स्वीकृत — आपके वॉलेट में राशि जुड़ गई।',
    ar: '✅ تمت الموافقة على الإيداع — تمت إضافة الرصيد إلى محفظتك.',
    es: '✅ Depósito aprobado — fondos añadidos a tu billetera.',
    fr: '✅ Dépôt approuvé — fonds ajoutés à votre portefeuille.',
    de: '✅ Einzahlung genehmigt — Guthaben wurde deinem Wallet gutgeschrieben.',
    pt: '✅ Depósito aprovado — fundos adicionados à sua carteira.',
    ru: '✅ Пополнение одобрено — средства зачислены в кошелёк.',
    tr: '✅ Para yatırma onaylandı — bakiye cüzdanınıza eklendi.',
    id: '✅ Deposit disetujui — saldo ditambahkan ke dompet Anda.',
    ur: '✅ ڈپازٹ منظور — رقم آپ کے والیٹ میں شامل کر دی گئی۔',
    zh: '✅ 充值已批准 — 款项已添加到您的钱包。',
    ja: '✅ 入金が承認されました — ウォレットに反映されました。',
    ko: '✅ 입금이 승인되었습니다 — 지갑에 충전되었습니다.',
    it: '✅ Deposito approvato — fondi aggiunti al tuo portafoglio.',
    th: '✅ อนุมัติการฝากแล้ว — เพิ่มเงินในกระเป๋าของคุณแล้ว',
    vi: '✅ Đã duyệt nạp tiền — số dư đã được cộng vào ví.',
    fa: '✅ واریز تأیید شد — مبلغ به کیف پول شما اضافه شد.',
    ne: '✅ डिपोजिट स्वीकृत — रकम वालेटमा थपियो।',
  },
};
const trLang = (lang, key) => (T[key] && (T[key][lang] || T[key].en)) || '';

/* ---------- RBAC: Roles & Permission Matrix ---------- */
const ADMIN_ROLES = ['super_admin', 'admin', 'movie_manager', 'moderator', 'finance_manager', 'support_staff'];
const ROLE_LABELS = {
  super_admin: 'Super Admin',
  admin: 'Admin',
  movie_manager: 'Movie Manager',
  moderator: 'Moderator',
  finance_manager: 'Finance Manager',
  support_staff: 'Support Staff',
};
const ROLE_PERMS = {
  super_admin: ['*'],
  admin: ['dashboard', 'movies', 'files', 'users', 'membership', 'payments', 'requests', 'referrals', 'broadcast', 'config', 'analytics', 'logs', 'info', 'security_view'],
  movie_manager: ['dashboard', 'movies', 'files', 'info'],
  moderator: ['dashboard', 'users', 'requests', 'info'],
  finance_manager: ['dashboard', 'payments', 'membership', 'referrals', 'analytics', 'info'],
  support_staff: ['dashboard', 'users_view', 'requests', 'info'],
};

function can(c, perm) {
  if (!c.adminRole) return false;
  if (c.adminRole === 'super_admin') return true;
  const list = ROLE_PERMS[c.adminRole] || [];
  if (list.includes('*') || list.includes(perm)) return true;
  if (perm === 'users_view' && list.includes('users')) return true;
  const custom = parseJson(c.adminPerms, {});
  return !!custom[perm];
}

/* ---------- Telegram API Helpers ---------- */
async function tg(env, method, body) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body || {}),
    });
    const j = await res.json();
    if (!j.ok) console.log('TG_ERROR', method, JSON.stringify(j));
    return j;
  } catch (e) {
    console.log('TG_EXCEPTION', method, String(e));
    return { ok: false, description: String(e) };
  }
}
const mk = (kb) => (kb && kb.length ? { inline_keyboard: kb } : undefined);

function sendTo(env, chat, text, kb, extra) {
  return tg(env, 'sendMessage', Object.assign({
    chat_id: chat, text: cut(text, 4000), parse_mode: 'HTML',
    disable_web_page_preview: true, reply_markup: mk(kb),
  }, extra || {}));
}
async function sendPhotoTo(env, chat, photo, caption, kb) {
  const r = await tg(env, 'sendPhoto', {
    chat_id: chat, photo, caption: cut(caption, 1000), parse_mode: 'HTML', reply_markup: mk(kb),
  });
  if (!r.ok) return sendTo(env, chat, caption, kb);
  return r;
}
async function answerCb(c, text, alert) {
  if (c.answered || !c.cbId) return;
  c.answered = true;
  await tg(c.env, 'answerCallbackQuery', { callback_query_id: c.cbId, text: text ? cut(text, 190) : undefined, show_alert: !!alert });
}
async function show(c, v, kb) {
  if (typeof v === "string") v = { text: v, kb: kb || null };
  if (!v || !v.text) return;
  const env = c.env;
  const m = c.msg;
  const markup = mk(v.kb);
  if (m) {
    const curPhoto = !!(m.photo && m.photo.length);
    if (v.photo) {
      if (curPhoto) {
        const r = await tg(env, 'editMessageMedia', {
          chat_id: m.chat.id, message_id: m.message_id,
          media: { type: 'photo', media: v.photo, caption: cut(v.text, 1000), parse_mode: 'HTML' },
          reply_markup: markup,
        });
        if (r.ok || /not modified/i.test(r.description || '')) return;
      }
      await tg(env, 'deleteMessage', { chat_id: m.chat.id, message_id: m.message_id });
      await sendPhotoTo(env, c.chatId, v.photo, v.text, v.kb);
      return;
    }
    if (!curPhoto) {
      const r = await tg(env, 'editMessageText', {
        chat_id: m.chat.id, message_id: m.message_id, text: cut(v.text, 4000), parse_mode: 'HTML',
        disable_web_page_preview: true, reply_markup: markup,
      });
      if (r.ok || /not modified/i.test(r.description || '')) return;
    } else {
      await tg(env, 'deleteMessage', { chat_id: m.chat.id, message_id: m.message_id });
    }
  }
  if (v.photo) await sendPhotoTo(env, c.chatId, v.photo, v.text, v.kb);
  else await sendTo(env, c.chatId, v.text, v.kb);
}

/* ---------- D1 Helpers ---------- */
const nz = (a) => a.map((v) => (v === undefined ? null : v));
const stmt = (env, sql, args) => env.DB.prepare(sql).bind(...nz(args));
const dbOne = (env, sql, ...a) => stmt(env, sql, a).first();
const dbAll = async (env, sql, ...a) => (await stmt(env, sql, a).all()).results || [];
const dbRun = (env, sql, ...a) => stmt(env, sql, a).run();
const changed = (r) => (r && r.meta && r.meta.changes) || 0;

async function loadCfg(env) {
  const rows = await dbAll(env, 'SELECT key, value FROM settings');
  const cfg = {};
  for (const r of rows) cfg[r.key] = r.value;
  return cfg;
}
async function setCfg(env, key, value) {
  await dbRun(env, 'INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', key, String(value));
}
async function delCfg(env, key) { await dbRun(env, 'DELETE FROM settings WHERE key=?', key); }

async function logAudit(env, adminId, role, action, targetType, targetId, details) {
  if (env && env.env && env.uid !== undefined) {
    const c = env;
    details = targetType;
    targetId = action;
    targetType = role;
    action = adminId;
    role = c.adminRole || 'none';
    adminId = c.uid;
    env = c.env;
  }
  try {
    await dbRun(env,
      'INSERT INTO audit_logs(admin_id,admin_role,action,target_type,target_id,details,created_at) VALUES(?,?,?,?,?,?,?)',
      Number(adminId) || 0, String(role || 'none'), String(action || ''), String(targetType || ''), String(targetId || ''),
      cut(typeof details === 'string' ? details : JSON.stringify(details || {}), 1000), now());
  } catch (e) { console.log('AUDIT_FAIL', String(e)); }
}

async function getAdminInfo(env, userId) {
  if (String(userId) === String(env.ADMIN_ID)) {
    return { role: 'super_admin', permissions: '{}', name: 'Super Admin' };
  }
  const row = await dbOne(env, 'SELECT * FROM admins WHERE user_id=? AND is_active=1', userId);
  if (!row) return null;
  await dbRun(env, 'UPDATE admins SET last_login=? WHERE user_id=?', now(), userId);
  return { role: row.role, permissions: row.permissions || '{}', name: row.name || '' };
}

/* ---------- State Machine Storage ---------- */
async function setState(env, uid, state, data) {
  await dbRun(env,
    'INSERT INTO user_states(user_id,state,temp_data,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state,temp_data=excluded.temp_data,updated_at=excluded.updated_at',
    uid, state, JSON.stringify(data || {}), now());
}
async function getState(env, uid) {
  const r = await dbOne(env, 'SELECT state, temp_data, updated_at FROM user_states WHERE user_id=?', uid);
  if (!r || !r.state) return null;
  if (now() - (r.updated_at || 0) > 6 * 3600) return null;
  return { state: r.state, data: parseJson(r.temp_data, {}) };
}
async function clearState(env, uid) { await dbRun(env, 'DELETE FROM user_states WHERE user_id=?', uid); }

/* ---------- Users & Context ---------- */
async function ensureUser(env, from, refId) {
  let u = await dbOne(env, 'SELECT * FROM users WHERE user_id=?', from.id);
  const t = now();
  if (!u) {
    let referrer = 0;
    if (refId && refId !== from.id) {
      const r = await dbOne(env, 'SELECT user_id FROM users WHERE user_id=?', refId);
      if (r) referrer = refId;
    }
    await dbRun(env,
      'INSERT OR IGNORE INTO users(user_id,first_name,username,referred_by,joined_at,last_seen) VALUES(?,?,?,?,?,?)',
      from.id, from.first_name || '', from.username || '', referrer, t, t);
    if (referrer) await dbRun(env, 'UPDATE users SET referral_count=referral_count+1 WHERE user_id=?', referrer);
    u = await dbOne(env, 'SELECT * FROM users WHERE user_id=?', from.id);
  } else if (u.first_name !== (from.first_name || '') || u.username !== (from.username || '') || t - (u.last_seen || 0) > 600) {
    await dbRun(env, 'UPDATE users SET first_name=?, username=?, last_seen=? WHERE user_id=?', from.first_name || '', from.username || '', t, from.id);
    u.first_name = from.first_name || '';
    u.username = from.username || '';
  }
  return u;
}
const isVip = (u) => u && (u.vip_expires === -1 || u.vip_expires > now());

async function makeCtx(env, ctx, from, chatId, msg, refId) {
  const user = await ensureUser(env, from, refId);
  const cfg = await loadCfg(env);
  const adm = await getAdminInfo(env, from.id);
  return {
    env, ctx, uid: from.id, chatId, msg, user, u: user, cfg, from,
    adminRole: adm ? adm.role : null,
    adminPerms: adm ? adm.permissions : '{}',
    isAdmin: !!adm,
    isSuperAdmin: adm && adm.role === 'super_admin',
    answered: false, cbId: null,
  };
}
async function reloadUser(c) { c.user = await dbOne(c.env, 'SELECT * FROM users WHERE user_id=?', c.uid); c.u = c.user; return c.user; }

function money(c, v) {
  const cur = (c.user && c.user.currency) || 'USD';
  v = num(v);
  if (cur === 'BDT') return '৳' + (v * num(c.cfg.rate_bdt, 120)).toFixed(2);
  if (cur === 'INR') return '₹' + (v * num(c.cfg.rate_inr, 84)).toFixed(2);
  return '$' + v.toFixed(2);
}

/* ---------- Force-Join Check ---------- */
async function checkForceJoin(c) {
  if (c.isAdmin) return true;
  const ch = (c.cfg.force_join_channel || '').trim();
  if (!ch) return true;
  const r = await tg(c.env, 'getChatMember', { chat_id: ch, user_id: c.uid });
  if (!r.ok) return true;
  const st = r.result && r.result.status;
  if (['creator', 'administrator', 'member', 'restricted'].includes(st)) return true;
  const url = ch.startsWith('@') ? `https://t.me/${ch.slice(1)}` : null;
  const kb = url ? [[ub('📢 Join Channel', url)], [b('✅ I Joined', 'home')]] : [[b('✅ I Joined', 'home')]];
  await sendTo(c.env, c.chatId, '📢 <b>Join Required</b>\n\nPlease join our official channel first to use the bot.', kb);
  return false;
}

/* ---------- Multi-Filter Helpers ---------- */
function getFilters(u) {
  const f = parseJson(u && u.active_filters, {});
  return {
    years: Array.isArray(f.years) ? f.years : [],
    genres: Array.isArray(f.genres) ? f.genres : [],
    industries: Array.isArray(f.industries) ? f.industries : [],
    languages: Array.isArray(f.languages) ? f.languages : [],
    qualities: Array.isArray(f.qualities) ? f.qualities : [],
  };
}
async function saveFilters(c, f) {
  await dbRun(c.env, 'UPDATE users SET active_filters=? WHERE user_id=?', JSON.stringify(f), c.uid);
  c.user.active_filters = JSON.stringify(f);
}
async function clearFilters(c) {
  await saveFilters(c, { years: [], genres: [], industries: [], languages: [], qualities: [] });
}
const filterCount = (f) => f.years.length + f.genres.length + f.industries.length + f.languages.length + f.qualities.length;
function filterSummary(f) {
  const p = [];
  if (f.years.length) p.push(`Year: ${f.years.join(', ')}`);
  if (f.genres.length) p.push(`Genre: ${f.genres.join(', ')}`);
  if (f.industries.length) p.push(`Industry: ${f.industries.join(', ')}`);
  if (f.languages.length) p.push(`Language: ${f.languages.join(', ')}`);
  if (f.qualities.length) p.push(`Quality: ${f.qualities.join(', ')}`);
  return p.length ? p.join(' • ') : 'None';
}

function buildFilterWhere(f) {
  const clauses = [];
  const args = [];
  if (f.years.length) {
    clauses.push(`m.year IN (${f.years.map(() => '?').join(',')})`);
    args.push(...f.years);
  }
  if (f.genres.length) {
    clauses.push('(' + f.genres.map(() => "LOWER(COALESCE(m.genres,'')) LIKE ?").join(' OR ') + ')');
    args.push(...f.genres.map((g) => `%${g.toLowerCase()}%`));
  }
  if (f.industries.length) {
    clauses.push('(' + f.industries.map(() => "LOWER(COALESCE(m.industry,'')) LIKE ?").join(' OR ') + ')');
    args.push(...f.industries.map((i) => `%${i.toLowerCase()}%`));
  }
  if (f.languages.length) {
    clauses.push('(' + f.languages.map(() => "(LOWER(COALESCE(m.language,'')) LIKE ? OR LOWER(COALESCE(m.audio,'')) LIKE ?)").join(' OR ') + ')');
    for (const l of f.languages) { const k = `%${l.toLowerCase()}%`; args.push(k, k); }
  }
  if (f.qualities.length) {
    clauses.push('(' + f.qualities.map((q) => {
      if (q === 'HDR / Dolby Vision') {
        args.push('%hdr%', '%dolby vision%', '%dv%', '%hdr%');
        return "(LOWER(COALESCE(m.codec,'')) LIKE ? OR LOWER(COALESCE(m.codec,'')) LIKE ? OR LOWER(COALESCE(m.quality_tags,'')) LIKE ? OR LOWER(COALESCE(m.quality_tags,'')) LIKE ?)";
      }
      const toks = q.toLowerCase().split(/\s+/).filter(Boolean);
      const sub = toks.map(() => "(LOWER(COALESCE(m.quality,'')) LIKE ? OR LOWER(COALESCE(m.quality_tags,'')) LIKE ? OR LOWER(COALESCE(m.codec,'')) LIKE ?)").join(' AND ');
      for (const tk of toks) { const k = `%${tk}%`; args.push(k, k, k); }
      return `(${sub})`;
    }).join(' OR ') + ')');
  }
  return { sql: clauses.join(' AND '), args };
}

/* ---------- Fuzzy Search Helpers ---------- */
const normStr = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
function levenshtein(a, z) {
  if (a === z) return 0;
  if (!a.length) return z.length;
  if (!z.length) return a.length;
  const dp = new Array(z.length + 1);
  for (let j = 0; j <= z.length; j++) dp[j] = j;
  for (let i = 1; i <= a.length; i++) {
    let prev = i - 1;
    dp[0] = i;
    for (let j = 1; j <= z.length; j++) {
      const tmp = dp[j];
      const cost = a[i - 1] === z[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = tmp;
    }
  }
  return dp[z.length];
}
function similarity(a, z) {
  const na = normStr(a), nzStr = normStr(z);
  if (!na || !nzStr) return 0;
  if (nzStr.includes(na) || na.includes(nzStr)) return 0.92;
  return 1 - levenshtein(na, nzStr) / Math.max(na.length, nzStr.length);
}
async function fuzzySuggestMovies(env, term, limit = 12) {
  const all = await dbAll(env, 'SELECT * FROM movies WHERE active=1');
  const nt = normStr(term);
  const tokens = nt.split(' ').filter((w) => w.length >= 2);
  const scored = [];
  for (const m of all) {
    const tN = normStr(m.title);
    let score = similarity(nt, tN);
    if (m.original_title) score = Math.max(score, similarity(nt, m.original_title));
    if (m.franchise) score = Math.max(score, similarity(nt, m.franchise) * 0.95);
    const words = tN.split(' ');
    for (const tk of tokens) {
      for (const wd of words) score = Math.max(score, similarity(tk, wd) * 0.85);
    }
    if (score >= 0.42) scored.push({ m, score });
  }
  scored.sort((x, y) => y.score - x.score || y.m.downloads - x.m.downloads);
  return scored.slice(0, limit).map((x) => x.m);
}

/* ==========================================================================
   USER VIEWS — /start, Home, Catalog Grids, Movie Card, VIP, Settings
   ========================================================================== */
const RK = { set: '⚙️ Settings' };
const REPLY_KB = {
  keyboard: [[{ text: RK.set }]],
  resize_keyboard: true,
  is_persistent: true,
};

function movieBtnLabel(m) {
  const yr = m.year ? ` (${m.year})` : '';
  return cut(m.title || 'Movie', yr ? 18 : 22) + yr;
}

/* 5 rows x 3 columns = 15 movies/page reusable grid */
async function renderGridList(c, o) {
  const per = 15;
  const whereParts = [o.noActive ? '1=1' : 'm.active=1'];
  if (o.where) whereParts.push(o.where);
  const args = o.args || [];
  const from = `FROM movies m ${o.join || ''} WHERE ${whereParts.join(' AND ')}`;
  const total = (await dbOne(c.env, `SELECT COUNT(*) n ${from}`, ...args)).n;
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(1, o.page || 1), pages);
  const rows = await dbAll(c.env, `SELECT m.* ${from} ORDER BY ${o.order || 'm.is_pinned DESC, m.id DESC'} LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per);
  if (!rows.length) {
    return {
      text: `${o.title}\n\n😕 ${esc(o.empty || 'No movies found.')}`,
      kb: [...(o.extraTop || []), o.backRow || HOME_ROW],
    };
  }
  const src = `${o.base}:${page}`.replace(/:/g, '.');
  const kb = [];
  for (let i = 0; i < rows.length; i += 3) {
    kb.push(rows.slice(i, i + 3).map((m) => b(movieBtnLabel(m), `mv:${m.id}:${src}`)));
  }
  if (o.extraTop) kb.push(...o.extraTop);
  if (pages > 1) kb.push(pager(o.base, page, pages));
  kb.push(o.backRow || HOME_ROW);
  return { text: o.subtitle ? `${o.title}\n${o.subtitle}` : o.title, kb };
}

/* /start & Latest Releases */
const listLatest = (c, page) => renderGridList(c, {
  title: 'Latest Releases',
  base: 'lat',
  page,
  order: 'm.is_pinned DESC, m.is_featured DESC, m.id DESC',
  backRow: HOME_ROW,
});

function homeView(c) {
  const name = esc((c && c.cfg && c.cfg.bot_name) || 'BluRay Remux Movies');
  const desc = esc((c && c.cfg && c.cfg.bot_desc) || 'High-bitrate 4K UHD & 1080p Blu-ray Remux movies. Lossless audio, HDR & Dolby Vision.');
  return {
    text: `<b>${name}</b>\n${desc}`,
    kb: [
      [b('👑 VIP All-Access Pass', 'vip')],
      [b('🔥 Latest', 'lat:1'), b('🔍 Search', 'sq'), b('🔥 Popular', 'top:1')],
      [b('⭐ IMDb Top', 'imdb:1'), b('🏆 Award Winners', 'awd:1'), b('💥 Collections', 'fra:1')],
      [b('🎭 Genres', 'flt:gen:home'), b('📝 Request', 'req'), b('📋 Wishlist', 'wl:1')],
      ...(c && c.isAdmin ? [[b('🛡️ Admin Control Panel', 'adm:home')]] : []),
    ],
  };
}

async function sendStart(c) {
  const v = await listLatest(c, 1);
  await sendTo(c.env, c.chatId, `<b>${esc((c.cfg && c.cfg.bot_name) || 'BluRay Remux Movies')}</b>`, null, { reply_markup: REPLY_KB });
  await sendTo(c.env, c.chatId, v.text, v.kb);
}

const listPopular = (c, page) => renderGridList(c, {
  title: '🔥 <b>Popular Movies</b>',
  base: 'top', page, order: 'm.downloads DESC, m.rating DESC, m.id DESC', backRow: HOME_ROW,
});
const listImdbTop = (c, page) => renderGridList(c, {
  title: '⭐ <b>IMDb Top</b>',
  base: 'imdb', page,
  where: "(LOWER(COALESCE(m.tags,'')) LIKE '%imdb_top%' OR m.imdb_rating >= 8.0 OR m.rating >= 8.0)",
  order: 'COALESCE(NULLIF(m.imdb_rating,0), m.rating) DESC, m.downloads DESC, m.id DESC',
  empty: 'No IMDb Top movies tagged yet.', backRow: HOME_ROW,
});
const listAwards = (c, page) => renderGridList(c, {
  title: '🏆 <b>Award Winners</b>',
  base: 'awd', page,
  where: "LOWER(COALESCE(m.tags,'')) LIKE '%award_winner%'",
  order: 'm.rating DESC, m.year DESC, m.id DESC',
  empty: 'No Award Winner movies tagged yet.', backRow: HOME_ROW,
});
const listWishlist = (c, page) => renderGridList(c, {
  title: '📋 <b>Wishlist</b>',
  base: 'wl', page, join: 'JOIN wishlist w ON w.movie_id=m.id',
  where: 'w.user_id=?', args: [c.uid], order: 'w.added_at DESC',
  empty: 'Your wishlist is empty. Open any movie and tap Add to Wishlist.', backRow: HOME_ROW,
});
const listLibrary = (c, page) => renderGridList(c, {
  title: '📚 <b>My Movie Library</b>',
  base: 'lib', page, noActive: true, join: 'JOIN orders o ON o.movie_id=m.id',
  where: 'o.user_id=?', args: [c.uid], order: 'o.id DESC',
  empty: 'Your library is empty yet.', backRow: [b('🔙 Account', 'acc'), b('🏠 Home', 'home')],
});

/* Collections: 5x3 parent franchise names */
async function franchiseList(c, page) {
  const per = 15;
  const all = await dbAll(c.env, "SELECT franchise, COUNT(*) n FROM movies WHERE active=1 AND franchise IS NOT NULL AND franchise<>'' GROUP BY franchise ORDER BY franchise COLLATE NOCASE");
  if (!all.length) return { text: '💥 <b>Collections</b>\n\n😕 No movie collections yet.', kb: [HOME_ROW] };
  const pages = Math.max(1, Math.ceil(all.length / per));
  page = Math.min(Math.max(1, page || 1), pages);
  const start = (page - 1) * per;
  const slice = all.slice(start, start + per);
  const kb = [];
  for (let i = 0; i < slice.length; i += 3) {
    kb.push(slice.slice(i, i + 3).map((r, k) => b(cut(r.franchise, 18), `frm:${start + i + k}:1`)));
  }
  if (pages > 1) kb.push(pager('fra', page, pages));
  kb.push(HOME_ROW);
  return { text: `💥 <b>Collections</b>\n<i>Page ${page}/${pages} • Tap a series to view all parts</i>`, kb };
}
async function franchiseByIndex(c, idx) {
  const rows = await dbAll(c.env, "SELECT franchise FROM movies WHERE active=1 AND franchise IS NOT NULL AND franchise<>'' GROUP BY franchise ORDER BY franchise COLLATE NOCASE");
  return rows[idx] ? rows[idx].franchise : null;
}
async function listFranchise(c, idx, page) {
  const name = await franchiseByIndex(c, idx);
  if (!name) return franchiseList(c, 1);
  return renderGridList(c, {
    title: `💥 <b>${esc(name)}</b>`,
    base: `frm:${idx}`, page, where: 'm.franchise=?', args: [name], order: 'm.year ASC, m.id ASC',
    extraTop: [[b(`🛒 Buy Entire Pack (−${num(c.cfg.bundle_discount, 10)}%)`, `pk:${idx}`)]],
    backRow: [b('🔙 Collections', 'fra:1'), b('🏠 Home', 'home')],
  });
}

async function listFiltered(c, page) {
  const f = getFilters(c.user);
  const built = buildFilterWhere(f);
  return renderGridList(c, {
    title: '🎯 <b>Filtered Movies</b>',
    subtitle: `<i>${esc(cut(filterSummary(f), 180))}</i>`,
    base: 'fltr', page, where: built.sql || '1=1', args: built.args,
    order: 'm.year DESC, m.rating DESC, m.id DESC',
    empty: 'No movies match your selected filters. Try clearing one or more filters.',
    extraTop: [[b('🎛️ Edit Filters', 'setm'), b('🧹 Clear All', 'fclr:list')]],
    backRow: SET_HOME_ROW,
  });
}

/* ---------- Movie Detail Card (with Short Overview + See More / Show Less) ---------- */
function truncateStory(text = '', maxChars = 280) {
  if (!text) return '';
  const clean = String(text).trim();
  if (clean.length <= maxChars) return clean;
  const sub = clean.slice(0, maxChars);
  const lastSpace = sub.lastIndexOf(' ');
  return (lastSpace > 0 ? sub.slice(0, lastSpace) : sub).trim() + '...';
}

function movieText(c, m, expanded = false) {
  const fullOverview = (m.overview || '').trim();
  const displayOverview = expanded ? fullOverview : truncateStory(fullOverview, 280);

  const lines = [
    `🎬 <b>${esc(m.title)}${m.year ? ' (' + m.year + ')' : ''}</b>`,
  ];

  if (displayOverview) {
    lines.push('', `📖 <i>${esc(displayOverview)}</i>`);
  }

  lines.push(
    '',
    `<b>━━━━━━━━━━━━━━━━━━━━</b>`,
    `🎞️ <b>Quality:</b> ${esc(m.quality || '—')}${m.quality_tags ? ` (${esc(m.quality_tags)})` : ''}`,
    `💾 <b>Size:</b> ${esc(m.size_text || '—')}${m.total_parts ? ` • 📦 ${m.total_parts} Parts` : ''}`,
    `📹 <b>Video:</b> ${esc(m.codec || '—')}`,
    `🔊 <b>Audio:</b> ${esc(m.audio || '—')}`,
    `🌐 <b>Language:</b> ${esc(m.language || '—')}`,
    `🎭 <b>Genre:</b> ${esc(m.genres || '—')}`,
    `🏭 <b>Industry:</b> ${esc(m.industry || '—')}`,
    `💬 <b>Subtitle:</b> ${esc(m.subtitles || '—')}`,
  );
  if (m.franchise) lines.push(`📂 <b>Collection:</b> ${esc(m.franchise)}`);
  if (m.runtime) lines.push(`⏱️ <b>Runtime:</b> ${esc(m.runtime)}`);
  if (m.director) lines.push(`🎥 <b>Director:</b> ${esc(m.director)}`);
  const rt = m.imdb_rating > 0 ? m.imdb_rating : m.rating;
  if (rt > 0) lines.push(`⭐ <b>Rating:</b> ${num(rt).toFixed(1)}/10`);
  lines.push(`📥 <b>Downloads:</b> ${m.downloads}`);
  lines.push('', `💵 <b>Price:</b> ${money(c, m.price)}${m.is_vip_free ? ' • 👑 <b>FREE for VIP</b>' : ''}`);
  return cut(lines.join('\n'), 1000);
}

async function trackMovieView(c, id) {
  let rv = parseJson(c.user.recently_viewed, []);
  if (!Array.isArray(rv)) rv = [];
  rv = [id, ...rv.filter((x) => x !== id)].slice(0, 15);
  await dbRun(c.env, 'UPDATE users SET views_count=views_count+1, recently_viewed=? WHERE user_id=?', JSON.stringify(rv), c.uid);
  await dbRun(c.env, 'UPDATE movies SET views=views+1 WHERE id=?', id);
  c.user.views_count = (c.user.views_count || 0) + 1;
  c.user.recently_viewed = JSON.stringify(rv);
}

async function movieView(c, id, srcEnc, expanded = false) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id=?', id);
  if (!m || (!m.active && !c.isAdmin)) return { text: '❌ This movie is no longer available.', kb: [HOME_ROW] };
  if (!expanded) await trackMovieView(c, id);
  const owned = await dbOne(c.env, 'SELECT id FROM orders WHERE user_id=? AND movie_id=?', c.uid, id);
  const wl = await dbOne(c.env, 'SELECT movie_id FROM wishlist WHERE user_id=? AND movie_id=?', c.uid, id);
  const vip = isVip(c.user);
  const src = srcEnc || 'lat.1';
  const back = src === 'home' ? 'home' : src.replace(/\./g, ':');
  const kb = [];

  if (m.overview && m.overview.trim().length > 280) {
    kb.push([
      expanded
        ? b('🔼 Show Less', `mvless:${id}:${src}`)
        : b('🔽 See More', `mvmore:${id}:${src}`),
    ]);
  }

  if (owned) kb.push([b('⬇️ Download Now (My Library)', `dl:${id}`)]);
  else if (vip && m.is_vip_free) kb.push([b('⬇️ Download Now (VIP Free)', `dl:${id}`)]);
  else {
    kb.push([b(`🛒 Buy Movie — ${money(c, m.price)}`, `buy:${id}:${src}`)]);
    if (m.is_vip_free) kb.push([b('👑 Get VIP — Download Free', 'vip')]);
  }
  if (m.trailer_url && /^https?:\/\//i.test(m.trailer_url)) kb.push([ub('▶️ Watch Trailer', m.trailer_url)]);
  kb.push([wl ? b('💔 Remove from Wishlist', `wrem:${id}:${src}`) : b('❤️ Add to Wishlist', `wadd:${id}:${src}`)]);
  kb.push([b('🔙 Back', back), b('🏠 Home', 'home')]);
  return { text: movieText(c, m, expanded), kb, photo: m.poster || null };
}

/* ---------- VIP All-Access Pass ---------- */
function vipStatusText(u) {
  if (isVip(u)) return `Active (${esc(u.vip_plan || 'VIP')} - ${u.vip_expires === -1 ? 'Never expires' : 'Expires ' + fmtDate(u.vip_expires)})`;
  return 'Free User';
}
async function vipView(c) {
  const plans = await dbAll(c.env, 'SELECT * FROM vip_plans WHERE is_active=1 ORDER BY sort_order, price');
  const text =
    '👑 <b>VIP ALL-ACCESS MEMBERSHIP</b>\n\n' +
    `<b>Status:</b> ${vipStatusText(c.user)}\n` +
    '▸ Unlimited downloads of every VIP movie\n' +
    '▸ New releases instantly on launch\n' +
    '▸ Permanent library access\n\nChoose a plan 👇';
  const kb = plans.map((p) => [b(`${p.name} — ${money(c, p.price)}`, `vipb:${p.code}`)]);
  kb.push(BACK_HOME_ROW);
  return { text, kb };
}
async function vipPlanView(c, code) {
  const p = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code=?', code);
  if (!p) return vipView(c);
  return {
    text: `👑 <b>${esc(p.name)}</b>\n\n💵 Price: <b>${money(c, p.price)}</b> (${usd(p.price)})\n⏳ Duration: <b>${p.days === 0 ? 'Lifetime' : p.days + ' days'}</b>${p.benefits ? `\n✨ ${esc(p.benefits)}` : ''}\n💰 Your wallet: <b>${usd(c.user.balance)}</b>\n\nHow would you like to pay?`,
    kb: [
      [b(`💰 Pay with Wallet (${usd(c.user.balance)})`, `vipw:${code}`)],
      [b('💳 Pay via Crypto / Local Deposit', `vipd:${code}`)],
      [b('🔙 Back to Plans', 'vip')],
    ],
  };
}

/* ---------- Final Settings Menu ---------- */
function settingsView(c) {
  const f = getFilters(c.user);
  const fc = filterCount(f);
  const text = '⚙️ <b>SETTINGS</b>\nManage Your Movie Bot Experience' + (fc ? `\n\n🎯 Active Filters (${fc}): <i>${esc(cut(filterSummary(f), 180))}</i>` : '');
  const kb = [
    [b('👤 Account Settings', 'acc')],
    [b('👑 Membership', 'mem')],
    [b('🤖 Bot Settings', 'bset')],
    [b('🔍 Movie Search', 'sq'), b('📅 Release Year', 'flt:yr:1'), b('🎭 Genres', 'flt:gen:set')],
    [b('🌍 Industry', 'flt:ind'), b('🗣️ Language', 'flt:lng'), b('🎞️ Quality', 'flt:ql')],
    [b('📊 My Activity', 'act'), b('🎁 Referral', 'ref'), b('ℹ️ About Bot', 'abt')],
    BACK_HOME_ROW,
  ];
  return { text, kb };
}
function accountSettingsView(c) {
  const u = c.user;
  return {
    text: `👤 <b>Account Settings</b>\n\n▸ <b>Name:</b> ${esc(u.first_name || '—')}\n▸ <b>Telegram User ID:</b> <code>${u.user_id}</code>\n▸ <b>Username:</b> ${u.username ? '@' + esc(u.username) : 'Not set'}\n▸ <b>Registration Date:</b> ${fmtDate(u.joined_at)}\n▸ <b>Account Status:</b> ${isVip(u) ? '👑 VIP Active' : 'Active (Free)'}\n▸ <b>Wallet Balance:</b> <b>${usd(u.balance)}</b> (${money(c, u.balance)})`,
    kb: [[b('📚 My Library', 'lib:1'), b('💸 Deposit Funds', 'dep')], [b('🎟️ Redeem Code', 'redeem'), b('💳 Billing History', 'phist')], SET_HOME_ROW],
  };
}
async function membershipView(c) {
  const u = c.user;
  const hist = await dbAll(c.env, 'SELECT * FROM vip_purchases WHERE user_id=? ORDER BY id DESC LIMIT 5', c.uid);
  const text =
    `👑 <b>Membership</b>\n\n▸ <b>Current Plan:</b> ${isVip(u) ? esc(u.vip_plan || 'VIP') : 'Free User'}\n▸ <b>Membership Expiry:</b> ${isVip(u) ? (u.vip_expires === -1 ? 'Lifetime' : fmtDate(u.vip_expires)) : '—'}\n\n` +
    '<b>Benefits:</b>\n▸ Unlimited VIP movie downloads\n▸ Instant new release access\n▸ Permanent library access\n\n' +
    '<b>Membership History:</b>\n' + (hist.length ? hist.map((h) => `• ${esc(h.plan_name)} — ${usd(h.price)} (${fmtDate(h.created_at)})`).join('\n') : 'No purchases yet.');
  return { text: cut(text, 3900), kb: [[b('👑 View / Upgrade Plans', 'vip')], SET_HOME_ROW] };
}
function botSettingsView(c) {
  const u = c.user;
  return {
    text: `🤖 <b>Bot Settings</b>\n\n▸ <b>Bot Language:</b> ${esc(langName(u.language))}\n▸ <b>Notifications:</b> ${u.alerts ? 'ON' : 'OFF'}\n▸ <b>Display Currency:</b> ${u.currency === 'BDT' ? 'BDT (৳)' : u.currency === 'INR' ? 'INR (₹)' : 'USD ($)'}\n▸ <b>Delivery Mode:</b> ${DELIVERY_LABEL[u.delivery_mode] || DELIVERY_LABEL.all}\n▸ <b>Subtitle Preference:</b> ${SUB_LABEL[u.subtitle_pref] || 'English'}`,
    kb: [
      [b('🌐 Bot Language', 'set:lang'), b(`🔔 Notifications: ${u.alerts ? 'ON' : 'OFF'}`, 'set:al')],
      [b('🕶️ Privacy', 'bs:priv'), b('🔐 Security', 'bs:sec')],
      [b('💳 Payment Prefs', 'bs:pay'), b('🧾 Billing Info', 'phist')],
      [b('🆘 Help Center', 'help'), b('📜 Rules & Policies', 'abt:rules')],
      [b('📦 Delivery Mode', 'set:dm'), b('📖 Extract Guide', 'guide')],
      SET_HOME_ROW,
    ],
  };
}
function privacyView() {
  return {
    text: '🕶️ <b>Privacy</b>\n\nWe store only minimal data required for delivery, wallet/VIP, and personalized filters.',
    kb: [[b('🧹 Clear Search History', 'set:clr')], [b('🧹 Clear Recently Viewed', 'set:clrv')], [b('🧹 Clear Active Filters', 'fclr:set')], [b('🔙 Bot Settings', 'bset')]],
  };
}
function securityView(c) {
  return {
    text: `🔐 <b>Security</b>\n\n▸ Account bound to numeric ID: <code>${c.uid}</code>\n▸ Duplicate TxID protection enabled\n▸ Never share payment receipts with strangers\n▸ Official support only: @${SUPPORT_USERNAME}`,
    kb: [[b('🔙 Bot Settings', 'bset')]],
  };
}
function paymentPrefsView(c) {
  const u = c.user;
  return {
    text: `💳 <b>Payment Preferences</b>\n\n▸ Display Currency: <b>${u.currency}</b>\n▸ Wallet Balance: <b>${usd(u.balance)}</b> (${money(c, u.balance)})`,
    kb: [[b('💱 Switch Currency', 'set:cur')], [b('💸 Deposit / Add Funds', 'dep')], [b('🔙 Bot Settings', 'bset')]],
  };
}

/* ---------- Release Year (5x5 = 25/page, dynamic 1915 -> max/current year) ---------- */
function filterFooter(clearCb) {
  return [[b('✅ Apply Filters', 'fltr:1'), b('🧹 Clear Filters', clearCb)], SET_HOME_ROW];
}
async function releaseYearFilterView(c, page) {
  const row = await dbOne(c.env, 'SELECT MAX(year) my FROM movies');
  const maxYear = Math.max(new Date().getFullYear(), (row && row.my) || 0);
  const years = [];
  for (let y = maxYear; y >= MIN_YEAR; y--) years.push(y);
  const per = 25;
  const pages = Math.max(1, Math.ceil(years.length / per));
  page = Math.min(Math.max(1, page || 1), pages);
  const slice = years.slice((page - 1) * per, page * per);
  const f = getFilters(c.user);
  const kb = [];
  for (let i = 0; i < slice.length; i += 5) {
    kb.push(slice.slice(i, i + 5).map((y) => b(f.years.includes(y) ? `✅${y}` : String(y), `ftog:yr:${y}:${page}`)));
  }
  if (pages > 1) kb.push(pager('flt:yr', page, pages));
  kb.push(...filterFooter('fclr:yr'));
  return {
    text: `📅 <b>Select Release Year</b>\n<i>Page ${page}/${pages} • Selected: ${f.years.length ? f.years.join(', ') : 'All'}</i>\n\nTap years, then tap <b>Apply Filters</b>.`,
    kb,
  };
}
function multiPickView(c, o) {
  const f = getFilters(c.user);
  const selected = f[o.field] || [];
  const kb = [];
  for (let i = 0; i < o.items.length; i += 3) {
    kb.push(o.items.slice(i, i + 3).map((item, k) => b(cut(selected.includes(item) ? `✅ ${item}` : item, 18), `ftog:${o.code}:${i + k}`)));
  }
  kb.push(...filterFooter(`fclr:${o.code}`));
  return {
    text: `${o.title}\n<i>Selected: ${selected.length ? esc(selected.join(', ')) : 'All'}</i>\n\nTap options, then tap <b>Apply Filters</b>.`,
    kb,
  };
}

/* ---------- Activity, Referral, About Bot ---------- */
async function activityView(c) {
  const e = c.env, u = c.user;
  const reqs = (await dbOne(e, 'SELECT COUNT(*) n FROM movie_requests WHERE user_id=?', c.uid)).n;
  const wls = (await dbOne(e, 'SELECT COUNT(*) n FROM wishlist WHERE user_id=?', c.uid)).n;
  const ords = (await dbOne(e, 'SELECT COUNT(*) n FROM orders WHERE user_id=?', c.uid)).n;
  const rv = parseJson(u.recently_viewed, []);
  const sh = parseJson(u.search_history, []);
  return {
    text: `📊 <b>My Activity</b>\n\n▸ <b>Total Movies Viewed:</b> ${u.views_count || 0}\n▸ <b>Total Downloads:</b> ${u.total_downloads || 0}\n▸ <b>Library Movies:</b> ${ords}\n▸ <b>Total Requests:</b> ${reqs}\n▸ <b>Wishlist Items:</b> ${wls}\n▸ <b>Recently Viewed:</b> ${rv.length}\n▸ <b>Recently Searched:</b> ${sh.length ? esc(sh.slice(0, 5).join(', ')) : 'None'}`,
    kb: [[b('🕒 Recently Viewed', 'act:rv'), b('🔍 Recently Searched', 'act:rs')], [b('💳 Account Activity History', 'phist')], SET_HOME_ROW],
  };
}
async function recentlyViewedView(c) {
  const rv = parseJson(c.user.recently_viewed, []);
  if (!rv.length) return { text: '🕒 <b>Recently Viewed</b>\n\nNo movies viewed yet.', kb: [[b('🔙 My Activity', 'act')]] };
  const rows = await dbAll(c.env, `SELECT id, title, year FROM movies WHERE id IN (${rv.map(() => '?').join(',')}) AND active=1`, ...rv);
  const byId = new Map(rows.map((r) => [r.id, r]));
  const ordered = rv.map((id) => byId.get(id)).filter(Boolean);
  const kb = [];
  for (let i = 0; i < ordered.length; i += 3) kb.push(ordered.slice(i, i + 3).map((m) => b(movieBtnLabel(m), `mv:${m.id}:act.rv`)));
  kb.push([b('🔙 My Activity', 'act'), b('🏠 Home', 'home')]);
  return { text: '🕒 <b>Recently Viewed</b>', kb };
}
function recentlySearchedView(c) {
  const sh = parseJson(c.user.search_history, []);
  if (!sh.length) return { text: '🔍 <b>Recently Searched</b>\n\nNo searches yet.', kb: [[b('🔙 My Activity', 'act')]] };
  const kb = sh.slice(0, 8).map((term, i) => [b(`🕘 ${cut(term, 40)}`, `sqh:${i}`)]);
  kb.push([b('🧹 Clear History', 'set:clr'), b('🔙 My Activity', 'act')]);
  return { text: '🔍 <b>Recently Searched</b>\n\nTap a query to search again:', kb };
}
async function referralView(c) {
  const u = c.user;
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${c.uid}`;
  const successful = (await dbOne(c.env, 'SELECT COUNT(*) n FROM users WHERE referred_by=? AND ref_paid=1', c.uid)).n;
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Get Untouched 4K & 1080p Blu-ray Remux movies instantly 🎬')}`;
  return {
    text: `🎁 <b>Referral</b>\n\n🔗 <b>My Referral Link:</b>\n<code>${link}</code>\n\n▸ <b>Total Invited:</b> ${u.referral_count}\n▸ <b>Successful Referrals:</b> ${successful}\n▸ <b>Rewards Earned:</b> <b>${usd(u.referral_earned)}</b>\n▸ <b>Bonus per Friend:</b> ${usd(c.cfg.ref_bonus || 0.25)}`,
    kb: [[ub('📤 Copy / Share Link', share)], [b('📜 Referral History', 'ref:h'), b('📖 Referral Rules', 'ref:r')], SET_HOME_ROW],
  };
}
async function referralHistoryView(c) {
  const rows = await dbAll(c.env, 'SELECT first_name, username, ref_paid, joined_at FROM users WHERE referred_by=? ORDER BY joined_at DESC LIMIT 15', c.uid);
  return {
    text: '📜 <b>Referral History</b>\n\n' + (rows.length ? rows.map((r) => `${r.ref_paid ? '✅' : '⏳'} ${esc(r.username ? '@' + r.username : r.first_name || 'User')} • ${fmtDate(r.joined_at)} • ${r.ref_paid ? 'Paid' : 'Joined'}`).join('\n') : 'No referrals yet.'),
    kb: [[b('🔙 Referral', 'ref')]],
  };
}
function referralRulesView(c) {
  return {
    text: `📖 <b>Referral Rules</b>\n\n1. Share your unique link.\n2. New users join via your link.\n3. On their first approved deposit, you earn <b>${usd(c.cfg.ref_bonus || 0.25)}</b> automatically.\n4. Self-referrals or abuse are disqualified.`,
    kb: [[b('🔙 Referral', 'ref')]],
  };
}
function aboutBotView() {
  return {
    text: `🎬 <b>About Our Movie Bot</b>\n\nWelcome to <b>@${BOT_USERNAME}</b> — your personal destination for discovering and exploring movies from around the world. Our platform is designed to provide a simple, organized and convenient movie discovery experience, featuring collections, genres, industries, release years and available media qualities.\n\nUsers can explore titles, search using original movie names, discover similar titles, browse movie franchises and customize their preferences. We prioritize user privacy, responsible data handling and account security through appropriate technical safeguards.`,
    kb: [[b('📘 User Guide', 'abt:guide'), b('📜 Rules & Policies', 'abt:rules')], [b('📖 Split-Zip Guide', 'guide'), ub('💬 Support', `https://t.me/${SUPPORT_USERNAME}`)], SET_HOME_ROW],
  };
}
function userGuideView() {
  return {
    text: '📘 <b>User Guide</b>\n\n▸ <b>Use Bot:</b> /start for Latest Releases, 🏠 Home for categories.\n▸ <b>Search:</b> Type original movie name (typo suggestions included).\n▸ <b>Collections:</b> Browse full series & bundle packs.\n▸ <b>Filters:</b> Use ⚙️ Settings to combine Year, Genres, Industry, Language & Quality.\n▸ <b>Requests:</b> Submit name, year & optional poster.\n▸ <b>Wishlist:</b> Save favorite movies from their detail card.',
    kb: [[b('🔙 About Bot', 'abt'), b('🏠 Home', 'home')]],
  };
}
function rulesPolicyView() {
  return {
    text: `📜 <b>Rules &amp; Policies</b>\n\n▸ <b>Account & Membership:</b> VIP applies to your Telegram ID only.\n▸ <b>Payment & Refund:</b> Verify network/address before paying; keep your TxID.\n▸ <b>Privacy:</b> Minimal operational data is stored for delivery & account history.\n▸ <b>Copyright:</b> Operated in accordance with applicable laws & permissions.\n▸ <b>Acceptable Use:</b> No spam, fraud, or fake TxIDs.\n▸ <b>Support:</b> @${SUPPORT_USERNAME}`,
    kb: [[b('🔙 About Bot', 'abt'), b('🏠 Home', 'home')]],
  };
}
function languageView() {
  const kb = [];
  for (let i = 0; i < LANGS.length; i += 3) kb.push(LANGS.slice(i, i + 3).map((l) => b(l[1], `slang:${l[0]}`)));
  kb.push([b('🔙 Bot Settings', 'bset')]);
  return { text: '🌐 <b>Bot Language</b>\n\nChoose your preferred interface language:', kb };
}
function guideView() {
  return {
    text: `📖 <b>Split-Zip Extract Guide</b>\n\n1. Download <b>ALL</b> parts into the <b>same folder</b> without renaming.\n2. Extract <b>.zip.001</b> only:\n• Windows: 7-Zip\n• Android: ZArchiver\n• Mac: Keka / The Unarchiver\n• Linux: <code>7z x Movie.zip.001</code>\n\nSupport: @${SUPPORT_USERNAME}`,
    kb: [SET_HOME_ROW],
  };
}
function helpView() {
  return {
    text: `🆘 <b>Help Center</b>\n\n1️⃣ Deposit funds or buy a VIP Pass.\n2️⃣ Open a movie and tap Download / Buy.\n3️⃣ Receive split parts and extract <code>.zip.001</code>.\n\nSupport: @${SUPPORT_USERNAME}`,
    kb: [[ub('💬 Contact Support', `https://t.me/${SUPPORT_USERNAME}`)], [b('📖 Split-Zip Guide', 'guide')], SET_HOME_ROW],
  };
}
async function historyView(c) {
  const deps = await dbAll(c.env, 'SELECT * FROM deposits WHERE user_id=? ORDER BY id DESC LIMIT 8', c.uid);
  const ords = await dbAll(c.env, 'SELECT o.*, m.title FROM orders o LEFT JOIN movies m ON m.id=o.movie_id WHERE o.user_id=? ORDER BY o.id DESC LIMIT 8', c.uid);
  const icon = { pending: '⏳', approved: '✅', rejected: '❌' };
  let text = '🧾 <b>Billing &amp; Activity History</b>\n\n<b>Recent Deposits</b>\n';
  text += deps.length ? deps.map((d) => `${icon[d.status] || '•'} #${d.id} • ${usd(d.amount_usd)} • ${esc((payMethod(d.method) || {}).label || d.method)} • ${fmtDate(d.created_at)}`).join('\n') : 'No deposits yet.';
  text += '\n\n<b>Recent Orders</b>\n';
  text += ords.length ? ords.map((o) => `🎬 ${esc(o.title || 'Removed movie')} • ${o.method === 'vip' ? 'VIP' : usd(o.price)} • ${fmtDate(o.created_at)}`).join('\n') : 'No orders yet.';
  return { text, kb: [SET_HOME_ROW] };
}
const CYCLES = { dm: ['delivery_mode', ['all', 'part']], cur: ['currency', ['USD', 'BDT', 'INR']], al: ['alerts', [1, 0]] };
async function handleSetting(c, key) {
  if (CYCLES[key]) {
    const [col, vals] = CYCLES[key];
    const next = vals[(vals.indexOf(c.user[col]) + 1) % vals.length];
    await dbRun(c.env, `UPDATE users SET ${col}=? WHERE user_id=?`, next, c.uid);
    await reloadUser(c);
    await answerCb(c, '✅ Updated');
    return show(c, botSettingsView(c));
  }
  if (key === 'lang') return show(c, languageView());
  if (key === 'clr') { await dbRun(c.env, "UPDATE users SET search_history='[]' WHERE user_id=?", c.uid); await reloadUser(c); return answerCb(c, '🧹 Search history cleared', true); }
  if (key === 'clrv') { await dbRun(c.env, "UPDATE users SET recently_viewed='[]' WHERE user_id=?", c.uid); await reloadUser(c); return answerCb(c, '🧹 Recently viewed cleared', true); }
}

/* ============================================================
   PART 3: CORE ENGINES (Delivery, Purchases, Fuzzy Search,
   Requests, Deposits, Coupons, Resumable Broadcast)
   ============================================================ */

/* ---------- Delivery Engine ---------- */
async function getParts(c, movieId, qualityLabel) {
  if (qualityLabel && qualityLabel !== 'all') {
    const filtered = await dbAll(
      c.env,
      'SELECT * FROM movie_parts WHERE movie_id = ? AND is_available = 1 AND quality_label = ? ORDER BY part_no ASC, id ASC',
      movieId,
      qualityLabel
    );
    if (filtered.length) return filtered;
  }
  return await dbAll(
    c.env,
    'SELECT * FROM movie_parts WHERE movie_id = ? AND is_available = 1 ORDER BY part_no ASC, id ASC',
    movieId
  );
}

async function hasAccess(c, m) {
  if (!m) return false;
  if (c.isAdmin) return true;
  if (num(m.price) <= 0) return true;
  if (isVip(c.u) && num(m.is_vip_free) === 1) return true;
  const o = await dbOne(c.env, 'SELECT id FROM orders WHERE user_id = ? AND movie_id = ?', c.uid, m.id);
  return !!o;
}

async function notifyAdminFail(c, movie, part, reason) {
  const aid = String(c.env.ADMIN_ID || '').trim();
  if (!aid) return;
  try {
    await sendTo(
      c.env,
      aid,
      `⚠️ <b>Delivery Failed</b>\nMovie: ${esc(movie.title)} (#${movie.id})\nPart: ${part.part_no} (MsgID: ${part.message_id})\nUser: <code>${c.uid}</code>\nReason: ${esc(reason)}`
    );
  } catch (e) {}
}

async function copyPart(c, movie, part, total, showCounter = true) {
  const protect = c.cfg.protect_content === '1';
  const caption = showCounter
    ? `🎬 <b>${esc(movie.title)}</b>${movie.year ? ` (${movie.year})` : ''}\n📦 Part ${part.part_no}/${total}${part.quality_label && part.quality_label !== 'default' ? ` • ${esc(part.quality_label)}` : ''}${part.file_size ? ` • ${esc(part.file_size)}` : ''}`
    : undefined;
  let tries = 0;
  while (tries < 3) {
    tries++;
    const payload = {
      chat_id: c.chatId,
      from_chat_id: c.env.CHANNEL_ID,
      message_id: Number(part.message_id),
      protect_content: protect,
    };
    if (caption) {
      payload.caption = caption;
      payload.parse_mode = 'HTML';
    }
    const r = await tg(c.env, 'copyMessage', payload);
    if (r && r.ok) return { ok: true, message_id: r.result && r.result.message_id };
    const code = r && r.error_code;
    if (code === 429) {
      const waitSec = Math.min(8, Math.max(1, (r.parameters && r.parameters.retry_after) || 2));
      await sleep(waitSec * 1000);
      continue;
    }
    if (code === 400 || code === 403 || code === 404) {
      if (part.link_url) {
        await sendTo(
          c.env,
          c.chatId,
          `📦 <b>${esc(movie.title)}</b> — Part ${part.part_no}/${total}\n🔗 <a href="${esc(part.link_url)}">Direct Download Link</a>`
        );
        return { ok: true, viaLink: true };
      }
      await notifyAdminFail(c, movie, part, (r && r.description) || `HTTP ${code}`);
      return { ok: false, error: (r && r.description) || 'File unavailable' };
    }
    await sleep(600);
  }
  await notifyAdminFail(c, movie, part, 'Max retries exceeded');
  return { ok: false, error: 'Temporary Telegram error' };
}

async function deliverAll(c, movie, parts, startIdx = 0) {
  const startMs = Date.now();
  const BUDGET_MS = 20000;
  let sent = 0;
  let failed = 0;
  for (let i = startIdx; i < parts.length; i++) {
    if (Date.now() - startMs > BUDGET_MS) {
      await setState(c.env, c.uid, 'dl_resume', { movieId: movie.id, nextIdx: i, total: parts.length });
      await sendTo(
        c.env,
        c.chatId,
        `⏸️ Paused after sending <b>${sent}</b> parts (${i}/${parts.length} done) to avoid timeout.\nTap below to continue.`,
        [[b(`▶️ Continue (${i + 1}/${parts.length})`, `dlr:${movie.id}:${i}`)], HOME_ROW]
      );
      return;
    }
    const r = await copyPart(c, movie, parts[i], parts.length, true);
    if (r.ok) {
      sent++;
      if (r.message_id) {
        await dbRun(c.env, 'INSERT OR IGNORE INTO temp_parts (user_id, message_id) VALUES (?, ?)', c.uid, r.message_id);
      }
    } else {
      failed++;
    }
    if (parts.length > 5 && i < parts.length - 1) await sleep(220);
  }
  await clearState(c.env, c.uid);
  await dbRun(c.env, 'UPDATE movies SET downloads = downloads + 1 WHERE id = ?', movie.id);
  await dbRun(c.env, 'UPDATE users SET total_downloads = total_downloads + 1 WHERE user_id = ?', c.uid);
  const msg = failed
    ? `✅ Done! Sent <b>${sent}/${parts.length}</b> parts (${failed} failed — admin notified).`
    : `✅ All <b>${sent}</b> part(s) of <b>${esc(movie.title)}</b> have been sent!`;
  await sendTo(c.env, c.chatId, msg, [[b('🎬 Back to Movie', `mv:${movie.id}`)], HOME_ROW]);
}

async function sendPart(c, movie, parts, idx) {
  if (idx < 0 || idx >= parts.length) {
    return await sendTo(c.env, c.chatId, '✅ All parts delivered!', [[b('🎬 Back to Movie', `mv:${movie.id}`)], HOME_ROW]);
  }
  const r = await copyPart(c, movie, parts[idx], parts.length, true);
  if (!r.ok) {
    return await sendTo(c.env, c.chatId, `❌ Could not deliver Part ${parts[idx].part_no}. Admin has been notified.`, [[b('⏭️ Next Part', `dlp:${movie.id}:${idx + 1}`)], HOME_ROW]);
  }
  if (idx + 1 < parts.length) {
    await sendTo(
      c.env,
      c.chatId,
      `📦 Sent Part <b>${idx + 1}/${parts.length}</b> of <b>${esc(movie.title)}</b>.`,
      [
        [b(`⏭️ Send Part ${idx + 2}/${parts.length}`, `dlp:${movie.id}:${idx + 1}`)],
        [b('📦 Send Remaining All', `dlr:${movie.id}:${idx + 1}`)],
        [b('🎬 Back to Movie', `mv:${movie.id}`)],
      ]
    );
  } else {
    await dbRun(c.env, 'UPDATE movies SET downloads = downloads + 1 WHERE id = ?', movie.id);
    await dbRun(c.env, 'UPDATE users SET total_downloads = total_downloads + 1 WHERE user_id = ?', c.uid);
    await sendTo(c.env, c.chatId, `✅ Finished! All <b>${parts.length}</b> part(s) delivered.`, [[b('🎬 Back to Movie', `mv:${movie.id}`)], HOME_ROW]);
  }
}

async function deliver(c, movie, startIdx = 0, modeOverride = null) {
  if (c.cfg.stop_downloads === '1' && !c.isAdmin) {
    return await sendTo(c.env, c.chatId, '🛑 Downloads are temporarily paused by admin. Please try again later.', [HOME_ROW]);
  }
  if (num(c.u.is_restricted) === 1 && !c.isAdmin) {
    return await sendTo(c.env, c.chatId, '🚫 Your account is restricted from downloading. Contact @' + SUPPORT_USERNAME, [HOME_ROW]);
  }
  const parts = await getParts(c, movie.id);
  if (!parts.length) {
    return await sendTo(c.env, c.chatId, `😔 No downloadable files are attached to <b>${esc(movie.title)}</b> yet. Please check back soon or contact @${SUPPORT_USERNAME}.`, [[b('🎬 Back to Movie', `mv:${movie.id}`)], HOME_ROW]);
  }
  const mode = modeOverride || c.u.delivery_mode || 'all';
  if (mode === 'one' || mode === 'part') {
    await sendPart(c, movie, parts, startIdx);
  } else {
    await deliverAll(c, movie, parts, startIdx);
  }
}

async function onDownload(c, movieId) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ? AND active = 1', movieId);
  if (!m) return await answerCb(c, 'Movie not found.', true);
  if (m.availability && m.availability !== 'available' && !c.isAdmin) {
    return await answerCb(c, 'This movie is currently unavailable.', true);
  }
  if (!(await hasAccess(c, m))) {
    await answerCb(c);
    return await buyConfirmView(c, m);
  }
  await answerCb(c, 'Starting delivery…');
  await deliver(c, m, 0);
}

async function onResume(c, movieId, startIdx) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ? AND active = 1', movieId);
  if (!m) return await answerCb(c, 'Movie not found.', true);
  if (!(await hasAccess(c, m))) return await answerCb(c, 'Access required.', true);
  await answerCb(c, 'Resuming delivery…');
  await deliver(c, m, Math.max(0, startIdx), 'all');
}

async function onNextPart(c, movieId, idx) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ? AND active = 1', movieId);
  if (!m) return await answerCb(c, 'Movie not found.', true);
  if (!(await hasAccess(c, m))) return await answerCb(c, 'Access required.', true);
  await answerCb(c);
  const parts = await getParts(c, m.id);
  await sendPart(c, m, parts, Math.max(0, idx));
}

/* ---------- Purchases & VIP Activation ---------- */
async function activateVip(env, userId, plan, method = 'wallet') {
  const u = await dbOne(env, 'SELECT * FROM users WHERE user_id = ?', userId);
  if (!u || !plan) return null;
  let newExp = -1;
  if (num(plan.days) > 0) {
    const base = num(u.vip_expires) > now() ? num(u.vip_expires) : now();
    newExp = num(u.vip_expires) === -1 ? -1 : base + num(plan.days) * 86400;
  }
  await dbRun(env, 'UPDATE users SET vip_plan = ?, vip_expires = ? WHERE user_id = ?', plan.code, newExp, userId);
  await dbRun(
    env,
    'INSERT INTO vip_purchases (user_id, plan_code, plan_name, price, method, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    userId,
    plan.code,
    plan.name,
    num(plan.price),
    method,
    now()
  );
  return newExp;
}

async function buyVipWithWallet(c, code) {
  const plan = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code = ? AND is_active = 1', code);
  if (!plan) return await show(c, '❌ Plan not found or unavailable.', [[b('👑 VIP Plans', 'vip')], BACK_HOME_ROW]);
  if (num(plan.member_limit) > 0) {
    const cnt = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE vip_plan = ? AND (vip_expires = -1 OR vip_expires > ?)', plan.code, now());
    if (num(cnt && cnt.n) >= num(plan.member_limit)) {
      return await show(c, '⚠️ This VIP plan has reached its member limit.', [[b('👑 VIP Plans', 'vip')], BACK_HOME_ROW]);
    }
  }
  const price = num(plan.price);
  if (num(c.u.balance) < price) {
    return await show(
      c,
      `❌ <b>Insufficient Balance</b>\n\nPlan: <b>${esc(plan.name)}</b>\nPrice: <b>${usd(price)}</b>\nYour Balance: <b>${usd(c.u.balance)}</b>\n\nPlease deposit funds or pay directly.`,
      [[b('💳 Pay Directly', `vipd:${plan.code}`)], [b('💰 Deposit to Wallet', 'dep')], [b('🔙 Back', `vipd:${plan.code}`)], BACK_HOME_ROW]
    );
  }
  const res = await dbRun(c.env, 'UPDATE users SET balance = balance - ? WHERE user_id = ? AND balance >= ?', price, c.uid, price);
  if (!changed(res)) return await show(c, '❌ Balance check failed. Please retry.', [[b('👑 VIP Plans', 'vip')]]);
  const exp = await activateVip(c.env, c.uid, plan, 'wallet');
  await reloadUser(c);
  await show(
    c,
    `🎉 <b>VIP Activated!</b>\n\nPlan: <b>${esc(plan.name)}</b>\nPaid: <b>${usd(price)}</b> (Wallet)\nExpires: <b>${exp === -1 ? 'Never (Lifetime)' : fmtDate(exp)}</b>\nRemaining Balance: <b>${usd(c.u.balance)}</b>`,
    [[b('🔥 Browse Latest', 'lat:1')], HOME_ROW]
  );
}

async function buyConfirmView(c, m) {
  const txt =
    `🔒 <b>Unlock Movie</b>\n\n` +
    `🎬 <b>${esc(m.title)}</b>${m.year ? ` (${m.year})` : ''}\n` +
    `💰 Price: <b>${money(c, m.price)}</b>\n` +
    `👛 Your Wallet: <b>${money(c, c.u.balance)}</b>\n\n` +
    (num(m.is_vip_free) === 1 ? `👑 <i>Free for VIP All-Access Pass members!</i>` : '');
  const kb = [];
  kb.push([b(`✅ Buy for ${usd(m.price)}`, `buy:${m.id}`)]);
  if (num(m.is_vip_free) === 1) kb.push([b('👑 Get VIP All-Access Pass', 'vip')]);
  kb.push([b('💰 Deposit Funds', 'dep')]);
  kb.push([b('🔙 Back to Movie', `mv:${m.id}`), b('🏠 Home', 'home')]);
  await show(c, txt, kb);
}

async function buyMovie(c, movieId) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ? AND active = 1', movieId);
  if (!m) return await show(c, '❌ Movie not found.', [HOME_ROW]);
  if (await hasAccess(c, m)) return await deliver(c, m, 0);
  const price = num(m.price);
  if (num(c.u.balance) < price) {
    return await show(
      c,
      `❌ <b>Insufficient Balance</b>\nMovie: <b>${esc(m.title)}</b> (${usd(price)})\nWallet: <b>${usd(c.u.balance)}</b>`,
      [[b('💰 Deposit Funds', 'dep')], [b('👑 Get VIP Pass', 'vip')], [b('🔙 Back', `mv:${m.id}`)]]
    );
  }
  const r = await dbRun(c.env, 'UPDATE users SET balance = balance - ? WHERE user_id = ? AND balance >= ?', price, c.uid, price);
  if (!changed(r)) return await show(c, '❌ Payment could not be processed.', [HOME_ROW]);
  await dbRun(c.env, 'INSERT OR IGNORE INTO orders (user_id, movie_id, price, method, created_at) VALUES (?, ?, ?, ?, ?)', c.uid, m.id, price, 'wallet', now());
  await reloadUser(c);
  await show(
    c,
    `✅ <b>Purchase Successful!</b>\n\n🎬 ${esc(m.title)}\n💰 Paid: <b>${usd(price)}</b>\n👛 Remaining Wallet: <b>${usd(c.u.balance)}</b>`,
    [[b('📥 Download Now', `dl:${m.id}`)], [b('🎬 Movie Details', `mv:${m.id}`)], HOME_ROW]
  );
}

async function packSummary(c, name) {
  const items = await dbAll(c.env, 'SELECT * FROM movies WHERE active = 1 AND status = \'published\' AND franchise = ? ORDER BY year ASC, id ASC', name);
  const unowned = [];
  let rawTotal = 0;
  for (const m of items) {
    if (!(await hasAccess(c, m))) {
      unowned.push(m);
      rawTotal += num(m.price);
    }
  }
  const discPct = Math.min(90, Math.max(0, num(c.cfg.bundle_discount, 10)));
  const finalPrice = Math.max(0, +(rawTotal * (1 - discPct / 100)).toFixed(2));
  return { items, unowned, rawTotal, discPct, finalPrice };
}

async function packView(c, idx) {
  const name = await franchiseByIndex(c, idx);
  if (!name) return await show(c, '❌ Collection not found.', [[b('💥 Collections', 'fra:1')], HOME_ROW]);
  const s = await packSummary(c, name);
  if (!s.unowned.length) {
    return await show(c, `✅ You already have access to all <b>${s.items.length}</b> movies in <b>${esc(name)}</b>!`, [[b('🔙 Back to Collection', `fr:${idx}:1`)], HOME_ROW]);
  }
  const txt =
    `📦 <b>${esc(name)} — Bundle Pack</b>\n\n` +
    `Movies Included: <b>${s.unowned.length}</b> unowned (of ${s.items.length})\n` +
    `Regular Price: <s>${usd(s.rawTotal)}</s>\n` +
    `Bundle Discount: <b>${s.discPct}% OFF</b>\n` +
    `Pack Price: <b>${usd(s.finalPrice)}</b>\n` +
    `Your Wallet: <b>${usd(c.u.balance)}</b>`;
  await show(c, txt, [
    [b(`✅ Buy Pack (${usd(s.finalPrice)})`, `fpb:${idx}`)],
    [b('💰 Deposit Funds', 'dep')],
    [b('🔙 Back', `fr:${idx}:1`), b('🏠 Home', 'home')],
  ]);
}

async function buyPack(c, idx) {
  const name = await franchiseByIndex(c, idx);
  if (!name) return await show(c, '❌ Collection not found.', [HOME_ROW]);
  const s = await packSummary(c, name);
  if (!s.unowned.length) return await show(c, await listFranchise(c, idx, 1));
  if (num(c.u.balance) < s.finalPrice) {
    return await show(c, `❌ Insufficient balance.\nNeeded: <b>${usd(s.finalPrice)}</b>\nWallet: <b>${usd(c.u.balance)}</b>`, [[b('💰 Deposit Funds', 'dep')], [b('🔙 Back', `fr:${idx}:1`)]]);
  }
  const r = await dbRun(c.env, 'UPDATE users SET balance = balance - ? WHERE user_id = ? AND balance >= ?', s.finalPrice, c.uid, s.finalPrice);
  if (!changed(r)) return await show(c, '❌ Payment failed.', [HOME_ROW]);
  const per = s.unowned.length ? +(s.finalPrice / s.unowned.length).toFixed(2) : 0;
  for (const m of s.unowned) {
    await dbRun(c.env, 'INSERT OR IGNORE INTO orders (user_id, movie_id, price, method, created_at) VALUES (?, ?, ?, ?, ?)', c.uid, m.id, per, 'bundle', now());
  }
  await reloadUser(c);
  await show(
    c,
    `🎉 <b>Bundle Unlocked!</b>\n<b>${esc(name)}</b> — ${s.unowned.length} movie(s) added to your Library.\nPaid: <b>${usd(s.finalPrice)}</b>`,
    [[b('📂 Open Library', 'lib:1')], [b('💥 Back to Collection', `fr:${idx}:1`)], HOME_ROW]
  );
}

/* ---------- Wishlist ---------- */
async function toggleWishlist(c, movieId, add) {
  if (add) {
    await dbRun(c.env, 'INSERT OR IGNORE INTO wishlist (user_id, movie_id, added_at) VALUES (?, ?, ?)', c.uid, movieId, now());
    await answerCb(c, 'Saved to Wishlist!');
  } else {
    await dbRun(c.env, 'DELETE FROM wishlist WHERE user_id = ? AND movie_id = ?', c.uid, movieId);
    await answerCb(c, 'Removed from Wishlist.');
  }
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ? AND active = 1', movieId);
  if (m) await show(c, await movieView(c, m.id, 'lat.1'));
}

/* ---------- Fuzzy Search ---------- */
async function promptSearch(c) {
  await setState(c.env, c.uid, 'search', {});
  await show(
    c,
    `🔍 <b>Movie Search</b>\n\nSend the <b>movie name</b> (or part of it) you want to find.\nExample: <code>Inception</code>, <code>Interstellar</code>, <code>Oppenheimer</code>\n\n<i>Send /cancel to exit.</i>`,
    [[b('⚙️ Open Filters', 'setm')], BACK_HOME_ROW]
  );
}

async function listSearch(c, query, page = 1) {
  const q = String(query || '').trim();
  if (!q) return await promptSearch(c);
  const like = `%${q}%`;
  const r = await renderGridList(c, {
    title: `🔍 Results for "${esc(q)}"`,
    where: "(m.title LIKE ? OR m.original_title LIKE ? OR m.franchise LIKE ? OR m.director LIKE ? OR m.cast_crew LIKE ? OR m.imdb_id LIKE ?)",
    args: [like, like, like, like, like, like],
    order: 'm.is_pinned DESC, m.downloads DESC, m.id DESC',
    page,
    base: 'sr',
    backRow: HOME_ROW,
  });
  return await show(c, r);
}

async function runSearch(c, raw) {
  const q = String(raw || '').trim().slice(0, 120);
  if (!q) return await promptSearch(c);
  let hist = parseJson(c.u.search_history, []);
  if (!Array.isArray(hist)) hist = [];
  hist = [q, ...hist.filter((x) => x.toLowerCase() !== q.toLowerCase())].slice(0, 12);
  await dbRun(c.env, 'UPDATE users SET search_history = ? WHERE user_id = ?', JSON.stringify(hist), c.uid);
  await setState(c.env, c.uid, 'search_last', { q });

  const like = `%${q}%`;
  const cntRow = await dbOne(
    c.env,
    "SELECT COUNT(*) AS n FROM movies WHERE active = 1 AND status = 'published' AND (title LIKE ? OR original_title LIKE ? OR franchise LIKE ? OR director LIKE ? OR cast_crew LIKE ? OR imdb_id LIKE ?)",
    like, like, like, like, like, like
  );
  if (num(cntRow && cntRow.n) > 0) {
    return await listSearch(c, q, 1);
  }
  const sug = await fuzzySuggestMovies(c.env, q, 9);
  if (sug.length) {
    const kb = [];
    for (let i = 0; i < sug.length; i += 3) {
      kb.push(sug.slice(i, i + 3).map((m) => b(movieBtnLabel(m), `mv:${m.id}`)));
    }
    kb.push([b('📝 Request This Movie', 'req')]);
    kb.push([b('🔍 Search Again', 'sq'), b('🏠 Home', 'home')]);
    return await sendTo(
      c.env,
      c.chatId,
      `🔍 No exact match for <b>${esc(q)}</b>.\n\nDid you mean one of these?`,
      kb
    );
  }
  await sendTo(
    c.env,
    c.chatId,
    `🔍 No movie found for <b>${esc(q)}</b>.\n\nYou can request it and our team will try to add it!`,
    [[b('📝 Request This Movie', 'req')], [b('🔍 Search Again', 'sq'), b('🏠 Home', 'home')]]
  );
}

/* ---------- Movie Request ---------- */
async function saveMovieRequest(c, m) {
  if (c.cfg.stop_requests === '1' && !c.isAdmin) {
    await clearState(c.env, c.uid);
    return await sendTo(c.env, c.chatId, '🛑 Movie requests are temporarily paused by admin.', [HOME_ROW]);
  }
  const text = String((m.photo ? m.caption : m.text) || '').trim().slice(0, 300);
  const photo = m.photo && m.photo.length ? m.photo[m.photo.length - 1].file_id : null;
  if (!text) {
    return await sendTo(c.env, c.chatId, 'Please send the <b>movie name and release year</b> (poster photo optional).');
  }
  const yrMatch = text.match(/\b(19\d{2}|20\d{2})\b/);
  const yr = yrMatch ? parseInt(yrMatch[1], 10) : null;
  const r = await dbRun(
    c.env,
    "INSERT INTO movie_requests (user_id, request_text, year, poster, status, priority, created_at, updated_at) VALUES (?, ?, ?, ?, 'pending', 'normal', ?, ?)",
    c.uid, text, yr, photo, now(), now()
  );
  const reqId = (r && r.meta && r.meta.last_row_id) || 0;
  await clearState(c.env, c.uid);
  await sendTo(
    c.env,
    c.chatId,
    `✅ <b>Request Submitted!</b> (#${reqId})\n\n🎬 ${esc(text)}\n\nOur team will review it shortly. You'll be notified when its status changes.`,
    [[b('🏠 Home', 'home')]]
  );
  const admins = await dbAll(c.env, 'SELECT user_id FROM admins WHERE is_active = 1');
  const notifyIds = new Set(admins.map((a) => String(a.user_id)));
  if (c.env.ADMIN_ID) notifyIds.add(String(c.env.ADMIN_ID).trim());
  const msgText =
    `📨 <b>New Movie Request #${reqId}</b>\n` +
    `From: ${esc(c.u.first_name || 'User')}${c.u.username ? ` (@${esc(c.u.username)})` : ''} [<code>${c.uid}</code>]\n` +
    `Request: <b>${esc(text)}</b>${yr ? ` (${yr})` : ''}`;
  const admKb = [[b('✅ Mark Added', `adm:rqs:${reqId}:added`), b('❌ Reject', `adm:rqs:${reqId}:rejected`)], [b('📨 View Request', `adm:rqv:${reqId}`)]];
  for (const id of notifyIds) {
    try {
      if (photo) await sendPhotoTo(c.env, id, photo, msgText, admKb);
      else await sendTo(c.env, id, msgText, admKb);
    } catch (e) {}
  }
}

/* ---------- Deposits & Payment Methods ---------- */
function configuredMethods(cfg) {
  return PAY_METHODS.filter((pm) => cfg[pm.key] && String(cfg[pm.key]).trim() !== '');
}

async function depositMethodsView(c) {
  if (c.cfg.stop_payments === '1' && !c.isAdmin) {
    return await show(c, '🛑 Payments & deposits are temporarily paused by admin.', [BACK_HOME_ROW]);
  }
  const methods = configuredMethods(c.cfg);
  if (!methods.length) {
    return await show(c, `💳 No payment methods are configured yet.\nPlease contact @${SUPPORT_USERNAME}.`, [BACK_HOME_ROW]);
  }
  const kb = [];
  for (let i = 0; i < methods.length; i += 2) {
    kb.push(methods.slice(i, i + 2).map((pm) => b(pm.label, `pm:${pm.id}:wallet:0`)));
  }
  kb.push(BACK_HOME_ROW);
  await show(
    c,
    `💰 <b>Deposit to Wallet</b>\n\nWallet Balance: <b>${money(c, c.u.balance)}</b>\nMin Deposit: <b>${usd(num(c.cfg.min_deposit, 1))}</b>\n\nChoose a payment method:`,
    kb
  );
}

async function vipMethodsView(c, planCode) {
  if (c.cfg.stop_payments === '1' && !c.isAdmin) {
    return await show(c, '🛑 Payments are temporarily paused by admin.', [[b('👑 VIP Plans', 'vip')], BACK_HOME_ROW]);
  }
  const plan = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code = ? AND is_active = 1', planCode);
  if (!plan) return await show(c, '❌ Plan not found.', [[b('👑 VIP Plans', 'vip')]]);
  const methods = configuredMethods(c.cfg);
  const kb = [[b(`👛 Pay with Wallet (${usd(plan.price)})`, `vipw:${plan.code}`)]];
  for (let i = 0; i < methods.length; i += 2) {
    kb.push(methods.slice(i, i + 2).map((pm) => b(pm.label, `pm:${pm.id}:vip:${plan.code}`)));
  }
  kb.push([b('🔙 Back to Plans', 'vip'), b('🏠 Home', 'home')]);
  await show(
    c,
    `👑 <b>${esc(plan.name)}</b>\nPrice: <b>${money(c, plan.price)}</b>\nYour Wallet: <b>${money(c, c.u.balance)}</b>\n\nChoose how to pay:`,
    kb
  );
}

async function showPaymentDetails(c, methodId, purpose, planCode) {
  const pm = payMethod(methodId);
  if (!pm) return await answerCb(c, 'Invalid method.', true);
  const addr = c.cfg[pm.key] || '';
  if (!addr) return await answerCb(c, 'Method not configured.', true);
  let targetUsd = 0;
  let extra = '';
  if (purpose === 'vip') {
    const plan = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code = ?', planCode);
    if (plan) {
      targetUsd = num(plan.price);
      extra = `\nPlan: <b>${esc(plan.name)}</b> (${usd(targetUsd)})`;
    }
  }
  const rate = pm.cur === 'BDT' ? num(c.cfg.rate_bdt, 120) : pm.cur === 'INR' ? num(c.cfg.rate_inr, 84) : 1;
  const localAmt = targetUsd ? ` ≈ <b>${(targetUsd * rate).toFixed(pm.cur === 'USD' ? 2 : 0)} ${pm.cur}</b>` : '';
  await setState(c.env, c.uid, 'dep_proof', { method: pm.id, purpose, planCode: planCode || null, cur: pm.cur, targetUsd });
  const text =
    `💳 <b>${esc(pm.label)} Payment</b>${extra}${localAmt}\n\n` +
    `Send payment to:\n<code>${esc(addr)}</code>\n\n` +
    (pm.cur === 'BDT' ? `Rate: 1 USD = ${rate} BDT\n` : pm.cur === 'INR' ? `Rate: 1 USD = ${rate} INR\n` : '') +
    `Then send your proof in ONE message as:\n<code>AMOUNT TXID</code>\nExample: <code>${pm.cur === 'BDT' ? '600' : '5'} ABC123XYZ789</code>\n\n<i>Send /cancel to cancel.</i>`;
  const qr = c.cfg[pm.key + '_qr'];
  if (qr) {
    await sendPhotoTo(c.env, c.chatId, qr, text, [[b('❌ Cancel', 'home')]]);
  } else {
    await show(c, text, [[b('❌ Cancel', 'home')]]);
  }
}

async function submitDeposit(c, st, raw) {
  const txt = String(raw || '').trim();
  const parts = txt.split(/\s+/);
  if (parts.length < 2) {
    return await sendTo(c.env, c.chatId, '⚠️ Please send in format: <code>AMOUNT TXID</code>\nExample: <code>10 TXN123456789</code>');
  }
  const amt = num(parts[0].replace(/[^0-9.]/g, ''), 0);
  const txid = parts.slice(1).join('').slice(0, 80);
  if (amt <= 0 || txid.length < 3) {
    return await sendTo(c.env, c.chatId, '⚠️ Invalid amount or TxID. Please try again: <code>AMOUNT TXID</code>');
  }
  const cur = st.cur || 'USD';
  const rate = cur === 'BDT' ? num(c.cfg.rate_bdt, 120) : cur === 'INR' ? num(c.cfg.rate_inr, 84) : 1;
  const amtUsd = cur === 'USD' ? +amt.toFixed(2) : +(amt / rate).toFixed(2);
  if (st.purpose === 'wallet' && amtUsd < num(c.cfg.min_deposit, 1)) {
    return await sendTo(c.env, c.chatId, `⚠️ Minimum deposit is <b>${usd(num(c.cfg.min_deposit, 1))}</b> (you entered ≈ ${usd(amtUsd)}).`);
  }
  const dup = await dbOne(c.env, "SELECT id FROM deposits WHERE method = ? AND txid = ? AND status IN ('pending','approved')", st.method, txid);
  if (dup) {
    return await sendTo(c.env, c.chatId, '⚠️ This Transaction ID was already submitted. Contact @' + SUPPORT_USERNAME + ' if you need help.');
  }
  const r = await dbRun(
    c.env,
    "INSERT INTO deposits (user_id, method, amount, amount_usd, currency, txid, purpose, plan_code, status, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)",
    c.uid, st.method, amt, amtUsd, cur, txid, st.purpose || 'wallet', st.planCode || null, now()
  );
  const depId = (r && r.meta && r.meta.last_row_id) || 0;
  await clearState(c.env, c.uid);
  await sendTo(
    c.env,
    c.chatId,
    `✅ <b>Payment Submitted!</b> (#${depId})\n\nMethod: ${esc(payMethod(st.method).label)}\nAmount: <b>${amt} ${cur}</b> (≈ ${usd(amtUsd)})\nTxID: <code>${esc(txid)}</code>\n\nOur admin will verify and approve shortly.`,
    [HOME_ROW]
  );
  const admins = await dbAll(c.env, 'SELECT user_id FROM admins WHERE is_active = 1');
  const notifyIds = new Set(admins.map((a) => String(a.user_id)));
  if (c.env.ADMIN_ID) notifyIds.add(String(c.env.ADMIN_ID).trim());
  const admMsg =
    `💳 <b>New Deposit #${depId}</b>\n` +
    `User: ${esc(c.u.first_name || 'User')} [<code>${c.uid}</code>]\n` +
    `Method: <b>${esc(payMethod(st.method).label)}</b>\n` +
    `Amount: <b>${amt} ${cur}</b> (≈ <b>${usd(amtUsd)}</b>)\n` +
    `TxID: <code>${esc(txid)}</code>\n` +
    `Purpose: <b>${esc(st.purpose || 'wallet')}${st.planCode ? ` (${esc(st.planCode)})` : ''}</b>`;
  const admKb = [[b('✅ Approve', `adm:dep:${depId}:ok`), b('❌ Reject', `adm:dep:${depId}:no`)]];
  for (const id of notifyIds) {
    try { await sendTo(c.env, id, admMsg, admKb); } catch (e) {}
  }
}

async function resolveDeposit(c, depId, approve) {
  const dep = await dbOne(c.env, 'SELECT * FROM deposits WHERE id = ?', depId);
  if (!dep) return { ok: false, msg: 'Deposit not found.' };
  if (dep.status !== 'pending') return { ok: false, msg: `Already ${dep.status}.` };
  if (!approve) {
    await dbRun(c.env, "UPDATE deposits SET status = 'rejected', resolved_at = ? WHERE id = ?", now(), depId);
    await logAudit(c, 'REJECT_DEPOSIT', 'deposit', depId, `User ${dep.user_id} ${dep.amount} ${dep.currency}`);
    if (c.cfg.notify_payment !== '0') {
      try { await sendTo(c.env, dep.user_id, `❌ Your payment <b>#${depId}</b> (${dep.amount} ${dep.currency}, TxID: <code>${esc(dep.txid)}</code>) was rejected. Contact @${SUPPORT_USERNAME} if needed.`); } catch (e) {}
    }
    return { ok: true, msg: `Deposit #${depId} rejected.` };
  }
  await dbRun(c.env, "UPDATE deposits SET status = 'approved', resolved_at = ? WHERE id = ?", now(), depId);
  let detail = '';
  if (dep.purpose === 'vip' && dep.plan_code) {
    const plan = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code = ?', dep.plan_code);
    if (plan) {
      const exp = await activateVip(c.env, dep.user_id, plan, dep.method);
      detail = `VIP ${plan.name} activated (${exp === -1 ? 'Lifetime' : fmtDate(exp)})`;
    } else {
      await dbRun(c.env, 'UPDATE users SET balance = balance + ? WHERE user_id = ?', num(dep.amount_usd), dep.user_id);
      detail = `Credited ${usd(dep.amount_usd)} (plan missing)`;
    }
  } else {
    await dbRun(c.env, 'UPDATE users SET balance = balance + ? WHERE user_id = ?', num(dep.amount_usd), dep.user_id);
    detail = `Credited ${usd(dep.amount_usd)}`;
  }
  if (c.cfg.ref_enabled === '1') {
    const u = await dbOne(c.env, 'SELECT * FROM users WHERE user_id = ?', dep.user_id);
    if (u && num(u.referred_by) > 0 && num(u.ref_paid) === 0) {
      const bonus = num(c.cfg.ref_bonus, 0.25);
      await dbRun(c.env, 'UPDATE users SET ref_paid = 1 WHERE user_id = ?', u.user_id);
      await dbRun(c.env, 'UPDATE users SET balance = balance + ?, referral_earned = referral_earned + ? WHERE user_id = ?', bonus, bonus, u.referred_by);
      try { await sendTo(c.env, u.referred_by, `🎁 <b>Referral Bonus!</b> You earned <b>${usd(bonus)}</b> from your invited friend's first deposit.`); } catch (e) {}
    }
  }
  await logAudit(c, 'APPROVE_DEPOSIT', 'deposit', depId, `User ${dep.user_id} | ${detail}`);
  if (c.cfg.notify_payment !== '0') {
    try { await sendTo(c.env, dep.user_id, `✅ <b>Payment Approved!</b> (#${depId})\n${esc(detail)}\nThank you for your support!`); } catch (e) {}
  }
  return { ok: true, msg: `Deposit #${depId} approved — ${detail}.` };
}

/* ---------- Promo / Gift Codes ---------- */
async function redeemCode(c, raw) {
  const code = String(raw || '').trim().toUpperCase();
  if (!code) return await sendTo(c.env, c.chatId, '⚠️ Please enter a valid promo code.');
  const cp = await dbOne(c.env, 'SELECT * FROM coupons WHERE code = ? AND active = 1', code);
  if (!cp) return await sendTo(c.env, c.chatId, '❌ Invalid or expired promo code.', [HOME_ROW]);
  if (num(cp.used_count) >= num(cp.max_uses)) return await sendTo(c.env, c.chatId, '⚠️ This promo code has reached its usage limit.', [HOME_ROW]);
  const used = await dbOne(c.env, 'SELECT code FROM coupon_uses WHERE code = ? AND user_id = ?', code, c.uid);
  if (used) return await sendTo(c.env, c.chatId, '⚠️ You already redeemed this code.', [HOME_ROW]);
  await dbRun(c.env, 'INSERT INTO coupon_uses (code, user_id, used_at) VALUES (?, ?, ?)', code, c.uid, now());
  await dbRun(c.env, 'UPDATE coupons SET used_count = used_count + 1 WHERE code = ?', code);
  let msg = '';
  if (cp.type === 'vip') {
    const days = num(cp.vip_days, 7);
    const base = num(c.u.vip_expires) > now() ? num(c.u.vip_expires) : now();
    const newExp = num(c.u.vip_expires) === -1 ? -1 : base + days * 86400;
    await dbRun(c.env, "UPDATE users SET vip_plan = 'promo', vip_expires = ? WHERE user_id = ?", newExp, c.uid);
    msg = `👑 Added <b>${days} days</b> of VIP access! Expires: <b>${newExp === -1 ? 'Lifetime' : fmtDate(newExp)}</b>`;
  } else {
    const val = num(cp.value, 0);
    await dbRun(c.env, 'UPDATE users SET balance = balance + ? WHERE user_id = ?', val, c.uid);
    msg = `💰 Added <b>${usd(val)}</b> to your wallet!`;
  }
  await clearState(c.env, c.uid);
  await sendTo(c.env, c.chatId, `🎁 <b>Code Redeemed!</b> (<code>${esc(code)}</code>)\n${msg}`, [HOME_ROW]);
}

/* ---------- Resumable Broadcast Engine ---------- */
async function startBroadcast(c, payload) {
  const aud = payload.aud || 'all';
  let where = 'is_banned = 0';
  if (aud === 'vip') where += ` AND (vip_expires = -1 OR vip_expires > ${now()})`;
  else if (aud === 'free') where += ` AND vip_expires != -1 AND vip_expires <= ${now()}`;
  else if (aud === 'active') where += ` AND last_seen >= ${now() - 30 * 86400}`;
  else if (aud === 'inactive') where += ` AND last_seen < ${now() - 30 * 86400}`;
  else if (aud === 'alerts') where += ' AND alerts = 1';
  let totalRow;
  if (aud === 'selected' && Array.isArray(payload.userIds) && payload.userIds.length) {
    totalRow = { n: payload.userIds.length };
  } else {
    totalRow = await dbOne(c.env, `SELECT COUNT(*) AS n FROM users WHERE ${where}`);
  }
  const job = {
    aud,
    where,
    userIds: payload.userIds || null,
    kind: payload.kind || 'text',
    text: payload.text || '',
    fileId: payload.fileId || '',
    btnText: payload.btnText || '',
    btnUrl: payload.btnUrl || '',
    offset: 0,
    sent: 0,
    failed: 0,
    total: num(totalRow && totalRow.n),
    startedAt: now(),
    status: 'running',
  };
  await setCfg(c.env, 'bc_job', JSON.stringify(job));
  await logAudit(c, 'BROADCAST_START', 'broadcast', aud, `Target ${job.total} users (${job.kind})`);
  return await runBroadcast(c);
}

async function runBroadcast(c) {
  const raw = c.cfg.bc_job || (await loadCfg(c.env)).bc_job;
  const job = parseJson(raw, null);
  if (!job || job.status !== 'running') {
    return await show(c, 'ℹ️ No active broadcast job.', [[b('📢 Broadcast Panel', 'adm:bc')], [b('🛠 Admin Home', 'adm:home')]]);
  }
  const startMs = Date.now();
  const BUDGET = 18000;
  const kb = job.btnText && job.btnUrl ? [[ub(job.btnText, job.btnUrl)]] : null;
  let batch = [];
  if (job.aud === 'selected' && Array.isArray(job.userIds)) {
    batch = job.userIds.slice(job.offset, job.offset + 80).map((id) => ({ user_id: id }));
  } else {
    batch = await dbAll(c.env, `SELECT user_id FROM users WHERE ${job.where} ORDER BY user_id ASC LIMIT 80 OFFSET ?`, job.offset);
  }
  for (const row of batch) {
    if (Date.now() - startMs > BUDGET) break;
    let r;
    if (job.kind === 'photo' && job.fileId) r = await sendPhotoTo(c.env, row.user_id, job.fileId, job.text, kb);
    else if (job.kind === 'video' && job.fileId) {
      r = await tg(c.env, 'sendVideo', { chat_id: row.user_id, video: job.fileId, caption: cut(job.text, 1000), parse_mode: 'HTML', ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
    } else if (job.kind === 'document' && job.fileId) {
      r = await tg(c.env, 'sendDocument', { chat_id: row.user_id, document: job.fileId, caption: cut(job.text, 1000), parse_mode: 'HTML', ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
    } else {
      r = await sendTo(c.env, row.user_id, job.text, kb);
    }
    if (r && r.ok) job.sent++;
    else job.failed++;
    job.offset++;
    await sleep(40);
  }
  const done = job.offset >= job.total || batch.length === 0;
  if (done) {
    job.status = 'done';
    await delCfg(c.env, 'bc_job');
    await logAudit(c, 'BROADCAST_DONE', 'broadcast', job.aud, `Sent ${job.sent}, Failed ${job.failed}`);
    return await sendTo(
      c.env,
      c.chatId,
      `✅ <b>Broadcast Completed!</b>\nAudience: <b>${esc(job.aud)}</b>\nSent: <b>${job.sent}</b> | Failed: <b>${job.failed}</b> | Total: <b>${job.total}</b>`,
      [[b('📢 Broadcast Panel', 'adm:bc')], [b('🛠 Admin Home', 'adm:home')]]
    );
  }
  await setCfg(c.env, 'bc_job', JSON.stringify(job));
  await sendTo(
    c.env,
    c.chatId,
    `⏸️ <b>Broadcast In Progress</b>\nProgress: <b>${job.offset}/${job.total}</b>\nSent: ${job.sent} | Failed: ${job.failed}\nTap below to continue.`,
    [[b('▶️ Resume Broadcast', 'adm:bcrun')], [b('🛑 Cancel Broadcast', 'adm:bcstop')]]
  );
}

/* ============================================================
   PART 4: COMPLETE ADMIN CONTROL PANEL (English, RBAC, 15 Modules)
   ============================================================ */

function denyAdmin(c, perm) {
  return show(c, `⛔ <b>Access Denied</b>\nYour role (<code>${esc(c.adminRole || 'none')}</code>) lacks permission: <code>${esc(perm)}</code>.`, [[b('🛠 Admin Home', 'adm:home')]]);
}

async function adminHomeView(c) {
  if (!c.isAdmin) return await sendTo(c.env, c.chatId, '⛔ Admin access only.');
  const roleLabel = ROLE_LABELS[c.adminRole] || c.adminRole;
  const txt =
    `🛡️ <b>ADMIN CONTROL CENTER</b>\n` +
    `Role: <b>${esc(roleLabel)}</b> | ID: <code>${c.uid}</code>\n` +
    `Maintenance: ${c.cfg.maintenance_mode === '1' ? '🟠 ON' : '🟢 OFF'}\n\n` +
    `Select a module below:`;
  const kb = [
    [b('📊 Dashboard', 'adm:dash'), b('🎬 Movie Management', 'adm:mv:1')],
    [b('📁 File & Media', 'adm:fm:1'), b('👥 User Management', 'adm:us:1')],
    [b('👑 VIP & Membership', 'adm:vip'), b('💳 Payments', 'adm:pay:p')],
    [b('📨 Movie Requests', 'adm:rq:p:1'), b('🔗 Referrals', 'adm:ref')],
    [b('📢 Broadcast', 'adm:bc'), b('⚙️ Bot Config', 'adm:cfg')],
    [b('📈 Analytics', 'adm:an'), b('🛡️ Security & Roles', 'adm:sec')],
    [b('🗄️ Database & Backup', 'adm:db'), b('📜 Activity Logs', 'adm:lg:1')],
    [b('ℹ️ Bot Info & Health', 'adm:inf'), b('🔍 Global Search', 'adm:gs')],
    [b('🏠 Back to Main Menu', 'home')],
  ];
  await show(c, txt, kb);
}

/* ---------- 1. Dashboard ---------- */
async function adminDashView(c) {
  if (!can(c, 'dashboard')) return await denyAdmin(c, 'dashboard');
  const todayStart = Math.floor(new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z').getTime() / 1000);
  const t0 = Date.now();
  const [tu, au, nu, tm, tf, tv, ev, pr, pp, tr] = await Promise.all([
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users'),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE last_seen >= ?', now() - 7 * 86400),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE joined_at >= ?', todayStart),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM movies WHERE active = 1'),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts'),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE vip_expires = -1 OR vip_expires > ?', now()),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE vip_expires > 0 AND vip_expires <= ?', now()),
    dbOne(c.env, "SELECT COUNT(*) AS n FROM movie_requests WHERE status = 'pending'"),
    dbOne(c.env, "SELECT COUNT(*) AS n FROM deposits WHERE status = 'pending'"),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE referred_by > 0'),
  ]);
  const dbMs = Date.now() - t0;
  const txt =
    `📊 <b>DASHBOARD — Live Overview</b>\n\n` +
    `👥 Total Users: <b>${num(tu && tu.n)}</b> (Active 7d: <b>${num(au && au.n)}</b>)\n` +
    `🆕 New Users Today: <b>${num(nu && nu.n)}</b>\n` +
    `🎬 Total Movies: <b>${num(tm && tm.n)}</b>\n` +
    `📁 Total Movie Files: <b>${num(tf && tf.n)}</b>\n` +
    `👑 Active VIP Members: <b>${num(tv && tv.n)}</b>\n` +
    `⏳ Expired Memberships: <b>${num(ev && ev.n)}</b>\n` +
    `📨 Pending Requests: <b>${num(pr && pr.n)}</b>\n` +
    `💳 Pending Payments: <b>${num(pp && pp.n)}</b>\n` +
    `🔗 Total Referrals: <b>${num(tr && tr.n)}</b>\n\n` +
    `⏱️ Bot Uptime: <b>${fmtUptime()}</b>\n` +
    `🗄️ Database Status: <b>Online (${dbMs}ms)</b>\n` +
    `🛠️ Maintenance: <b>${c.cfg.maintenance_mode === '1' ? 'ON' : 'OFF'}</b>`;
  const kb = [
    [b('➕ Add Movie', 'adm:mvadd'), b('👤 Find User', 'adm:usfind')],
    [b('👑 Grant VIP', 'adm:vipgr'), b('📢 Send Broadcast', 'adm:bc')],
    [b('📨 Pending Requests', 'adm:rq:p:1'), b('🛠️ Maintenance', 'adm:cfg:maint')],
    [b('🔄 Refresh', 'adm:dash'), b('🔙 Admin Home', 'adm:home')],
  ];
  await show(c, txt, kb);
}

/* ---------- 2. Movie Management ---------- */
async function adminMoviesView(c, page = 1, showDeleted = false) {
  if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
  const limit = 10;
  const activeVal = showDeleted ? 0 : 1;
  const cntRow = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movies WHERE active = ?', activeVal);
  const total = num(cntRow && cntRow.n);
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await dbAll(
    c.env,
    'SELECT id, title, year, is_featured, is_pinned, status, total_parts, price FROM movies WHERE active = ? ORDER BY is_pinned DESC, id DESC LIMIT ? OFFSET ?',
    activeVal, limit, (p - 1) * limit
  );
  let txt = showDeleted
    ? `🗑️ <b>Deleted Movies (${total})</b> — Page ${p}/${pages}\n\n`
    : `🎬 <b>Movie Management (${total})</b> — Page ${p}/${pages}\n\n`;
  if (!rows.length) txt += '<i>No movies found in this list.</i>';
  const kb = [];
  if (!showDeleted) {
    kb.push([b('➕ Add Movie', 'adm:mvadd'), b('📥 Bulk Import', 'adm:mvbulk')]);
    kb.push([b('🔍 Search Movie', 'adm:mvfind'), b('🗑️ Deleted Bin', 'adm:mvbin:1')]);
  } else {
    kb.push([b('🎬 Active Movies', 'adm:mv:1')]);
  }
  for (const m of rows) {
    const badge = (m.is_pinned ? '📌' : '') + (m.is_featured ? '⭐' : '') + (m.status === 'hidden' ? '🙈' : '');
    kb.push([b(`${badge}#${m.id} ${cut(m.title, 28)} (${m.year || '?'}) • ${m.total_parts}f`, showDeleted ? `adm:mvres:${m.id}` : `adm:mvv:${m.id}`)]);
  }
  const nav = pager(p, pages, showDeleted ? 'adm:mvbin' : 'adm:mv');
  if (nav.length) kb.push(nav);
  kb.push([b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

async function adminMovieDetailView(c, movieId) {
  if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ?', movieId);
  if (!m) return await show(c, '❌ Movie not found.', [[b('🔙 Movies', 'adm:mv:1')]]);
  const pc = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts WHERE movie_id = ?', m.id);
  const txt =
    `🎬 <b>#${m.id} ${esc(m.title)}</b> (${m.year || '—'})\n` +
    `Status: <b>${esc(m.status || 'published')}</b> | Avail: <b>${esc(m.availability || 'available')}</b> | Active: <b>${m.active ? 'Yes' : 'Deleted'}</b>\n` +
    `Featured: ${m.is_featured ? '⭐ Yes' : 'No'} | Pinned: ${m.is_pinned ? '📌 Yes' : 'No'} | VIP Free: ${m.is_vip_free ? 'Yes' : 'No'}\n` +
    `Price: <b>${usd(m.price)}</b> | Parts: <b>${num(pc && pc.n)}</b> | Downloads: <b>${num(m.downloads)}</b> | Views: <b>${num(m.views)}</b>\n` +
    (m.imdb_rating ? `IMDb: <b>${m.imdb_rating}</b> (${esc(m.imdb_id || '—')}) | TMDb: ${esc(m.tmdb_id || '—')}\n` : '') +
    (m.genres ? `Genres: ${esc(m.genres)}\n` : '') +
    (m.industry ? `Industry: ${esc(m.industry)}\n` : '') +
    (m.language ? `Language: ${esc(m.language)}\n` : '') +
    (m.quality_tags || m.quality ? `Quality: ${esc(m.quality_tags || m.quality)}\n` : '') +
    (m.franchise ? `Collection: ${esc(m.franchise)}\n` : '') +
    (m.tags ? `Tags: ${esc(m.tags)}\n` : '') +
    (m.director ? `Director: ${esc(m.director)}\n` : '') +
    (m.runtime ? `Runtime: ${esc(m.runtime)}\n` : '') +
    (m.overview ? `\n<i>${esc(cut(m.overview, 260))}</i>` : '');
  const kb = [
    [b('✏️ Edit Fields', `adm:mve:${m.id}`), b('📁 Manage Files', `adm:mvf:${m.id}`)],
    [b('🎭 Meta Pickers', `adm:mvm:${m.id}`), b('🖼️ Set Poster', `adm:mvef:${m.id}:poster`)],
    [b(m.is_featured ? '☆ Unfeature' : '⭐ Feature', `adm:mvt:${m.id}:feat`), b(m.is_pinned ? '📍 Unpin' : '📌 Pin', `adm:mvt:${m.id}:pin`)],
    [b(m.status === 'hidden' ? '👁 Unhide' : '🙈 Hide', `adm:mvt:${m.id}:hide`), b('📋 Duplicate', `adm:mvdup:${m.id}`)],
    [b(m.is_vip_free ? '🔒 Paid Only' : '👑 VIP Free', `adm:mvt:${m.id}:vipf`), b('🗑️ Delete', `adm:mvdelc:${m.id}`)],
    [b('👁 Preview User Card', `mv:${m.id}`)],
    [b('🔙 Movies List', 'adm:mv:1'), b('🛠 Admin Home', 'adm:home')],
  ];
  await show(c, txt, kb);
}

async function adminMovieEditFieldsView(c, movieId) {
  if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
  const fields = [
    ['title', 'Title'], ['original_title', 'Orig Title'],
    ['year', 'Year'], ['release_date', 'Rel Date'],
    ['price', 'Price USD'], ['size_text', 'Size Text'],
    ['imdb_id', 'IMDb ID'], ['imdb_rating', 'IMDb Rate'],
    ['tmdb_id', 'TMDb ID'], ['runtime', 'Runtime'],
    ['director', 'Director'], ['cast_crew', 'Cast/Crew'],
    ['country', 'Country'], ['franchise', 'Collection'],
    ['trailer_url', 'Trailer URL'], ['codec', 'Codec'],
    ['subtitles', 'Subtitles'], ['audio', 'Audio Desc'],
    ['overview', 'Overview'], ['availability', 'Availability'],
    ['backdrop', 'Backdrop ID'], ['tags', 'Tags CSV'],
  ];
  const kb = [];
  for (let i = 0; i < fields.length; i += 2) {
    kb.push(fields.slice(i, i + 2).map(([k, label]) => b(`✏️ ${label}`, `adm:mvef:${movieId}:${k}`)));
  }
  kb.push([b('🔙 Back to Movie', `adm:mvv:${movieId}`)]);
  await show(c, `✏️ <b>Edit Movie #${movieId}</b>\nChoose the field to update:`, kb);
}

async function adminMovieMetaView(c, movieId) {
  if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
  const m = await dbOne(c.env, 'SELECT id, title, genres, industry, language, quality_tags, tags FROM movies WHERE id = ?', movieId);
  if (!m) return await show(c, '❌ Movie not found.', [[b('🔙 Movies', 'adm:mv:1')]]);
  const txt =
    `🎭 <b>Metadata Pickers — #${m.id} ${esc(m.title)}</b>\n\n` +
    `• Genres: ${esc(m.genres || '—')}\n` +
    `• Industry: ${esc(m.industry || '—')}\n` +
    `• Language: ${esc(m.language || '—')}\n` +
    `• Quality Tags: ${esc(m.quality_tags || '—')}\n` +
    `• Special Tags: ${esc(m.tags || '—')}`;
  await show(c, txt, [
    [b('🎭 Genres', `adm:mvmp:${m.id}:genres`), b('🌍 Industry', `adm:mvmp:${m.id}:industry`)],
    [b('🗣️ Language', `adm:mvmp:${m.id}:language`), b('🎞️ Qualities', `adm:mvmp:${m.id}:quality_tags`)],
    [b('🏆 IMDb/Award Tags', `adm:mvmp:${m.id}:tags`)],
    [b('🔙 Back to Movie', `adm:mvv:${m.id}`)],
  ]);
}

async function adminMovieMetaPickList(c, movieId, field) {
  if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
  const m = await dbOne(c.env, `SELECT id, ${field} AS val FROM movies WHERE id = ?`, movieId);
  if (!m) return;
  const catalog = {
    genres: GENRES,
    industry: INDUSTRIES,
    language: AUDIO_LANGUAGES,
    quality_tags: QUALITIES,
    tags: MOVIE_TAGS,
  }[field] || [];
  const selected = new Set(splitCsv(m.val || ''));
  const kb = [];
  for (let i = 0; i < catalog.length; i += 2) {
    kb.push(catalog.slice(i, i + 2).map((item, off) => {
      const idx = i + off;
      const val = typeof item === 'string' ? item : (Array.isArray(item) ? item[0] : (item.id || item.label));
      const lbl = typeof item === 'string' ? item : (Array.isArray(item) ? item[1] : (item.label || item.id));
      return b(`${selected.has(val) ? '✅ ' : ''}${cut(lbl, 18)}`, `adm:mvmt:${movieId}:${field}:${idx}`);
    }));
  }
  kb.push([b('🔙 Back to Meta', `adm:mvm:${movieId}`)]);
  await show(c, `Tap to toggle <b>${esc(field)}</b> for Movie #${movieId}:`, kb);
}

/* ---------- 3. File & Media Management ---------- */
async function adminFilesHomeView(c, page = 1) {
  if (!can(c, 'files')) return await denyAdmin(c, 'files');
  const limit = 10;
  const stats = await dbOne(c.env, 'SELECT COUNT(*) AS parts, COUNT(DISTINCT movie_id) AS movies, SUM(CASE WHEN is_available=0 THEN 1 ELSE 0 END) AS unavail FROM movie_parts');
  const totalRow = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movies WHERE active = 1');
  const total = num(totalRow && totalRow.n);
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  const movies = await dbAll(
    c.env,
    'SELECT m.id, m.title, COUNT(mp.id) AS cnt FROM movies m LEFT JOIN movie_parts mp ON mp.movie_id = m.id WHERE m.active = 1 GROUP BY m.id ORDER BY m.id DESC LIMIT ? OFFSET ?',
    limit, (p - 1) * limit
  );
  let txt =
    `📁 <b>File & Media Management</b>\n` +
    `Total Parts: <b>${num(stats && stats.parts)}</b> | Movies w/ Files: <b>${num(stats && stats.movies)}</b> | Disabled: <b>${num(stats && stats.unavail)}</b>\n\n` +
    `Select a movie to manage its quality files:`;
  const kb = [];
  for (const m of movies) {
    kb.push([b(`#${m.id} ${cut(m.title, 28)} (${m.cnt} files)`, `adm:mvf:${m.id}`)]);
  }
  const nav = pager(p, pages, 'adm:fm');
  if (nav.length) kb.push(nav);
  kb.push([b('🩺 Check Broken Links', 'adm:fmchk'), b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

async function adminMovieFilesView(c, movieId) {
  if (!can(c, 'files')) return await denyAdmin(c, 'files');
  const m = await dbOne(c.env, 'SELECT id, title FROM movies WHERE id = ?', movieId);
  if (!m) return await show(c, '❌ Movie not found.', [[b('🔙 Files', 'adm:fm:1')]]);
  const parts = await dbAll(c.env, 'SELECT * FROM movie_parts WHERE movie_id = ? ORDER BY quality_label ASC, part_no ASC, id ASC', movieId);
  const groups = {};
  for (const pt of parts) {
    const q = pt.quality_label || 'default';
    if (!groups[q]) groups[q] = [];
    groups[q].push(pt);
  }
  let txt = `📁 <b>Files for #${m.id} ${esc(m.title)}</b>\nTotal Parts: <b>${parts.length}</b>\n`;
  const kb = [
    [b('➕ Add File / Parts', `adm:fadd:${m.id}`), b('🔗 Add Direct Link', `adm:flink:${m.id}`)],
  ];
  for (const [q, arr] of Object.entries(groups)) {
    const avail = arr.filter((x) => x.is_available).length;
    txt += `\n• <b>${esc(q)}</b>: ${arr.length} part(s) (${avail} active)`;
    kb.push([
      b(`🎞 ${q} (${arr.length})`, `adm:fql:${m.id}:${cut(q, 24)}`),
      b(`🗑 Delete ${cut(q, 10)}`, `adm:fqdelc:${m.id}:${cut(q, 24)}`),
    ]);
  }
  if (!parts.length) txt += '\n<i>No files attached yet.</i>';
  kb.push([b('🔙 Movie Details', `adm:mvv:${m.id}`), b('📁 All Files', 'adm:fm:1')]);
  await show(c, txt, kb);
}

async function adminQualityPartsView(c, movieId, qLabel) {
  if (!can(c, 'files')) return await denyAdmin(c, 'files');
  const parts = await dbAll(c.env, 'SELECT * FROM movie_parts WHERE movie_id = ? AND quality_label = ? ORDER BY part_no ASC, id ASC', movieId, qLabel);
  let txt = `🎞 <b>Movie #${movieId} • Quality: ${esc(qLabel)}</b>\nParts: ${parts.length}\n<i>Removing a file here will NOT affect other qualities.</i>\n`;
  const kb = [];
  for (const pt of parts.slice(0, 20)) {
    const icon = pt.is_available ? '🟢' : '🔴';
    kb.push([
      b(`${icon} P${pt.part_no} (Msg:${pt.message_id}) ${pt.file_size || ''}`, `adm:ftog:${pt.id}`),
      b('🗑', `adm:fdel:${pt.id}`),
    ]);
  }
  kb.push([b('➕ Add Part to Quality', `adm:faddq:${movieId}:${cut(qLabel, 24)}`)]);
  kb.push([b('🔙 Back to Movie Files', `adm:mvf:${movieId}`)]);
  await show(c, txt, kb);
}

/* ---------- 4. User Management ---------- */
async function adminUsersView(c, page = 1) {
  if (!can(c, 'users')) return await denyAdmin(c, 'users');
  const limit = 10;
  const cntRow = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users');
  const total = num(cntRow && cntRow.n);
  const pages = Math.max(1, Math.ceil(total / limit));
  const p = Math.min(Math.max(1, page), pages);
  const rows = await dbAll(c.env, 'SELECT user_id, first_name, username, vip_expires, is_banned, balance FROM users ORDER BY last_seen DESC LIMIT ? OFFSET ?', limit, (p - 1) * limit);
  const kb = [[b('🔍 Find User (ID / @user)', 'adm:usfind')]];
  for (const u of rows) {
    const badge = u.is_banned ? '🚫' : isVip(u) ? '👑' : '👤';
    kb.push([b(`${badge} ${cut(u.first_name || u.username || u.user_id, 22)} • ${usd(u.balance)}`, `adm:usv:${u.user_id}`)]);
  }
  const nav = pager(p, pages, 'adm:us');
  if (nav.length) kb.push(nav);
  kb.push([b('🔙 Admin Home', 'adm:home')]);
  await show(c, `👥 <b>User Management (${total})</b> — Page ${p}/${pages}`, kb);
}

async function adminUserProfileView(c, targetId) {
  if (!can(c, 'users')) return await denyAdmin(c, 'users');
  const u = await dbOne(c.env, 'SELECT * FROM users WHERE user_id = ?', targetId);
  if (!u) return await show(c, '❌ User not found.', [[b('🔙 Users', 'adm:us:1')]]);
  const [reqs, wls, ords] = await Promise.all([
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_requests WHERE user_id = ?', targetId),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM wishlist WHERE user_id = ?', targetId),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM orders WHERE user_id = ?', targetId),
  ]);
  const txt =
    `👤 <b>User Profile</b>\n` +
    `ID: <code>${u.user_id}</code>\n` +
    `Name: <b>${esc(u.first_name || '—')}</b> ${u.username ? `(@${esc(u.username)})` : ''}\n` +
    `Status: ${u.is_banned ? '🚫 BANNED' : u.is_restricted ? '⚠️ RESTRICTED' : '🟢 Active'}\n` +
    `Wallet: <b>${usd(u.balance)}</b> | Orders: ${num(ords && ords.n)}\n` +
    `VIP: <b>${isVip(u) ? (num(u.vip_expires) === -1 ? 'Lifetime' : `Active until ${fmtDate(u.vip_expires)}`) : 'Free'}</b>\n` +
    `Referrals: ${num(u.referral_count)} (Earned ${usd(u.referral_earned)})\n` +
    `Downloads: ${num(u.total_downloads)} | Views: ${num(u.views_count)}\n` +
    `Requests: ${num(reqs && reqs.n)} | Wishlist: ${num(wls && wls.n)}\n` +
    `Joined: ${fmtDate(u.joined_at)} | Last Seen: ${fmtDateTime(u.last_seen)}\n` +
    (u.admin_note ? `📝 Note: <i>${esc(u.admin_note)}</i>` : '');
  const kb = [
    [b('👑 Grant/Extend VIP', `adm:usvip:${u.user_id}`), b('🚫 Remove VIP', `adm:usvrm:${u.user_id}`)],
    [b('💰 Edit Balance', `adm:usbal:${u.user_id}`), b('📝 Admin Note', `adm:usnote:${u.user_id}`)],
    [b(u.is_banned ? '✅ Unban User' : '🚫 Ban User', `adm:usban:${u.user_id}`), b(u.is_restricted ? '🔓 Unrestrict' : '⚠️ Restrict', `adm:usres:${u.user_id}`)],
    [b('🗑️ Delete Account', `adm:usdelc:${u.user_id}`)],
    [b('🔙 Users', 'adm:us:1'), b('🛠 Admin Home', 'adm:home')],
  ];
  await show(c, txt, kb);
}

/* ---------- 5. VIP & Membership Management ---------- */
async function adminVipView(c) {
  if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
  const plans = await dbAll(c.env, 'SELECT * FROM vip_plans ORDER BY sort_order ASC');
  const activeCnt = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE vip_expires = -1 OR vip_expires > ?', now());
  const expSoon = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE vip_expires > ? AND vip_expires <= ?', now(), now() + 7 * 86400);
  let txt =
    `👑 <b>VIP & Membership Management</b>\n` +
    `Active Members: <b>${num(activeCnt && activeCnt.n)}</b> | Expiring (7d): <b>${num(expSoon && expSoon.n)}</b>\n\n` +
    `<b>Plans:</b>`;
  const kb = [[b('➕ Create Plan', 'adm:vipadd'), b('👑 Grant VIP', 'adm:vipgr')]];
  for (const p of plans) {
    txt += `\n• ${p.is_active ? '🟢' : '🔴'} <b>${esc(p.name)}</b> (<code>${p.code}</code>) — ${usd(p.price)} / ${p.days || '∞'}d`;
    kb.push([b(`${p.is_active ? '🟢' : '🔴'} ${p.name} (${usd(p.price)})`, `adm:vipe:${p.code}`)]);
  }
  kb.push([b('👥 Active VIP List', 'adm:vipls:1'), b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

/* ---------- 6. Payment Management ---------- */
async function adminPaymentsView(c, tab = 'p') {
  if (!can(c, 'payments')) return await denyAdmin(c, 'payments');
  const statusMap = { p: 'pending', a: 'approved', r: 'rejected' };
  const st = statusMap[tab] || 'pending';
  const rows = await dbAll(c.env, 'SELECT * FROM deposits WHERE status = ? ORDER BY id DESC LIMIT 12', st);
  const txt =
    `💳 <b>Payment Management — ${st.toUpperCase()}</b>\n` +
    `Rates: 1 USD = <b>${c.cfg.rate_bdt || 120} BDT</b> | <b>${c.cfg.rate_inr || 84} INR</b>\n` +
    `Min Deposit: <b>${usd(c.cfg.min_deposit || 1)}</b>`;
  const kb = [
    [b(tab === 'p' ? '• Pending •' : 'Pending', 'adm:pay:p'), b(tab === 'a' ? '• Approved •' : 'Approved', 'adm:pay:a'), b(tab === 'r' ? '• Rejected •' : 'Rejected', 'adm:pay:r')],
    [b('⚙️ Methods & QR', 'adm:pm'), b('💱 Edit Rates', 'adm:prates')],
  ];
  for (const d of rows) {
    kb.push([b(`#${d.id} ${d.amount} ${d.currency} (${usd(d.amount_usd)}) • U:${d.user_id}`, `adm:depv:${d.id}`)]);
  }
  kb.push([b('🔍 Find TxID', 'adm:payfind'), b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

async function adminPayMethodsView(c) {
  if (!can(c, 'payments')) return await denyAdmin(c, 'payments');
  let txt = '⚙️ <b>Payment Methods Configuration</b>\nTap a method to set its number/wallet address:';
  const kb = [];
  for (let i = 0; i < PAY_METHODS.length; i += 2) {
    kb.push(PAY_METHODS.slice(i, i + 2).map((pm) => {
      const ok = c.cfg[pm.key] ? '🟢' : '⚪';
      return b(`${ok} ${pm.label}`, `adm:pms:${pm.id}`);
    }));
  }
  kb.push([b('🔙 Payments', 'adm:pay:p')]);
  await show(c, txt, kb);
}

/* ---------- 7. Movie Requests ---------- */
async function adminRequestsView(c, tab = 'p', page = 1) {
  if (!can(c, 'requests')) return await denyAdmin(c, 'requests');
  const map = { p: 'pending', a: 'added', r: 'rejected', all: null };
  const st = map[tab];
  const where = st ? 'WHERE status = ?' : '';
  const params = st ? [st] : [];
  const rows = await dbAll(c.env, `SELECT * FROM movie_requests ${where} ORDER BY id DESC LIMIT 12 OFFSET ?`, ...params, (Math.max(1, page) - 1) * 12);
  const kb = [
    [b(tab === 'p' ? '• Pending •' : 'Pending', 'adm:rq:p:1'), b(tab === 'a' ? '• Added •' : 'Added', 'adm:rq:a:1'), b(tab === 'r' ? '• Rejected •' : 'Rejected', 'adm:rq:r:1')],
  ];
  for (const r of rows) {
    const ic = r.status === 'pending' ? '⏳' : r.status === 'added' ? '✅' : '❌';
    kb.push([b(`${ic} #${r.id} ${cut(r.request_text, 28)}`, `adm:rqv:${r.id}`)]);
  }
  kb.push([b('🔙 Admin Home', 'adm:home')]);
  await show(c, `📨 <b>Movie Requests (${st || 'all'})</b>`, kb);
}

/* ---------- 8. Referral Management ---------- */
async function adminReferralsView(c) {
  if (!can(c, 'referrals')) return await denyAdmin(c, 'referrals');
  const tot = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE referred_by > 0');
  const paid = await dbOne(c.env, 'SELECT COUNT(*) AS n, COALESCE(SUM(referral_earned),0) AS s FROM users WHERE referral_earned > 0');
  const tops = await dbAll(c.env, 'SELECT user_id, first_name, referral_count, referral_earned FROM users WHERE referral_count > 0 ORDER BY referral_count DESC LIMIT 5');
  let txt =
    `🔗 <b>Referral Management</b>\n` +
    `Status: <b>${c.cfg.ref_enabled === '1' ? '🟢 Enabled' : '🔴 Disabled'}</b>\n` +
    `Bonus: <b>${usd(c.cfg.ref_bonus || 0.25)}</b> per first approved deposit\n` +
    `Total Invited: <b>${num(tot && tot.n)}</b> | Rewarded Users: <b>${num(paid && paid.n)}</b> | Total Paid: <b>${usd(paid && paid.s)}</b>\n`;
  if (tops.length) {
    txt += '\n<b>Top Referrers:</b>\n';
    for (const u of tops) txt += `• ${esc(u.first_name || u.user_id)} (<code>${u.user_id}</code>): ${u.referral_count} refs / ${usd(u.referral_earned)}\n`;
  }
  await show(c, txt, [
    [b(c.cfg.ref_enabled === '1' ? '🔴 Disable Referrals' : '🟢 Enable Referrals', 'adm:reftog'), b('💰 Set Bonus', 'adm:refbon')],
    [b('🔙 Admin Home', 'adm:home')],
  ]);
}

/* ---------- 9. Broadcast ---------- */
async function adminBroadcastView(c) {
  if (!can(c, 'broadcast')) return await denyAdmin(c, 'broadcast');
  const job = parseJson(c.cfg.bc_job, null);
  let txt = `📢 <b>Broadcast & Notifications</b>\n\nChoose an audience to compose a message (text, photo, video, or document):`;
  const kb = [
    [b('🌍 All Users', 'adm:bcn:all'), b('👑 VIP Only', 'adm:bcn:vip')],
    [b('🆓 Free Users', 'adm:bcn:free'), b('⚡ Active (30d)', 'adm:bcn:active')],
    [b('💤 Inactive (30d+)', 'adm:bcn:inactive'), b('🔔 Alerts Enabled', 'adm:bcn:alerts')],
    [b('🔔 Notification Toggles', 'adm:ntog')],
  ];
  if (job && job.status === 'running') {
    txt += `\n\n⏸️ <b>Active Job:</b> ${job.offset}/${job.total} (Sent ${job.sent}, Failed ${job.failed})`;
    kb.unshift([b('▶️ Resume Broadcast', 'adm:bcrun'), b('🛑 Stop Broadcast', 'adm:bcstop')]);
  }
  kb.push([b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

/* ---------- 10. Bot Configuration ---------- */
async function adminConfigView(c) {
  if (!can(c, 'config')) return await denyAdmin(c, 'config');
  const on = (k) => (c.cfg[k] === '1' ? '🟠 ON' : '🟢 OFF');
  const txt =
    `⚙️ <b>Bot Configuration & Global Controls</b>\n\n` +
    `• Maintenance Mode: ${on('maintenance_mode')}\n` +
    `• Registration Open: ${c.cfg.registration_open !== '0' ? '🟢 YES' : '🔴 NO'}\n` +
    `• Protect Content: ${c.cfg.protect_content === '1' ? '🔒 ON' : '🔓 OFF'}\n` +
    `• Emergency Stop Downloads: ${on('stop_downloads')}\n` +
    `• Emergency Stop Requests: ${on('stop_requests')}\n` +
    `• Emergency Stop Payments: ${on('stop_payments')}\n` +
    `• Force-Join Channel: <code>${esc(c.cfg.force_join_channel || 'OFF')}</code>\n` +
    `• Bundle Discount: <b>${c.cfg.bundle_discount || 10}%</b>`;
  await show(c, txt, [
    [b('🛠️ Toggle Maintenance', 'adm:cfg:maint'), b('🆕 Toggle Registration', 'adm:cfg:reg')],
    [b('🔒 Protect Content', 'adm:cfg:prot'), b('📢 Force-Join Channel', 'adm:cfg:fjoin')],
    [b('🛑 Stop Downloads', 'adm:cfg:sdl'), b('🛑 Stop Requests', 'adm:cfg:sreq')],
    [b('🛑 Stop Payments', 'adm:cfg:spay'), b('📦 Bundle Discount', 'adm:cfg:bdisc')],
    [b('✏️ Bot Name', 'adm:cfg:bname'), b('✏️ Maintenance Msg', 'adm:cfg:mmsg')],
    [b('💾 Backup Config', 'adm:dbbk:config'), b('🔙 Admin Home', 'adm:home')],
  ]);
}

/* ---------- 11. Analytics & Reports ---------- */
async function adminAnalyticsView(c) {
  if (!can(c, 'analytics')) return await denyAdmin(c, 'analytics');
  const d30 = now() - 30 * 86400;
  const [revDep, revVip, topDl, topView] = await Promise.all([
    dbOne(c.env, "SELECT COALESCE(SUM(amount_usd),0) AS s, COUNT(*) AS n FROM deposits WHERE status='approved' AND created_at >= ?", d30),
    dbOne(c.env, 'SELECT COALESCE(SUM(price),0) AS s, COUNT(*) AS n FROM vip_purchases WHERE created_at >= ?', d30),
    dbAll(c.env, 'SELECT title, downloads FROM movies WHERE active = 1 ORDER BY downloads DESC LIMIT 5'),
    dbAll(c.env, 'SELECT title, views FROM movies WHERE active = 1 ORDER BY views DESC LIMIT 5'),
  ]);
  let txt =
    `📈 <b>Analytics & Reports (Last 30 Days)</b>\n\n` +
    `💰 Approved Deposits: <b>${usd(revDep && revDep.s)}</b> (${num(revDep && revDep.n)} txns)\n` +
    `👑 VIP Sales: <b>${usd(revVip && revVip.s)}</b> (${num(revVip && revVip.n)} plans)\n\n` +
    `<b>Top Downloaded:</b>\n` +
    (topDl.length ? topDl.map((m, i) => `${i + 1}. ${esc(cut(m.title, 28))} — <b>${m.downloads}</b>`).join('\n') : '—') +
    `\n\n<b>Most Viewed:</b>\n` +
    (topView.length ? topView.map((m, i) => `${i + 1}. ${esc(cut(m.title, 28))} — <b>${m.views}</b>`).join('\n') : '—');
  await show(c, txt, [[b('🔄 Refresh', 'adm:an'), b('🔙 Admin Home', 'adm:home')]]);
}

/* ---------- 12. Security & Admin Roles ---------- */
async function adminSecurityView(c) {
  if (!can(c, 'security')) return await denyAdmin(c, 'security');
  const admins = await dbAll(c.env, 'SELECT * FROM admins ORDER BY created_at DESC');
  const bans = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users WHERE is_banned = 1');
  let txt =
    `🛡️ <b>Security & Admin Roles</b>\n` +
    `Super Admin: <code>${esc(c.env.ADMIN_ID || 'Not Set')}</code>\n` +
    `Banned Users: <b>${num(bans && bans.n)}</b>\n\n` +
    `<b>Registered Admins (${admins.length}):</b>`;
  const kb = [];
  if (c.adminRole === 'super_admin') kb.push([b('➕ Add Admin', 'adm:secadd')]);
  for (const a of admins) {
    txt += `\n• ${a.is_active ? '🟢' : '🔴'} <code>${a.user_id}</code> ${esc(a.name)} — <i>${esc(ROLE_LABELS[a.role] || a.role)}</i>`;
    if (c.adminRole === 'super_admin') kb.push([b(`${a.is_active ? '🟢' : '🔴'} ${a.user_id} (${a.role})`, `adm:secrm:${a.user_id}`)]);
  }
  kb.push([b('🚨 Failed Auth Logs', 'adm:lgf:1'), b('🔙 Admin Home', 'adm:home')]);
  await show(c, txt, kb);
}

/* ---------- 13. Database & Backup ---------- */
async function adminDbView(c) {
  if (!can(c, 'database')) return await denyAdmin(c, 'database');
  const [bks, stCnt, tpCnt] = await Promise.all([
    dbAll(c.env, 'SELECT id, type, summary, created_at FROM backups ORDER BY id DESC LIMIT 5'),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM user_states'),
    dbOne(c.env, 'SELECT COUNT(*) AS n FROM temp_parts'),
  ]);
  let txt =
    `🗄️ <b>Database & Backup</b>\n` +
    `Active States: ${num(stCnt && stCnt.n)} | Temp Parts: ${num(tpCnt && tpCnt.n)}\n\n` +
    `<b>Recent Backups:</b>\n` +
    (bks.length ? bks.map((x) => `• #${x.id} [${x.type}] ${fmtDateTime(x.created_at)} — ${esc(cut(x.summary, 35))}`).join('\n') : '<i>No backups yet.</i>');
  await show(c, txt, [
    [b('💾 Full Snapshot', 'adm:dbbk:full'), b('⚙️ Config Backup', 'adm:dbbk:config')],
    [b('🧹 Cleanup Stale Data', 'adm:dbcln'), b('🔙 Admin Home', 'adm:home')],
  ]);
}

/* ---------- 14. Activity Logs ---------- */
async function adminLogsView(c, page = 1, filterAction = '') {
  if (!can(c, 'logs')) return await denyAdmin(c, 'logs');
  const limit = 10;
  const where = filterAction ? 'WHERE action = ?' : '';
  const params = filterAction ? [filterAction] : [];
  const rows = await dbAll(c.env, `SELECT * FROM audit_logs ${where} ORDER BY id DESC LIMIT ? OFFSET ?`, ...params, limit, (Math.max(1, page) - 1) * limit);
  let txt = `📜 <b>Activity / Audit Logs</b>${filterAction ? ` (${esc(filterAction)})` : ''}\n`;
  if (!rows.length) txt += '\n<i>No logs recorded yet.</i>';
  else {
    for (const l of rows) {
      txt += `\n• <b>${esc(l.action)}</b> by <code>${l.admin_id}</code> (${esc(l.admin_role)})\n  ${fmtDateTime(l.created_at)} — ${esc(cut(l.details || l.target_id, 70))}`;
    }
  }
  await show(c, txt, [
    [b('🔄 Refresh', filterAction ? `adm:lgf:${page}` : `adm:lg:${page}`), b('All Logs', 'adm:lg:1')],
    [b('🔙 Admin Home', 'adm:home')],
  ]);
}

/* ---------- 15. Bot Info & System Health ---------- */
async function adminInfoHealthView(c) {
  const t0 = Date.now();
  await dbOne(c.env, 'SELECT 1 AS ok');
  const dbMs = Date.now() - t0;
  const me = await tg(c.env, 'getMe', {});
  const chOk = c.env.CHANNEL_ID ? await tg(c.env, 'getChat', { chat_id: c.env.CHANNEL_ID }) : { ok: false };
  const txt =
    `ℹ️ <b>Bot Information & System Health</b>\n\n` +
    `🤖 Bot: <b>@${esc((me && me.result && me.result.username) || BOT_USERNAME)}</b>\n` +
    `📦 Version: <b>${BOT_VERSION}</b>\n` +
    `⏱️ Uptime: <b>${fmtUptime()}</b>\n` +
    `🗄️ D1 Database: <b>🟢 OK (${dbMs}ms)</b>\n` +
    `📡 Telegram API: <b>${me && me.ok ? '🟢 OK' : '🔴 Error'}</b>\n` +
    `📂 Storage Channel: <b>${chOk && chOk.ok ? '🟢 Connected' : '🔴 Check CHANNEL_ID'}</b>\n` +
    `🎬 TMDB API: <b>${c.env.TMDB_API_KEY ? '🟢 Configured' : '⚪ Not Set'}</b>\n` +
    `🆘 Support: @${SUPPORT_USERNAME}`;
  await show(c, txt, [[b('🔄 Re-check', 'adm:inf'), b('🔙 Admin Home', 'adm:home')]]);
}

/* ---------- Admin Callback Router ---------- */
async function adminCb(c, p) {
  if (!c.isAdmin) {
    await logAudit(c, 'FAILED_AUTH', 'callback', p.join(':'), 'Unauthorized admin callback attempt');
    return await answerCb(c, '⛔ Admin access only.', true);
  }
  const sub = p[1] || 'home';
  const a = p[2] || '';
  const b1 = p[3] || '';
  const d1 = p[4] || '';

  if (sub === 'home') return await adminHomeView(c);
  if (sub === 'dash') return await adminDashView(c);
  if (sub === 'an') return await adminAnalyticsView(c);
  if (sub === 'inf') return await adminInfoHealthView(c);
  if (sub === 'gs') {
    await setState(c.env, c.uid, 'adm_gsearch', {});
    return await show(c, '🔍 <b>Global Admin Search</b>\nSend a movie title, user ID, @username, or TxID:', [[b('🔙 Cancel', 'adm:home')]]);
  }

  /* Movies */
  if (sub === 'mv') return await adminMoviesView(c, parseInt(a || '1', 10), false);
  if (sub === 'mvbin') return await adminMoviesView(c, parseInt(a || '1', 10), true);
  if (sub === 'mvv') return await adminMovieDetailView(c, parseInt(a, 10));
  if (sub === 'mve') return await adminMovieEditFieldsView(c, parseInt(a, 10));
  if (sub === 'mvm') return await adminMovieMetaView(c, parseInt(a, 10));
  if (sub === 'mvmp') return await adminMovieMetaPickList(c, parseInt(a, 10), b1);
  if (sub === 'mvmt') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    const mid = parseInt(a, 10);
    const field = b1;
    const idx = parseInt(d1, 10);
    const catalog = { genres: GENRES, industry: INDUSTRIES, language: AUDIO_LANGUAGES, quality_tags: QUALITIES, tags: MOVIE_TAGS }[field] || [];
    const item = catalog[idx];
    if (!item) return;
    const val = typeof item === 'string' ? item : (Array.isArray(item) ? item[0] : (item.id || item.label));
    const m = await dbOne(c.env, `SELECT ${field} AS cur FROM movies WHERE id = ?`, mid);
    const next = toggleInList(splitCsv(m && m.cur), val).join(',');
    await dbRun(c.env, `UPDATE movies SET ${field} = ?, updated_at = ? WHERE id = ?`, next, now(), mid);
    await logAudit(c, 'EDIT_MOVIE_META', 'movie', mid, `${field}=${next}`);
    return await adminMovieMetaPickList(c, mid, field);
  }
  if (sub === 'mvadd') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    await setState(c.env, c.uid, 'adm_mv_add', {});
    return await show(
      c,
      '➕ <b>Add New Movie (TMDB Auto-Fill Enabled)</b>\n' +
      'Send movie info (poster photo optional):\n' +
      '<code>Title | Year | Price | Quality | Size | Video | Audio | Language | Subtitle | Collection</code>\n\n' +
      '<i>TMDB will automatically fetch Overview, Poster, Genre, Industry, Runtime, Director & IMDb Rating!</i>\n\n' +
      'Example:\n<code>The Dark Knight | 2008 | 0 | 4K UHD Remux | 68.5 GB | 2160p HDR10 | TrueHD Atmos | English | English, Bangla | Batman Collection</code>',
      [[b('🔙 Cancel', 'adm:mv:1')]]
    );
  }
  if (sub === 'mvbulk') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    await setState(c.env, c.uid, 'adm_mv_bulk', {});
    return await show(c, '📥 <b>Bulk Import Movies</b>\nSend a JSON array of movie objects:\n<code>[{"title":"Dune","year":2021,"price":0,"quality":"4K Remux"}]</code>', [[b('🔙 Cancel', 'adm:mv:1')]]);
  }
  if (sub === 'mvfind') {
    await setState(c.env, c.uid, 'adm_mv_find', {});
    return await show(c, '🔍 Send movie ID, title, or year to search:', [[b('🔙 Cancel', 'adm:mv:1')]]);
  }
  if (sub === 'mvef') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    await setState(c.env, c.uid, 'adm_mv_ef', { movieId: parseInt(a, 10), field: b1 });
    return await show(c, `✏️ Send new value for <b>${esc(b1)}</b> (Movie #${a}):\n<i>${b1 === 'poster' || b1 === 'backdrop' ? 'Send a photo or file_id.' : 'Send text value (or "-" to clear).'}</i>`, [[b('🔙 Cancel', `adm:mvv:${a}`)]]);
  }
  if (sub === 'mvt') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    const mid = parseInt(a, 10);
    const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ?', mid);
    if (!m) return;
    if (b1 === 'feat') await dbRun(c.env, 'UPDATE movies SET is_featured = ?, updated_at = ? WHERE id = ?', m.is_featured ? 0 : 1, now(), mid);
    else if (b1 === 'pin') await dbRun(c.env, 'UPDATE movies SET is_pinned = ?, updated_at = ? WHERE id = ?', m.is_pinned ? 0 : 1, now(), mid);
    else if (b1 === 'hide') await dbRun(c.env, 'UPDATE movies SET status = ?, updated_at = ? WHERE id = ?', m.status === 'hidden' ? 'published' : 'hidden', now(), mid);
    else if (b1 === 'vipf') await dbRun(c.env, 'UPDATE movies SET is_vip_free = ?, updated_at = ? WHERE id = ?', m.is_vip_free ? 0 : 1, now(), mid);
    await logAudit(c, 'TOGGLE_MOVIE', 'movie', mid, b1);
    return await adminMovieDetailView(c, mid);
  }
  if (sub === 'mvdup') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id = ?', parseInt(a, 10));
    if (!m) return;
    const r = await dbRun(
      c.env,
      'INSERT INTO movies (title, original_title, year, quality, quality_tags, size_text, audio, language, genres, industry, tags, subtitles, codec, runtime, director, cast_crew, country, imdb_id, imdb_rating, tmdb_id, overview, trailer_url, poster, price, franchise, is_vip_free, status, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      m.title + ' (Copy)', m.original_title, m.year, m.quality, m.quality_tags, m.size_text, m.audio, m.language, m.genres, m.industry, m.tags, m.subtitles, m.codec, m.runtime, m.director, m.cast_crew, m.country, m.imdb_id, m.imdb_rating, m.tmdb_id, m.overview, m.trailer_url, m.poster, m.price, m.franchise, m.is_vip_free, 'hidden', now(), now()
    );
    const nid = r && r.meta && r.meta.last_row_id;
    await logAudit(c, 'DUPLICATE_MOVIE', 'movie', nid, `From #${m.id}`);
    return await adminMovieDetailView(c, nid);
  }
  if (sub === 'mvdelc') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    return await show(c, `⚠️ Soft-delete Movie <b>#${a}</b>? (You can restore it from the Deleted Bin.)`, [[b('✅ Confirm Delete', `adm:mvdel:${a}`), b('❌ Cancel', `adm:mvv:${a}`)]]);
  }
  if (sub === 'mvdel') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    await dbRun(c.env, 'UPDATE movies SET active = 0, deleted_at = ? WHERE id = ?', now(), parseInt(a, 10));
    await logAudit(c, 'DELETE_MOVIE', 'movie', a, 'Soft deleted');
    return await adminMoviesView(c, 1, false);
  }
  if (sub === 'mvres') {
    if (!can(c, 'movies')) return await denyAdmin(c, 'movies');
    await dbRun(c.env, 'UPDATE movies SET active = 1, deleted_at = 0 WHERE id = ?', parseInt(a, 10));
    await logAudit(c, 'RESTORE_MOVIE', 'movie', a, 'Restored from bin');
    return await adminMovieDetailView(c, parseInt(a, 10));
  }

  /* File & Media */
  if (sub === 'fm') return await adminFilesHomeView(c, parseInt(a || '1', 10));
  if (sub === 'mvf') return await adminMovieFilesView(c, parseInt(a, 10));
  if (sub === 'fql') return await adminQualityPartsView(c, parseInt(a, 10), b1);
  if (sub === 'fadd') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    await setState(c.env, c.uid, 'adm_fadd', { movieId: parseInt(a, 10), quality: 'default' });
    return await show(c, `➕ <b>Add Files to Movie #${a}</b>\nFirst send the <b>Quality Label</b> (e.g. <code>4K Remux</code>, <code>1080p BluRay</code>) or send message IDs / forward channel posts.\nSend <code>/done</code> when finished.`, [[b('🔙 Cancel', `adm:mvf:${a}`)]]);
  }
  if (sub === 'faddq') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    await setState(c.env, c.uid, 'adm_fadd_pts', { movieId: parseInt(a, 10), quality: b1 || 'default' });
    return await show(c, `➕ Send channel <b>message_id</b>(s) (space/comma separated) or forward posts for Movie #${a} (Quality: <b>${esc(b1)}</b>). Send <code>/done</code> when finished.`, [[b('🔙 Cancel', `adm:mvf:${a}`)]]);
  }
  if (sub === 'flink') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    await setState(c.env, c.uid, 'adm_flink', { movieId: parseInt(a, 10) });
    return await show(c, `🔗 Send direct link for Movie #${a} as:\n<code>QUALITY | URL | SIZE</code>`, [[b('🔙 Cancel', `adm:mvf:${a}`)]]);
  }
  if (sub === 'ftog') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    const pt = await dbOne(c.env, 'SELECT * FROM movie_parts WHERE id = ?', parseInt(a, 10));
    if (!pt) return;
    await dbRun(c.env, 'UPDATE movie_parts SET is_available = ? WHERE id = ?', pt.is_available ? 0 : 1, pt.id);
    return await adminQualityPartsView(c, pt.movie_id, pt.quality_label);
  }
  if (sub === 'fdel') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    const pt = await dbOne(c.env, 'SELECT * FROM movie_parts WHERE id = ?', parseInt(a, 10));
    if (!pt) return;
    await dbRun(c.env, 'DELETE FROM movie_parts WHERE id = ?', pt.id);
    const cnt = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts WHERE movie_id = ?', pt.movie_id);
    await dbRun(c.env, 'UPDATE movies SET total_parts = ? WHERE id = ?', num(cnt && cnt.n), pt.movie_id);
    await logAudit(c, 'DELETE_FILE_PART', 'movie_part', pt.id, `Movie #${pt.movie_id} (${pt.quality_label})`);
    return await adminQualityPartsView(c, pt.movie_id, pt.quality_label);
  }
  if (sub === 'fqdelc') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    return await show(c, `⚠️ Delete ALL parts of quality <b>${esc(b1)}</b> for Movie #${a}?\n<i>Other quality files of this movie will NOT be deleted.</i>`, [[b('✅ Delete Quality', `adm:fqdel:${a}:${cut(b1, 24)}`), b('❌ Cancel', `adm:mvf:${a}`)]]);
  }
  if (sub === 'fqdel') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    await dbRun(c.env, 'DELETE FROM movie_parts WHERE movie_id = ? AND quality_label = ?', parseInt(a, 10), b1);
    const cnt = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts WHERE movie_id = ?', parseInt(a, 10));
    await dbRun(c.env, 'UPDATE movies SET total_parts = ? WHERE id = ?', num(cnt && cnt.n), parseInt(a, 10));
    await logAudit(c, 'DELETE_QUALITY_GROUP', 'movie', a, `Quality=${b1}`);
    return await adminMovieFilesView(c, parseInt(a, 10));
  }
  if (sub === 'fmchk') {
    if (!can(c, 'files')) return await denyAdmin(c, 'files');
    const bad = await dbAll(c.env, 'SELECT id, movie_id, message_id, link_url FROM movie_parts WHERE message_id <= 0 AND (link_url IS NULL OR link_url = \'\') LIMIT 20');
    return await show(c, bad.length ? `⚠️ Found <b>${bad.length}</b> invalid part(s) missing message_id and link_url.` : '✅ No broken/empty part records found!', [[b('🔙 Files', 'adm:fm:1')]]);
  }

  /* Users */
  if (sub === 'us') return await adminUsersView(c, parseInt(a || '1', 10));
  if (sub === 'usv') return await adminUserProfileView(c, parseInt(a, 10));
  if (sub === 'usfind') {
    await setState(c.env, c.uid, 'adm_us_find', {});
    return await show(c, '🔍 Send Telegram User ID or @username:', [[b('🔙 Cancel', 'adm:us:1')]]);
  }
  if (sub === 'usvip') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    await setState(c.env, c.uid, 'adm_us_vip', { targetId: parseInt(a, 10) });
    return await show(c, `👑 Send number of VIP days to grant/extend for user <code>${a}</code> (use <code>0</code> for Lifetime):`, [[b('🔙 Cancel', `adm:usv:${a}`)]]);
  }
  if (sub === 'usvrm') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    await dbRun(c.env, 'UPDATE users SET vip_plan = NULL, vip_expires = 0 WHERE user_id = ?', parseInt(a, 10));
    await logAudit(c, 'REVOKE_VIP', 'user', a, 'VIP removed');
    return await adminUserProfileView(c, parseInt(a, 10));
  }
  if (sub === 'usbal') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    await setState(c.env, c.uid, 'adm_us_bal', { targetId: parseInt(a, 10) });
    return await show(c, `💰 Send balance adjustment for <code>${a}</code> (e.g. <code>+5</code>, <code>-2</code>, or <code>=10</code>):`, [[b('🔙 Cancel', `adm:usv:${a}`)]]);
  }
  if (sub === 'usnote') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    await setState(c.env, c.uid, 'adm_us_note', { targetId: parseInt(a, 10) });
    return await show(c, `📝 Send admin note for user <code>${a}</code>:`, [[b('🔙 Cancel', `adm:usv:${a}`)]]);
  }
  if (sub === 'usban') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    const u = await dbOne(c.env, 'SELECT is_banned FROM users WHERE user_id = ?', parseInt(a, 10));
    if (!u) return;
    await dbRun(c.env, 'UPDATE users SET is_banned = ? WHERE user_id = ?', u.is_banned ? 0 : 1, parseInt(a, 10));
    await logAudit(c, u.is_banned ? 'UNBAN_USER' : 'BAN_USER', 'user', a, '');
    return await adminUserProfileView(c, parseInt(a, 10));
  }
  if (sub === 'usres') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    const u = await dbOne(c.env, 'SELECT is_restricted FROM users WHERE user_id = ?', parseInt(a, 10));
    if (!u) return;
    await dbRun(c.env, 'UPDATE users SET is_restricted = ? WHERE user_id = ?', u.is_restricted ? 0 : 1, parseInt(a, 10));
    await logAudit(c, u.is_restricted ? 'UNRESTRICT_USER' : 'RESTRICT_USER', 'user', a, '');
    return await adminUserProfileView(c, parseInt(a, 10));
  }
  if (sub === 'usdelc') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    return await show(c, `⚠️ Permanently delete account & personal data for user <code>${a}</code>?`, [[b('✅ Confirm Delete', `adm:usdel:${a}`), b('❌ Cancel', `adm:usv:${a}`)]]);
  }
  if (sub === 'usdel') {
    if (!can(c, 'users')) return await denyAdmin(c, 'users');
    const tid = parseInt(a, 10);
    await dbRun(c.env, 'DELETE FROM wishlist WHERE user_id = ?', tid);
    await dbRun(c.env, 'DELETE FROM user_states WHERE user_id = ?', tid);
    await dbRun(c.env, 'DELETE FROM users WHERE user_id = ?', tid);
    await logAudit(c, 'DELETE_USER', 'user', tid, 'Account deleted');
    return await adminUsersView(c, 1);
  }

  /* VIP */
  if (sub === 'vip') return await adminVipView(c);
  if (sub === 'vipgr') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    await setState(c.env, c.uid, 'adm_vip_gr', {});
    return await show(c, '👑 Send: <code>USER_ID DAYS</code> (use 0 for Lifetime)\nExample: <code>123456789 30</code>', [[b('🔙 Cancel', 'adm:vip')]]);
  }
  if (sub === 'vipadd') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    await setState(c.env, c.uid, 'adm_vip_add', {});
    return await show(c, '➕ Send new plan:\n<code>CODE | Name | Days | Price | Limit</code>\nExample: <code>2m | 2 Months VIP | 60 | 8.99 | 0</code>', [[b('🔙 Cancel', 'adm:vip')]]);
  }
  if (sub === 'vipe') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    const pl = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code = ?', a);
    if (!pl) return;
    return await show(c, `👑 <b>${esc(pl.name)}</b> (<code>${pl.code}</code>)\nDays: ${pl.days || '∞'} | Price: ${usd(pl.price)} | Active: ${pl.is_active ? 'Yes' : 'No'} | Limit: ${pl.member_limit || 'Unlimited'}`, [
      [b(pl.is_active ? '🔴 Disable' : '🟢 Enable', `adm:vipt:${pl.code}`), b('💰 Edit Price', `adm:vipp:${pl.code}`)],
      [b('🗑️ Delete Plan', `adm:vipdel:${pl.code}`), b('🔙 Back', 'adm:vip')],
    ]);
  }
  if (sub === 'vipt') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    const pl = await dbOne(c.env, 'SELECT is_active FROM vip_plans WHERE code = ?', a);
    if (pl) await dbRun(c.env, 'UPDATE vip_plans SET is_active = ? WHERE code = ?', pl.is_active ? 0 : 1, a);
    return await adminVipView(c);
  }
  if (sub === 'vipp') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    await setState(c.env, c.uid, 'adm_vip_price', { code: a });
    return await show(c, `💰 Send new USD price for plan <code>${esc(a)}</code>:`, [[b('🔙 Cancel', 'adm:vip')]]);
  }
  if (sub === 'vipdel') {
    if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
    await dbRun(c.env, 'DELETE FROM vip_plans WHERE code = ?', a);
    await logAudit(c, 'DELETE_PLAN', 'vip_plan', a, '');
    return await adminVipView(c);
  }
  if (sub === 'vipls') {
    const rows = await dbAll(c.env, 'SELECT user_id, first_name, vip_plan, vip_expires FROM users WHERE vip_expires = -1 OR vip_expires > ? ORDER BY vip_expires DESC LIMIT 15', now());
    const txt = '👑 <b>Active VIP Members</b>\n' + (rows.length ? rows.map((u) => `• <code>${u.user_id}</code> ${esc(u.first_name || '')} — ${u.vip_expires === -1 ? 'Lifetime' : fmtDate(u.vip_expires)}`).join('\n') : '<i>None</i>');
    return await show(c, txt, [[b('🔙 VIP Panel', 'adm:vip')]]);
  }

  /* Payments */
  if (sub === 'pay') return await adminPaymentsView(c, a || 'p');
  if (sub === 'pm') return await adminPayMethodsView(c);
  if (sub === 'pms') {
    if (!can(c, 'payments')) return await denyAdmin(c, 'payments');
    await setState(c.env, c.uid, 'adm_pm_set', { methodId: a });
    return await show(c, `💳 Send payment address/number for <b>${esc(payMethod(a).label)}</b> (or send QR photo with caption, or <code>-</code> to disable):`, [[b('🔙 Cancel', 'adm:pm')]]);
  }
  if (sub === 'prates') {
    if (!can(c, 'payments')) return await denyAdmin(c, 'payments');
    await setState(c.env, c.uid, 'adm_pay_rates', {});
    return await show(c, `💱 Send rates as: <code>BDT_RATE INR_RATE MIN_USD</code>\nCurrent: <code>${c.cfg.rate_bdt || 120} ${c.cfg.rate_inr || 84} ${c.cfg.min_deposit || 1}</code>`, [[b('🔙 Cancel', 'adm:pay:p')]]);
  }
  if (sub === 'payfind') {
    await setState(c.env, c.uid, 'adm_pay_find', {});
    return await show(c, '🔍 Send TxID to look up:', [[b('🔙 Cancel', 'adm:pay:p')]]);
  }
  if (sub === 'depv') {
    const dep = await dbOne(c.env, 'SELECT * FROM deposits WHERE id = ?', parseInt(a, 10));
    if (!dep) return await show(c, '❌ Not found.', [[b('🔙 Payments', 'adm:pay:p')]]);
    const kb = dep.status === 'pending'
      ? [[b('✅ Approve', `adm:dep:${dep.id}:ok`), b('❌ Reject', `adm:dep:${dep.id}:no`)], [b('🔙 Back', 'adm:pay:p')]]
      : [[b('🔙 Back', 'adm:pay:p')]];
    return await show(c, `💳 <b>Deposit #${dep.id}</b> (${dep.status.toUpperCase()})\nUser: <code>${dep.user_id}</code>\nMethod: ${esc(payMethod(dep.method).label)}\nAmount: <b>${dep.amount} ${dep.currency}</b> (≈ ${usd(dep.amount_usd)})\nTxID: <code>${esc(dep.txid)}</code>\nPurpose: ${esc(dep.purpose)} ${dep.plan_code ? `(${esc(dep.plan_code)})` : ''}\nDate: ${fmtDateTime(dep.created_at)}`, kb);
  }
  if (sub === 'dep') {
    if (!can(c, 'payments')) return await denyAdmin(c, 'payments');
    const r = await resolveDeposit(c, parseInt(a, 10), b1 === 'ok');
    await answerCb(c, r.msg, !r.ok);
    return await adminPaymentsView(c, 'p');
  }

  /* Requests */
  if (sub === 'rq') return await adminRequestsView(c, a || 'p', parseInt(b1 || '1', 10));
  if (sub === 'rqv') {
    const rq = await dbOne(c.env, 'SELECT * FROM movie_requests WHERE id = ?', parseInt(a, 10));
    if (!rq) return await show(c, '❌ Request not found.', [[b('🔙 Requests', 'adm:rq:p:1')]]);
    const txt = `📨 <b>Request #${rq.id}</b> [${rq.status.toUpperCase()}]\nUser: <code>${rq.user_id}</code>\nRequest: <b>${esc(rq.request_text)}</b>\nPriority: ${esc(rq.priority)}\nDate: ${fmtDateTime(rq.created_at)}` + (rq.admin_reply ? `\nReply: <i>${esc(rq.admin_reply)}</i>` : '');
    const kb = [
      [b('✅ Mark Added', `adm:rqs:${rq.id}:added`), b('❌ Reject', `adm:rqs:${rq.id}:rejected`)],
      [b('💬 Reply User', `adm:rqrep:${rq.id}`), b('🗑️ Delete', `adm:rqdel:${rq.id}`)],
      [b('🔙 Requests', 'adm:rq:p:1')],
    ];
    return await show(c, txt, kb);
  }
  if (sub === 'rqs') {
    if (!can(c, 'requests')) return await denyAdmin(c, 'requests');
    const rid = parseInt(a, 10);
    const rq = await dbOne(c.env, 'SELECT * FROM movie_requests WHERE id = ?', rid);
    if (!rq) return;
    await dbRun(c.env, 'UPDATE movie_requests SET status = ?, updated_at = ? WHERE id = ?', b1, now(), rid);
    await logAudit(c, 'REQUEST_STATUS', 'request', rid, b1);
    if (c.cfg.notify_request_status !== '0') {
      try { await sendTo(c.env, rq.user_id, `📨 Your movie request <b>#${rid}</b> (${esc(rq.request_text)}) has been marked as <b>${b1.toUpperCase()}</b>.`); } catch (e) {}
    }
    await answerCb(c, `Marked ${b1}`);
    return await adminRequestsView(c, 'p', 1);
  }
  if (sub === 'rqrep') {
    if (!can(c, 'requests')) return await denyAdmin(c, 'requests');
    await setState(c.env, c.uid, 'adm_rq_reply', { reqId: parseInt(a, 10) });
    return await show(c, `💬 Send reply message for Request #${a} (will notify the user):`, [[b('🔙 Cancel', `adm:rqv:${a}`)]]);
  }
  if (sub === 'rqdel') {
    if (!can(c, 'requests')) return await denyAdmin(c, 'requests');
    await dbRun(c.env, 'DELETE FROM movie_requests WHERE id = ?', parseInt(a, 10));
    await logAudit(c, 'DELETE_REQUEST', 'request', a, '');
    return await adminRequestsView(c, 'p', 1);
  }

  /* Referrals */
  if (sub === 'ref') return await adminReferralsView(c);
  if (sub === 'reftog') {
    if (!can(c, 'referrals')) return await denyAdmin(c, 'referrals');
    await setCfg(c.env, 'ref_enabled', c.cfg.ref_enabled === '1' ? '0' : '1');
    c.cfg = await loadCfg(c.env);
    await logAudit(c, 'TOGGLE_REFERRAL', 'config', 'ref_enabled', c.cfg.ref_enabled);
    return await adminReferralsView(c);
  }
  if (sub === 'refbon') {
    if (!can(c, 'referrals')) return await denyAdmin(c, 'referrals');
    await setState(c.env, c.uid, 'adm_ref_bonus', {});
    return await show(c, `💰 Send new referral bonus in USD (current: ${c.cfg.ref_bonus || 0.25}):`, [[b('🔙 Cancel', 'adm:ref')]]);
  }

  /* Broadcast */
  if (sub === 'bc') return await adminBroadcastView(c);
  if (sub === 'bcn') {
    if (!can(c, 'broadcast')) return await denyAdmin(c, 'broadcast');
    await setState(c.env, c.uid, 'adm_bc_compose', { aud: a || 'all' });
    return await show(c, `📢 <b>Compose Broadcast</b> (Audience: <b>${esc(a || 'all')}</b>)\nSend text, photo, video, or document.\n<i>Send /cancel to abort.</i>`, [[b('🔙 Cancel', 'adm:bc')]]);
  }
  if (sub === 'bcrun') {
    if (!can(c, 'broadcast')) return await denyAdmin(c, 'broadcast');
    await answerCb(c, 'Resuming broadcast…');
    return await runBroadcast(c);
  }
  if (sub === 'bcstop') {
    if (!can(c, 'broadcast')) return await denyAdmin(c, 'broadcast');
    await delCfg(c.env, 'bc_job');
    await logAudit(c, 'BROADCAST_STOP', 'broadcast', 'job', 'Cancelled');
    return await adminBroadcastView(c);
  }
  if (sub === 'ntog') {
    if (!can(c, 'config')) return await denyAdmin(c, 'config');
    return await show(c, '🔔 <b>Notification Toggles</b>', [
      [b(`New Movie: ${c.cfg.notify_new_movie !== '0' ? 'ON' : 'OFF'}`, 'adm:cfg:nmov')],
      [b(`Request Status: ${c.cfg.notify_request_status !== '0' ? 'ON' : 'OFF'}`, 'adm:cfg:nreq')],
      [b(`Payment Status: ${c.cfg.notify_payment !== '0' ? 'ON' : 'OFF'}`, 'adm:cfg:npay')],
      [b('🔙 Broadcast', 'adm:bc')],
    ]);
  }

  /* Config */
  if (sub === 'cfg') {
    if (!can(c, 'config')) return await denyAdmin(c, 'config');
    const tog = {
      maint: 'maintenance_mode',
      reg: 'registration_open',
      prot: 'protect_content',
      sdl: 'stop_downloads',
      sreq: 'stop_requests',
      spay: 'stop_payments',
      nmov: 'notify_new_movie',
      nreq: 'notify_request_status',
      npay: 'notify_payment',
    };
    if (tog[a]) {
      const k = tog[a];
      const next = c.cfg[k] === '1' ? '0' : '1';
      await setCfg(c.env, k, next);
      c.cfg = await loadCfg(c.env);
      await logAudit(c, 'CONFIG_TOGGLE', 'config', k, next);
      return await adminConfigView(c);
    }
    if (a === 'fjoin' || a === 'bdisc' || a === 'bname' || a === 'mmsg') {
      await setState(c.env, c.uid, 'adm_cfg_val', { key: a });
      const labels = { fjoin: 'Force-join channel username/ID (or - to turn off)', bdisc: 'Bundle discount % (0-90)', bname: 'Bot display name', mmsg: 'Maintenance mode message' };
      return await show(c, `✏️ Send new value for <b>${labels[a]}</b>:`, [[b('🔙 Cancel', 'adm:cfg')]]);
    }
    return await adminConfigView(c);
  }

  /* Security */
  if (sub === 'sec') return await adminSecurityView(c);
  if (sub === 'secadd') {
    if (c.adminRole !== 'super_admin') return await denyAdmin(c, 'super_admin');
    await setState(c.env, c.uid, 'adm_sec_add', {});
    return await show(c, `➕ Add Admin:\nSend: <code>USER_ID ROLE NAME</code>\nRoles: <code>${ADMIN_ROLES.join(', ')}</code>`, [[b('🔙 Cancel', 'adm:sec')]]);
  }
  if (sub === 'secrm') {
    if (c.adminRole !== 'super_admin') return await denyAdmin(c, 'super_admin');
    await dbRun(c.env, 'DELETE FROM admins WHERE user_id = ?', parseInt(a, 10));
    await logAudit(c, 'REMOVE_ADMIN', 'admin', a, '');
    return await adminSecurityView(c);
  }

  /* Database & Logs */
  if (sub === 'db') return await adminDbView(c);
  if (sub === 'dbbk') {
    if (!can(c, 'database')) return await denyAdmin(c, 'database');
    const kind = a || 'config';
    const payload = { settings: await dbAll(c.env, 'SELECT * FROM settings'), vip_plans: await dbAll(c.env, 'SELECT * FROM vip_plans') };
    if (kind === 'full') {
      payload.counts = {
        users: num((await dbOne(c.env, 'SELECT COUNT(*) AS n FROM users') || {}).n),
        movies: num((await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movies') || {}).n),
        parts: num((await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts') || {}).n),
      };
      payload.admins = await dbAll(c.env, 'SELECT user_id, name, role, is_active FROM admins');
    }
    const summary = `${kind} snapshot (${Object.keys(payload).join(', ')})`;
    await dbRun(c.env, 'INSERT INTO backups (type, summary, payload, created_by, created_at) VALUES (?, ?, ?, ?, ?)', kind, summary, JSON.stringify(payload), c.uid, now());
    await logAudit(c, 'CREATE_BACKUP', 'backup', kind, summary);
    await answerCb(c, 'Backup saved!');
    return await adminDbView(c);
  }
  if (sub === 'dbcln') {
    if (!can(c, 'database')) return await denyAdmin(c, 'database');
    await dbRun(c.env, 'DELETE FROM user_states WHERE updated_at < ?', now() - 7 * 86400);
    await logAudit(c, 'DB_CLEANUP', 'db', 'user_states', `Removed stale states`);
    await answerCb(c, 'Cleanup complete!');
    return await adminDbView(c);
  }
  if (sub === 'lg') return await adminLogsView(c, parseInt(a || '1', 10), '');
  if (sub === 'lgf') return await adminLogsView(c, parseInt(a || '1', 10), 'FAILED_AUTH');
}

/* ============================================================
   PART 5: STATE MACHINE, COMMANDS, CALLBACK ROUTER & WORKER ENTRY
   ============================================================ */

/* ---------- Multi-Step State Machine ---------- */
async function handleState(c, st, m) {
  const name = st && st.state;
  const data = (st && st.data) || {};
  const text = String((m.photo ? m.caption : m.caption || m.text) || '').trim();
  const photoId = m.photo && m.photo.length ? m.photo[m.photo.length - 1].file_id : null;

  if (text === '/cancel') {
    await clearState(c.env, c.uid);
    return c.isAdmin && String(name || '').startsWith('adm_')
      ? await adminHomeView(c)
      : await sendStart(c);
  }

  /* User States */
  if (name === 'search') return await runSearch(c, text);
  if (name === 'req_movie') return await saveMovieRequest(c, m);
  if (name === 'dep_proof') return await submitDeposit(c, data, text);
  if (name === 'redeem') return await redeemCode(c, text);

  /* Admin States */
  if (!c.isAdmin) {
    await clearState(c.env, c.uid);
    return;
  }

  if (name === 'adm_gsearch') {
    await clearState(c.env, c.uid);
    const q = text.trim();
    if (!q) return await adminHomeView(c);
    const mvs = await dbAll(c.env, 'SELECT id, title, year FROM movies WHERE active = 1 AND (title LIKE ? OR id = ?) LIMIT 5', `%${q}%`, parseInt(q, 10) || -1);
    const usrs = await dbAll(c.env, 'SELECT user_id, first_name, username FROM users WHERE user_id = ? OR username LIKE ? LIMIT 5', parseInt(q, 10) || -1, `%${q.replace(/^@/, '')}%`);
    const deps = await dbAll(c.env, 'SELECT id, amount, currency, status FROM deposits WHERE txid LIKE ? LIMIT 5', `%${q}%`);
    let out = `🔍 <b>Global Search: "${esc(q)}"</b>\n`;
    const kb = [];
    for (const mv of mvs) kb.push([b(`🎬 #${mv.id} ${cut(mv.title, 28)}`, `adm:mvv:${mv.id}`)]);
    for (const u of usrs) kb.push([b(`👤 ${u.user_id} ${cut(u.first_name || u.username || '', 20)}`, `adm:usv:${u.user_id}`)]);
    for (const d of deps) kb.push([b(`💳 Dep #${d.id} ${d.amount} ${d.currency} (${d.status})`, `adm:depv:${d.id}`)]);
    if (!kb.length) out += '\n<i>No matching records found.</i>';
    kb.push([b('🔙 Admin Home', 'adm:home')]);
    return await sendTo(c.env, c.chatId, out, kb);
  }

  if (name === 'adm_mv_add') {
    const parts = text.split('|').map((s) => s.trim());
    if (!parts[0]) {
      return await sendTo(
        c.env,
        c.chatId,
        '⚠️ Title is required. Format:\n<code>Title | Year | Price | Quality | Size | Video | Audio | Language | Subtitle | Collection</code>'
      );
    }
    const rawTitle = parts[0];
    const rawYear = parseInt(parts[1], 10) || null;
    const price = num(parts[2], 0);
    const quality = parts[3] || '';
    const sizeText = parts[4] || '';
    const videoCodec = parts[5] || '';
    const audio = parts[6] || '';
    const language = parts[7] || '';
    const subtitles = parts[8] || '';
    const rawFranchise = parts[9] || '';

    const tmdb = await fetchTMDBMovie(c.env, rawTitle, rawYear);
    const title = (tmdb && tmdb.title) || rawTitle;
    const originalTitle = (tmdb && tmdb.original_title) || '';
    const year = (tmdb && tmdb.release_date ? parseInt(tmdb.release_date.slice(0, 4), 10) : rawYear) || null;
    const releaseDate = (tmdb && tmdb.release_date) || '';
    const overview = (tmdb && tmdb.overview) || '';
    const genres = tmdb && tmdb.genres ? tmdb.genres.map((g) => g.name).join(', ') : '';
    const industry = tmdb ? inferIndustry(tmdb.production_countries || [], tmdb.original_language || '') : '';
    const runtime = tmdb && tmdb.runtime ? `${tmdb.runtime} min` : '';
    const director = tmdb && tmdb.credits && tmdb.credits.crew
      ? (tmdb.credits.crew.find((cr) => cr.job === 'Director') || {}).name || ''
      : '';
    const imdbRating = tmdb && tmdb.vote_average ? +num(tmdb.vote_average).toFixed(1) : 0;
    const tmdbId = tmdb && tmdb.id ? String(tmdb.id) : '';
    const poster = photoId || (tmdb && tmdb.poster_path ? `${TMDB_IMG}${tmdb.poster_path}` : null);
    const franchise = rawFranchise || (tmdb && tmdb.belongs_to_collection ? tmdb.belongs_to_collection.name : '');

    const r = await dbRun(
      c.env,
      "INSERT INTO movies (title, original_title, year, release_date, price, quality, quality_tags, size_text, codec, audio, language, subtitles, genres, industry, runtime, director, franchise, imdb_rating, tmdb_id, overview, poster, status, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', 1, ?, ?)",
      title, originalTitle, year, releaseDate, price, quality, quality, sizeText, videoCodec, audio, language, subtitles, genres, industry, runtime, director, franchise, imdbRating, tmdbId, overview, poster, now(), now()
    );
    const mid = r && r.meta && r.meta.last_row_id;
    await clearState(c.env, c.uid);
    await logAudit(c, 'ADD_MOVIE', 'movie', mid, `${title} (${year || '?'})${tmdb ? ' [TMDB]' : ''}`);
    return await adminMovieDetailView(c, mid);
  }

  if (name === 'adm_mv_bulk') {
    let arr;
    try { arr = JSON.parse(text); } catch (e) { return await sendTo(c.env, c.chatId, '❌ Invalid JSON. Send a JSON array of objects.'); }
    if (!Array.isArray(arr) || !arr.length) return await sendTo(c.env, c.chatId, '❌ Expected a non-empty JSON array.');
    let added = 0;
    for (const item of arr.slice(0, 100)) {
      if (!item || !item.title) continue;
      await dbRun(
        c.env,
        "INSERT INTO movies (title, year, price, quality, quality_tags, size_text, genres, industry, language, franchise, imdb_rating, overview, status, active, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'published',1,?,?)",
        String(item.title), parseInt(item.year, 10) || null, num(item.price, 0),
        String(item.quality || ''), String(item.quality_tags || item.quality || ''), String(item.size_text || ''),
        String(item.genres || ''), String(item.industry || ''), String(item.language || ''),
        String(item.franchise || ''), num(item.imdb_rating, 0), String(item.overview || ''), now(), now()
      );
      added++;
    }
    await clearState(c.env, c.uid);
    await logAudit(c, 'BULK_IMPORT', 'movie', 'batch', `Imported ${added} movies`);
    return await sendTo(c.env, c.chatId, `✅ Imported <b>${added}</b> movie(s)!`, [[b('🎬 Movies', 'adm:mv:1')]]);
  }

  if (name === 'adm_mv_find') {
    await clearState(c.env, c.uid);
    const rows = await dbAll(
      c.env,
      'SELECT id, title, year, active FROM movies WHERE title LIKE ? OR id = ? OR year = ? ORDER BY id DESC LIMIT 15',
      `%${text}%`, parseInt(text, 10) || -1, parseInt(text, 10) || -1
    );
    const kb = rows.map((mv) => [b(`${mv.active ? '' : '🗑 '}#${mv.id} ${cut(mv.title, 28)} (${mv.year || '?'})`, mv.active ? `adm:mvv:${mv.id}` : `adm:mvres:${mv.id}`)]);
    kb.push([b('🔙 Movies', 'adm:mv:1')]);
    return await sendTo(c.env, c.chatId, `🔍 Found <b>${rows.length}</b> movie(s):`, kb);
  }

  if (name === 'adm_mv_ef') {
    const allowed = new Set(['title', 'original_title', 'year', 'release_date', 'price', 'size_text', 'imdb_id', 'imdb_rating', 'tmdb_id', 'runtime', 'director', 'cast_crew', 'country', 'franchise', 'trailer_url', 'codec', 'subtitles', 'audio', 'overview', 'availability', 'poster', 'backdrop', 'tags']);
    const field = data.field;
    if (!allowed.has(field)) { await clearState(c.env, c.uid); return; }
    let val = (field === 'poster' || field === 'backdrop') && photoId ? photoId : (text === '-' ? '' : text);
    if (field === 'year') val = parseInt(val, 10) || null;
    if (field === 'price' || field === 'imdb_rating') val = num(val, 0);
    await dbRun(c.env, `UPDATE movies SET ${field} = ?, updated_at = ? WHERE id = ?`, val, now(), data.movieId);
    await clearState(c.env, c.uid);
    await logAudit(c, 'EDIT_MOVIE_FIELD', 'movie', data.movieId, field);
    return await adminMovieDetailView(c, data.movieId);
  }

  if (name === 'adm_fadd' || name === 'adm_fadd_pts') {
    if (text === '/done') {
      await clearState(c.env, c.uid);
      const cnt = await dbOne(c.env, 'SELECT COUNT(*) AS n FROM movie_parts WHERE movie_id = ?', data.movieId);
      await dbRun(c.env, 'UPDATE movies SET total_parts = ?, updated_at = ? WHERE id = ?', num(cnt && cnt.n), now(), data.movieId);
      return await adminMovieFilesView(c, data.movieId);
    }
    const fwdId = (m.forward_from_message_id) || (m.forward_origin && m.forward_origin.message_id);
    if (name === 'adm_fadd' && !fwdId && !/^\d+(\s*[,\s]\s*\d+)*$/.test(text)) {
      await setState(c.env, c.uid, 'adm_fadd_pts', { movieId: data.movieId, quality: cut(text, 24) });
      return await sendTo(c.env, c.chatId, `✅ Quality set to <b>${esc(cut(text, 24))}</b>.\nNow send channel <b>message_id</b>(s) (space/comma separated) or forward posts from your storage channel.\nSend <code>/done</code> when finished.`);
    }
    const ids = fwdId ? [fwdId] : text.split(/[\s,]+/).map((x) => parseInt(x, 10)).filter((x) => x > 0);
    if (!ids.length) return await sendTo(c.env, c.chatId, '⚠️ Send valid numeric message IDs, forward channel posts, or send <code>/done</code>.');
    const curMax = await dbOne(c.env, 'SELECT COALESCE(MAX(part_no),0) AS mx FROM movie_parts WHERE movie_id = ? AND quality_label = ?', data.movieId, data.quality || 'default');
    let partNo = num(curMax && curMax.mx);
    for (const msgId of ids) {
      partNo++;
      await dbRun(c.env, 'INSERT INTO movie_parts (movie_id, quality_label, part_no, message_id, is_available, created_at) VALUES (?, ?, ?, ?, 1, ?)', data.movieId, data.quality || 'default', partNo, msgId, now());
    }
    await logAudit(c, 'ADD_FILE_PARTS', 'movie', data.movieId, `Added ${ids.length} part(s) (${data.quality || 'default'})`);
    return await sendTo(c.env, c.chatId, `✅ Added <b>${ids.length}</b> part(s) to Quality <b>${esc(data.quality || 'default')}</b>. Send more or <code>/done</code>.`);
  }

  if (name === 'adm_flink') {
    const parts = text.split('|').map((s) => s.trim());
    if (parts.length < 2) return await sendTo(c.env, c.chatId, '⚠️ Format: <code>QUALITY | URL | SIZE</code>');
    const q = cut(parts[0] || 'default', 24);
    const url = parts[1];
    const sz = parts[2] || '';
    const curMax = await dbOne(c.env, 'SELECT COALESCE(MAX(part_no),0) AS mx FROM movie_parts WHERE movie_id = ? AND quality_label = ?', data.movieId, q);
    await dbRun(c.env, 'INSERT INTO movie_parts (movie_id, quality_label, part_no, message_id, file_size, link_url, is_available, created_at) VALUES (?, ?, ?, 0, ?, ?, 1, ?)', data.movieId, q, num(curMax && curMax.mx) + 1, sz, url, now());
    await clearState(c.env, c.uid);
    await logAudit(c, 'ADD_DIRECT_LINK', 'movie', data.movieId, q);
    return await adminMovieFilesView(c, data.movieId);
  }

  if (name === 'adm_us_find') {
    await clearState(c.env, c.uid);
    const id = parseInt(text, 10);
    const u = Number.isFinite(id) && id > 0
      ? await dbOne(c.env, 'SELECT user_id FROM users WHERE user_id = ?', id)
      : await dbOne(c.env, 'SELECT user_id FROM users WHERE LOWER(username) = LOWER(?)', text.replace(/^@/, ''));
    if (!u) return await sendTo(c.env, c.chatId, '❌ User not found.', [[b('🔙 Users', 'adm:us:1')]]);
    return await adminUserProfileView(c, u.user_id);
  }

  if (name === 'adm_us_vip' || name === 'adm_vip_gr') {
    let tid = data.targetId;
    let days;
    if (name === 'adm_vip_gr') {
      const p = text.split(/\s+/);
      tid = parseInt(p[0], 10);
      days = parseInt(p[1], 10);
    } else {
      days = parseInt(text, 10);
    }
    if (!tid || !Number.isFinite(days) || days < 0) return await sendTo(c.env, c.chatId, '⚠️ Invalid input. Send numeric days (0 = Lifetime).');
    const u = await dbOne(c.env, 'SELECT * FROM users WHERE user_id = ?', tid);
    if (!u) return await sendTo(c.env, c.chatId, '❌ User not found.');
    const exp = days === 0 ? -1 : (num(u.vip_expires) > now() ? num(u.vip_expires) : now()) + days * 86400;
    await dbRun(c.env, "UPDATE users SET vip_plan = 'manual', vip_expires = ? WHERE user_id = ?", exp, tid);
    await clearState(c.env, c.uid);
    await logAudit(c, 'GRANT_VIP', 'user', tid, days === 0 ? 'Lifetime' : `${days}d`);
    try { await sendTo(c.env, tid, `👑 <b>VIP Access Granted!</b>\nExpires: <b>${exp === -1 ? 'Never (Lifetime)' : fmtDate(exp)}</b>`); } catch (e) {}
    return await adminUserProfileView(c, tid);
  }

  if (name === 'adm_us_bal') {
    const raw = text.trim();
    if (raw.startsWith('=')) await dbRun(c.env, 'UPDATE users SET balance = ? WHERE user_id = ?', Math.max(0, num(raw.slice(1))), data.targetId);
    else await dbRun(c.env, 'UPDATE users SET balance = MAX(0, balance + ?) WHERE user_id = ?', num(raw), data.targetId);
    await clearState(c.env, c.uid);
    await logAudit(c, 'EDIT_BALANCE', 'user', data.targetId, raw);
    return await adminUserProfileView(c, data.targetId);
  }

  if (name === 'adm_us_note') {
    await dbRun(c.env, 'UPDATE users SET admin_note = ? WHERE user_id = ?', text === '-' ? '' : cut(text, 300), data.targetId);
    await clearState(c.env, c.uid);
    await logAudit(c, 'EDIT_USER_NOTE', 'user', data.targetId, '');
    return await adminUserProfileView(c, data.targetId);
  }

  if (name === 'adm_vip_add') {
    const p = text.split('|').map((s) => s.trim());
    if (p.length < 4) return await sendTo(c.env, c.chatId, '⚠️ Format: <code>CODE | Name | Days | Price | Limit</code>');
    await dbRun(c.env, 'INSERT OR REPLACE INTO vip_plans (code, name, days, price, member_limit, is_active, sort_order) VALUES (?, ?, ?, ?, ?, 1, 99)', p[0].toLowerCase().slice(0, 12), p[1], parseInt(p[2], 10) || 0, num(p[3], 0), parseInt(p[4], 10) || 0);
    await clearState(c.env, c.uid);
    await logAudit(c, 'ADD_PLAN', 'vip_plan', p[0], p[1]);
    return await adminVipView(c);
  }

  if (name === 'adm_vip_price') {
    await dbRun(c.env, 'UPDATE vip_plans SET price = ? WHERE code = ?', num(text, 0), data.code);
    await clearState(c.env, c.uid);
    await logAudit(c, 'EDIT_PLAN_PRICE', 'vip_plan', data.code, text);
    return await adminVipView(c);
  }

  if (name === 'adm_pm_set') {
    const pm = payMethod(data.methodId);
    if (!pm) { await clearState(c.env, c.uid); return; }
    if (text === '-') {
      await delCfg(c.env, pm.key);
      await delCfg(c.env, pm.key + '_qr');
    } else {
      if (text) await setCfg(c.env, pm.key, text);
      if (photoId) await setCfg(c.env, pm.key + '_qr', photoId);
    }
    c.cfg = await loadCfg(c.env);
    await clearState(c.env, c.uid);
    await logAudit(c, 'SET_PAY_METHOD', 'config', pm.id, text === '-' ? 'disabled' : 'updated');
    return await adminPayMethodsView(c);
  }

  if (name === 'adm_pay_rates') {
    const p = text.split(/\s+/);
    if (p[0]) await setCfg(c.env, 'rate_bdt', String(num(p[0], 120)));
    if (p[1]) await setCfg(c.env, 'rate_inr', String(num(p[1], 84)));
    if (p[2]) await setCfg(c.env, 'min_deposit', String(num(p[2], 1)));
    c.cfg = await loadCfg(c.env);
    await clearState(c.env, c.uid);
    await logAudit(c, 'SET_RATES', 'config', 'rates', text);
    return await adminPaymentsView(c, 'p');
  }

  if (name === 'adm_pay_find') {
    await clearState(c.env, c.uid);
    const dep = await dbOne(c.env, 'SELECT id FROM deposits WHERE txid LIKE ? ORDER BY id DESC LIMIT 1', `%${text}%`);
    if (!dep) return await sendTo(c.env, c.chatId, '❌ TxID not found.', [[b('🔙 Payments', 'adm:pay:p')]]);
    return await adminCb(c, ['adm', 'depv', String(dep.id)]);
  }

  if (name === 'adm_rq_reply') {
    const rq = await dbOne(c.env, 'SELECT * FROM movie_requests WHERE id = ?', data.reqId);
    await clearState(c.env, c.uid);
    if (!rq) return await sendTo(c.env, c.chatId, '❌ Request not found.');
    await dbRun(c.env, 'UPDATE movie_requests SET admin_reply = ?, updated_at = ? WHERE id = ?', text, now(), data.reqId);
    await logAudit(c, 'REPLY_REQUEST', 'request', data.reqId, cut(text, 80));
    try { await sendTo(c.env, rq.user_id, `💬 <b>Admin Reply to Request #${rq.id}</b> (${esc(rq.request_text)}):\n\n${esc(text)}`); } catch (e) {}
    return await adminRequestsView(c, 'p', 1);
  }

  if (name === 'adm_ref_bonus') {
    await setCfg(c.env, 'ref_bonus', String(Math.max(0, num(text, 0.25))));
    c.cfg = await loadCfg(c.env);
    await clearState(c.env, c.uid);
    await logAudit(c, 'SET_REF_BONUS', 'config', 'ref_bonus', c.cfg.ref_bonus);
    return await adminReferralsView(c);
  }

  if (name === 'adm_bc_compose') {
    await clearState(c.env, c.uid);
    let kind = 'text';
    let fileId = '';
    if (m.photo && m.photo.length) { kind = 'photo'; fileId = m.photo[m.photo.length - 1].file_id; }
    else if (m.video) { kind = 'video'; fileId = m.video.file_id; }
    else if (m.document) { kind = 'document'; fileId = m.document.file_id; }
    return await startBroadcast(c, { aud: data.aud || 'all', kind, fileId, text: m.caption || m.text || '' });
  }

  if (name === 'adm_cfg_val') {
    const map = { fjoin: 'force_join_channel', bdisc: 'bundle_discount', bname: 'bot_name', mmsg: 'maintenance_msg' };
    const k = map[data.key];
    if (k) {
      await setCfg(c.env, k, text === '-' ? '' : text);
      c.cfg = await loadCfg(c.env);
      await logAudit(c, 'SET_CONFIG', 'config', k, text === '-' ? 'cleared' : cut(text, 50));
    }
    await clearState(c.env, c.uid);
    return await adminConfigView(c);
  }

  if (name === 'adm_sec_add') {
    const p = text.split(/\s+/);
    const aid = parseInt(p[0], 10);
    const role = ADMIN_ROLES.includes(p[1]) ? p[1] : 'support_staff';
    const aname = p.slice(2).join(' ') || 'Admin';
    if (!aid) return await sendTo(c.env, c.chatId, '⚠️ Send: <code>USER_ID ROLE NAME</code>');
    await dbRun(c.env, 'INSERT OR REPLACE INTO admins (user_id, name, role, is_active, added_by, created_at) VALUES (?, ?, ?, 1, ?, ?)', aid, aname, role, c.uid, now());
    await clearState(c.env, c.uid);
    await logAudit(c, 'ADD_ADMIN', 'admin', aid, `${role} (${aname})`);
    return await adminSecurityView(c);
  }
}

/* ---------- Incoming Message Handler ---------- */
async function onMessage(env, ctx, m) {
  if (!m || !m.from || !m.chat || m.chat.type !== 'private') return;
  const c = await makeCtx(env, ctx, m.from, m.chat.id, null);

  if (num(c.u.is_banned) === 1 && !c.isAdmin) {
    return await sendTo(env, c.chatId, '🚫 Your account has been banned. Contact @' + SUPPORT_USERNAME);
  }

  const text = String(m.text || '').trim();
  const cmd = text.split(/\s+/)[0].split('@')[0].toLowerCase();
  const args = text.includes(' ') ? text.slice(text.indexOf(' ') + 1).trim() : '';

  /* Global Maintenance Guard */
  if (c.cfg.maintenance_mode === '1' && !c.isAdmin && !cmd.startsWith('/admin')) {
    return await sendTo(env, c.chatId, c.cfg.maintenance_msg || '🛠️ Bot is currently under maintenance. Please check back soon.');
  }

  /* Cancel clears active state */
  if (cmd === '/cancel') {
    await clearState(env, c.uid);
    return c.isAdmin && args === 'admin' ? await adminHomeView(c) : await sendStart(c);
  }

  /* Admin Slash Commands */
  const ADMIN_CMDS = new Set([
    '/admin', '/dashboard', '/addmovie', '/movies', '/files', '/users', '/user',
    '/grantvip', '/revokevip', '/ban', '/unban', '/payments', '/requests',
    '/broadcast', '/maintenance', '/emergency', '/stats', '/admins', '/logs',
    '/backup', '/health',
  ]);
  if (ADMIN_CMDS.has(cmd)) {
    if (!c.isAdmin) {
      await logAudit(c, 'FAILED_AUTH', 'command', cmd, `User ${c.uid}`);
      return await sendTo(env, c.chatId, '⛔ Admin access only.');
    }
    if (cmd === '/admin') return await adminHomeView(c);
    if (cmd === '/dashboard' || cmd === '/stats') return await adminDashView(c);
    if (cmd === '/addmovie') return await adminCb(c, ['adm', 'mvadd']);
    if (cmd === '/movies') return await adminMoviesView(c, 1, false);
    if (cmd === '/files') return args ? await adminMovieFilesView(c, parseInt(args, 10)) : await adminFilesHomeView(c, 1);
    if (cmd === '/users') return await adminUsersView(c, 1);
    if (cmd === '/user') {
      if (!args) return await adminCb(c, ['adm', 'usfind']);
      const id = parseInt(args, 10);
      const u = Number.isFinite(id) ? await dbOne(env, 'SELECT user_id FROM users WHERE user_id = ?', id) : await dbOne(env, 'SELECT user_id FROM users WHERE LOWER(username)=LOWER(?)', args.replace(/^@/, ''));
      return u ? await adminUserProfileView(c, u.user_id) : await sendTo(env, c.chatId, '❌ User not found.');
    }
    if (cmd === '/grantvip') {
      if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
      const p = args.split(/\s+/);
      const tid = parseInt(p[0], 10);
      const days = parseInt(p[1] || '30', 10);
      if (!tid) return await adminCb(c, ['adm', 'vipgr']);
      const u = await dbOne(env, 'SELECT * FROM users WHERE user_id = ?', tid);
      if (!u) return await sendTo(env, c.chatId, '❌ User not found.');
      const exp = days === 0 ? -1 : (num(u.vip_expires) > now() ? num(u.vip_expires) : now()) + days * 86400;
      await dbRun(env, "UPDATE users SET vip_plan = 'manual', vip_expires = ? WHERE user_id = ?", exp, tid);
      await logAudit(c, 'GRANT_VIP', 'user', tid, `${days}d`);
      return await adminUserProfileView(c, tid);
    }
    if (cmd === '/revokevip') {
      if (!can(c, 'vip')) return await denyAdmin(c, 'vip');
      const tid = parseInt(args, 10);
      if (!tid) return await sendTo(env, c.chatId, 'Usage: <code>/revokevip USER_ID</code>');
      await dbRun(env, 'UPDATE users SET vip_plan = NULL, vip_expires = 0 WHERE user_id = ?', tid);
      await logAudit(c, 'REVOKE_VIP', 'user', tid, 'via command');
      return await adminUserProfileView(c, tid);
    }
    if (cmd === '/ban' || cmd === '/unban') {
      if (!can(c, 'users')) return await denyAdmin(c, 'users');
      const tid = parseInt(args, 10);
      if (!tid) return await sendTo(env, c.chatId, `Usage: <code>${cmd} USER_ID</code>`);
      await dbRun(env, 'UPDATE users SET is_banned = ? WHERE user_id = ?', cmd === '/ban' ? 1 : 0, tid);
      await logAudit(c, cmd === '/ban' ? 'BAN_USER' : 'UNBAN_USER', 'user', tid, 'via command');
      return await adminUserProfileView(c, tid);
    }
    if (cmd === '/payments') return await adminPaymentsView(c, 'p');
    if (cmd === '/requests') return await adminRequestsView(c, 'p', 1);
    if (cmd === '/broadcast') return await adminBroadcastView(c);
    if (cmd === '/maintenance') return await adminCb(c, ['adm', 'cfg', 'maint']);
    if (cmd === '/emergency') return await adminConfigView(c);
    if (cmd === '/admins') return await adminSecurityView(c);
    if (cmd === '/logs') return await adminLogsView(c, 1, '');
    if (cmd === '/backup') return await adminDbView(c);
    if (cmd === '/health') return await adminInfoHealthView(c);
  }

  /* User Commands */
  if (cmd === '/start') {
    await clearState(env, c.uid);
    if (args && /^ref_(\d+)$/i.test(args)) {
      const refId = parseInt(args.slice(4), 10);
      if (refId && refId !== c.uid && num(c.u.referred_by) === 0) {
        const refUser = await dbOne(env, 'SELECT user_id FROM users WHERE user_id = ?', refId);
        if (refUser) {
          await dbRun(env, 'UPDATE users SET referred_by = ? WHERE user_id = ?', refId, c.uid);
          await dbRun(env, 'UPDATE users SET referral_count = referral_count + 1 WHERE user_id = ?', refId);
          c.u.referred_by = refId;
        }
      }
    }
    if (args && /^m_(\d+)$/i.test(args)) {
      const mv = await dbOne(env, 'SELECT * FROM movies WHERE id = ? AND active = 1', parseInt(args.slice(2), 10));
      if (mv) return await show(c, await movieView(c, mv.id, 'lat.1'));
    }
    if (c.isSuperAdmin && c.cfg.cmds_synced !== '1') { await registerBotCommands(env); await setCfg(env, 'cmds_synced', '1'); }
    if (!(await checkForceJoin(c))) return;
    return await sendStart(c);
  }
  if (cmd === '/home' || cmd === '/menu') { await clearState(env, c.uid); return await show(c, homeView(c)); }
  if (cmd === '/settings' || text === RK.set || text === '⚙️ Settings') { await clearState(env, c.uid); return await show(c, settingsView(c)); }
  if (cmd === '/library') { await clearState(env, c.uid); return await show(c, await listLibrary(c, 1)); }
  if (cmd === '/help') { await clearState(env, c.uid); return await show(c, helpView(c)); }

  /* Active Multi-Step State */
  const st = await getState(env, c.uid);
  if (st && st.state && st.state !== 'search_last' && st.state !== 'dl_resume') {
    return await handleState(c, st, m);
  }

  /* Fallback: Force-join check then treat plain text as movie search */
  if (!(await checkForceJoin(c))) return;
  if (text) return await runSearch(c, text);
}

/* ---------- Callback Query Router ---------- */
async function onCallback(env, ctx, cq) {
  if (!cq || !cq.from) return;
  const msg = cq.message || {};
  const c = await makeCtx(env, ctx, cq.from, (msg.chat && msg.chat.id) || cq.from.id, cq.message || null);
  c.cbId = cq.id;
  const data = String(cq.data || '');
  const p = data.split(':');
  const k = p[0];

  if (k === 'noop') return await answerCb(c);

  /* Global Ban & Maintenance Guards */
  if (num(c.u.is_banned) === 1 && !c.isAdmin) return await answerCb(c, 'Account banned.', true);
  if (c.cfg.maintenance_mode === '1' && !c.isAdmin && k !== 'adm') {
    return await answerCb(c, 'Bot is under maintenance.', true);
  }

  /* Admin Panel Route */
  if (k === 'adm') {
    await answerCb(c);
    return await adminCb(c, p);
  }

  if (k === 'fjchk') {
    const ok = await checkForceJoin(c);
    if (ok) { await answerCb(c, 'Verified!'); return await sendStart(c); }
    return await answerCb(c, 'Please join the required channel first.', true);
  }

  if (!['dl', 'dlr', 'dlp', 'wadd', 'wrem'].includes(k)) await answerCb(c);

  /* Home & Main Catalog Grids */
  if (k === 'home') return await show(c, homeView(c));
  if (k === 'lat') return await show(c, await listLatest(c, parseInt(p[1] || '1', 10)));
  if (k === 'top') return await show(c, await listPopular(c, parseInt(p[1] || '1', 10)));
  if (k === 'imdb') return await show(c, await listImdbTop(c, parseInt(p[1] || '1', 10)));
  if (k === 'awd') return await show(c, await listAwards(c, parseInt(p[1] || '1', 10)));
  if (k === 'wl') return await show(c, await listWishlist(c, parseInt(p[1] || '1', 10)));
  if (k === 'lib') return await show(c, await listLibrary(c, parseInt(p[1] || '1', 10)));
  if (k === 'fra') return await show(c, await franchiseList(c, parseInt(p[1] || '1', 10)));
  if (k === 'fr' || k === 'frm') return await show(c, await listFranchise(c, parseInt(p[1] || '0', 10), parseInt(p[2] || '1', 10)));
  if (k === 'fpk' || k === 'pk') return await packView(c, parseInt(p[1] || '0', 10));
  if (k === 'fpb') return await buyPack(c, parseInt(p[1] || '0', 10));

  /* Search & Movie Card (with See More / Show Less) */
  if (k === 'sq') return await promptSearch(c);
  if (k === 'sr') {
    const st = await getState(env, c.uid);
    return await listSearch(c, (st && st.data && st.data.q) || '', parseInt(p[1] || '1', 10));
  }
  if (k === 'mv') {
    const mv = await dbOne(env, 'SELECT * FROM movies WHERE id = ? AND active = 1', parseInt(p[1], 10));
    if (!mv) return await show(c, '❌ Movie not found.', [HOME_ROW]);
    return await show(c, await movieView(c, mv.id, p[2] || 'lat.1', false));
  }
  if (k === 'mvmore') {
    return await show(c, await movieView(c, parseInt(p[1], 10), p[2] || 'lat.1', true));
  }
  if (k === 'mvless') {
    return await show(c, await movieView(c, parseInt(p[1], 10), p[2] || 'lat.1', false));
  }
  if (k === 'dl') return await onDownload(c, parseInt(p[1], 10));
  if (k === 'dlr') return await onResume(c, parseInt(p[1], 10), parseInt(p[2] || '0', 10));
  if (k === 'dlp') return await onNextPart(c, parseInt(p[1], 10), parseInt(p[2] || '0', 10));
  if (k === 'buy') return await buyMovie(c, parseInt(p[1], 10));
  if (k === 'wadd') return await toggleWishlist(c, parseInt(p[1], 10), true);
  if (k === 'wrem') return await toggleWishlist(c, parseInt(p[1], 10), false);

  /* VIP & Deposits */
  if (k === 'vip') return await show(c, await vipView(c));
  if (k === 'vipb') return await show(c, await vipPlanView(c, p[1]));
  if (k === 'vipd') return await vipMethodsView(c, p[1]);
  if (k === 'vipw') return await buyVipWithWallet(c, p[1]);
  if (k === 'dep') return await depositMethodsView(c);
  if (k === 'pm') return await showPaymentDetails(c, p[1], p[2] || 'wallet', p[3] === '0' ? null : p[3]);
  if (k === 'redeem') {
    await setState(env, c.uid, 'redeem', {});
    return await show(c, '🎁 <b>Redeem Promo / Gift Code</b>\nSend your code below:\n<i>Send /cancel to exit.</i>', [BACK_HOME_ROW]);
  }
  if (k === 'req') {
    if (c.cfg.stop_requests === '1' && !c.isAdmin) {
      return await show(c, '🛑 Movie requests are temporarily paused by admin.', [BACK_HOME_ROW]);
    }
    await setState(env, c.uid, 'req_movie', {});
    return await show(c, '📝 <b>Request a Movie</b>\nSend the <b>movie name and release year</b>.\nYou may also attach a <b>poster photo</b> with the name in caption.\n\n<i>Send /cancel to exit.</i>', [BACK_HOME_ROW]);
  }

  /* Settings & Sub-menus */
  if (k === 'setm') return await show(c, settingsView(c));
  if (k === 'acc') return await show(c, await accountSettingsView(c));
  if (k === 'mem') return await show(c, await membershipView(c));
  if (k === 'bset') return await show(c, botSettingsView(c));
  if (k === 'bs') {
    if (p[1] === 'priv') return await show(c, privacyView(c));
    if (p[1] === 'sec') return await show(c, securityView(c));
    if (p[1] === 'pay') return await show(c, paymentPrefsView(c));
  }
  if (k === 'set') return await handleSetting(c, p[1]);
  if (k === 'slang') {
    if (p[1]) {
      await dbRun(env, 'UPDATE users SET language = ? WHERE user_id = ?', p[1], c.uid);
      await reloadUser(c);
    }
    return await show(c, languageView(c));
  }

  /* Multi-Filter Engine */
  if (k === 'flt') {
    const kind = p[1];
    if (kind === 'yr') return await show(c, await releaseYearFilterView(c, parseInt(p[2] || '1', 10)));
    if (kind === 'gen') return await show(c, multiPickView(c, { code: 'gen', field: 'genres', title: '🎭 <b>Filter by Genre</b>', items: GENRES }));
    if (kind === 'ind') return await show(c, multiPickView(c, { code: 'ind', field: 'industry', title: '🌍 <b>Filter by Industry</b>', items: INDUSTRIES }));
    if (kind === 'lng') return await show(c, multiPickView(c, { code: 'lng', field: 'language', title: '🗣️ <b>Filter by Language</b>', items: AUDIO_LANGUAGES }));
    if (kind === 'ql') return await show(c, multiPickView(c, { code: 'ql', field: 'quality', title: '🎞️ <b>Filter by Quality</b>', items: QUALITIES }));
  }
  if (k === 'ftog') {
    const kind = p[1];
    const filters = getFilters(c.u);
    if (kind === 'yr') {
      const yr = parseInt(p[2], 10);
      filters.years = toggleInList(filters.years || [], yr);
      await saveFilters(c, filters);
      return await show(c, await releaseYearFilterView(c, parseInt(p[3] || '1', 10)));
    }
    const idx = parseInt(p[2], 10);
    const catalogMap = { gen: [GENRES, 'genres'], ind: [INDUSTRIES, 'industry'], lng: [AUDIO_LANGUAGES, 'language'], ql: [QUALITIES, 'quality'] };
    const entry = catalogMap[kind];
    if (entry && entry[0][idx] !== undefined) {
      const item = entry[0][idx];
      const val = typeof item === 'string' ? item : item.id || item.label;
      filters[entry[1]] = toggleInList(filters[entry[1]] || [], val);
      await saveFilters(c, filters);
      const titleMap = { genres: '🎭 <b>Filter by Genre</b>', industry: '🌍 <b>Filter by Industry</b>', language: '🗣️ <b>Filter by Language</b>', quality: '🎞️ <b>Filter by Quality</b>' };
      return await show(c, multiPickView(c, { code: kind, field: entry[1], title: titleMap[entry[1]], items: entry[0] }));
    }
  }
  if (k === 'fclr') {
    await clearFilters(c);
    return p[1] === 'list' ? await show(c, await listFiltered(c, 1)) : await show(c, settingsView(c));
  }
  if (k === 'fltr') return await show(c, await listFiltered(c, parseInt(p[1] || '1', 10)));

  /* Activity, Referral, About & Help */
  if (k === 'act') {
    if (p[1] === 'rv') return await show(c, await recentlyViewedView(c));
    if (p[1] === 'rs') return await show(c, recentlySearchedView(c));
    return await show(c, await activityView(c));
  }
  if (k === 'ref') {
    if (p[1] === 'h') return await show(c, await referralHistoryView(c));
    if (p[1] === 'r') return await show(c, referralRulesView(c));
    return await show(c, await referralView(c));
  }
  if (k === 'abt') {
    if (p[1] === 'guide') return await show(c, userGuideView(c));
    if (p[1] === 'rules') return await show(c, rulesPolicyView(c));
    return await show(c, aboutBotView(c));
  }
  if (k === 'guide') return await show(c, guideView(c));
  if (k === 'help') return await show(c, helpView(c));
  if (k === 'phist') return await show(c, await historyView(c));
}

/* ---------- Update Dispatcher & Worker Fetch ---------- */
async function processUpdate(env, ctx, upd) {
  await ensureSchema(env);
  try {
    if (upd.callback_query) await onCallback(env, ctx, upd.callback_query);
    else if (upd.message) await onMessage(env, ctx, upd.message);
  } catch (err) {
    console.error('Update error:', err && (err.stack || err.message || err));
  }
}

async function registerBotCommands(env) {
  const userCmds = [
    { command: 'start', description: 'Open Latest Releases' },
    { command: 'home', description: 'Open Main Menu' },
    { command: 'settings', description: 'Filters, Account & Settings' },
    { command: 'library', description: 'My Purchased Movies' },
    { command: 'help', description: 'Help & Support' },
  ];
  await tg(env, 'setMyCommands', { commands: userCmds });
  const aid = parseInt(String(env.ADMIN_ID || '').trim(), 10);
  if (aid > 0) {
    const adminCmds = [
      ...userCmds,
      { command: 'admin', description: 'Open Admin Control Panel' },
      { command: 'dashboard', description: 'Live Bot Dashboard' },
      { command: 'addmovie', description: 'Add New Movie' },
      { command: 'movies', description: 'Manage Movies' },
      { command: 'files', description: 'Manage Movie Files' },
      { command: 'users', description: 'Manage Users' },
      { command: 'payments', description: 'Pending Payments' },
      { command: 'requests', description: 'Movie Requests' },
      { command: 'broadcast', description: 'Send Broadcast' },
      { command: 'maintenance', description: 'Toggle Maintenance Mode' },
      { command: 'stats', description: 'Statistics & Analytics' },
      { command: 'admins', description: 'Manage Admin Roles' },
      { command: 'logs', description: 'Activity & Audit Logs' },
      { command: 'backup', description: 'Database & Backups' },
      { command: 'health', description: 'System Health Check' },
    ];
    await tg(env, 'setMyCommands', {
      commands: adminCmds,
      scope: { type: 'chat', chat_id: aid },
    });
  }
}

async function setupWebhook(env, request) {
  const url = new URL(request.url);
  const webhookUrl = `${url.origin}/webhook`;
  const secret = env.WEBHOOK_SECRET || DEFAULT_SECRET;
  const r = await tg(env, 'setWebhook', {
    url: webhookUrl,
    secret_token: secret,
    drop_pending_updates: true,
    allowed_updates: ['message', 'callback_query'],
  });
  await registerBotCommands(env);
  return new Response(JSON.stringify({ webhookUrl, telegram: r, commandsRegistered: true }, null, 2), {
    headers: { 'Content-Type': 'application/json' },
  });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname === '/setup') return await setupWebhook(env, request);
    if (url.pathname === '/health') {
      try {
        await ensureSchema(env);
        await dbOne(env, 'SELECT 1 AS ok');
        return new Response(JSON.stringify({ ok: true, bot: BOT_USERNAME, version: BOT_VERSION, uptime: fmtUptime() }), {
          headers: { 'Content-Type': 'application/json' },
        });
      } catch (e) {
        return new Response(JSON.stringify({ ok: false, error: String(e && e.message) }), { status: 500 });
      }
    }
    if (request.method === 'POST' && (url.pathname === '/webhook' || url.pathname === '/')) {
      const secret = env.WEBHOOK_SECRET || DEFAULT_SECRET;
      const hdr = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
      if (secret && hdr !== secret) return new Response('Forbidden', { status: 403 });
      let upd;
      try { upd = await request.json(); } catch (e) { return new Response('Bad JSON', { status: 400 }); }
      ctx.waitUntil(processUpdate(env, ctx, upd));
      return new Response('OK', { status: 200 });
    }
    return new Response(`@${BOT_USERNAME} v${BOT_VERSION} is running.`, { status: 200 });
  },
};