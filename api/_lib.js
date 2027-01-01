import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { scryptSync, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';

export const COLS = ['akun', 'tx', 'hutang', 'rutin', 'atur', 'paket'];
const EMPTY = Object.fromEntries(COLS.map(c => [c, {}]));
const USERS = 'bukuuang/users/';
const userPath = u => USERS + u + '.json';
const dataPath = u => `bukuuang/data/${u}.json`;

/* A missing file is null. Any other failure throws: treating it as "empty" would let the next save wipe everything. */
async function readBlob(path) {
  const r = await get(path, { access: 'private', useCache: false });
  if (!r) return null;
  if (r.statusCode !== 200 || !r.stream) throw new Error('blob read ' + r.statusCode);
  return { data: JSON.parse(await new Response(r.stream).text()), etag: (r.blob.etag || '').replace(/^W\//, '') };
}
const readJson = async path => (await readBlob(path))?.data ?? null;
async function writeJson(path, obj, { overwrite = true, etag } = {}) {
  await put(path, JSON.stringify(obj), {
    access: 'private', allowOverwrite: overwrite, addRandomSuffix: false,
    contentType: 'application/json', cacheControlMaxAge: 60, ...(etag ? { ifMatch: etag } : {}),
  });
}

/* ---------- data per user ---------- */
const withCols = d => ({ ...structuredClone(EMPTY), ...(d || {}) });
export const loadData = async u => withCols(await readJson(dataPath(u)));
export const saveData = (u, d) => writeJson(dataPath(u), d);

/** Read, change, write. Retries when another device saved in between, so neither loses its change. */
export async function changeData(u, change) {
  for (let i = 0, lost = null; ; i++) {
    const cur = await readBlob(dataPath(u));
    // Refused although nobody changed the file: the store words its ETag differently, so save without the condition.
    const etag = cur?.etag && cur.etag !== lost ? cur.etag : undefined;
    const d = withCols(cur?.data);
    const day = new Date().toISOString().slice(0, 10);
    // First save of the day keeps yesterday's state: seven rolling copies, one per weekday.
    if (cur && d.cadangan !== day) {
      await writeJson(`bukuuang/backup/${u}/${new Date().getUTCDay()}.json`, cur.data).catch(() => {});
      d.cadangan = day;
    }
    change(d);
    try { await writeJson(dataPath(u), d, { overwrite: !!cur, etag }); return d; }
    catch (e) {
      const clash = e instanceof BlobPreconditionFailedError || !cur;
      if (!clash || i >= 5) throw e;
      lost = etag;
      await new Promise(r => setTimeout(r, 60 + Math.random() * 200 * (i + 1)));
    }
  }
}

/* ---------- users ---------- */
export const USERNAME = /^[a-z0-9_.]{3,24}$/;
const hash = (pw, salt) => scryptSync(String(pw), salt, 32).toString('hex');
async function readUser(username) {
  const user = await readBlob(userPath(username));
  if (user && typeof user.data?.salt !== 'string') throw new Error('invalid user file');
  return user;
}
const getUser = async u => (await readUser(u))?.data ?? null;

export async function createUser(username, password, name) {
  if (await getUser(username)) return false;
  const salt = randomBytes(16).toString('hex');
  const user = { name, salt, hash: hash(password, salt), created: Date.now() };
  try { await writeJson(userPath(username), user, { overwrite: false }); }
  catch { return false; } // already exists
  // The very first account receives the migrated starting data, if any.
  const first = !(await readJson('bukuuang/meta.json'));
  if (first) {
    await writeJson('bukuuang/meta.json', { owner: username, at: Date.now() });
    let init = EMPTY;
    try { if (process.env.INITIAL_DATA) init = { ...EMPTY, ...JSON.parse(process.env.INITIAL_DATA) }; } catch {}
    await saveData(username, init);
  }
  return user;
}
export async function checkPassword(username, password) {
  const u = await getUser(username);
  if (!u) { hash(password, 'x'); return null; }
  const a = Buffer.from(hash(password, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b) ? u : null;
}

/* ---------- attempt limits ---------- */
const limitPath = key => 'bukuuang/batas/' + createHmac('sha256', KEY()).update('cashlog-limit:' + key).digest('hex').slice(0, 40) + '.json';
async function changeLimit(key, change) {
  for (let i = 0, lost = null; ; i++) {
    const cur = await readBlob(limitPath(key)), now = Date.now();
    const d = cur?.data.until > now ? cur.data : { n: 0, until: 0 };
    const next = change(d, now);
    if (!next) return d;
    const etag = cur?.etag && cur.etag !== lost ? cur.etag : undefined; // same ETag fallback as changeData
    try { await writeJson(limitPath(key), next, { overwrite: !!cur, etag }); return null; }
    catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) && cur) throw e;
      if (i >= 5) { if (cur) return d; throw e; }
      lost = etag;
      await new Promise(r => setTimeout(r, 30 + Math.random() * 100 * (i + 1)));
    }
  }
}
/** Counts one attempt before it is made, so parallel guesses cannot slip through. Returns 0, or the seconds to wait. */
export async function takeAttempt(key, max, ms) {
  const full = await changeLimit(key, (d, now) => d.n >= max ? null : { n: d.n + 1, until: d.until || now + ms });
  return full && Math.max(1, Math.ceil((full.until - Date.now()) / 1000));
}
/** A successful sign-in does not use up an attempt. */
export const refundAttempt = key => changeLimit(key, d => d.n > 0 ? { ...d, n: d.n - 1 } : null).catch(() => {});

/* ---------- session tokens (HMAC, 60 days) ---------- */
const SESSION_TTL = 60 * 864e5;
const KEY = () => createHash('sha256').update('cashlog-session-2:' + (process.env.SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
const accountId = user => createHmac('sha256', KEY()).update('cashlog-account:' + user.salt).digest('hex');
const b64 = s => Buffer.from(s).toString('base64url');
export function makeToken(u, user, sid = randomBytes(16).toString('hex')) {
  const body = b64(JSON.stringify({ u, sid, account: accountId(user), exp: Date.now() + SESSION_TTL }));
  return body + '.' + createHmac('sha256', KEY()).update(body).digest('base64url');
}
function readToken(t) {
  const [body, sig, extra] = t.split('.');
  if (extra !== undefined || !/^[A-Za-z0-9_-]{43}$/.test(sig || '')) return null;
  const want = createHmac('sha256', KEY()).update(body).digest('base64url');
  if (!timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    return Number.isFinite(p.exp) && p.exp > Date.now() && typeof p.u === 'string' && USERNAME.test(p.u) &&
      typeof p.sid === 'string' && /^[a-f0-9]{32}$/.test(p.sid) &&
      typeof p.account === 'string' && /^[a-f0-9]{64}$/.test(p.account) ? p : null;
  }
  catch { return null; }
}

/** Returns the authenticated session and user, or answers with an error and returns null. */
export async function guard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const h = req.headers.authorization || '';
  const session = typeof h === 'string' && h.startsWith('Bearer ') ? readToken(h.slice(7)) : null;
  if (session) {
    try {
      const user = await getUser(session.u);
      if (user && session.account === accountId(user) && !(user.revoked?.[session.sid] > Date.now())) {
        return { ...session, user };
      }
    } catch (e) {
      console.error(e);
      res.status(503).json({ error: 'simpan' });
      return null;
    }
  }
  res.status(401).json({ error: 'login' });
  return null;
}

export async function revokeSession({ u, sid, account }) {
  for (let i = 0; ; i++) {
    const cur = await readUser(u);
    if (!cur || accountId(cur.data) !== account) return false;
    const now = Date.now();
    const revoked = Object.fromEntries(Object.entries(cur.data.revoked || {}).filter(([, exp]) => exp > now));
    if (revoked[sid]) return true;
    // A newer token can share this sid. Allow a day for renewals overlapping the write.
    revoked[sid] = now + SESSION_TTL + 864e5;
    if (!cur.etag) throw new Error('missing user etag');
    try {
      await writeJson(userPath(u), { ...cur.data, revoked }, { etag: cur.etag });
      return true;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || i >= 5) throw e;
    }
  }
}
