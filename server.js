// サポ旅 公開版MVP — Node.js標準ライブラリのみ（依存パッケージなし）
// 起動: node server.js
// DB: TURSO_DATABASE_URL + TURSO_AUTH_TOKEN があれば Turso（libSQL HTTP API）、
//     なければローカルの node:sqlite（data/app.db）にフォールバック。
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const PORT = process.env.PORT || 3000;
const DB_PATH = process.env.DB_PATH || path.join(__dirname, 'data', 'app.db');
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || '';
const TURSO_DATABASE_URL = process.env.TURSO_DATABASE_URL || '';
const TURSO_AUTH_TOKEN = process.env.TURSO_AUTH_TOKEN || '';
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---- スタジアムデータ（JSONシードをメモリに保持。両モード共通）----
const ALIASES = {
  yodoko: 'ヨドコウ ヨドコウ桜スタジアム 長居 ハナサカ',
  ajinomoto: '味スタ 飛田給',
  verdy: '味スタ 飛田給',
  kashima: 'カシマスタジアム カシマ',
  saitama: '埼スタ',
  nissan: '横浜国際',
  panasonic: 'パナスタ 吹田',
  noevir: '御崎公園',
  peacewing: 'ピースウイング',
  sapporo: '札幌ドーム',
  bigswan: 'ビッグスワン',
  nihondaira: '日本平 アイスタ',
  frontale: '等々力 とどろき',
  jef: 'フクアリ 蘇我',
  kashiwa: '日立台 柏',
  mito: 'ケーズデンキスタジアム水戸',
  machida: '野津田',
  kyoto: '亀岡',
  avispa: '博多の森',
  nagasaki: 'ピースタ 長崎スタジアムシティ',
};
const STADIUMS = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'stadiums.json'), 'utf8'))
  .map(s => ({ ...s, aliases: ALIASES[s.slug] || '' }));
const stadiumById = new Map(STADIUMS.map(s => [s.id, s]));

// ---- 投稿DB抽象化 ----
// 共通インターフェース: execute(sql, args) / batch([{sql,args}])
//   -> { rows: [ {col: value, ...} ], changes: number, lastInsertRowid: number|null }
const POSTS_SCHEMA = `CREATE TABLE IF NOT EXISTS posts (
  id INTEGER PRIMARY KEY AUTOINCREMENT, stadium_id INTEGER NOT NULL,
  category TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL,
  nickname TEXT NOT NULL, rating REAL, visit_date TEXT,
  likes INTEGER DEFAULT 0, reports INTEGER DEFAULT 0,
  is_sample INTEGER DEFAULT 0, created_at INTEGER NOT NULL
)`;

// ローカル: node:sqlite
function createLocalDb(dbPath) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL;');
  return {
    mode: 'local',
    async execute(sql, args = []) {
      const stmt = db.prepare(sql);
      if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) {
        return { rows: stmt.all(...args), changes: 0, lastInsertRowid: null };
      }
      const info = stmt.run(...args);
      return { rows: [], changes: Number(info.changes), lastInsertRowid: Number(info.lastInsertRowid) };
    },
    async batch(stmts) {
      const out = [];
      db.exec('BEGIN');
      try {
        for (const s of stmts) out.push(await this.execute(s.sql, s.args || []));
        db.exec('COMMIT');
      } catch (e) { db.exec('ROLLBACK'); throw e; }
      return out;
    },
  };
}

// Turso: libSQL Hrana over HTTP (POST /v2/pipeline)。fetchImpl はテスト用に差し替え可能。
function encodeArg(v) {
  if (v === null || v === undefined) return { type: 'null' };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { type: 'integer', value: String(v) } : { type: 'float', value: v };
  }
  if (typeof v === 'bigint') return { type: 'integer', value: v.toString() };
  return { type: 'text', value: String(v) };
}
function decodeCell(cell) {
  if (!cell || cell.type === 'null') return null;
  if (cell.type === 'integer') return Number(cell.value);
  if (cell.type === 'float') return Number(cell.value);
  return cell.value; // text / blob(base64)
}
function createTursoDb(url, authToken, fetchImpl = fetch) {
  const base = url.replace(/^libsql:\/\//, 'https://').replace(/\/$/, '');
  async function pipeline(stmts) {
    const requests = stmts.map(s => ({
      type: 'execute',
      stmt: { sql: s.sql, args: (s.args || []).map(encodeArg) },
    }));
    requests.push({ type: 'close' });
    const res = await fetchImpl(base + '/v2/pipeline', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + authToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ requests }),
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}: ${await res.text()}`);
    const data = await res.json();
    return stmts.map((_, i) => {
      const r = data.results[i];
      if (!r || r.type === 'error') throw new Error('Turso error: ' + JSON.stringify(r && r.error));
      const result = r.response.result;
      const cols = result.cols.map(c => c.name);
      const rows = result.rows.map(row => Object.fromEntries(row.map((cell, j) => [cols[j], decodeCell(cell)])));
      return {
        rows,
        changes: result.affected_row_count || 0,
        lastInsertRowid: result.last_insert_rowid != null ? Number(result.last_insert_rowid) : null,
      };
    });
  }
  return {
    mode: 'turso',
    async execute(sql, args = []) { return (await pipeline([{ sql, args }]))[0]; },
    async batch(stmts) { return pipeline(stmts); },
  };
}

const db = (TURSO_DATABASE_URL && TURSO_AUTH_TOKEN)
  ? createTursoDb(TURSO_DATABASE_URL, TURSO_AUTH_TOKEN)
  : createLocalDb(DB_PATH);

// スキーマ作成＋サンプル投稿シード（冪等: postsが空のときだけ投入）
async function initDb() {
  await db.execute(POSTS_SCHEMA);
  const { rows } = await db.execute('SELECT COUNT(*) AS c FROM posts');
  if (rows[0].c === 0) {
    const samples = JSON.parse(fs.readFileSync(path.join(__dirname, 'data', 'sample-posts.json'), 'utf8'));
    await db.batch(samples.map(s => ({
      sql: `INSERT INTO posts (stadium_id,category,title,body,nickname,rating,visit_date,likes,is_sample,created_at)
            VALUES (?,?,?,?,?,?,?,?,1,?)`,
      args: [s.stadium_id, s.category, s.title, s.body, s.author_name, s.rating,
        s.visit_date, s.likes || 0, s.created_at || Date.now()],
    })));
    console.log(`seeded ${samples.length} sample posts (${db.mode})`);
  }
}

// ---- 安全対策 ----
const NG_WORDS = ['死ね', '殺す', 'バカ野郎', 'クソ野郎', 'http://', 'https://', 'www.', '.com', 'ライン交換', 'line交換', '出会い', '援交', '儲かる', '副業で稼'];
const LIMITS = { nickname: 20, title: 60, body: 2000 };
const CATEGORIES = ['review', 'access', 'food', 'restaurant', 'hotel'];

const buckets = new Map();
function rateLimit(ip, kind, max, windowMs) {
  const key = kind + ':' + ip;
  const now = Date.now();
  const arr = (buckets.get(key) || []).filter(t => now - t < windowMs);
  if (arr.length >= max) return false;
  arr.push(now);
  buckets.set(key, arr);
  return true;
}

function sendJson(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', chunk => {
      data += chunk;
      if (data.length > 20000) { reject(new Error('too large')); req.destroy(); }
    });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { reject(new Error('bad json')); }
    });
  });
}

const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  try {
    if (url.pathname === '/api/stadiums' && req.method === 'GET') {
      const q = (url.searchParams.get('q') || '').trim();
      const rows = q
        ? STADIUMS.filter(s => [s.name, s.club, s.region, s.prefecture, s.aliases]
            .some(v => v && String(v).includes(q)))
        : STADIUMS;
      return sendJson(res, 200, { stadiums: rows });
    }

    const stadiumMatch = url.pathname.match(/^\/api\/stadiums\/(\d+)$/);
    if (stadiumMatch && req.method === 'GET') {
      const stadium = stadiumById.get(Number(stadiumMatch[1]));
      if (!stadium) return sendJson(res, 404, { error: 'not found' });
      const { rows: posts } = await db.execute(
        'SELECT * FROM posts WHERE stadium_id = ? ORDER BY created_at DESC', [stadium.id]);
      return sendJson(res, 200, { stadium, posts });
    }

    if (url.pathname === '/api/posts' && req.method === 'GET') {
      const sid = url.searchParams.get('stadium_id');
      const { rows } = sid
        ? await db.execute('SELECT * FROM posts WHERE stadium_id = ? ORDER BY created_at DESC LIMIT 100', [Number(sid)])
        : await db.execute('SELECT * FROM posts ORDER BY created_at DESC LIMIT 100');
      const posts = rows.map(p => ({ ...p, stadium_name: (stadiumById.get(p.stadium_id) || {}).name || '' }));
      return sendJson(res, 200, { posts });
    }

    if (url.pathname === '/api/posts' && req.method === 'POST') {
      if (!rateLimit(ip, 'post', 5, 60 * 60 * 1000)) {
        return sendJson(res, 429, { error: '投稿が多すぎます。少し時間をおいてください。' });
      }
      const b = await readBody(req);
      const nickname = String(b.nickname || '').trim();
      const title = String(b.title || '').trim();
      const body = String(b.body || '').trim();
      const category = String(b.category || 'review');
      const stadiumId = Number(b.stadium_id);
      const rating = b.rating === null || b.rating === undefined || b.rating === '' ? null : Number(b.rating);
      const visitDate = b.visit_date ? String(b.visit_date).slice(0, 10) : null;

      if (!nickname || nickname.length > LIMITS.nickname) return sendJson(res, 400, { error: 'ニックネームは1〜20文字で入力してください。' });
      if (!title || title.length > LIMITS.title) return sendJson(res, 400, { error: 'タイトルは1〜60文字で入力してください。' });
      if (!body || body.length > LIMITS.body) return sendJson(res, 400, { error: '本文は1〜2000文字で入力してください。' });
      if (!CATEGORIES.includes(category)) return sendJson(res, 400, { error: 'カテゴリが不正です。' });
      if (rating !== null && !(rating >= 1 && rating <= 5)) return sendJson(res, 400, { error: '評価は1〜5で入力してください。' });
      if (visitDate && !/^\d{4}-\d{2}-\d{2}$/.test(visitDate)) return sendJson(res, 400, { error: '訪問日の形式が不正です。' });
      if (!stadiumById.has(stadiumId)) return sendJson(res, 400, { error: 'スタジアムを選択してください。' });
      const text = (nickname + title + body).toLowerCase();
      if (NG_WORDS.some(w => text.includes(w.toLowerCase()))) {
        return sendJson(res, 400, { error: '投稿できない言葉が含まれています。' });
      }
      const info = await db.execute(
        `INSERT INTO posts (stadium_id,category,title,body,nickname,rating,visit_date,created_at)
         VALUES (?,?,?,?,?,?,?,?)`,
        [stadiumId, category, title, body, nickname, rating, visitDate, Date.now()]);
      const { rows } = await db.execute('SELECT * FROM posts WHERE id = ?', [info.lastInsertRowid]);
      return sendJson(res, 201, { post: rows[0] });
    }

    const likeMatch = url.pathname.match(/^\/api\/posts\/(\d+)\/like$/);
    if (likeMatch && req.method === 'POST') {
      if (!rateLimit(ip, 'like', 60, 60 * 60 * 1000)) return sendJson(res, 429, { error: '操作が多すぎます。' });
      const info = await db.execute('UPDATE posts SET likes = likes + 1 WHERE id = ?', [Number(likeMatch[1])]);
      if (info.changes === 0) return sendJson(res, 404, { error: 'not found' });
      const { rows } = await db.execute('SELECT id, likes FROM posts WHERE id = ?', [Number(likeMatch[1])]);
      return sendJson(res, 200, rows[0]);
    }

    const reportMatch = url.pathname.match(/^\/api\/posts\/(\d+)\/report$/);
    if (reportMatch && req.method === 'POST') {
      if (!rateLimit(ip, 'report', 20, 60 * 60 * 1000)) return sendJson(res, 429, { error: '操作が多すぎます。' });
      const info = await db.execute('UPDATE posts SET reports = reports + 1 WHERE id = ?', [Number(reportMatch[1])]);
      if (info.changes === 0) return sendJson(res, 404, { error: 'not found' });
      return sendJson(res, 200, { ok: true });
    }

    const deleteMatch = url.pathname.match(/^\/api\/posts\/(\d+)$/);
    if (deleteMatch && req.method === 'DELETE') {
      if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
        return sendJson(res, 403, { error: 'forbidden' });
      }
      const info = await db.execute('DELETE FROM posts WHERE id = ?', [Number(deleteMatch[1])]);
      if (info.changes === 0) return sendJson(res, 404, { error: 'not found' });
      return sendJson(res, 200, { ok: true });
    }

    if (url.pathname === '/api/admin/reports' && req.method === 'GET') {
      if (!ADMIN_TOKEN || req.headers['x-admin-token'] !== ADMIN_TOKEN) {
        return sendJson(res, 403, { error: 'forbidden' });
      }
      const { rows: posts } = await db.execute('SELECT * FROM posts WHERE reports > 0 ORDER BY reports DESC');
      return sendJson(res, 200, { posts });
    }

    if (url.pathname.startsWith('/api/')) return sendJson(res, 404, { error: 'not found' });

    let filePath = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!filePath.startsWith(PUBLIC_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    res.end(fs.readFileSync(filePath));
  } catch (e) {
    console.error(e);
    sendJson(res, 500, { error: 'server error' });
  }
});

if (require.main === module) {
  initDb()
    .then(() => server.listen(PORT, () =>
      console.log(`サポ旅 listening on http://localhost:${PORT} (db: ${db.mode})`)))
    .catch(e => { console.error('DB初期化に失敗:', e); process.exit(1); });
}

module.exports = { createTursoDb, createLocalDb, encodeArg, decodeCell };
