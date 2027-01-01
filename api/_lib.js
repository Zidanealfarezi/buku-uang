import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import { scryptSync, randomBytes, timingSafeEqual, createHmac, createHash } from 'node:crypto';

export const COLS = ['akun', 'tx', 'hutang', 'rutin', 'atur', 'paket'];
const EMPTY = Object.fromEntries(COLS.map(c => [c, {}]));
const USERS = 'bukuuang/users/';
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
export const getUser = u => readJson(USERS + u + '.json');

export async function createUser(username, password, name) {
  if (await getUser(username)) return false;
  const salt = randomBytes(16).toString('hex');
  try { await writeJson(USERS + username + '.json', { name, salt, hash: hash(password, salt), created: Date.now() }, { overwrite: false }); }
  catch { return false; } // already exists
  // The very first account receives the migrated starting data, if any.
  const first = !(await readJson('bukuuang/meta.json'));
  if (first) {
    await writeJson('bukuuang/meta.json', { owner: username, at: Date.now() });
    let init = EMPTY;
    try { if (process.env.INITIAL_DATA) init = { ...EMPTY, ...JSON.parse(process.env.INITIAL_DATA) }; } catch {}
    await saveData(username, init);
  }
  return true;
}
export async function checkPassword(username, password) {
  const u = await getUser(username);
  if (!u) { hash(password, 'x'); return null; }
  const a = Buffer.from(hash(password, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b) ? u : null;
}

/* ---------- session tokens (HMAC, 60 days) ---------- */
const KEY = () => createHash('sha256').update('cashlog-session-2:' + (process.env.SESSION_SECRET || process.env.BLOB_READ_WRITE_TOKEN || '')).digest();
const b64 = s => Buffer.from(s).toString('base64url');
export function makeToken(u) {
  const body = b64(JSON.stringify({ u, exp: Date.now() + 60 * 864e5 }));
  return body + '.' + createHmac('sha256', KEY()).update(body).digest('base64url');
}
export function readToken(t) {
  if (typeof t !== 'string' || !t.includes('.')) return null;
  const [body, sig] = t.split('.');
  const want = createHmac('sha256', KEY()).update(body).digest('base64url');
  if (sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); return p.exp > Date.now() && USERNAME.test(p.u) ? p.u : null; }
  catch { return null; }
}

/** Returns the signed-in username, or answers 401 and returns null. */
export function guard(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const h = req.headers.authorization || '';
  const u = readToken(h.startsWith('Bearer ') ? h.slice(7) : '');
  if (!u) { res.status(401).json({ error: 'login' }); return null; }
  return u;
}
