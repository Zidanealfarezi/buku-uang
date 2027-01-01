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
export { getUser as liveUser };

/** Without a password the account can only be opened through its Google link. */
export async function createUser(username, password, name, google) {
  if (await getUser(username)) return false;
  const salt = randomBytes(16).toString('hex');
  const user = { name, salt, ...(password === null ? {} : { hash: hash(password, salt) }), ...(google ? { google } : {}), created: Date.now() };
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
  if (!u?.hash) { hash(password, 'x'); return null; }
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
async function takeAttempt(key, max, ms) {
  const full = await changeLimit(key, (d, now) => d.n >= max ? null : { n: d.n + 1, until: d.until || now + ms });
  return full && Math.max(1, Math.ceil((full.until - Date.now()) / 1000));
}
/** A successful sign-in does not use up an attempt. */
export const refundAttempt = key => changeLimit(key, d => d.n > 0 ? { ...d, n: d.n - 1 } : null).catch(() => {});

/** Uses one attempt of every [key, max, ms]. Answers 429 or 503 and returns false when that is not possible. */
export async function allowAttempts(res, batas) {
  const terpakai = [];
  try {
    for (const b of batas) {
      const detik = await takeAttempt(...b);
      if (!detik) terpakai.push(b[0]);
      else {
        await Promise.all(terpakai.map(refundAttempt));
        res.setHeader('Retry-After', String(detik));
        res.status(429).json({ error: `Terlalu banyak percobaan. Coba lagi ${Math.ceil(detik / 60)} menit lagi` });
        return false;
      }
    }
    return true;
  } catch (e) {
    console.error(e);
    res.status(503).json({ error: 'Server sedang sibuk, coba lagi sebentar' });
    return false;
  }
}

/* ---------- session tokens (HMAC, 60 days) ---------- */
const SESSION_TTL = 60 * 864e5;
const KEY = () => {
  const secret = process.env.SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN;
  if (!secret) throw new Error('SESSION_SECRET is missing'); // never sign with a key anyone can derive
  return createHash('sha256').update('cashlog-session-2:' + secret).digest();
};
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

const isLive = (user, { sid, account, exp }) => !!user && exp > Date.now() && account === accountId(user) && !(user.revoked?.[sid] > Date.now());

/** Returns the authenticated session and user, or answers with an error and returns null. */
export async function guard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const h = req.headers.authorization || '';
  const session = typeof h === 'string' && h.startsWith('Bearer ') ? readToken(h.slice(7)) : null;
  if (session) {
    try {
      const user = await getUser(session.u);
      if (isLive(user, session)) return { ...session, user };
    } catch (e) {
      console.error(e);
      res.status(503).json({ error: 'simpan' });
      return null;
    }
  }
  res.status(401).json({ error: 'login' });
  return null;
}

/** Changes the user file of this exact account. Returns false when the account was reset meanwhile. */
async function changeUser(u, account, change) {
  for (let i = 0; ; i++) {
    const cur = await readUser(u);
    if (!cur || accountId(cur.data) !== account) return false;
    const next = change(cur.data);
    if (!next) return true;
    if (!cur.etag) throw new Error('missing user etag');
    try {
      await writeJson(userPath(u), next, { etag: cur.etag });
      return true;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || i >= 5) throw e;
    }
  }
}
export const revokeSession = ({ u, sid, account }) => changeUser(u, account, d => {
  const now = Date.now();
  const revoked = Object.fromEntries(Object.entries(d.revoked || {}).filter(([, exp]) => exp > now));
  if (revoked[sid]) return null;
  // A newer token can share this sid. Allow a day for renewals overlapping the write.
  revoked[sid] = now + SESSION_TTL + 864e5;
  return { ...d, revoked };
});

/* ---------- signed, short-lived values for cookies ---------- */
const sealSig = (body, purpose) => createHmac('sha256', KEY()).update(`cashlog-seal:${purpose}:${body}`).digest();
export function seal(value, purpose, ms) {
  const body = b64(JSON.stringify({ value, exp: Date.now() + ms }));
  return body + '.' + sealSig(body, purpose).toString('base64url');
}
export function unseal(text, purpose) {
  const [body, sig] = String(text || '').split('.');
  const got = Buffer.from(sig || '', 'base64url'), want = sealSig(body, purpose);
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() ? p.value : null; }
  catch { return null; }
}

/* ---------- Google links ---------- */
// A link counts only while both files agree, so resetting or re-registering an account drops it by itself.
const googlePath = g => `bukuuang/google/${g}.json`;
async function readGoogle(g) {
  const link = await readBlob(googlePath(g)), user = link && await getUser(link.data.u);
  return { link, account: user?.google === g ? { username: link.data.u, user } : null };
}
export const googleAccount = async g => (await readGoogle(g)).account;
/** Points a Google account at a username. False when it already opens another account. */
export async function claimGoogle(g, u) {
  const { link, account } = await readGoogle(g);
  if (account) return account.username === u;
  // Another sign-up with this Google account may be between its two writes.
  if (link && link.data.u !== u && link.data.at > Date.now() - 60e3) return false;
  await writeJson(googlePath(g), { u, at: Date.now() }, link ? { etag: link.etag } : { overwrite: false });
  return true;
}
export async function linkGoogle(session, g) {
  const user = await getUser(session.u);
  if (!isLive(user, session)) return 'gagal';
  if (user.google) return user.google === g ? 'terhubung' : 'sudah';
  if (!(await claimGoogle(g, session.u))) return 'dipakai';
  let hasil = 'terhubung';
  const ada = await changeUser(session.u, session.account, d => {
    if (!isLive(d, session)) { hasil = 'gagal'; return null; }
    if (d.google) { hasil = d.google === g ? 'terhubung' : 'sudah'; return null; }
    return { ...d, google: g };
  });
  return ada ? hasil : 'gagal';
}
export const unlinkGoogle = ({ u, account }) => changeUser(u, account, d => {
  if (!d.google) return null;
  const { google, ...rest } = d;
  return rest;
});
