/* ==========================================================================
   BLURAY REMUX MOVIES — Telegram Store Bot
   Cloudflare Workers (ES Module) + D1
   Bot: @BluRayRemuxMoviesBot   Support: @Maruf_Support
   Secrets: BOT_TOKEN, ADMIN_ID, CHANNEL_ID, WEBHOOK_SECRET
   Binding: DB (D1)
   ========================================================================== */

const BOT_USERNAME = 'BluRayRemuxMoviesBot';
const SUPPORT_USERNAME = 'Maruf_Support';
const DEFAULT_SECRET = 'BlurayRemuxMoviesKey24X7';

/* ---------- Auto-migration (same statements as schema.sql) ---------- */
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS users ( user_id INTEGER PRIMARY KEY, first_name TEXT, username TEXT, language TEXT NOT NULL DEFAULT 'en', balance REAL NOT NULL DEFAULT 0, vip_plan TEXT, vip_expires INTEGER NOT NULL DEFAULT 0, movies_per_page INTEGER NOT NULL DEFAULT 10, default_quality TEXT NOT NULL DEFAULT 'all', audio_pref TEXT NOT NULL DEFAULT 'all', subtitle_pref TEXT NOT NULL DEFAULT 'english', delivery_mode TEXT NOT NULL DEFAULT 'all', catalog_view TEXT NOT NULL DEFAULT 'card', currency TEXT NOT NULL DEFAULT 'USD', alerts INTEGER NOT NULL DEFAULT 1, referred_by INTEGER NOT NULL DEFAULT 0, ref_paid INTEGER NOT NULL DEFAULT 0, referral_count INTEGER NOT NULL DEFAULT 0, referral_earned REAL NOT NULL DEFAULT 0, total_downloads INTEGER NOT NULL DEFAULT 0, search_history TEXT NOT NULL DEFAULT '[]', joined_at INTEGER NOT NULL DEFAULT 0, last_seen INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS user_states ( user_id INTEGER PRIMARY KEY, state TEXT, temp_data TEXT NOT NULL DEFAULT '{}', updated_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS temp_parts ( user_id INTEGER NOT NULL, message_id INTEGER NOT NULL, PRIMARY KEY (user_id, message_id) )",
  "CREATE TABLE IF NOT EXISTS movies ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, year INTEGER, quality TEXT, size_text TEXT, total_parts INTEGER NOT NULL DEFAULT 0, audio TEXT, subtitles TEXT, codec TEXT, poster TEXT, price REAL NOT NULL DEFAULT 0, franchise TEXT, is_vip_free INTEGER NOT NULL DEFAULT 1, downloads INTEGER NOT NULL DEFAULT 0, rating REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS movie_parts ( id INTEGER PRIMARY KEY AUTOINCREMENT, movie_id INTEGER NOT NULL, part_no INTEGER NOT NULL, message_id INTEGER NOT NULL, UNIQUE (movie_id, part_no) )",
  "CREATE TABLE IF NOT EXISTS orders ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, movie_id INTEGER NOT NULL, price REAL NOT NULL DEFAULT 0, method TEXT, created_at INTEGER NOT NULL DEFAULT 0, UNIQUE (user_id, movie_id) )",
  "CREATE TABLE IF NOT EXISTS deposits ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, method TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, amount_usd REAL NOT NULL DEFAULT 0, currency TEXT, txid TEXT, purpose TEXT NOT NULL DEFAULT 'wallet', plan_code TEXT, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL DEFAULT 0, resolved_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS vip_plans ( code TEXT PRIMARY KEY, name TEXT NOT NULL, days INTEGER NOT NULL DEFAULT 30, price REAL NOT NULL DEFAULT 0, sort_order INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS vip_purchases ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, plan_code TEXT, plan_name TEXT, price REAL NOT NULL DEFAULT 0, method TEXT, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS coupons ( code TEXT PRIMARY KEY, type TEXT NOT NULL DEFAULT 'balance', value REAL NOT NULL DEFAULT 0, vip_days INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 1, used_count INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS coupon_uses ( code TEXT NOT NULL, user_id INTEGER NOT NULL, used_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (code, user_id) )",
  "CREATE TABLE IF NOT EXISTS wishlist ( user_id INTEGER NOT NULL, movie_id INTEGER NOT NULL, added_at INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (user_id, movie_id) )",
  "CREATE TABLE IF NOT EXISTS movie_requests ( id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, request_text TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL DEFAULT 0 )",
  "CREATE TABLE IF NOT EXISTS settings ( key TEXT PRIMARY KEY, value TEXT )",
  "CREATE INDEX IF NOT EXISTS idx_movies_active ON movies (active, id)",
  "CREATE INDEX IF NOT EXISTS idx_movies_franchise ON movies (franchise)",
  "CREATE INDEX IF NOT EXISTS idx_movie_parts_movie ON movie_parts (movie_id, part_no)",
  "CREATE INDEX IF NOT EXISTS idx_orders_user ON orders (user_id, id)",
  "CREATE INDEX IF NOT EXISTS idx_deposits_user ON deposits (user_id, id)",
  "CREATE INDEX IF NOT EXISTS idx_deposits_status ON deposits (status)",
  "CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_txid ON deposits (method, txid) WHERE status IN ('pending', 'approved')",
  "CREATE INDEX IF NOT EXISTS idx_wishlist_user ON wishlist (user_id)",
  "CREATE INDEX IF NOT EXISTS idx_requests_status ON movie_requests (status)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1m', '1 Month VIP Pass', 30, 4.99, 1)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('3m', '3 Months VIP Pass', 90, 12.99, 2)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('6m', '6 Months VIP Pass', 180, 22.99, 3)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('1y', '1 Year VIP Pass', 365, 39.99, 4)",
  "INSERT OR IGNORE INTO vip_plans (code, name, days, price, sort_order) VALUES ('life', 'Lifetime VIP Pass', 0, 79.99, 5)",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_bdt', '120')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('rate_inr', '84')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('min_deposit', '1')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('ref_bonus', '0.25')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('bundle_discount', '10')",
  "INSERT OR IGNORE INTO settings (key, value) VALUES ('protect_content', '0')"
];
let schemaReady = false;

async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  schemaReady = true;
}

/* ---------- Generic helpers ---------- */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Math.floor(Date.now() / 1000);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const cut = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const fmtDate = (t) => (t ? new Date(t * 1000).toISOString().slice(0, 10) : '—');
const usd = (v) => '$' + num(v).toFixed(2);
const b = (text, data) => ({ text, callback_data: data });
const ub = (text, url) => ({ text, url });
const HOME_ROW = [b('🏠 Back to Home', 'home')];

function pager(base, page, pages) {
  const row = [];
  if (page > 1) row.push(b('◀️ Prev', `${base}:${page - 1}`));
  row.push(b(`${page}/${pages}`, 'noop'));
  if (page < pages) row.push(b('Next ▶️', `${base}:${page + 1}`));
  return row;
}

/* ---------- Constants: payment methods & labels ---------- */
const PAY_METHODS = [
  { code: 'binance', label: 'Binance Pay', cur: 'USDT', kind: 'crypto', field: 'Binance Pay UID', idl: 'Binance Pay Order ID / Transaction ID' },
  { code: 'bybit', label: 'Bybit Pay', cur: 'USDT', kind: 'crypto', field: 'Bybit Pay UID', idl: 'Bybit Pay Order ID / Transaction ID' },
  { code: 'usdt_bep20', label: 'USDT (BEP20)', cur: 'USDT', kind: 'crypto', net: 'BEP20 (BNB Smart Chain)', field: 'USDT BEP20 address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_polygon', label: 'USDT (Polygon)', cur: 'USDT', kind: 'crypto', net: 'Polygon', field: 'USDT Polygon address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_arbitrum', label: 'USDT (Arbitrum)', cur: 'USDT', kind: 'crypto', net: 'Arbitrum One', field: 'USDT Arbitrum address', idl: 'Transaction Hash (TxID)' },
  { code: 'usdt_optimism', label: 'USDT (Optimism)', cur: 'USDT', kind: 'crypto', net: 'Optimism', field: 'USDT Optimism address', idl: 'Transaction Hash (TxID)' },
  { code: 'btc', label: 'Bitcoin (BTC)', cur: 'BTC', kind: 'crypto', net: 'Bitcoin', field: 'Bitcoin address', idl: 'Transaction Hash (TxID)' },
  { code: 'bkash', label: 'bKash', cur: 'BDT', kind: 'fiat', rateKey: 'rate_bdt', sym: '৳', field: 'bKash number', idl: 'bKash TrxID' },
  { code: 'nagad', label: 'Nagad', cur: 'BDT', kind: 'fiat', rateKey: 'rate_bdt', sym: '৳', field: 'Nagad number', idl: 'Nagad TrxID' },
  { code: 'upi', label: 'UPI', cur: 'INR', kind: 'fiat', rateKey: 'rate_inr', sym: '₹', field: 'UPI ID', idl: 'UPI Transaction / UTR Number' },
  { code: 'gpay', label: 'Google Pay', cur: 'INR', kind: 'fiat', rateKey: 'rate_inr', sym: '₹', field: 'Google Pay number / UPI ID', idl: 'Google Pay Transaction ID' },
];
const payMethod = (code) => PAY_METHODS.find((m) => m.code === code);

const QUALITY_LABEL = { all: 'All (4K & 1080p)', '4k': '4K UHD Only', '1080': '1080p Remux Only' };
const AUDIO_LABEL = { all: 'Original + Dubbed', english: 'English Original', hindi_bangla: 'Hindi & Bangla Dub' };
const SUB_LABEL = { english: 'English', multi: 'Multi' };
const DELIVERY_LABEL = { all: 'All Parts at Once', part: 'Part-by-Part Interactive' };
const VIEW_LABEL = { card: 'Poster Card View', list: 'Compact Text List' };

/* ---------- Languages & minimal UI localization ---------- */
const LANGS = [
  ['en', 'English'], ['bn', 'বাংলা'], ['hi', 'हिन्दी'], ['ar', 'العربية'], ['es', 'Español'],
  ['fr', 'Français'], ['de', 'Deutsch'], ['pt', 'Português'], ['ru', 'Русский'], ['tr', 'Türkçe'],
  ['id', 'Indonesia'], ['ur', 'اردو'], ['zh', '中文'], ['ja', '日本語'], ['ko', '한국어'],
  ['it', 'Italiano'], ['th', 'ไทย'], ['vi', 'Tiếng Việt'], ['fa', 'فارسی'], ['ne', 'नेपाली'],
];
const langName = (code) => (LANGS.find((l) => l[0] === code) || LANGS[0])[1];

const T = {
  explore: {
    en: 'Explore our vault or grab a VIP Pass below 👇',
    bn: 'নিচে আমাদের ভল্ট ঘুরে দেখুন অথবা VIP পাস নিন 👇',
    hi: 'नीचे हमारा वॉल्ट देखें या VIP पास लें 👇',
    ar: 'استكشف مكتبتنا أو احصل على بطاقة VIP أدناه 👇',
    es: 'Explora nuestra bóveda o consigue un pase VIP abajo 👇',
    fr: 'Explorez notre coffre ou prenez un Pass VIP ci-dessous 👇',
    de: 'Entdecke unseren Tresor oder hol dir unten einen VIP-Pass 👇',
    pt: 'Explore nosso cofre ou adquira um passe VIP abaixo 👇',
    ru: 'Изучайте наше хранилище или оформите VIP-пропуск ниже 👇',
    tr: 'Kasamızı keşfedin veya aşağıdan VIP Pass alın 👇',
    id: 'Jelajahi brankas kami atau ambil VIP Pass di bawah 👇',
    ur: 'ہمارا ویلٹ دیکھیں یا نیچے سے VIP پاس حاصل کریں 👇',
    zh: '浏览我们的片库，或在下方获取 VIP 通行证 👇',
    ja: 'ボルトを探索するか、下のVIPパスを入手してください 👇',
    ko: '아래에서 보관함을 둘러보거나 VIP 패스를 받아보세요 👇',
    it: 'Esplora il nostro caveau o ottieni un VIP Pass qui sotto 👇',
    th: 'สำรวจคลังของเรา หรือรับ VIP Pass ด้านล่าง 👇',
    vi: 'Khám phá kho phim hoặc nhận VIP Pass bên dưới 👇',
    fa: 'گاوصندوق ما را ببینید یا از پایین پاس VIP بگیرید 👇',
    ne: 'तल हाम्रो भल्ट हेर्नुहोस् वा VIP पास लिनुहोस् 👇',
  },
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
const tr = (c, key) => (T[key] && (T[key][c.user ? c.user.language : 'en'] || T[key].en)) || '';
const trLang = (lang, key) => (T[key] && (T[key][lang] || T[key].en)) || '';

/* ---------- Telegram API ---------- */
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

/* Smart "edit instead of spam" renderer. v = { text, kb, photo } */
async function show(c, v) {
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

/* ---------- D1 helpers ---------- */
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

/* ---------- Conversation state (D1-backed) ---------- */
async function setState(env, uid, state, data) {
  await dbRun(env,
    'INSERT INTO user_states(user_id,state,temp_data,updated_at) VALUES(?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET state=excluded.state,temp_data=excluded.temp_data,updated_at=excluded.updated_at',
    uid, state, JSON.stringify(data || {}), now());
}
async function getState(env, uid) {
  const r = await dbOne(env, 'SELECT state, temp_data, updated_at FROM user_states WHERE user_id=?', uid);
  if (!r || !r.state) return null;
  if (now() - (r.updated_at || 0) > 6 * 3600) return null;
  let d = {};
  try { d = JSON.parse(r.temp_data || '{}'); } catch (e) { d = {}; }
  return { state: r.state, data: d };
}
async function clearState(env, uid) { await dbRun(env, 'DELETE FROM user_states WHERE user_id=?', uid); }

/* ---------- Users ---------- */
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
  return {
    env, ctx, uid: from.id, chatId, msg, user, cfg, from,
    isAdmin: String(from.id) === String(env.ADMIN_ID), answered: false, cbId: null,
  };
}
async function reloadUser(c) { c.user = await dbOne(c.env, 'SELECT * FROM users WHERE user_id=?', c.uid); return c.user; }

function money(c, v) {
  const cur = (c.user && c.user.currency) || 'USD';
  v = num(v);
  if (cur === 'BDT') return '৳' + (v * num(c.cfg.rate_bdt, 120)).toFixed(2);
  if (cur === 'INR') return '₹' + (v * num(c.cfg.rate_inr, 84)).toFixed(2);
  return '$' + v.toFixed(2);
}


/* ==========================================================================
   VIEWS — HOME / KEYBOARDS
   ========================================================================== */
const RK = {
  all: '📋 All Movies List',
  dep: '💸 Deposit / Add Funds',
  wal: '💰 Wallet Balance',
  help: '🆘 Help & Support',
  set: '⚙️ Settings',
};
const REPLY_KB = {
  keyboard: [[{ text: RK.all }], [{ text: RK.dep }, { text: RK.wal }], [{ text: RK.help }, { text: RK.set }]],
  resize_keyboard: true,
  is_persistent: true,
};

function homeView(c) {
  const text =
    '🎬 <b>BLURAY REMUX MOVIES</b>\n' +
    'Pure Cinema • Zero Compression • Instant Delivery\n\n' +
    'Welcome to the ultimate vault of Untouched 4K UHD (2160p) &amp; 1080p Blu-ray Remux cinema.\n\n' +
    '👑 <b>VIP ALL-ACCESS PASS:</b>\n' +
    'Unlock unlimited instant downloads of every movie in our vault with a single VIP Membership!\n\n' +
    '✨ <b>Why Choose Us?</b>\n' +
    '▸ Original Disc Bitrate (40GB – 120GB)\n' +
    '▸ HDR10, Dolby Vision &amp; IMAX Enhanced\n' +
    '▸ Lossless Dolby Atmos, DTS-HD MA &amp; Multi-Audio\n\n' +
    esc(tr(c, 'explore'));
  const kb = [
    [b('👑 VIP ALL-ACCESS MEMBERSHIP (Unlimited Movies) 👑', 'vip')],
    [b('🔥 Latest Remux Uploads', 'lat:1')],
    [b('🏆 Top Rated & Popular', 'top:1'), b('📦 Franchise & Bundle Packs', 'fra')],
    [b('📚 My Movie Library', 'lib:1'), b('📝 Request a Movie', 'req')],
    [b('🎁 Refer & Earn', 'ref'), b('❤️ My Wishlist', 'wl:1')],
    [b('🪪 My Profile', 'prof'), b('🔍 Search Movies', 'sq')],
    [b('🎬 Browse 4K & 1080p Catalog', 'cat')],
  ];
  return { text, kb };
}

async function sendHome(c) {
  await sendTo(c.env, c.chatId, '🎞️ <b>Vault connected.</b> Quick menu is ready below ⬇️', null, { reply_markup: REPLY_KB });
  const v = homeView(c);
  await sendTo(c.env, c.chatId, v.text, v.kb);
}

/* ==========================================================================
   PROFILE
   ========================================================================== */
function vipStatusText(u) {
  if (isVip(u)) {
    const when = u.vip_expires === -1 ? 'Never expires' : 'Expires ' + fmtDate(u.vip_expires);
    return `Active (${esc(u.vip_plan || 'VIP')} - ${when})`;
  }
  return 'Free User — Upgrade to VIP';
}

function profileView(c) {
  const u = c.user;
  const text =
    '🪪 <b>Profile</b>\n\n' +
    `🪪 Name: <b>${esc(u.first_name || '—')}</b>\n` +
    `🔗 Username: ${u.username ? '@' + esc(u.username) : 'Not set'}\n` +
    `👑 Membership: ${vipStatusText(u)}\n` +
    `💰 Wallet Balance: <b>${num(u.balance).toFixed(2)} USDT</b>\n` +
    `🌐 Language: ${esc(u.language)}\n` +
    `📄 Movies Per Page: ${u.movies_per_page > 0 ? u.movies_per_page : 'All'} Movies\n` +
    `🎞️ Default Quality: ${QUALITY_LABEL[u.default_quality] || 'All (4K & 1080p)'}\n` +
    `📅 Joined: ${fmtDate(u.joined_at)}`;
  const kb = [
    [b('📊 My Purchase & Watch Stats', 'pstat'), b('💳 Deposit & Order History', 'phist')],
    [b('👑 Manage / Upgrade VIP', 'vip'), b('🎟️ Redeem Gift / Promo Code', 'redeem')],
    HOME_ROW,
  ];
  return { text, kb };
}

async function statsView(c) {
  const e = c.env;
  const o = await dbOne(e, 'SELECT COUNT(*) n, COALESCE(SUM(price),0) s FROM orders WHERE user_id=?', c.uid);
  const d = await dbOne(e, "SELECT COUNT(*) n, COALESCE(SUM(amount_usd),0) s FROM deposits WHERE user_id=? AND status='approved'", c.uid);
  const u = c.user;
  const text =
    '📊 <b>My Purchase &amp; Watch Stats</b>\n\n' +
    `📚 Movies in Library: <b>${o.n}</b>\n` +
    `⬇️ Total Downloads Started: <b>${u.total_downloads}</b>\n` +
    `🛒 Spent on Movies: <b>${usd(o.s)}</b>\n` +
    `💸 Approved Deposits: <b>${d.n}</b> (${usd(d.s)})\n` +
    `👥 Friends Referred: <b>${u.referral_count}</b>\n` +
    `🎁 Referral Earnings: <b>${usd(u.referral_earned)}</b>`;
  return { text, kb: [[b('🔙 Back to Profile', 'prof')]] };
}

async function historyView(c) {
  const e = c.env;
  const deps = await dbAll(e, 'SELECT * FROM deposits WHERE user_id=? ORDER BY id DESC LIMIT 8', c.uid);
  const ords = await dbAll(e, 'SELECT o.*, m.title FROM orders o LEFT JOIN movies m ON m.id=o.movie_id WHERE o.user_id=? ORDER BY o.id DESC LIMIT 8', c.uid);
  const icon = { pending: '⏳', approved: '✅', rejected: '❌' };
  let text = '💳 <b>Deposit &amp; Order History</b>\n\n<b>Recent Deposits</b>\n';
  text += deps.length
    ? deps.map((d) => `${icon[d.status] || '•'} #${d.id} • ${usd(d.amount_usd)} • ${esc((payMethod(d.method) || {}).label || d.method)} • ${fmtDate(d.created_at)}`).join('\n')
    : 'No deposits yet.';
  text += '\n\n<b>Recent Orders</b>\n';
  text += ords.length
    ? ords.map((o) => `🎬 ${esc(o.title || 'Removed movie')} • ${o.method === 'vip' ? 'VIP' : usd(o.price)} • ${fmtDate(o.created_at)}`).join('\n')
    : 'No orders yet.';
  return { text, kb: [[b('🔙 Back to Profile', 'prof')]] };
}

/* ==========================================================================
   SETTINGS
   ========================================================================== */
function settingsView(c) {
  const u = c.user;
  const text =
    '⚙️ <b>VAULT &amp; PLAYBACK PREFERENCES</b>\n\n' +
    `▸ Movies Per Page: <b>${u.movies_per_page > 0 ? u.movies_per_page : 'All'}</b> Movies\n` +
    `▸ Interface Language: <b>${esc(langName(u.language))}</b>\n` +
    `▸ Default Video Quality: <b>${QUALITY_LABEL[u.default_quality] || QUALITY_LABEL.all}</b>\n` +
    `▸ Preferred Audio Track: <b>${AUDIO_LABEL[u.audio_pref] || AUDIO_LABEL.all}</b>\n` +
    `▸ Subtitle Preference: <b>${SUB_LABEL[u.subtitle_pref] || 'English'}</b>\n` +
    `▸ Delivery Mode: <b>${DELIVERY_LABEL[u.delivery_mode] || DELIVERY_LABEL.all}</b>\n` +
    `▸ Catalog Layout: <b>${VIEW_LABEL[u.catalog_view] || VIEW_LABEL.card}</b>\n` +
    `▸ Display Currency: <b>${u.currency === 'BDT' ? 'BDT (৳)' : u.currency === 'INR' ? 'INR (₹)' : 'USD ($)'}</b>\n` +
    `▸ Release Alerts: <b>${u.alerts ? 'ON' : 'OFF'}</b>\n\n` +
    '<i>Tap a setting to change it.</i>';
  const kb = [
    [b('📄 Movies Per Page (10/15/All)', 'set:mpp'), b('🌐 Interface Language (20+)', 'set:lang')],
    [b('🎞️ Default Quality Filter', 'set:q'), b('🎙️ Preferred Audio Track', 'set:aud')],
    [b('💬 Subtitle Filter', 'set:sub'), b('📦 Delivery Mode (Batch/Part)', 'set:dm')],
    [b('🖼️ Catalog View (Card/List)', 'set:cv'), b('💱 Display Currency', 'set:cur')],
    [b('🔔 Release & Promo Alerts', 'set:al'), b('🧹 Clear Search History', 'set:clr')],
    [b('📖 Split-Zip Extract Guide', 'guide'), b('🏠 Back to Home', 'home')],
  ];
  return { text, kb };
}

function languageView() {
  const kb = [];
  for (let i = 0; i < LANGS.length; i += 3) {
    kb.push(LANGS.slice(i, i + 3).map((l) => b(l[1], `slang:${l[0]}`)));
  }
  kb.push([b('🔙 Back to Settings', 'setm')]);
  return { text: '🌐 <b>Interface Language</b>\n\nChoose your preferred language (20 available).', kb };
}

function guideView() {
  const text =
    '📖 <b>Split-Zip Extract Guide</b>\n\n' +
    'Large Remux movies are delivered as split archive parts like <code>Movie.zip.001</code>, <code>Movie.zip.002</code> …\n\n' +
    '<b>1.</b> Download <b>ALL</b> parts into the <b>same folder</b>. Do not rename them.\n' +
    '<b>2.</b> Extract starting from the <b>.001</b> file only:\n\n' +
    '🪟 <b>Windows:</b> install 7-Zip → right-click <code>.zip.001</code> → 7-Zip → Extract Here.\n' +
    '🤖 <b>Android:</b> install ZArchiver → tap <code>.zip.001</code> → Extract.\n' +
    '🍎 <b>Mac:</b> use Keka or The Unarchiver → open <code>.zip.001</code>.\n' +
    '🐧 <b>Linux:</b> <code>7z x Movie.zip.001</code>\n\n' +
    '<b>3.</b> You will get a single <code>.mkv</code> file. Play it with VLC, MX Player, Kodi, Plex or Infuse.\n\n' +
    '⚠️ A missing or incomplete part will cause an extraction error. Re-download the part and try again.\n' +
    `Need help? Contact @${SUPPORT_USERNAME}`;
  return { text, kb: [[b('🔙 Back to Settings', 'setm'), b('🏠 Back to Home', 'home')]] };
}

const CYCLES = {
  mpp: ['movies_per_page', [10, 15, 0]],
  q: ['default_quality', ['all', '4k', '1080']],
  aud: ['audio_pref', ['all', 'english', 'hindi_bangla']],
  sub: ['subtitle_pref', ['english', 'multi']],
  dm: ['delivery_mode', ['all', 'part']],
  cv: ['catalog_view', ['card', 'list']],
  cur: ['currency', ['USD', 'BDT', 'INR']],
  al: ['alerts', [1, 0]],
};

async function handleSetting(c, key) {
  if (CYCLES[key]) {
    const [col, vals] = CYCLES[key];
    const cur = c.user[col];
    const idx = vals.indexOf(cur);
    const next = vals[(idx + 1) % vals.length];
    await dbRun(c.env, `UPDATE users SET ${col}=? WHERE user_id=?`, next, c.uid);
    await reloadUser(c);
    await answerCb(c, '✅ Updated');
    return show(c, settingsView(c));
  }
  if (key === 'lang') return show(c, languageView());
  if (key === 'clr') {
    await dbRun(c.env, "UPDATE users SET search_history='[]' WHERE user_id=?", c.uid);
    await answerCb(c, '🧹 Search history cleared');
    return;
  }
}

/* ==========================================================================
   MOVIE LISTS & DETAIL
   ========================================================================== */
const qClause = (pref) => (pref === '4k' ? " AND m.quality LIKE '%4K%'" : pref === '1080' ? " AND m.quality LIKE '%1080%'" : '');

async function renderMovieList(c, o) {
  const u = c.user;
  const card = u.catalog_view !== 'list';
  const per = u.movies_per_page > 0 ? u.movies_per_page : (card ? 15 : 30);
  const qual = o.quality || u.default_quality;
  const from = `FROM movies m ${o.join || ''} WHERE ${o.noActive ? '1=1' : 'm.active=1'}${qClause(qual)}${o.where ? ' AND ' + o.where : ''}`;
  const args = o.args || [];
  const total = (await dbOne(c.env, `SELECT COUNT(*) n ${from}`, ...args)).n;
  const pages = Math.max(1, Math.ceil(total / per));
  const page = Math.min(Math.max(1, o.page || 1), pages);
  const rows = await dbAll(c.env, `SELECT m.* ${from} ORDER BY ${o.order || 'm.id DESC'} LIMIT ? OFFSET ?`, ...args, per, (page - 1) * per);

  if (!rows.length) {
    return {
      text: `${o.title}\n\n😕 ${esc(o.empty || 'No movies found.')}`,
      kb: [...(o.extraTop || []), o.backRow || HOME_ROW],
    };
  }
  const src = `${o.base}:${page}`.replace(/:/g, '.');
  let text = `${o.title}\n<i>${total} movie${total === 1 ? '' : 's'} • Page ${page}/${pages} • ${QUALITY_LABEL[qual] || QUALITY_LABEL.all}</i>\n\n`;
  const btns = [];
  rows.forEach((m, i) => {
    const n = (page - 1) * per + i + 1;
    const yr = m.year ? ` (${m.year})` : '';
    if (card) {
      text += `<b>${n}. ${esc(m.title)}${yr}</b>\n🎞️ ${esc(m.quality || '—')} • 💾 ${esc(m.size_text || '—')} • 📦 ${m.total_parts} parts\n💵 ${money(c, m.price)}${m.is_vip_free ? ' • 👑 VIP Free' : ''}\n\n`;
      btns.push(b(String(n), `mv:${m.id}:${src}`));
    } else {
      text += `${n}. ${esc(m.title)}${yr} — ${esc(cut(m.quality || '', 12))} • ${esc(m.size_text || '')}\n`;
      btns.push([b(cut(`${n}. ${m.title}${yr}`, 44), `mv:${m.id}:${src}`)]);
    }
  });
  let kb = [];
  if (card) { for (let i = 0; i < btns.length; i += 5) kb.push(btns.slice(i, i + 5)); } else kb = btns;
  if (o.extraTop) kb.push(...o.extraTop);
  if (pages > 1) kb.push(pager(o.base, page, pages));
  kb.push(o.backRow || HOME_ROW);
  return { text, kb };
}

function movieText(c, m, matchNote) {
  const lines = [
    `🎬 <b>${esc(m.title)}${m.year ? ' (' + m.year + ')' : ''}</b>`,
    '',
    `🎞️ Quality: <b>${esc(m.quality || '—')}</b>`,
    `💾 Size: <b>${esc(m.size_text || '—')}</b> • 📦 ${m.total_parts} Parts (.zip.001 – .zip.${String(m.total_parts).padStart(3, '0')})`,
    `🎨 Video: ${esc(m.codec || '—')}`,
    `🎙️ Audio: ${esc(m.audio || '—')}`,
    `💬 Subtitles: ${esc(m.subtitles || '—')}`,
  ];
  if (m.franchise) lines.push(`🏷️ Franchise: ${esc(m.franchise)}`);
  if (m.rating > 0) lines.push(`⭐ Rating: ${num(m.rating).toFixed(1)}/10`);
  lines.push(`📥 Downloads: ${m.downloads}`);
  lines.push('');
  lines.push(`💵 Price: <b>${money(c, m.price)}</b>${m.is_vip_free ? ' • 👑 <b>FREE for VIP</b>' : ''}`);
  if (matchNote) lines.push(matchNote);
  return cut(lines.join('\n'), 1000);
}

function prefMatchNote(u, m) {
  const notes = [];
  const audio = (m.audio || '').toLowerCase();
  const subs = (m.subtitles || '').toLowerCase();
  if (u.audio_pref === 'english' && audio.includes('english')) notes.push('🎙️ Matches your audio preference ✅');
  if (u.audio_pref === 'hindi_bangla' && (audio.includes('hindi') || audio.includes('bangla') || audio.includes('bengali'))) notes.push('🎙️ Hindi/Bangla audio available ✅');
  if (u.subtitle_pref === 'multi' && (subs.includes('multi') || subs.split(',').length > 3)) notes.push('💬 Multi-subtitle pack ✅');
  if (u.subtitle_pref === 'english' && subs.includes('english')) notes.push('💬 English subtitles ✅');
  return notes.join('\n');
}

async function movieView(c, id, srcEnc) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id=?', id);
  if (!m || (!m.active && !c.isAdmin)) return { text: '❌ This movie is no longer available.', kb: [HOME_ROW] };
  const owned = await dbOne(c.env, 'SELECT id FROM orders WHERE user_id=? AND movie_id=?', c.uid, id);
  const wl = await dbOne(c.env, 'SELECT movie_id FROM wishlist WHERE user_id=? AND movie_id=?', c.uid, id);
  const vip = isVip(c.user);
  const src = srcEnc || 'home';
  const back = src === 'home' ? 'home' : src.replace(/\./g, ':');
  const kb = [];
  if (owned) kb.push([b('⬇️ Download Now (My Library)', `dl:${id}`)]);
  else if (vip && m.is_vip_free) kb.push([b('⬇️ Download Now (VIP Free)', `dl:${id}`)]);
  else {
    kb.push([b(`🛒 Buy Movie — ${money(c, m.price)}`, `buy:${id}:${src}`)]);
    if (m.is_vip_free) kb.push([b('👑 Get VIP — Download Free', 'vip')]);
  }
  kb.push([wl ? b('💔 Remove from Wishlist', `wrem:${id}:${src}`) : b('❤️ Add to Wishlist', `wadd:${id}:${src}`)]);
  kb.push([b('🔙 Back', back), b('🏠 Home', 'home')]);
  return { text: movieText(c, m, prefMatchNote(c.user, m)), kb, photo: m.poster || null };
}

/* Specific list wrappers */
const listLatest = (c, page) => renderMovieList(c, { title: '🔥 <b>Latest Remux Uploads</b>', base: 'lat', page, order: 'm.id DESC' });
const listTop = (c, page) => renderMovieList(c, { title: '🏆 <b>Top Rated &amp; Popular</b>', base: 'top', page, order: 'm.downloads DESC, m.rating DESC, m.id DESC' });
const listAll = (c, page) => renderMovieList(c, { title: '📋 <b>All Movies (A–Z)</b>', base: 'all', page, order: 'm.title COLLATE NOCASE ASC' });

function listCatalog(c, q, page) {
  const quality = q === '4' ? '4k' : q === '1' ? '1080' : 'all';
  const name = q === '4' ? '4K UHD Remux' : q === '1' ? '1080p Blu-ray Remux' : 'All Releases';
  return renderMovieList(c, {
    title: `🎬 <b>Catalog — ${name}</b>`, base: `cat:${q}`, page, quality, order: 'm.id DESC',
    backRow: [b('🔙 Catalog', 'cat'), b('🏠 Home', 'home')],
  });
}

function catalogMenu() {
  return {
    text: '🎬 <b>Browse 4K &amp; 1080p Catalog</b>\n\nChoose a collection:',
    kb: [
      [b('🌟 All Releases', 'cat:a:1')],
      [b('💎 4K UHD Remux', 'cat:4:1'), b('📀 1080p Remux', 'cat:1:1')],
      HOME_ROW,
    ],
  };
}

async function listLibrary(c, page) {
  return renderMovieList(c, {
    title: '📚 <b>My Movie Library</b>', base: 'lib', page, quality: 'all', noActive: true,
    join: 'JOIN orders o ON o.movie_id=m.id', where: 'o.user_id=?', args: [c.uid], order: 'o.id DESC',
    empty: 'Your library is empty. Buy a movie or download one with VIP to see it here.',
  });
}
async function listWishlist(c, page) {
  return renderMovieList(c, {
    title: '❤️ <b>My Wishlist</b>', base: 'wl', page, quality: 'all',
    join: 'JOIN wishlist w ON w.movie_id=m.id', where: 'w.user_id=?', args: [c.uid], order: 'w.added_at DESC',
    empty: 'Your wishlist is empty. Open any movie and tap “Add to Wishlist”.',
  });
}

async function franchiseList(c) {
  const rows = await dbAll(c.env, "SELECT franchise, COUNT(*) n FROM movies WHERE active=1 AND franchise IS NOT NULL AND franchise<>'' GROUP BY franchise ORDER BY franchise COLLATE NOCASE LIMIT 60");
  if (!rows.length) return { text: '📦 <b>Franchise &amp; Bundle Packs</b>\n\n😕 No franchise packs yet.', kb: [HOME_ROW] };
  const kb = rows.map((r, i) => [b(cut(`📦 ${r.franchise} (${r.n})`, 50), `frm:${i}:1`)]);
  kb.push(HOME_ROW);
  return {
    text: `📦 <b>Franchise &amp; Bundle Packs</b>\n\nBuy a whole franchise at once and save <b>${num(c.cfg.bundle_discount, 10)}%</b>.`,
    kb,
  };
}
async function franchiseByIndex(c, idx) {
  const rows = await dbAll(c.env, "SELECT franchise FROM movies WHERE active=1 AND franchise IS NOT NULL AND franchise<>'' GROUP BY franchise ORDER BY franchise COLLATE NOCASE LIMIT 60");
  return rows[idx] ? rows[idx].franchise : null;
}
async function listFranchise(c, idx, page) {
  const name = await franchiseByIndex(c, idx);
  if (!name) return franchiseList(c);
  return renderMovieList(c, {
    title: `📦 <b>${esc(name)}</b>`, base: `frm:${idx}`, page, quality: 'all', where: 'm.franchise=?', args: [name], order: 'm.year ASC, m.id ASC',
    extraTop: [[b('🛒 Buy Entire Pack (Bundle Discount)', `pk:${idx}`)]],
    backRow: [b('🔙 Packs', 'fra'), b('🏠 Home', 'home')],
  });
}

async function listSearch(c, page) {
  let hist = [];
  try { hist = JSON.parse(c.user.search_history || '[]'); } catch (e) { hist = []; }
  const term = hist[0];
  if (!term) return { text: '🔍 No active search. Tap Search Movies to begin.', kb: [HOME_ROW] };
  const like = `%${term}%`;
  const yr = /^\d{4}$/.test(term) ? parseInt(term, 10) : -1;
  return renderMovieList(c, {
    title: `🔍 <b>Results for “${esc(term)}”</b>`, base: 'srch', page, quality: 'all',
    where: '(m.title LIKE ? OR m.franchise LIKE ? OR m.year=?)', args: [like, like, yr], order: 'm.id DESC',
    empty: 'No matches. Try another title, or tap “Request a Movie” from Home.',
    backRow: [b('🔍 New Search', 'sq'), b('🏠 Home', 'home')],
  });
}

/* ==========================================================================
   VIP
   ========================================================================== */
async function vipView(c) {
  const plans = await dbAll(c.env, 'SELECT * FROM vip_plans ORDER BY sort_order, price');
  const text =
    '👑 <b>VIP ALL-ACCESS MEMBERSHIP</b>\n\n' +
    `Status: ${vipStatusText(c.user)}\n\n` +
    '▸ Unlimited instant downloads of every VIP-eligible movie\n' +
    '▸ New releases the moment they land in the vault\n' +
    '▸ Permanent library access for everything you download\n\n' +
    'Choose a plan 👇';
  const kb = plans.map((p) => [b(`${p.name} — ${money(c, p.price)}`, `vipb:${p.code}`)]);
  kb.push(HOME_ROW);
  return { text, kb };
}

async function vipPlanView(c, code) {
  const p = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code=?', code);
  if (!p) return vipView(c);
  const text =
    `👑 <b>${esc(p.name)}</b>\n\n` +
    `💵 Price: <b>${money(c, p.price)}</b> (${usd(p.price)})\n` +
    `⏳ Duration: <b>${p.days === 0 ? 'Lifetime' : p.days + ' days'}</b>\n` +
    `💰 Your wallet: <b>${usd(c.user.balance)}</b>\n\nHow would you like to pay?`;
  return {
    text,
    kb: [
      [b(`💰 Pay with Wallet Balance (${usd(c.user.balance)})`, `vipw:${code}`)],
      [b('💳 Pay via Crypto / Local Deposit', `vipd:${code}`)],
      [b('🔙 Back to Plans', 'vip')],
    ],
  };
}

async function activateVip(env, uid, plan, method, price) {
  const u = await dbOne(env, 'SELECT vip_expires FROM users WHERE user_id=?', uid);
  let exp;
  if (plan.days === 0 || (u && u.vip_expires === -1)) exp = -1;
  else {
    const base = u && u.vip_expires > now() ? u.vip_expires : now();
    exp = base + plan.days * 86400;
  }
  await dbRun(env, 'UPDATE users SET vip_plan=?, vip_expires=? WHERE user_id=?', plan.name, exp, uid);
  await dbRun(env, 'INSERT INTO vip_purchases(user_id,plan_code,plan_name,price,method,created_at) VALUES(?,?,?,?,?,?)', uid, plan.code || null, plan.name, price || 0, method || null, now());
  return exp;
}

async function buyVipWithWallet(c, code) {
  const p = await dbOne(c.env, 'SELECT * FROM vip_plans WHERE code=?', code);
  if (!p) return answerCb(c, 'Plan not found', true);
  if (c.user.vip_expires === -1) return answerCb(c, '👑 You already have a Lifetime VIP Pass!', true);
  const price = Math.round(num(p.price) * 100) / 100;
  const r = await dbRun(c.env, 'UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?', price, c.uid, price);
  if (!changed(r)) {
    await answerCb(c, 'Insufficient wallet balance', true);
    return show(c, {
      text: `❌ <b>Insufficient balance</b>\n\nPlan: ${esc(p.name)} — ${usd(price)}\nWallet: ${usd(c.user.balance)}\n\nAdd funds or pay directly via Crypto/Local deposit.`,
      kb: [[b('💳 Pay via Crypto / Local Deposit', `vipd:${code}`)], [b('🔙 Back', `vipb:${code}`)]],
    });
  }
  const exp = await activateVip(c.env, c.uid, p, 'wallet', price);
  await reloadUser(c);
  await answerCb(c, '🎉 VIP activated!');
  return show(c, {
    text: `🎉 <b>VIP Activated!</b>\n\nPlan: <b>${esc(p.name)}</b>\n${exp === -1 ? 'Validity: <b>Lifetime</b>' : 'Expires: <b>' + fmtDate(exp) + '</b>'}\n\nEnjoy unlimited downloads of every VIP movie 🍿`,
    kb: [[b('🔥 Latest Remux Uploads', 'lat:1')], HOME_ROW],
  });
}

/* ==========================================================================
   REFERRAL
   ========================================================================== */
function referralView(c) {
  const u = c.user;
  const link = `https://t.me/${BOT_USERNAME}?start=ref_${c.uid}`;
  const text =
    '🎁 <b>Refer &amp; Earn</b>\n\n' +
    `Invite friends and earn <b>${usd(c.cfg.ref_bonus)}</b> wallet credit when each friend makes their first approved deposit.\n\n` +
    `🔗 Your link:\n<code>${link}</code>\n\n` +
    `👥 Friends joined: <b>${u.referral_count}</b>\n` +
    `💰 Earned so far: <b>${usd(u.referral_earned)}</b>`;
  const share = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent('Get Untouched 4K & 1080p Blu-ray Remux movies instantly 🎬')}`;
  return { text, kb: [[ub('📤 Share My Link', share)], HOME_ROW] };
}


/* ==========================================================================
   DELIVERY ENGINE (private channel -> user, split parts)
   ========================================================================== */
async function copyPart(env, toChat, msgId, protect, kb) {
  const body = {
    chat_id: toChat, from_chat_id: env.CHANNEL_ID, message_id: msgId,
    protect_content: !!protect, reply_markup: mk(kb),
  };
  let r = await tg(env, 'copyMessage', body);
  if (!r.ok && r.error_code === 429) {
    const wait = Math.min((r.parameters && r.parameters.retry_after) || 3, 10);
    await sleep((wait + 1) * 1000);
    r = await tg(env, 'copyMessage', body);
  }
  return r;
}

async function notifyAdminFail(env, movie, partNo, r) {
  await sendTo(env, env.ADMIN_ID, `⚠️ <b>Delivery failure</b>\nMovie #${movie.id} <b>${esc(movie.title)}</b> — part ${partNo} could not be copied.\n<code>${esc(cut((r && r.description) || 'unknown', 200))}</code>\nCheck that the bot is an admin of the storage channel and the message still exists.`);
}

async function deliverAll(c, movie, parts, startNo) {
  const env = c.env;
  const protect = c.cfg.protect_content === '1';
  const total = parts.length;
  const t0 = Date.now();
  let failed = 0;
  if (startNo === 1) {
    await sendTo(env, c.chatId, `📦 <b>${esc(movie.title)}</b>\nDelivering <b>${total}</b> part${total === 1 ? '' : 's'}… please keep this chat open.`);
  }
  for (let i = startNo - 1; i < total; i++) {
    if (Date.now() - t0 > 20000) {
      await sendTo(env, c.chatId, `⏸️ Delivered up to part <b>${i}/${total}</b>. Tap below to continue.`, [[b(`▶️ Continue (Part ${i + 1}/${total})`, `dlr:${movie.id}:${i + 1}`)]]);
      return;
    }
    const r = await copyPart(env, c.chatId, parts[i].message_id, protect, null);
    if (!r.ok) { failed++; await notifyAdminFail(env, movie, parts[i].part_no, r); }
    await sleep(900);
  }
  await sendTo(env, c.chatId,
    failed
      ? `⚠️ Delivery finished with <b>${failed}</b> missing part(s). Support has been notified — contact @${SUPPORT_USERNAME} if parts are still missing.`
      : `✅ <b>All ${total} parts delivered!</b>\nThis movie is saved in <b>📚 My Movie Library</b> — you can download it again anytime.`,
    [[b('📖 Split-Zip Extract Guide', 'guide')]]);
}

async function sendPart(c, movie, parts, no) {
  const env = c.env;
  const total = parts.length;
  if (no < 1 || no > total) return;
  const protect = c.cfg.protect_content === '1';
  if (no === 1) {
    await sendTo(env, c.chatId, `📦 <b>${esc(movie.title)}</b>\nPart-by-Part mode • <b>${total}</b> part${total === 1 ? '' : 's'}. Tap the button under each part to get the next one.`);
  }
  const kb = no < total ? [[b(`⬇️ Get Next Part (${no + 1}/${total})`, `nxt:${movie.id}:${no + 1}`)]] : null;
  const r = await copyPart(env, c.chatId, parts[no - 1].message_id, protect, kb);
  if (!r.ok) {
    await notifyAdminFail(env, movie, no, r);
    await sendTo(env, c.chatId, `⚠️ Part ${no} could not be delivered. Support has been notified.`, kb || [[b('📖 Split-Zip Extract Guide', 'guide')]]);
    return;
  }
  if (no === total) {
    await sendTo(env, c.chatId, `✅ <b>Final part delivered!</b> Saved in <b>📚 My Movie Library</b>.`, [[b('📖 Split-Zip Extract Guide', 'guide')]]);
  }
}

async function getParts(env, movieId) {
  return dbAll(env, 'SELECT part_no, message_id FROM movie_parts WHERE movie_id=? ORDER BY part_no', movieId);
}

async function hasAccess(c, movie) {
  const owned = await dbOne(c.env, 'SELECT id FROM orders WHERE user_id=? AND movie_id=?', c.uid, movie.id);
  if (owned) return { ok: true, owned: true };
  if (isVip(c.user) && movie.is_vip_free) return { ok: true, owned: false };
  return { ok: false };
}

async function deliver(c, movie, startNo, mode) {
  const parts = await getParts(c.env, movie.id);
  if (!parts.length) {
    await sendTo(c.env, c.chatId, '⚠️ Files for this movie are not available yet. Please contact support.');
    await sendTo(c.env, c.env.ADMIN_ID, `⚠️ Movie #${movie.id} <b>${esc(movie.title)}</b> has no parts linked but a user tried to download it.`);
    return;
  }
  if (startNo === 1) {
    await dbRun(c.env, 'UPDATE movies SET downloads=downloads+1 WHERE id=?', movie.id);
    await dbRun(c.env, 'UPDATE users SET total_downloads=total_downloads+1 WHERE user_id=?', c.uid);
  }
  const m = mode || c.user.delivery_mode;
  if (m === 'part') return sendPart(c, movie, parts, startNo);
  return deliverAll(c, movie, parts, startNo);
}

async function onDownload(c, id) {
  const movie = await dbOne(c.env, 'SELECT * FROM movies WHERE id=? AND active=1', id);
  if (!movie) return answerCb(c, 'Movie not available', true);
  const acc = await hasAccess(c, movie);
  if (!acc.ok) {
    await answerCb(c, 'Purchase or VIP required', true);
    return show(c, await movieView(c, id, 'home'));
  }
  if (!acc.owned) {
    await dbRun(c.env, "INSERT OR IGNORE INTO orders(user_id,movie_id,price,method,created_at) VALUES(?,?,0,'vip',?)", c.uid, id, now());
  }
  await answerCb(c, '⬇️ Starting delivery…');
  return deliver(c, movie, 1);
}

async function onResume(c, id, no) {
  const movie = await dbOne(c.env, 'SELECT * FROM movies WHERE id=?', id);
  if (!movie) return answerCb(c, 'Movie not available', true);
  const acc = await hasAccess(c, movie);
  if (!acc.ok) return answerCb(c, 'Access required', true);
  await answerCb(c, '▶️ Continuing…');
  await tg(c.env, 'editMessageReplyMarkup', { chat_id: c.chatId, message_id: c.msg.message_id, reply_markup: { inline_keyboard: [] } });
  return deliver(c, movie, no, 'all');
}

async function onNextPart(c, id, no) {
  const movie = await dbOne(c.env, 'SELECT * FROM movies WHERE id=?', id);
  if (!movie) return answerCb(c, 'Movie not available', true);
  const acc = await hasAccess(c, movie);
  if (!acc.ok) return answerCb(c, 'Access required', true);
  await answerCb(c, `⬇️ Sending part ${no}…`);
  await tg(c.env, 'editMessageReplyMarkup', { chat_id: c.chatId, message_id: c.msg.message_id, reply_markup: { inline_keyboard: [] } });
  const parts = await getParts(c.env, id);
  return sendPart(c, movie, parts, no);
}

/* ==========================================================================
   PURCHASES (wallet)
   ========================================================================== */
async function buyConfirmView(c, id, src) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id=? AND active=1', id);
  if (!m) return { text: '❌ Movie not available.', kb: [HOME_ROW] };
  const bal = num(c.user.balance);
  const price = num(m.price);
  const back = src && src !== 'home' ? `mv:${id}:${src}` : `mv:${id}`;
  if (bal + 1e-9 < price) {
    return {
      text: `🛒 <b>${esc(m.title)}</b>\n\nPrice: <b>${usd(price)}</b>\nYour wallet: <b>${usd(bal)}</b>\n\n❌ Insufficient balance. Top up your wallet or get a VIP Pass.`,
      kb: [[b('💸 Add Funds', 'dep')], [b('👑 Get VIP Pass', 'vip')], [b('🔙 Back', back)]],
    };
  }
  return {
    text: `🛒 <b>Confirm Purchase</b>\n\n🎬 ${esc(m.title)}\nPrice: <b>${usd(price)}</b>\nWallet after purchase: <b>${usd(bal - price)}</b>\n\nYou will get permanent access in 📚 My Movie Library.`,
    kb: [[b(`✅ Confirm — Pay ${usd(price)}`, `buyc:${id}`)], [b('🔙 Back', back)]],
  };
}

async function buyMovie(c, id) {
  const e = c.env;
  const m = await dbOne(e, 'SELECT * FROM movies WHERE id=? AND active=1', id);
  if (!m) return answerCb(c, 'Movie not available', true);
  const price = Math.round(num(m.price) * 100) / 100;
  const ins = await dbRun(e, "INSERT OR IGNORE INTO orders(user_id,movie_id,price,method,created_at) VALUES(?,?,?,'wallet',?)", c.uid, id, price, now());
  if (!changed(ins)) {
    await answerCb(c, 'You already own this movie — delivering…');
    return deliver(c, m, 1);
  }
  if (price > 0) {
    const r = await dbRun(e, 'UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?', price, c.uid, price);
    if (!changed(r)) {
      await dbRun(e, 'DELETE FROM orders WHERE user_id=? AND movie_id=?', c.uid, id);
      await answerCb(c, 'Insufficient wallet balance', true);
      return show(c, await buyConfirmView(c, id, 'home'));
    }
  }
  await answerCb(c, '✅ Purchase successful!');
  await reloadUser(c);
  await sendTo(e, c.chatId, `✅ <b>Purchase successful!</b>\n🎬 ${esc(m.title)}\nPaid: ${usd(price)} • Wallet: ${usd(c.user.balance)}`);
  return deliver(c, m, 1);
}

/* Franchise bundle purchase */
async function packSummary(c, idx) {
  const name = await franchiseByIndex(c, idx);
  if (!name) return null;
  const movies = await dbAll(c.env, 'SELECT m.* FROM movies m WHERE m.active=1 AND m.franchise=? AND m.id NOT IN (SELECT movie_id FROM orders WHERE user_id=?)', name, c.uid);
  const disc = Math.min(Math.max(num(c.cfg.bundle_discount, 10), 0), 90);
  const full = movies.reduce((s, m) => s + num(m.price), 0);
  const total = Math.round(full * (1 - disc / 100) * 100) / 100;
  return { name, movies, disc, full, total };
}

async function packView(c, idx) {
  const s = await packSummary(c, idx);
  if (!s) return franchiseList(c);
  if (!s.movies.length) return { text: `📦 <b>${esc(s.name)}</b>\n\n✅ You already own every movie in this pack.`, kb: [[b('🔙 Back', `frm:${idx}:1`)]] };
  const bal = num(c.user.balance);
  const text =
    `📦 <b>${esc(s.name)} — Bundle Pack</b>\n\n` +
    s.movies.map((m) => `▸ ${esc(m.title)}${m.year ? ' (' + m.year + ')' : ''} — ${usd(m.price)}`).join('\n') +
    `\n\nFull price: <s>${usd(s.full)}</s>\nBundle price (−${s.disc}%): <b>${usd(s.total)}</b>\nYour wallet: <b>${usd(bal)}</b>\n\nThe movies are added to your library; download each one whenever you like.`;
  const kb = [];
  if (bal + 1e-9 >= s.total) kb.push([b(`✅ Buy Pack — ${usd(s.total)}`, `pkc:${idx}`)]);
  else kb.push([b('💸 Add Funds', 'dep')]);
  kb.push([b('🔙 Back', `frm:${idx}:1`)]);
  return { text: cut(text, 3900), kb };
}

async function buyPack(c, idx) {
  const s = await packSummary(c, idx);
  if (!s || !s.movies.length) return answerCb(c, 'Nothing to buy', true);
  const r = await dbRun(c.env, 'UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?', s.total, c.uid, s.total);
  if (!changed(r)) return answerCb(c, 'Insufficient wallet balance', true);
  const each = s.total / s.movies.length;
  await c.env.DB.batch(s.movies.map((m) =>
    stmt(c.env, "INSERT OR IGNORE INTO orders(user_id,movie_id,price,method,created_at) VALUES(?,?,?,'bundle',?)", [c.uid, m.id, Math.round(each * 100) / 100, now()])));
  await reloadUser(c);
  await answerCb(c, '✅ Pack purchased!');
  return show(c, {
    text: `✅ <b>Pack purchased!</b>\n${s.movies.length} movies were added to your library for ${usd(s.total)}.\nWallet: ${usd(c.user.balance)}`,
    kb: [[b('📚 Open My Movie Library', 'lib:1')], HOME_ROW],
  });
}

/* ==========================================================================
   WISHLIST / REQUESTS / SEARCH
   ========================================================================== */
async function toggleWishlist(c, id, src, add) {
  if (add) await dbRun(c.env, 'INSERT OR IGNORE INTO wishlist(user_id,movie_id,added_at) VALUES(?,?,?)', c.uid, id, now());
  else await dbRun(c.env, 'DELETE FROM wishlist WHERE user_id=? AND movie_id=?', c.uid, id);
  await answerCb(c, add ? '❤️ Added to wishlist' : '💔 Removed from wishlist');
  return show(c, await movieView(c, id, src));
}

const cancelKb = [[b('❌ Cancel', 'cancel')]];

async function promptSearch(c) {
  await setState(c.env, c.uid, 'awaiting_search_query', {});
  let hist = [];
  try { hist = JSON.parse(c.user.search_history || '[]'); } catch (e) { hist = []; }
  const kb = hist.slice(0, 5).map((h, i) => [b(`🕘 ${cut(h, 40)}`, `sqh:${i}`)]);
  kb.push([b('❌ Cancel', 'cancel')]);
  return show(c, { text: '🔍 <b>Search Movies</b>\n\nType a movie title, franchise or release year:', kb });
}

async function runSearch(c, term) {
  term = term.trim().slice(0, 60);
  let hist = [];
  try { hist = JSON.parse(c.user.search_history || '[]'); } catch (e) { hist = []; }
  hist = [term, ...hist.filter((h) => h.toLowerCase() !== term.toLowerCase())].slice(0, 5);
  await dbRun(c.env, 'UPDATE users SET search_history=? WHERE user_id=?', JSON.stringify(hist), c.uid);
  await reloadUser(c);
  await clearState(c.env, c.uid);
  c.msg = null;
  return show(c, await listSearch(c, 1));
}

async function saveMovieRequest(c, text) {
  text = text.trim().slice(0, 300);
  const r = await dbRun(c.env, 'INSERT INTO movie_requests(user_id,request_text,created_at) VALUES(?,?,?)', c.uid, text, now());
  await clearState(c.env, c.uid);
  await sendTo(c.env, c.chatId, '✅ <b>Request received!</b>\nWe will add it to the vault if it is available in Remux quality. You will get a release alert if alerts are ON.', [HOME_ROW]);
  const who = c.user.username ? '@' + c.user.username : c.user.first_name;
  await sendTo(c.env, c.env.ADMIN_ID, `📝 <b>New Movie Request #${r.meta.last_row_id}</b>\n👤 ${esc(who)} (<code>${c.uid}</code>)\n🎬 ${esc(text)}`, [[b('📝 View Requests', 'a:rq')]]);
}

/* ==========================================================================
   DEPOSITS
   ========================================================================== */
function configuredMethods(c) { return PAY_METHODS.filter((m) => c.cfg['pay_' + m.code]); }

function depositMethodsView(c) {
  const ms = configuredMethods(c);
  if (!ms.length) {
    return { text: `💸 <b>Deposit / Add Funds</b>\n\n⚠️ No payment methods are configured yet. Please contact @${SUPPORT_USERNAME}.`, kb: [[ub('💬 Contact Support', `https://t.me/${SUPPORT_USERNAME}`)], HOME_ROW] };
  }
  const kb = [];
  for (let i = 0; i < ms.length; i += 2) kb.push(ms.slice(i, i + 2).map((m) => b(m.label, `dm:${m.code}`)));
  kb.push([b('❌ Cancel', 'cancel')]);
  return {
    text: `💸 <b>Deposit / Add Funds</b>\n\n💰 Current balance: <b>${usd(c.user.balance)}</b>\n\nChoose a payment method:`,
    kb,
  };
}

function vipMethodsView(c, planCode) {
  const ms = configuredMethods(c);
  if (!ms.length) return depositMethodsView(c);
  const kb = [];
  for (let i = 0; i < ms.length; i += 2) kb.push(ms.slice(i, i + 2).map((m) => b(m.label, `dv:${planCode}:${m.code}`)));
  kb.push([b('🔙 Back', `vipb:${planCode}`)]);
  return { text: '👑 <b>Pay for VIP directly</b>\n\nChoose a payment method:', kb };
}

async function showPaymentDetails(c, d) {
  const pm = payMethod(d.method);
  const addr = c.cfg['pay_' + d.method];
  const qr = c.cfg['qr_' + d.method];
  if (!pm || !addr) {
    await clearState(c.env, c.uid);
    return sendTo(c.env, c.chatId, '⚠️ This payment method is currently unavailable.', [HOME_ROW]);
  }
  let sendLine;
  if (pm.kind === 'fiat') {
    const rate = num(c.cfg[pm.rateKey], 1);
    sendLine = `📤 Send exactly: <b>${pm.sym}${(d.usd * rate).toFixed(2)} ${pm.cur}</b>\n💱 Rate: 1 USD = ${rate} ${pm.cur}`;
  } else if (pm.cur === 'BTC') {
    sendLine = `📤 Send the BTC equivalent of <b>${usd(d.usd)}</b> at the current market rate.`;
  } else {
    sendLine = `📤 Send exactly: <b>${d.usd.toFixed(2)} USDT</b>`;
  }
  const text =
    `💳 <b>${esc(pm.label)} — Payment Details</b>\n\n` +
    (d.purpose === 'vip' ? `👑 Purpose: VIP — ${esc(d.planName || '')}\n` : '💰 Purpose: Wallet top-up\n') +
    `💵 Amount: <b>${usd(d.usd)}</b>\n${sendLine}\n\n` +
    `🏦 ${esc(pm.field)}:\n<code>${esc(addr)}</code>\n` +
    (pm.net ? `\n⚠️ Network: <b>${esc(pm.net)}</b> only. Wrong network = lost funds.\n` : '') +
    `\nAfter paying, reply here with your <b>${esc(pm.idl)}</b> ⬇️`;
  await setState(c.env, c.uid, 'awaiting_deposit_txid', d);
  if (qr) await sendPhotoTo(c.env, c.chatId, qr, text, cancelKb);
  else await sendTo(c.env, c.chatId, text, cancelKb);
}

async function submitDeposit(c, d, txid) {
  txid = txid.trim();
  if (txid.length < 4 || txid.length > 200) return sendTo(c.env, c.chatId, '⚠️ That does not look like a valid transaction ID. Please send it again.', cancelKb);
  const pm = payMethod(d.method);
  const local = pm && pm.kind === 'fiat' ? d.usd * num(c.cfg[pm.rateKey], 1) : d.usd;
  let id;
  try {
    const r = await dbRun(c.env,
      'INSERT INTO deposits(user_id,method,amount,amount_usd,currency,txid,purpose,plan_code,status,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
      c.uid, d.method, Math.round(local * 100) / 100, d.usd, pm ? pm.cur : 'USDT', txid, d.purpose || 'wallet', d.plan || null, 'pending', now());
    id = r.meta.last_row_id;
  } catch (e) {
    console.log('DEPOSIT_INSERT_FAIL', String(e));
    return sendTo(c.env, c.chatId, '⚠️ This transaction ID has already been submitted. If you believe this is a mistake, contact support.', [HOME_ROW]);
  }
  await clearState(c.env, c.uid);
  await sendTo(c.env, c.chatId, `⏳ <b>Deposit #${id} submitted!</b>\nAmount: ${usd(d.usd)} via ${esc(pm ? pm.label : d.method)}\nAn admin will verify your payment shortly. You will be notified here.`, [HOME_ROW]);
  const who = c.user.username ? '@' + c.user.username : c.user.first_name;
  await sendTo(c.env, c.env.ADMIN_ID,
    `💸 <b>New Deposit Request #${id}</b>\n👤 ${esc(who)} (<code>${c.uid}</code>)\n💳 Method: <b>${esc(pm ? pm.label : d.method)}</b>\n💵 Amount: <b>${usd(d.usd)}</b>${pm && pm.kind === 'fiat' ? ` (${pm.sym}${local.toFixed(2)})` : ''}\n🧾 TxID: <code>${esc(txid)}</code>\n🎯 Purpose: ${d.purpose === 'vip' ? 'VIP — ' + esc(d.planName || d.plan) : 'Wallet top-up'}`,
    [[b('✅ Approve Deposit', `a:dep:${id}:ok`), b('❌ Reject Deposit', `a:dep:${id}:no`)]]);
}

async function resolveDeposit(env, id, approve) {
  const d = await dbOne(env, 'SELECT * FROM deposits WHERE id=?', id);
  if (!d) return { ok: false, msg: 'Deposit not found' };
  const r = await dbRun(env, "UPDATE deposits SET status=?, resolved_at=? WHERE id=? AND status='pending'", approve ? 'approved' : 'rejected', now(), id);
  if (!changed(r)) return { ok: false, msg: `Already ${d.status}` };
  const user = await dbOne(env, 'SELECT * FROM users WHERE user_id=?', d.user_id);
  const lang = (user && user.language) || 'en';
  if (!approve) {
    await sendTo(env, d.user_id, `❌ <b>Deposit #${id} rejected.</b>\nWe could not verify your payment. If you believe this is a mistake, contact @${SUPPORT_USERNAME} with your transaction ID.`, [HOME_ROW]);
    return { ok: true, msg: 'Rejected' };
  }
  await dbRun(env, 'UPDATE users SET balance=balance+? WHERE user_id=?', d.amount_usd, d.user_id);
  let extra = '';
  if (d.purpose === 'vip' && d.plan_code) {
    const p = await dbOne(env, 'SELECT * FROM vip_plans WHERE code=?', d.plan_code);
    if (p) {
      const price = Math.round(num(p.price) * 100) / 100;
      const pay = await dbRun(env, 'UPDATE users SET balance=balance-? WHERE user_id=? AND balance>=?', price, d.user_id, price);
      if (changed(pay)) {
        const exp = await activateVip(env, d.user_id, p, d.method, price);
        extra = `\n\n🎉 <b>${esc(p.name)} activated!</b> ${exp === -1 ? 'Lifetime access.' : 'Expires ' + fmtDate(exp) + '.'}`;
      } else {
        extra = `\n\nYour balance is below the plan price (${usd(price)}). Buy the plan from the VIP menu to activate it.`;
      }
    }
  }
  const fresh = await dbOne(env, 'SELECT balance FROM users WHERE user_id=?', d.user_id);
  await sendTo(env, d.user_id, `${esc(trLang(lang, 'dep_ok'))}\n💵 +${usd(d.amount_usd)} • Wallet: <b>${usd(fresh ? fresh.balance : 0)}</b>${extra}`, [HOME_ROW]);
  /* Referral bonus on the referred user's first approved deposit */
  if (user && user.referred_by && !user.ref_paid) {
    const bonus = num((await dbOne(env, "SELECT value FROM settings WHERE key='ref_bonus'") || {}).value, 0);
    await dbRun(env, 'UPDATE users SET ref_paid=1 WHERE user_id=?', d.user_id);
    if (bonus > 0) {
      await dbRun(env, 'UPDATE users SET balance=balance+?, referral_earned=referral_earned+? WHERE user_id=?', bonus, bonus, user.referred_by);
      await sendTo(env, user.referred_by, `🎁 <b>Referral bonus!</b> A friend you invited made their first deposit. <b>+${usd(bonus)}</b> added to your wallet.`);
    }
  }
  return { ok: true, msg: 'Approved' };
}

/* ==========================================================================
   PROMO / GIFT CODES
   ========================================================================== */
async function redeemCode(c, raw) {
  const code = raw.trim().toUpperCase().slice(0, 40);
  const cp = await dbOne(c.env, 'SELECT * FROM coupons WHERE code=? AND active=1', code);
  if (!cp || cp.used_count >= cp.max_uses) {
    return sendTo(c.env, c.chatId, '❌ Invalid, expired or fully used code. Try again or tap Cancel.', cancelKb);
  }
  const ins = await dbRun(c.env, 'INSERT OR IGNORE INTO coupon_uses(code,user_id,used_at) VALUES(?,?,?)', code, c.uid, now());
  if (!changed(ins)) { await clearState(c.env, c.uid); return sendTo(c.env, c.chatId, '⚠️ You have already redeemed this code.', [HOME_ROW]); }
  const upd = await dbRun(c.env, 'UPDATE coupons SET used_count=used_count+1 WHERE code=? AND used_count<max_uses', code);
  if (!changed(upd)) {
    await dbRun(c.env, 'DELETE FROM coupon_uses WHERE code=? AND user_id=?', code, c.uid);
    return sendTo(c.env, c.chatId, '❌ This code has just reached its usage limit.', [HOME_ROW]);
  }
  await clearState(c.env, c.uid);
  if (cp.type === 'vip') {
    const exp = await activateVip(c.env, c.uid, { code: 'promo', name: `VIP Trial (${cp.vip_days} days)`, days: cp.vip_days }, 'promo', 0);
    return sendTo(c.env, c.chatId, `🎉 <b>Code redeemed!</b>\n👑 VIP access for <b>${cp.vip_days} days</b> is active until <b>${fmtDate(exp)}</b>.`, [HOME_ROW]);
  }
  await dbRun(c.env, 'UPDATE users SET balance=balance+? WHERE user_id=?', cp.value, c.uid);
  await reloadUser(c);
  return sendTo(c.env, c.chatId, `🎉 <b>Code redeemed!</b>\n💰 <b>+${usd(cp.value)}</b> added. Wallet: <b>${usd(c.user.balance)}</b>`, [HOME_ROW]);
}

/* ==========================================================================
   HELP / WALLET
   ========================================================================== */
function helpView() {
  return {
    text:
      '🆘 <b>Help &amp; Support</b>\n\n' +
      '<b>How it works</b>\n' +
      '1️⃣ Add funds with 💸 Deposit, or get a 👑 VIP Pass.\n' +
      '2️⃣ Open any movie and tap Download (VIP) or Buy.\n' +
      '3️⃣ Receive all split parts here, then extract the <code>.zip.001</code> file.\n\n' +
      '<b>Tips</b>\n' +
      '▸ Deposits are approved manually — keep your transaction ID ready.\n' +
      '▸ Purchased movies stay in 📚 My Movie Library forever.\n' +
      '▸ Change delivery mode in ⚙️ Settings if you have limited phone storage.\n\n' +
      `Need a human? Message @${SUPPORT_USERNAME}`,
    kb: [[ub('💬 Contact Support', `https://t.me/${SUPPORT_USERNAME}`)], [b('📖 Split-Zip Extract Guide', 'guide')]],
  };
}

function walletText(c) {
  const u = c.user;
  return `💰 <b>Wallet Balance</b>\n\n<b>${usd(u.balance)}</b> USDT` + (u.currency !== 'USD' ? `  ≈  ${money(c, u.balance)}` : '') +
    `\n👑 Membership: ${vipStatusText(u)}`;
}


/* ==========================================================================
   ADMIN PANEL  (restricted to ADMIN_ID)
   ========================================================================== */
const adminCancelKb = [[b('❌ Cancel', 'a:cx')]];
const askAdmin = (c, text, kb) => sendTo(c.env, c.chatId, text, kb || adminCancelKb);

function adminHomeView() {
  return {
    text: '🛠️ <b>ADMIN PANEL</b>\n\nManage the vault, payments, VIP plans and users.',
    kb: [
      [b('🎬 Add New Movie', 'a:newm'), b('🗂️ Manage Movies', 'a:ml:1')],
      [b('👑 Edit VIP Plans & Prices', 'a:vpl'), b('💳 Payment Settings & Deposits', 'a:pay')],
      [b('🎟️ Create Promo / Gift Codes', 'a:promo'), b('📢 Broadcast Message', 'a:bc')],
      [b('📊 Store Analytics', 'a:stats')],
      [b('🏠 Exit Admin', 'home')],
    ],
  };
}

async function adminMovieList(c, page) {
  const per = 10;
  const total = (await dbOne(c.env, 'SELECT COUNT(*) n FROM movies')).n;
  const pages = Math.max(1, Math.ceil(total / per));
  page = Math.min(Math.max(1, page), pages);
  const rows = await dbAll(c.env, 'SELECT id,title,year,active FROM movies ORDER BY id DESC LIMIT ? OFFSET ?', per, (page - 1) * per);
  const kb = rows.map((m) => [b(cut(`${m.active ? '' : '🚫 '}#${m.id} ${m.title}${m.year ? ' (' + m.year + ')' : ''}`, 50), `a:mm:${m.id}`)]);
  if (pages > 1) kb.push(pager('a:ml', page, pages));
  kb.push([b('🔙 Admin Panel', 'a:home')]);
  return { text: `🗂️ <b>Manage Movies</b>\n${total} movie(s) • Page ${page}/${pages}`, kb };
}

async function adminMovieView(c, id) {
  const m = await dbOne(c.env, 'SELECT * FROM movies WHERE id=?', id);
  if (!m) return { text: '❌ Movie not found.', kb: [[b('🔙 Back', 'a:ml:1')]] };
  const text =
    `🎬 <b>#${m.id} ${esc(m.title)}${m.year ? ' (' + m.year + ')' : ''}</b>\n\n` +
    `🎞️ ${esc(m.quality || '—')} • 💾 ${esc(m.size_text || '—')} • 📦 ${m.total_parts} parts\n` +
    `💵 Price: <b>${usd(m.price)}</b> • ⭐ Rating: ${num(m.rating).toFixed(1)}\n` +
    `👑 Free for VIP: <b>${m.is_vip_free ? 'YES' : 'NO'}</b> • Visible: <b>${m.active ? 'YES' : 'NO'}</b>\n` +
    `🏷️ Franchise: ${esc(m.franchise || '—')}\n📥 Downloads: ${m.downloads}`;
  return {
    text,
    kb: [
      [b('💵 Edit Price', `a:mp:${id}`), b('⭐ Edit Rating', `a:mr:${id}`)],
      [b(`👑 VIP Access: ${m.is_vip_free ? 'ON' : 'OFF'}`, `a:mv:${id}`), b(`👁️ Visible: ${m.active ? 'ON' : 'OFF'}`, `a:ma:${id}`)],
      [b('🔁 Update Parts', `a:mu:${id}`), b('🗑️ Delete Movie', `a:md:${id}`)],
      [b('🔙 Back to List', 'a:ml:1')],
    ],
  };
}

async function adminVipPlansView(c) {
  const plans = await dbAll(c.env, 'SELECT * FROM vip_plans ORDER BY sort_order, price');
  const kb = plans.map((p) => [b(`${p.name} — ${usd(p.price)} • ${p.days === 0 ? 'Lifetime' : p.days + 'd'}`, `a:vpe:${p.code}`)]);
  kb.push([b('🔙 Admin Panel', 'a:home')]);
  return { text: '👑 <b>VIP Plans &amp; Prices</b>\n\nTap a plan to edit its price or duration.', kb };
}

async function adminPayView(c) {
  const pend = (await dbOne(c.env, "SELECT COUNT(*) n FROM deposits WHERE status='pending'")).n;
  const kb = [];
  for (let i = 0; i < PAY_METHODS.length; i += 2) {
    kb.push(PAY_METHODS.slice(i, i + 2).map((m) => b(`${c.cfg['pay_' + m.code] ? '✅' : '⚠️'} ${m.label}`, `a:pms:${m.code}`)));
  }
  kb.push([b(`⏳ Pending Deposits (${pend})`, 'a:pd')]);
  kb.push([b('💱 Rates & Fees', 'a:rates'), b(`🛡️ Protect Content: ${c.cfg.protect_content === '1' ? 'ON' : 'OFF'}`, 'a:prot')]);
  kb.push([b('🔙 Admin Panel', 'a:home')]);
  return { text: '💳 <b>Payment Settings &amp; Pending Deposits</b>\n\n✅ = configured • ⚠️ = not set (hidden from users)\nTap a method to set its UID / address / number.', kb };
}

function adminRatesView(c) {
  const g = (k, d) => num(c.cfg[k], d);
  return {
    text:
      '💱 <b>Rates &amp; Fees</b>\n\n' +
      `1 USD = <b>${g('rate_bdt', 120)}</b> BDT (bKash / Nagad)\n` +
      `1 USD = <b>${g('rate_inr', 84)}</b> INR (UPI / Google Pay)\n` +
      `Minimum deposit: <b>${usd(g('min_deposit', 1))}</b>\n` +
      `Referral bonus: <b>${usd(g('ref_bonus', 0.25))}</b>\n` +
      `Bundle discount: <b>${g('bundle_discount', 10)}%</b>`,
    kb: [
      [b('Set BDT Rate', 'a:st:rate_bdt'), b('Set INR Rate', 'a:st:rate_inr')],
      [b('Min Deposit', 'a:st:min_deposit'), b('Referral Bonus', 'a:st:ref_bonus')],
      [b('Bundle Discount %', 'a:st:bundle_discount')],
      [b('🔙 Payment Settings', 'a:pay')],
    ],
  };
}

async function adminStatsView(c) {
  const e = c.env;
  const users = (await dbOne(e, 'SELECT COUNT(*) n FROM users')).n;
  const vips = (await dbOne(e, 'SELECT COUNT(*) n FROM users WHERE vip_expires=-1 OR vip_expires>?', now())).n;
  const dep = await dbOne(e, "SELECT COUNT(*) n, COALESCE(SUM(amount_usd),0) s FROM deposits WHERE status='approved'");
  const pend = (await dbOne(e, "SELECT COUNT(*) n FROM deposits WHERE status='pending'")).n;
  const ord = await dbOne(e, 'SELECT COUNT(*) n, COALESCE(SUM(price),0) s FROM orders');
  const vipRev = await dbOne(e, 'SELECT COUNT(*) n, COALESCE(SUM(price),0) s FROM vip_purchases WHERE price>0');
  const mv = (await dbOne(e, 'SELECT COUNT(*) n FROM movies')).n;
  const req = (await dbOne(e, "SELECT COUNT(*) n FROM movie_requests WHERE status='pending'")).n;
  const top = await dbAll(e, 'SELECT title, downloads FROM movies ORDER BY downloads DESC LIMIT 5');
  const text =
    '📊 <b>Store Analytics</b>\n\n' +
    `👥 Total users: <b>${users}</b>\n` +
    `👑 Active VIPs: <b>${vips}</b>\n` +
    `🎬 Movies in vault: <b>${mv}</b>\n` +
    `💸 Approved deposits: <b>${dep.n}</b> (${usd(dep.s)})\n` +
    `⏳ Pending deposits: <b>${pend}</b>\n` +
    `🛒 Movie orders: <b>${ord.n}</b> (wallet revenue ${usd(ord.s)})\n` +
    `👑 VIP purchases: <b>${vipRev.n}</b> (${usd(vipRev.s)})\n` +
    `📝 Pending movie requests: <b>${req}</b>\n\n` +
    '<b>🔥 Top downloaded</b>\n' +
    (top.length ? top.map((m, i) => `${i + 1}. ${esc(m.title)} — ${m.downloads}`).join('\n') : 'No data yet.');
  return { text, kb: [[b(`📝 View Requests (${req})`, 'a:rq')], [b('🔙 Admin Panel', 'a:home')]] };
}

async function adminRequestsView(c) {
  const rows = await dbAll(c.env, "SELECT r.*, u.username, u.first_name FROM movie_requests r LEFT JOIN users u ON u.user_id=r.user_id WHERE r.status='pending' ORDER BY r.id DESC LIMIT 10");
  if (!rows.length) return { text: '📝 <b>Movie Requests</b>\n\nNo pending requests.', kb: [[b('🔙 Analytics', 'a:stats')]] };
  const text = '📝 <b>Pending Movie Requests</b>\n\n' + rows.map((r) => `#${r.id} • ${esc(r.username ? '@' + r.username : r.first_name || r.user_id)}\n🎬 ${esc(r.request_text)}`).join('\n\n');
  const kb = rows.map((r) => [b(`✅ Mark #${r.id} done`, `a:rqd:${r.id}`)]);
  kb.push([b('🔙 Analytics', 'a:stats')]);
  return { text: cut(text, 3900), kb };
}

/* ---------- Broadcast engine (resumable) ---------- */
async function startBroadcast(env, adminId, job) {
  job.cursor = 0; job.sent = 0; job.failed = 0;
  await setCfg(env, 'bc_job', JSON.stringify(job));
  return runBroadcast(env, adminId);
}

async function runBroadcast(env, adminId) {
  const row = await dbOne(env, "SELECT value FROM settings WHERE key='bc_job'");
  if (!row) return sendTo(env, adminId, 'No broadcast in progress.');
  let job;
  try { job = JSON.parse(row.value); } catch (e) { await delCfg(env, 'bc_job'); return; }
  const t0 = Date.now();
  const kb = job.button ? [[b(job.button.text, job.button.data)]] : null;
  for (;;) {
    const users = await dbAll(env, `SELECT user_id FROM users WHERE user_id>? ${job.filter === 'alerts' ? 'AND alerts=1' : ''} ORDER BY user_id LIMIT 100`, job.cursor);
    if (!users.length) {
      await delCfg(env, 'bc_job');
      return sendTo(env, adminId, `📢 <b>Broadcast complete</b>\n✅ Delivered: <b>${job.sent}</b>\n⚠️ Failed/blocked: <b>${job.failed}</b>`);
    }
    for (const u of users) {
      if (Date.now() - t0 > 22000) {
        await setCfg(env, 'bc_job', JSON.stringify(job));
        return sendTo(env, adminId, `⏸️ Broadcast paused (time limit). Sent ${job.sent}, failed ${job.failed}.`, [[b('▶️ Continue Broadcast', 'a:bcn')]]);
      }
      let r;
      if (job.kind === 'photo') {
        r = await tg(env, 'sendPhoto', { chat_id: u.user_id, photo: job.photo, caption: cut(job.text || '', 1000), parse_mode: job.parse || undefined, reply_markup: mk(kb) });
      } else {
        r = await tg(env, 'sendMessage', { chat_id: u.user_id, text: cut(job.text || '', 4000), parse_mode: job.parse || undefined, disable_web_page_preview: true, reply_markup: mk(kb) });
      }
      if (r.ok) job.sent++;
      else {
        job.failed++;
        if (r.error_code === 429) await sleep(Math.min(((r.parameters && r.parameters.retry_after) || 2) + 1, 10) * 1000);
      }
      job.cursor = u.user_id;
      await sleep(40);
    }
  }
}

/* ---------- Finish movie wizard (new or update parts) ---------- */
async function finishParts(c, data) {
  const e = c.env;
  const rows = await dbAll(e, 'SELECT message_id FROM temp_parts WHERE user_id=? ORDER BY message_id ASC', c.uid);
  if (!rows.length) return sendTo(e, c.chatId, '⚠️ No parts collected yet. Forward the split files from the storage channel, or send a range like <code>101-117</code>.', [[b('❌ Cancel', 'a:cx')]]);
  const ids = rows.map((r) => r.message_id);
  let movieId = data.movieId;
  if (data.mode === 'new') {
    const r = await dbRun(e,
      'INSERT INTO movies(title,year,quality,size_text,total_parts,audio,subtitles,codec,poster,price,franchise,is_vip_free,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,1,?)',
      data.title, data.year, data.quality, data.size, ids.length, data.audio, data.subs, data.codec, data.poster || null, data.price, data.franchise || null, now());
    movieId = r.meta.last_row_id;
  } else {
    await dbRun(e, 'DELETE FROM movie_parts WHERE movie_id=?', movieId);
    await dbRun(e, 'UPDATE movies SET total_parts=? WHERE id=?', ids.length, movieId);
  }
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    await e.DB.batch(chunk.map((mid, k) => stmt(e, 'INSERT OR REPLACE INTO movie_parts(movie_id,part_no,message_id) VALUES(?,?,?)', [movieId, i + k + 1, mid])));
  }
  await dbRun(e, 'DELETE FROM temp_parts WHERE user_id=?', c.uid);
  await clearState(e, c.uid);
  const m = await dbOne(e, 'SELECT * FROM movies WHERE id=?', movieId);
  await sendTo(e, c.chatId, `✅ <b>${data.mode === 'new' ? 'Movie published' : 'Parts updated'}!</b>\n#${m.id} ${esc(m.title)} — ${ids.length} parts linked.`, [[b('🗂️ Manage Movie', `a:mm:${m.id}`)], [b('🔙 Admin Panel', 'a:home')]]);
  if (data.mode === 'new') {
    const text = `🆕 <b>New Remux Release!</b>\n\n🎬 <b>${esc(m.title)}${m.year ? ' (' + m.year + ')' : ''}</b>\n🎞️ ${esc(m.quality || '')} • 💾 ${esc(m.size_text || '')}\n💵 ${usd(m.price)} • 👑 Free for VIP`;
    await startBroadcast(e, c.chatId, {
      kind: m.poster ? 'photo' : 'text', text, photo: m.poster || null, parse: 'HTML', filter: 'alerts',
      button: { text: '🎬 View Movie', data: `mv:${m.id}` },
    });
  }
}

function forwardInfo(m) {
  if (m.forward_origin && m.forward_origin.type === 'channel' && m.forward_origin.chat) {
    return { chat: m.forward_origin.chat.id, mid: m.forward_origin.message_id };
  }
  if (m.forward_from_chat && m.forward_from_message_id) return { chat: m.forward_from_chat.id, mid: m.forward_from_message_id };
  return null;
}

const partsPrompt =
  '📦 <b>Link the split files</b>\n\nForward <b>all parts</b> (in order) from the private storage channel to this chat — or send a message-ID range like <code>101-117</code>.\n\n' +
  'Parts are numbered by ascending message ID (the order they were posted in the channel).\nWhen done, tap <b>Finish</b>.';
const partsKb = [[b('✅ Finish & Publish', 'a:fin')], [b('🔢 Count Collected', 'a:pc'), b('❌ Cancel', 'a:cx')]];

/* ---------- Admin callbacks ---------- */
async function adminCb(c, p) {
  const e = c.env;
  const act = p[1];
  switch (act) {
    case 'home': await clearState(e, c.uid); return show(c, adminHomeView());
    case 'cx':
      await clearState(e, c.uid);
      await dbRun(e, 'DELETE FROM temp_parts WHERE user_id=?', c.uid);
      await answerCb(c, 'Cancelled');
      return show(c, adminHomeView());

    /* ---- add movie wizard ---- */
    case 'newm':
      await dbRun(e, 'DELETE FROM temp_parts WHERE user_id=?', c.uid);
      await setState(e, c.uid, 'a_title', { mode: 'new' });
      return show(c, { text: '🎬 <b>Add New Movie — Step 1</b>\n\nSend the movie <b>title</b>:', kb: adminCancelKb });
    case 'q': {
      const st = await getState(e, c.uid);
      if (!st || st.state !== 'a_quality') return answerCb(c, 'Session expired', true);
      st.data.quality = p[2] === '4' ? '4K UHD Remux' : '1080p Blu-ray Remux';
      await setState(e, c.uid, 'a_size', st.data);
      return show(c, { text: `✅ Quality: <b>${esc(st.data.quality)}</b>\n\nSend the <b>total file size</b> (e.g. <code>68.4 GB</code>):`, kb: adminCancelKb });
    }
    case 'fin': {
      const st = await getState(e, c.uid);
      if (!st || st.state !== 'a_parts') return answerCb(c, 'No active wizard', true);
      await answerCb(c, 'Publishing…');
      return finishParts(c, st.data);
    }
    case 'pc': {
      const r = await dbOne(e, 'SELECT COUNT(*) n, MIN(message_id) lo, MAX(message_id) hi FROM temp_parts WHERE user_id=?', c.uid);
      return answerCb(c, r.n ? `${r.n} parts collected (IDs ${r.lo}–${r.hi})` : 'No parts collected yet', true);
    }

    /* ---- manage movies ---- */
    case 'ml': return show(c, await adminMovieList(c, parseInt(p[2], 10) || 1));
    case 'mm': return show(c, await adminMovieView(c, parseInt(p[2], 10)));
    case 'mp':
      await setState(e, c.uid, 'a_edit_price', { id: parseInt(p[2], 10) });
      return show(c, { text: '💵 Send the new <b>price in USD</b> (e.g. <code>1.50</code>):', kb: adminCancelKb });
    case 'mr':
      await setState(e, c.uid, 'a_edit_rating', { id: parseInt(p[2], 10) });
      return show(c, { text: '⭐ Send the <b>rating</b> from 0 to 10 (e.g. <code>8.4</code>):', kb: adminCancelKb });
    case 'mv':
      await dbRun(e, 'UPDATE movies SET is_vip_free=1-is_vip_free WHERE id=?', parseInt(p[2], 10));
      await answerCb(c, '✅ Updated');
      return show(c, await adminMovieView(c, parseInt(p[2], 10)));
    case 'ma':
      await dbRun(e, 'UPDATE movies SET active=1-active WHERE id=?', parseInt(p[2], 10));
      await answerCb(c, '✅ Updated');
      return show(c, await adminMovieView(c, parseInt(p[2], 10)));
    case 'mu':
      await dbRun(e, 'DELETE FROM temp_parts WHERE user_id=?', c.uid);
      await setState(e, c.uid, 'a_parts', { mode: 'update', movieId: parseInt(p[2], 10) });
      return show(c, { text: partsPrompt, kb: partsKb });
    case 'md':
      return show(c, { text: '⚠️ <b>Delete this movie permanently?</b>\nIts parts links and wishlist entries are removed. Past orders stay in history.', kb: [[b('🗑️ Yes, Delete', `a:mdy:${p[2]}`)], [b('🔙 No, Go Back', `a:mm:${p[2]}`)]] });
    case 'mdy': {
      const id = parseInt(p[2], 10);
      await dbRun(e, 'DELETE FROM movie_parts WHERE movie_id=?', id);
      await dbRun(e, 'DELETE FROM wishlist WHERE movie_id=?', id);
      await dbRun(e, 'DELETE FROM movies WHERE id=?', id);
      await answerCb(c, '🗑️ Deleted');
      return show(c, await adminMovieList(c, 1));
    }

    /* ---- VIP plans ---- */
    case 'vpl': return show(c, await adminVipPlansView(c));
    case 'vpe': {
      const pl = await dbOne(e, 'SELECT * FROM vip_plans WHERE code=?', p[2]);
      if (!pl) return answerCb(c, 'Plan not found', true);
      return show(c, {
        text: `👑 <b>${esc(pl.name)}</b>\nPrice: <b>${usd(pl.price)}</b>\nDuration: <b>${pl.days === 0 ? 'Lifetime' : pl.days + ' days'}</b>`,
        kb: [[b('💵 Edit Price', `a:vpp:${pl.code}`), b('⏳ Edit Duration', `a:vpd:${pl.code}`)], [b('🔙 Plans', 'a:vpl')]],
      });
    }
    case 'vpp':
      await setState(e, c.uid, 'a_vp_price', { code: p[2] });
      return show(c, { text: '💵 Send the new <b>price in USD</b>:', kb: adminCancelKb });
    case 'vpd':
      await setState(e, c.uid, 'a_vp_days', { code: p[2] });
      return show(c, { text: '⏳ Send the new <b>duration in days</b> (send <code>0</code> for Lifetime):', kb: adminCancelKb });

    /* ---- payments ---- */
    case 'pay': await clearState(e, c.uid); return show(c, await adminPayView(c));
    case 'pms': {
      const pm = payMethod(p[2]);
      if (!pm) return answerCb(c, 'Unknown method', true);
      const val = c.cfg['pay_' + pm.code];
      return show(c, {
        text: `💳 <b>${esc(pm.label)}</b>\n\n${esc(pm.field)}: ${val ? '<code>' + esc(val) + '</code>' : '<i>not set</i>'}\nQR image: ${c.cfg['qr_' + pm.code] ? '✅ set' : '—'}`,
        kb: [
          [b(`✏️ Set ${cut(pm.field, 24)}`, `a:pmv:${pm.code}`)],
          [b('🖼️ Set QR Image', `a:pmq:${pm.code}`), b('🧹 Clear Method', `a:pmc:${pm.code}`)],
          [b('🔙 Payment Settings', 'a:pay')],
        ],
      });
    }
    case 'pmv': {
      const pm = payMethod(p[2]);
      await setState(e, c.uid, 'a_pay_value', { code: p[2] });
      return show(c, { text: `✏️ Send the <b>${esc(pm.field)}</b> users should pay to:`, kb: adminCancelKb });
    }
    case 'pmq':
      await setState(e, c.uid, 'a_pay_qr', { code: p[2] });
      return show(c, { text: '🖼️ Send the <b>QR code image</b> as a photo:', kb: adminCancelKb });
    case 'pmc':
      await delCfg(e, 'pay_' + p[2]);
      await delCfg(e, 'qr_' + p[2]);
      await answerCb(c, '🧹 Cleared');
      c.cfg = await loadCfg(e);
      return show(c, await adminPayView(c));
    case 'prot':
      await setCfg(e, 'protect_content', c.cfg.protect_content === '1' ? '0' : '1');
      c.cfg = await loadCfg(e);
      await answerCb(c, '✅ Updated');
      return show(c, await adminPayView(c));
    case 'rates': return show(c, adminRatesView(c));
    case 'st':
      await setState(e, c.uid, 'a_setting', { key: p[2] });
      return show(c, { text: `✏️ Send the new value for <b>${esc(p[2])}</b> (number):`, kb: adminCancelKb });
    case 'pd': {
      const rows = await dbAll(e, "SELECT d.*, u.username, u.first_name FROM deposits d LEFT JOIN users u ON u.user_id=d.user_id WHERE d.status='pending' ORDER BY d.id LIMIT 10");
      await answerCb(c, rows.length ? `${rows.length} pending` : 'No pending deposits');
      for (const d of rows) {
        const pm = payMethod(d.method);
        await sendTo(e, c.chatId,
          `💸 <b>Deposit #${d.id}</b>\n👤 ${esc(d.username ? '@' + d.username : d.first_name || '')} (<code>${d.user_id}</code>)\n💳 ${esc(pm ? pm.label : d.method)} • <b>${usd(d.amount_usd)}</b>\n🧾 <code>${esc(d.txid)}</code>\n🎯 ${d.purpose === 'vip' ? 'VIP plan ' + esc(d.plan_code) : 'Wallet top-up'}`,
          [[b('✅ Approve Deposit', `a:dep:${d.id}:ok`), b('❌ Reject Deposit', `a:dep:${d.id}:no`)]]);
      }
      return;
    }
    case 'dep': {
      const id = parseInt(p[2], 10);
      const approve = p[3] === 'ok';
      const res = await resolveDeposit(e, id, approve);
      await answerCb(c, `${approve ? '✅' : '❌'} ${res.msg}`);
      const base = (c.msg && (c.msg.text || c.msg.caption)) || `Deposit #${id}`;
      return tg(e, 'editMessageText', {
        chat_id: c.chatId, message_id: c.msg.message_id,
        text: cut(`${base}\n\n${res.ok ? (approve ? '✅ APPROVED' : '❌ REJECTED') : '⚠️ ' + res.msg}`, 4000),
      });
    }

    /* ---- promo codes ---- */
    case 'promo':
      return show(c, {
        text: '🎟️ <b>Promo / Gift Codes</b>\n\nCreate a redeemable code:',
        kb: [[b('💰 Wallet Balance Code', 'a:ap:bal'), b('👑 VIP Trial Code', 'a:ap:vip')], [b('📋 Recent Codes', 'a:pl')], [b('🔙 Admin Panel', 'a:home')]],
      });
    case 'ap':
      await setState(e, c.uid, 'a_promo_value', { type: p[2] === 'vip' ? 'vip' : 'balance' });
      return show(c, { text: p[2] === 'vip' ? '👑 Send the number of <b>VIP days</b> this code grants:' : '💰 Send the <b>USD amount</b> this code adds to the wallet:', kb: adminCancelKb });
    case 'pl': {
      const rows = await dbAll(e, 'SELECT * FROM coupons ORDER BY created_at DESC LIMIT 15');
      const text = '📋 <b>Recent Codes</b>\n\n' + (rows.length ? rows.map((r) => `<code>${esc(r.code)}</code> • ${r.type === 'vip' ? r.vip_days + ' VIP days' : usd(r.value)} • ${r.used_count}/${r.max_uses} used`).join('\n') : 'No codes yet.');
      return show(c, { text, kb: [[b('🔙 Promo Codes', 'a:promo')]] });
    }

    /* ---- broadcast ---- */
    case 'bc':
      await setState(e, c.uid, 'a_broadcast', {});
      return show(c, { text: '📢 <b>Broadcast</b>\n\nSend the announcement now — plain <b>text</b>, or a <b>photo with caption</b>. You will get a preview before it goes out.', kb: adminCancelKb });
    case 'bcgo': {
      const st = await getState(e, c.uid);
      if (!st || st.state !== 'a_broadcast_confirm') return answerCb(c, 'Session expired', true);
      await answerCb(c, '📢 Sending…');
      await clearState(e, c.uid);
      return startBroadcast(e, c.chatId, { kind: st.data.kind, text: st.data.text, photo: st.data.photo || null, filter: 'all', parse: null, button: null });
    }
    case 'bcn':
      await answerCb(c, '▶️ Continuing…');
      return runBroadcast(e, c.chatId);

    /* ---- analytics & requests ---- */
    case 'stats': return show(c, await adminStatsView(c));
    case 'rq': return show(c, await adminRequestsView(c));
    case 'rqd':
      await dbRun(e, "UPDATE movie_requests SET status='done' WHERE id=?", parseInt(p[2], 10));
      await answerCb(c, '✅ Marked done');
      return show(c, await adminRequestsView(c));
    default:
      return answerCb(c);
  }
}

/* ==========================================================================
   STATE MACHINE (multi-step inputs)
   ========================================================================== */
async function handleState(c, st, m) {
  const e = c.env;
  const text = (m.text || '').trim();
  const s = st.state;
  const d = st.data;

  /* ----- user states ----- */
  if (s === 'awaiting_search_query') {
    if (!text) return sendTo(e, c.chatId, '🔍 Please type a title, franchise or year.', cancelKb);
    return runSearch(c, text);
  }
  if (s === 'awaiting_movie_request') {
    if (text.length < 2) return sendTo(e, c.chatId, '📝 Please type the movie name (and year if you know it).', cancelKb);
    return saveMovieRequest(c, text);
  }
  if (s === 'awaiting_deposit_amount') {
    const amt = Math.round(parseFloat(text.replace(/[^0-9.]/g, '')) * 100) / 100;
    const min = num(c.cfg.min_deposit, 1);
    if (!Number.isFinite(amt) || amt < min || amt > 10000) {
      return sendTo(e, c.chatId, `⚠️ Enter an amount in USD between <b>${usd(min)}</b> and <b>$10000</b> (numbers only).`, cancelKb);
    }
    return showPaymentDetails(c, { method: d.method, usd: amt, purpose: 'wallet' });
  }
  if (s === 'awaiting_deposit_txid') {
    if (!text) return sendTo(e, c.chatId, '⚠️ Please send your transaction ID as text.', cancelKb);
    return submitDeposit(c, d, text);
  }
  if (s === 'awaiting_promo_code') {
    if (!text) return sendTo(e, c.chatId, '🎟️ Please type your code.', cancelKb);
    return redeemCode(c, text);
  }

  /* ----- admin states ----- */
  if (!s.startsWith('a_')) { await clearState(e, c.uid); return; }
  if (!c.isAdmin) { await clearState(e, c.uid); return; }

  switch (s) {
    case 'a_title':
      if (!text) return askAdmin(c, '⚠️ Send the title as text.');
      d.title = cut(text, 120);
      await setState(e, c.uid, 'a_year', d);
      return askAdmin(c, '📅 <b>Step 2</b> — Send the <b>release year</b> (e.g. <code>2014</code>):');
    case 'a_year': {
      const y = parseInt(text, 10);
      if (!(y >= 1888 && y <= 2100)) return askAdmin(c, '⚠️ Send a valid 4-digit year.');
      d.year = y;
      await setState(e, c.uid, 'a_quality', d);
      return askAdmin(c, '🎞️ <b>Step 3</b> — Choose the <b>quality</b>:', [[b('💎 4K UHD Remux', 'a:q:4'), b('📀 1080p Blu-ray Remux', 'a:q:1')], [b('❌ Cancel', 'a:cx')]]);
    }
    case 'a_quality':
      return askAdmin(c, '👆 Please choose the quality using the buttons above.');
    case 'a_size':
      if (!text) return askAdmin(c, '⚠️ Send the size as text.');
      d.size = cut(text, 30);
      await setState(e, c.uid, 'a_audio', d);
      return askAdmin(c, '🎙️ <b>Step 5</b> — Send the <b>audio tracks</b> (e.g. <code>English Dolby Atmos 7.1, Hindi DD 5.1</code>):');
    case 'a_audio':
      d.audio = cut(text, 200);
      await setState(e, c.uid, 'a_subs', d);
      return askAdmin(c, '💬 <b>Step 6</b> — Send the <b>subtitles</b> (e.g. <code>English, Arabic, Spanish</code>):');
    case 'a_subs':
      d.subs = cut(text, 200);
      await setState(e, c.uid, 'a_codec', d);
      return askAdmin(c, '🎨 <b>Step 7</b> — Send <b>Video Codec / HDR</b> (e.g. <code>HEVC 10-bit, Dolby Vision, HDR10</code>):');
    case 'a_codec':
      d.codec = cut(text, 120);
      await setState(e, c.uid, 'a_price', d);
      return askAdmin(c, '💵 <b>Step 8</b> — Send the <b>individual price in USD</b> (e.g. <code>1.50</code>):');
    case 'a_price': {
      const pr = parseFloat(text);
      if (!Number.isFinite(pr) || pr < 0) return askAdmin(c, '⚠️ Send a valid price like <code>1.50</code>.');
      d.price = Math.round(pr * 100) / 100;
      await setState(e, c.uid, 'a_franchise', d);
      return askAdmin(c, '🏷️ <b>Step 9</b> — Send the <b>franchise / category tag</b> (e.g. <code>Marvel</code>) or <code>-</code> for none:');
    }
    case 'a_franchise':
      d.franchise = text === '-' ? '' : cut(text, 60);
      await setState(e, c.uid, 'a_poster', d);
      return askAdmin(c, '🖼️ <b>Step 10</b> — Send the <b>poster</b> as a photo (or an image URL), or <code>-</code> to skip:');
    case 'a_poster': {
      if (m.photo && m.photo.length) d.poster = m.photo[m.photo.length - 1].file_id;
      else if (/^https?:\/\//i.test(text)) d.poster = text;
      else if (text === '-') d.poster = '';
      else return askAdmin(c, '⚠️ Send a photo, an image URL, or <code>-</code> to skip.');
      d.mode = 'new';
      await dbRun(e, 'DELETE FROM temp_parts WHERE user_id=?', c.uid);
      await setState(e, c.uid, 'a_parts', d);
      return askAdmin(c, partsPrompt, partsKb);
    }
    case 'a_parts': {
      const fi = forwardInfo(m);
      if (fi) {
        if (String(fi.chat) !== String(e.CHANNEL_ID)) return askAdmin(c, '⚠️ That file is not from the storage channel (CHANNEL_ID). Forward it from the correct channel.', partsKb);
        await dbRun(e, 'INSERT OR IGNORE INTO temp_parts(user_id,message_id) VALUES(?,?)', c.uid, fi.mid);
        return; /* silent: avoids spamming one reply per forwarded part */
      }
      const rg = text.match(/^(\d+)\s*[-–]\s*(\d+)$/);
      if (rg) {
        const a = parseInt(rg[1], 10), z = parseInt(rg[2], 10);
        if (z < a || z - a > 499) return askAdmin(c, '⚠️ Invalid range (max 500 parts).', partsKb);
        const ids = [];
        for (let i = a; i <= z; i++) ids.push(i);
        for (let i = 0; i < ids.length; i += 50) {
          await e.DB.batch(ids.slice(i, i + 50).map((mid) => stmt(e, 'INSERT OR IGNORE INTO temp_parts(user_id,message_id) VALUES(?,?)', [c.uid, mid])));
        }
        return finishParts(c, d);
      }
      return askAdmin(c, '⚠️ Forward the split files from the storage channel, send a range like <code>101-117</code>, or tap Finish.', partsKb);
    }
    case 'a_edit_price': {
      const pr = parseFloat(text);
      if (!Number.isFinite(pr) || pr < 0) return askAdmin(c, '⚠️ Send a valid price.');
      await dbRun(e, 'UPDATE movies SET price=? WHERE id=?', Math.round(pr * 100) / 100, d.id);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Price updated.', [[b('🗂️ Back to Movie', `a:mm:${d.id}`)]]);
    }
    case 'a_edit_rating': {
      const rt = parseFloat(text);
      if (!Number.isFinite(rt) || rt < 0 || rt > 10) return askAdmin(c, '⚠️ Send a number between 0 and 10.');
      await dbRun(e, 'UPDATE movies SET rating=? WHERE id=?', rt, d.id);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Rating updated.', [[b('🗂️ Back to Movie', `a:mm:${d.id}`)]]);
    }
    case 'a_vp_price': {
      const pr = parseFloat(text);
      if (!Number.isFinite(pr) || pr < 0) return askAdmin(c, '⚠️ Send a valid price.');
      await dbRun(e, 'UPDATE vip_plans SET price=? WHERE code=?', Math.round(pr * 100) / 100, d.code);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Plan price updated.', [[b('👑 VIP Plans', 'a:vpl')]]);
    }
    case 'a_vp_days': {
      const dy = parseInt(text, 10);
      if (!Number.isFinite(dy) || dy < 0 || dy > 36500) return askAdmin(c, '⚠️ Send a whole number of days (0 = Lifetime).');
      await dbRun(e, 'UPDATE vip_plans SET days=? WHERE code=?', dy, d.code);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Plan duration updated.', [[b('👑 VIP Plans', 'a:vpl')]]);
    }
    case 'a_pay_value':
      if (!text) return askAdmin(c, '⚠️ Send the value as text.');
      await setCfg(e, 'pay_' + d.code, cut(text, 300));
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Payment detail saved.', [[b('💳 Payment Settings', 'a:pay')]]);
    case 'a_pay_qr':
      if (!(m.photo && m.photo.length)) return askAdmin(c, '⚠️ Please send the QR as a photo.');
      await setCfg(e, 'qr_' + d.code, m.photo[m.photo.length - 1].file_id);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ QR image saved.', [[b('💳 Payment Settings', 'a:pay')]]);
    case 'a_setting': {
      const v = parseFloat(text);
      if (!Number.isFinite(v) || v < 0) return askAdmin(c, '⚠️ Send a valid non-negative number.');
      await setCfg(e, d.key, v);
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, '✅ Setting saved.', [[b('💱 Rates & Fees', 'a:rates')]]);
    }
    case 'a_promo_value': {
      const v = parseFloat(text);
      if (!Number.isFinite(v) || v <= 0) return askAdmin(c, '⚠️ Send a positive number.');
      d.value = d.type === 'vip' ? Math.round(v) : Math.round(v * 100) / 100;
      await setState(e, c.uid, 'a_promo_uses', d);
      return askAdmin(c, '🔢 How many <b>total redemptions</b> are allowed? (e.g. <code>1</code> for a single gift code)');
    }
    case 'a_promo_uses': {
      const n = parseInt(text, 10);
      if (!(n >= 1 && n <= 100000)) return askAdmin(c, '⚠️ Send a whole number from 1 to 100000.');
      d.uses = n;
      await setState(e, c.uid, 'a_promo_code', d);
      return askAdmin(c, '🏷️ Send the <b>code text</b> (letters/numbers) or <code>auto</code> to generate one:');
    }
    case 'a_promo_code': {
      let code = text.toUpperCase().replace(/[^A-Z0-9_-]/g, '').slice(0, 24);
      if (text.toLowerCase() === 'auto' || !code) code = 'BRM' + Math.random().toString(36).slice(2, 8).toUpperCase();
      const ex = await dbOne(e, 'SELECT code FROM coupons WHERE code=?', code);
      if (ex) return askAdmin(c, '⚠️ That code already exists. Send a different one or <code>auto</code>.');
      await dbRun(e, 'INSERT INTO coupons(code,type,value,vip_days,max_uses,created_at) VALUES(?,?,?,?,?,?)',
        code, d.type, d.type === 'vip' ? 0 : d.value, d.type === 'vip' ? d.value : 0, d.uses, now());
      await clearState(e, c.uid);
      return sendTo(e, c.chatId, `✅ <b>Code created</b>\n\n<code>${esc(code)}</code>\nReward: ${d.type === 'vip' ? d.value + ' VIP days' : usd(d.value)} • Max uses: ${d.uses}\n\nUsers redeem it in Profile → 🎟️ Redeem Gift / Promo Code.`, [[b('🎟️ Promo Codes', 'a:promo')]]);
    }
    case 'a_broadcast': {
      let kind, body, photo = null;
      if (m.photo && m.photo.length) { kind = 'photo'; photo = m.photo[m.photo.length - 1].file_id; body = (m.caption || '').trim(); }
      else if (text) { kind = 'text'; body = text; }
      else return askAdmin(c, '⚠️ Send text or a photo with caption.');
      await setState(e, c.uid, 'a_broadcast_confirm', { kind, text: body, photo });
      if (kind === 'photo') await tg(e, 'sendPhoto', { chat_id: c.chatId, photo, caption: cut(body, 1000) });
      else await tg(e, 'sendMessage', { chat_id: c.chatId, text: cut(body, 4000), disable_web_page_preview: true });
      return sendTo(e, c.chatId, '👆 <b>Preview above.</b> Send this to ALL registered users?', [[b('✅ Send to All Users', 'a:bcgo')], [b('❌ Cancel', 'a:cx')]]);
    }
    case 'a_broadcast_confirm':
      return askAdmin(c, '👆 Use the buttons on the preview to confirm or cancel.', [[b('✅ Send to All Users', 'a:bcgo')], [b('❌ Cancel', 'a:cx')]]);
    default:
      await clearState(e, c.uid);
  }
}

/* ==========================================================================
   ROUTERS
   ========================================================================== */
async function onMessage(env, ctx, m) {
  if (!m.chat || m.chat.type !== 'private' || !m.from || m.from.is_bot) return;
  const text = (m.text || '').trim();
  let refId = 0;
  if (text.startsWith('/start')) {
    const payload = text.split(/\s+/)[1] || '';
    if (payload.startsWith('ref_')) refId = parseInt(payload.slice(4), 10) || 0;
  }
  const c = await makeCtx(env, ctx, m.from, m.chat.id, null, refId);
  const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';

  /* Commands */
  if (cmd) {
    await clearState(env, c.uid);
    if (cmd === '/start' || cmd === '/menu') return sendHome(c);
    if (cmd === '/help') return show(c, helpView());
    if (cmd === '/profile') return show(c, profileView(c));
    if (cmd === '/settings') return show(c, settingsView(c));
    if (cmd === '/library') return show(c, await listLibrary(c, 1));
    if (cmd === '/cancel') return sendTo(env, c.chatId, '✅ Cancelled.', [HOME_ROW]);
    if (cmd === '/admin') {
      if (!c.isAdmin) return;
      return show(c, adminHomeView());
    }
    return sendTo(env, c.chatId, 'Unknown command. Use the menu below or /start.', [HOME_ROW]);
  }

  /* Persistent reply-keyboard buttons */
  if (Object.values(RK).includes(text)) {
    await clearState(env, c.uid);
    if (text === RK.all) return show(c, await listAll(c, 1));
    if (text === RK.dep) return show(c, depositMethodsView(c));
    if (text === RK.wal) return sendTo(env, c.chatId, walletText(c));
    if (text === RK.help) return show(c, helpView());
    if (text === RK.set) return show(c, settingsView(c));
  }

  /* Multi-step input */
  const st = await getState(env, c.uid);
  if (st) return handleState(c, st, m);

  /* Fallback */
  if (text || m.photo) {
    return sendTo(env, c.chatId, '👇 Use the menu to explore the vault.', [[b('🏠 Open Home Menu', 'home')], [b('🔍 Search Movies', 'sq')]]);
  }
}

async function onCallback(env, ctx, cq) {
  if (!cq.message || !cq.from) { await tg(env, 'answerCallbackQuery', { callback_query_id: cq.id }); return; }
  const c = await makeCtx(env, ctx, cq.from, cq.message.chat.id, cq.message, 0);
  c.cbId = cq.id;
  const data = cq.data || '';
  const p = data.split(':');
  const k = p[0];
  const E = env;
  const pg = (i) => parseInt(p[i], 10) || 1;

  switch (k) {
    case 'noop': break;
    case 'home': await clearState(E, c.uid); await show(c, homeView(c)); break;
    case 'cancel': await clearState(E, c.uid); await answerCb(c, 'Cancelled'); await show(c, homeView(c)); break;

    case 'vip': await show(c, await vipView(c)); break;
    case 'vipb': await show(c, await vipPlanView(c, p[1])); break;
    case 'vipw': await buyVipWithWallet(c, p[1]); break;
    case 'vipd': await show(c, vipMethodsView(c, p[1])); break;
    case 'dv': {
      const plan = await dbOne(E, 'SELECT * FROM vip_plans WHERE code=?', p[1]);
      if (!plan || !c.cfg['pay_' + p[2]]) { await answerCb(c, 'Unavailable', true); break; }
      await answerCb(c);
      await showPaymentDetails(c, { method: p[2], usd: num(plan.price), purpose: 'vip', plan: plan.code, planName: plan.name });
      break;
    }

    case 'lat': await show(c, await listLatest(c, pg(1))); break;
    case 'top': await show(c, await listTop(c, pg(1))); break;
    case 'all': await show(c, await listAll(c, pg(1))); break;
    case 'lib': await show(c, await listLibrary(c, pg(1))); break;
    case 'wl': await show(c, await listWishlist(c, pg(1))); break;
    case 'cat':
      if (!p[1]) await show(c, catalogMenu());
      else await show(c, await listCatalog(c, p[1], pg(2)));
      break;
    case 'fra': await show(c, await franchiseList(c)); break;
    case 'frm': await show(c, await listFranchise(c, parseInt(p[1], 10) || 0, pg(2))); break;
    case 'pk': await show(c, await packView(c, parseInt(p[1], 10) || 0)); break;
    case 'pkc': await buyPack(c, parseInt(p[1], 10) || 0); break;
    case 'sq': await promptSearch(c); break;
    case 'sqh': {
      let hist = [];
      try { hist = JSON.parse(c.user.search_history || '[]'); } catch (e) { hist = []; }
      const term = hist[parseInt(p[1], 10)];
      if (!term) { await answerCb(c, 'Not found'); break; }
      await runSearch(c, term);
      break;
    }
    case 'srch': await show(c, await listSearch(c, pg(1))); break;

    case 'mv': await show(c, await movieView(c, parseInt(p[1], 10), p[2] || 'home')); break;
    case 'buy': await show(c, await buyConfirmView(c, parseInt(p[1], 10), p[2] || 'home')); break;
    case 'buyc': await buyMovie(c, parseInt(p[1], 10)); break;
    case 'dl': await onDownload(c, parseInt(p[1], 10)); break;
    case 'dlr': await onResume(c, parseInt(p[1], 10), parseInt(p[2], 10) || 1); break;
    case 'nxt': await onNextPart(c, parseInt(p[1], 10), parseInt(p[2], 10) || 1); break;
    case 'wadd': await toggleWishlist(c, parseInt(p[1], 10), p[2] || 'home', true); break;
    case 'wrem': await toggleWishlist(c, parseInt(p[1], 10), p[2] || 'home', false); break;

    case 'req':
      await setState(E, c.uid, 'awaiting_movie_request', {});
      await show(c, { text: '📝 <b>Request a Movie</b>\n\nType the movie name (and year) you want added to the vault:', kb: cancelKb });
      break;
    case 'ref': await show(c, referralView(c)); break;

    case 'prof': await show(c, profileView(c)); break;
    case 'pstat': await show(c, await statsView(c)); break;
    case 'phist': await show(c, await historyView(c)); break;
    case 'redeem':
      await setState(E, c.uid, 'awaiting_promo_code', {});
      await show(c, { text: '🎟️ <b>Redeem Gift / Promo Code</b>\n\nType your code:', kb: cancelKb });
      break;

    case 'set': await handleSetting(c, p[1]); break;
    case 'setm': await show(c, settingsView(c)); break;
    case 'slang':
      if (LANGS.some((l) => l[0] === p[1])) {
        await dbRun(E, 'UPDATE users SET language=? WHERE user_id=?', p[1], c.uid);
        await reloadUser(c);
        await answerCb(c, '✅ Language updated');
      }
      await show(c, settingsView(c));
      break;
    case 'guide': await show(c, guideView()); break;

    case 'dep': await clearState(E, c.uid); await show(c, depositMethodsView(c)); break;
    case 'dm': {
      const pm = payMethod(p[1]);
      if (!pm || !c.cfg['pay_' + pm.code]) { await answerCb(c, 'Method unavailable', true); break; }
      await setState(E, c.uid, 'awaiting_deposit_amount', { method: pm.code });
      await show(c, {
        text: `💸 <b>${esc(pm.label)}</b>\n\nEnter the deposit amount in <b>USD</b> (minimum ${usd(c.cfg.min_deposit || 1)}):\n<i>Example: 10</i>`,
        kb: cancelKb,
      });
      break;
    }

    case 'a':
      if (!c.isAdmin) { await answerCb(c, '⛔ Admin only', true); break; }
      await adminCb(c, p);
      break;

    default: break;
  }
  if (!c.answered) await answerCb(c);
}

async function processUpdate(env, ctx, update) {
  try {
    await ensureSchema(env);
    if (update.callback_query) await onCallback(env, ctx, update.callback_query);
    else if (update.message) await onMessage(env, ctx, update.message);
  } catch (err) {
    console.log('UPDATE_ERROR', err && err.stack ? err.stack : String(err));
    try {
      if (update.callback_query) {
        await tg(env, 'answerCallbackQuery', { callback_query_id: update.callback_query.id, text: '⚠️ Something went wrong. Please try again.', show_alert: false });
      } else if (update.message && update.message.chat) {
        await sendTo(env, update.message.chat.id, '⚠️ Something went wrong. Please try again in a moment.');
      }
    } catch (e2) { console.log('ERROR_NOTIFY_FAIL', String(e2)); }
  }
}

/* ==========================================================================
   WEBHOOK SETUP + FETCH ENTRY
   ========================================================================== */
async function setupWebhook(url, env) {
  const secret = env.WEBHOOK_SECRET || DEFAULT_SECRET;
  if (url.searchParams.get('secret') !== secret) return new Response('Forbidden', { status: 403 });
  await ensureSchema(env);
  const hook = `${url.origin}/webhook`;
  const r = await tg(env, 'setWebhook', {
    url: hook, secret_token: secret, allowed_updates: ['message', 'callback_query'], drop_pending_updates: false,
  });
  await tg(env, 'setMyCommands', {
    commands: [
      { command: 'start', description: 'Open the vault' },
      { command: 'menu', description: 'Show main menu' },
      { command: 'library', description: 'My movie library' },
      { command: 'profile', description: 'My profile' },
      { command: 'settings', description: 'Vault & playback preferences' },
      { command: 'help', description: 'Help & support' },
      { command: 'cancel', description: 'Cancel current action' },
    ],
  });
  const info = await tg(env, 'getWebhookInfo', {});
  const html =
    `<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Webhook Setup</title>` +
    `<body style="font-family:system-ui;padding:16px;max-width:720px;margin:auto">` +
    `<h2>${r.ok ? '✅ Webhook registered' : '❌ Webhook failed'}</h2>` +
    `<p>URL: <code>${esc(hook)}</code></p><h3>setWebhook</h3><pre style="white-space:pre-wrap">${esc(JSON.stringify(r, null, 2))}</pre>` +
    `<h3>getWebhookInfo</h3><pre style="white-space:pre-wrap">${esc(JSON.stringify(info, null, 2))}</pre></body>`;
  return new Response(html, { headers: { 'content-type': 'text/html;charset=utf-8' } });
}

export default {
  async fetch(request, env, ctx) {
    try {
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/setup-webhook') return await setupWebhook(url, env);
      if (request.method === 'POST' && (url.pathname === '/webhook' || url.pathname === '/')) {
        const sec = request.headers.get('X-Telegram-Bot-Api-Secret-Token');
        if (sec !== (env.WEBHOOK_SECRET || DEFAULT_SECRET)) return new Response('Forbidden', { status: 403 });
        let update;
        try { update = await request.json(); } catch (e) { return new Response('Bad Request', { status: 400 }); }
        ctx.waitUntil(processUpdate(env, ctx, update).catch((e) => console.log('WAITUNTIL_ERROR', String(e))));
        return new Response('OK');
      }
      return new Response('🎬 Bluray Remux Movies bot is running.', { status: 200 });
    } catch (err) {
      console.log('FETCH_ERROR', err && err.stack ? err.stack : String(err));
      return new Response('OK', { status: 200 });
    }
  },
};
