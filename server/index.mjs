// Hafezon API — replaces Supabase. Plain Node http server behind nginx (/api → 127.0.0.1:PORT).
//   POST /api/auth/signup  {username, password}  → {token, user}
//   POST /api/auth/login   {username, password}  → {token, user}
//   GET  /api/auth/me                            → {user}
//   GET|PUT|DELETE /api/data/:feature            → {data}
import http from 'node:http';
import crypto from 'node:crypto';
import pg from 'pg';
import bcrypt from 'bcryptjs';

const PORT = Number(process.env.PORT || 3200);
const JWT_SECRET = process.env.JWT_SECRET;
const TOKEN_DAYS = 90;
const FEATURES = new Set(['quran', 'ramadan', 'daily_muslim', 'pomodoro']);
const MAX_BODY = 2 * 1024 * 1024;

if (!JWT_SECRET || JWT_SECRET.length < 32) {
  console.error('JWT_SECRET (32+ chars) is required');
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });

// ---------- tokens (HS256 JWT, no extra dependency) ----------
const b64url = (buf) => Buffer.from(buf).toString('base64url');
const sign = (payload) => {
  const head = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(payload));
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url');
  return `${head}.${body}.${sig}`;
};
const verify = (token) => {
  const [head, body, sig] = String(token).split('.');
  if (!head || !body || !sig) return null;
  const expected = crypto.createHmac('sha256', JWT_SECRET).update(`${head}.${body}`).digest('base64url');
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
    return payload.exp > Date.now() / 1000 ? payload : null;
  } catch { return null; }
};
const issue = (user) => ({
  token: sign({ sub: user.id, username: user.username, exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400 }),
  user: { id: user.id, username: user.username },
});

// ---------- simple per-IP rate limit for auth ----------
const attempts = new Map();
const rateLimited = (ip) => {
  const now = Date.now();
  const list = (attempts.get(ip) || []).filter(t => now - t < 15 * 60 * 1000);
  list.push(now);
  attempts.set(ip, list);
  return list.length > 30;
};
setInterval(() => attempts.clear(), 60 * 60 * 1000).unref();

// ---------- helpers ----------
const send = (res, status, body) => {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(body === undefined ? '' : JSON.stringify(body));
};
const readJson = (req) => new Promise((resolve, reject) => {
  let size = 0;
  const chunks = [];
  req.on('data', (c) => {
    size += c.length;
    if (size > MAX_BODY) { reject(Object.assign(new Error('too large'), { status: 413 })); req.destroy(); return; }
    chunks.push(c);
  });
  req.on('end', () => {
    try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : {}); }
    catch { reject(Object.assign(new Error('bad json'), { status: 400 })); }
  });
  req.on('error', reject);
});
const authUser = (req) => {
  const m = /^Bearer (.+)$/.exec(req.headers.authorization || '');
  return m ? verify(m[1]) : null;
};
const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);

// ---------- routes ----------
async function handle(req, res) {
  const url = new URL(req.url, 'http://local');
  const path = url.pathname.replace(/\/+$/, '');
  const ip = req.headers['x-real-ip'] || req.socket.remoteAddress;

  if (path === '/api/health') return send(res, 200, { ok: true });

  if (req.method === 'POST' && (path === '/api/auth/signup' || path === '/api/auth/login')) {
    if (rateLimited(ip)) return send(res, 429, { error: 'rate_limited' });
    const { username, password } = await readJson(req);
    const name = String(username || '').trim().toLowerCase();
    const pass = String(password || '');

    if (path === '/api/auth/signup') {
      if (!USERNAME_RE.test(name)) return send(res, 400, { error: 'invalid_username' });
      if (pass.length < 6) return send(res, 400, { error: 'weak_password' });
      const hash = await bcrypt.hash(pass, 10);
      try {
        const { rows } = await pool.query(
          'insert into users (username, password_hash) values ($1, $2) returning id, username', [name, hash]);
        return send(res, 201, issue(rows[0]));
      } catch (e) {
        if (e.code === '23505') return send(res, 409, { error: 'username_taken' });
        throw e;
      }
    }

    const { rows } = await pool.query('select id, username, password_hash from users where username = $1', [name]);
    const user = rows[0];
    // compare even when the user is missing, so timing doesn't reveal which usernames exist
    const ok = await bcrypt.compare(pass, user?.password_hash || DUMMY_HASH);
    if (!user || !ok) return send(res, 401, { error: 'invalid_credentials' });
    return send(res, 200, issue(user));
  }

  const auth = authUser(req);

  if (req.method === 'GET' && path === '/api/auth/me') {
    if (!auth) return send(res, 401, { error: 'unauthorized' });
    const { rows } = await pool.query('select id, username from users where id = $1', [auth.sub]);
    return rows[0] ? send(res, 200, { user: rows[0] }) : send(res, 401, { error: 'unauthorized' });
  }

  const dataMatch = /^\/api\/data\/([a-z_]+)$/.exec(path);
  if (dataMatch) {
    if (!auth) return send(res, 401, { error: 'unauthorized' });
    const feature = dataMatch[1];
    if (!FEATURES.has(feature)) return send(res, 404, { error: 'unknown_feature' });

    if (req.method === 'GET') {
      const { rows } = await pool.query('select data from user_data where user_id = $1 and feature = $2', [auth.sub, feature]);
      return send(res, 200, { data: rows[0]?.data ?? null });
    }
    if (req.method === 'PUT') {
      const { data } = await readJson(req);
      if (data === undefined) return send(res, 400, { error: 'missing_data' });
      await pool.query(
        `insert into user_data (user_id, feature, data) values ($1, $2, $3)
         on conflict (user_id, feature) do update set data = excluded.data, updated_at = now()`,
        [auth.sub, feature, JSON.stringify(data)]);
      return send(res, 200, { ok: true });
    }
    if (req.method === 'DELETE') {
      await pool.query('delete from user_data where user_id = $1 and feature = $2', [auth.sub, feature]);
      return send(res, 200, { ok: true });
    }
  }

  return send(res, 404, { error: 'not_found' });
}

http.createServer((req, res) => {
  handle(req, res).catch((e) => {
    if (e.status) return send(res, e.status, { error: e.message });
    console.error(e);
    send(res, 500, { error: 'server_error' });
  });
}).listen(PORT, '127.0.0.1', () => console.log(`hafezon-api on 127.0.0.1:${PORT}`));
