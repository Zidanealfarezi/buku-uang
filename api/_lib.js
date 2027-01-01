import { get, put, del, list, head, BlobNotFoundError, BlobPreconditionFailedError } from '@vercel/blob';
import { scryptSync, randomBytes, timingSafeEqual, createHmac, createHash, createECDH } from 'node:crypto';

export const COLS = ['akun', 'tx', 'hutang', 'rutin', 'atur', 'paket'];
const EMPTY = Object.fromEntries(COLS.map(c => [c, {}]));
const USERS = 'bukuuang/users/';
const userPath = u => USERS + u + '.json';
const dataPath = u => `bukuuang/data/${u}.json`;
const DELETE_STALE_MS = 5 * 60e3;
export const DELETE_FAILED = 'Gagal menghapus akun sepenuhnya. Coba lagi sebentar';
export const ACCOUNT_DELETED = 'Akun ini sudah dihapus';
export const AUTH_DEAD = Symbol('AUTH_DEAD');
const etagOf = blob => (blob.etag || '').replace(/^W\//, '');
function ignoreMissing(e) { if (!(e instanceof BlobNotFoundError)) throw e; return null; }
const blobInfo = path => head(path).catch(ignoreMissing);

/* A missing file is null. Any other failure throws: treating it as "empty" would let the next save wipe everything. */
async function readBlob(path) {
  const r = await get(path, { access: 'private', useCache: false }).catch(ignoreMissing);
  if (!r) return null;
  if (r.statusCode !== 200 || !r.stream) throw new Error('blob read ' + r.statusCode);
  return { data: JSON.parse(await new Response(r.stream).text()), etag: etagOf(r.blob), url: r.blob.url };
}
const readJson = async path => (await readBlob(path))?.data ?? null;
async function writeJson(path, obj, { overwrite = true, etag } = {}) {
  return put(path, JSON.stringify(obj), {
    access: 'private', allowOverwrite: overwrite, addRandomSuffix: false,
    contentType: 'application/json', cacheControlMaxAge: 60, ...(etag ? { ifMatch: etag } : {}),
  });
}

async function deleteVersion(path, etag) {
  if (!etag) throw new Error('missing blob etag: ' + path);
  try { await del(path, { ifMatch: etag }); return true; }
  catch (e) {
    if (e instanceof BlobNotFoundError) return true;
    if (e instanceof BlobPreconditionFailedError) return false;
    throw e;
  }
}
export const discardWrite = (path, written) => deleteVersion(path, etagOf(written));

/* ---------- data per user ---------- */
const withCols = d => ({ ...structuredClone(EMPTY), ...(d || {}) });
export const loadData = async u => withCols(await readJson(dataPath(u)));
export const saveData = (u, d, options) => writeJson(dataPath(u), d, options);

/** Read, change, write. Retries when another device saved in between, so neither loses its change. */
export async function changeData(u, change, session) {
  for (let i = 0, lost = null; ; i++) {
    if (i && !isLive(await getUser(u), session)) throw AUTH_DEAD;
    const cur = await readBlob(dataPath(u));
    // Refused although nobody changed the file: the store words its ETag differently, so save without the condition.
    const dataEtag = cur?.etag && cur.etag !== lost ? cur.etag : undefined;
    const d = withCols(cur?.data);
    const day = new Date().toISOString().slice(0, 10);
    const backup = cur && d.cadangan !== day ? `bukuuang/backup/${u}/${new Date().getUTCDay()}.json` : null;
    const previous = backup && await blobInfo(backup).catch(() => false);
    if (backup) d.cadangan = day;
    await change(d);
    let backupPut, dataPut;
    try {
      if (backup) {
        // Keep yesterday's state in one of seven rolling copies.
        const etag = previous && etagOf(previous);
        if (previous === null || etag) {
          backupPut = await writeJson(backup, cur.data, { overwrite: !!previous, etag }).catch(() => null);
        }
      }
      dataPut = await writeJson(dataPath(u), d, { overwrite: !!cur, etag: dataEtag });
      // The account may have been deleted meanwhile. Then this write must not stay behind.
      // A session that merely ended (logout, new password) keeps it: discarding would delete all the owner's data.
      if (accountGone(await getUser(u), session)) throw AUTH_DEAD;
      return d;
    } catch (e) {
      if (e === AUTH_DEAD || ((backupPut || dataPut) && accountGone(await getUser(u), session))) {
        await Promise.all([
          dataPut && discardWrite(dataPath(u), dataPut),
          backupPut && discardWrite(backup, backupPut),
        ]);
        throw AUTH_DEAD;
      }
      const clash = !dataPut && (e instanceof BlobPreconditionFailedError || !cur);
      if (!clash || i >= 5) throw e;
      lost = dataEtag;
      await new Promise(r => setTimeout(r, 60 + Math.random() * 200 * (i + 1)));
    }
  }
}

/* ---------- restoring a backup ---------- */
// Seven daily copies ("0".."6"), plus "pulih": the state just before the last restore, so a restore can be undone.
const backupPrefix = u => `bukuuang/backup/${u}/`;
export const BACKUP_ID = /^(?:[0-6]|pulih)$/;
const when = blob => +new Date(blob.uploadedAt);
export async function listBackups(u) {
  const out = [];
  for await (const page of blobPages(backupPrefix(u))) for (const b of page) {
    const id = b.pathname.slice(backupPrefix(u).length, -5);
    if (b.pathname.endsWith('.json') && BACKUP_ID.test(id)) out.push({ id, waktu: when(b) });
  }
  return out.sort((a, b) => b.waktu - a.waktu);
}
/** Returns { waktu, data }, or null when the backup is gone. */
export async function readBackup(u, id) {
  const path = backupPrefix(u) + id + '.json', cur = await readBlob(path), info = cur && await blobInfo(path);
  return info && { waktu: when(info), data: cur.data };
}
export const validBackup = d => !!d && typeof d === 'object' && COLS.every(c => d[c] === undefined || (d[c] && typeof d[c] === 'object' && !Array.isArray(d[c])));
export async function restoreBackup(session, id, data) {
  const path = backupPrefix(session.u) + 'pulih.json';
  let safety, before;
  try {
    return await changeData(session.u, async d => {
      if (before === undefined) before = await readJson(path);
      safety = await writeJson(path, d);
      const old = withCols(data);
      for (const c of COLS) d[c] = old[c];
    }, session);
  } catch (e) {
    if (safety && e === AUTH_DEAD) {
      // Nothing was restored: the previous undo copy, if any, stays the valid one.
      if (before === null || accountGone(await getUser(session.u), session)) await discardWrite(path, safety);
      else await writeJson(path, before, { etag: etagOf(safety) }).catch(console.error);
    }
    // The safety copy replaced the very backup being restored: put it back.
    else if (safety && id === 'pulih') await writeJson(path, data, { etag: etagOf(safety) }).catch(console.error);
    throw e;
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
export async function createUser(username, password, name, google, code) {
  if (!(await usernameAvailable(username))) return false;
  const salt = randomBytes(16).toString('hex');
  const user = { name, salt, ...(password === null ? {} : { hash: hash(password, salt) }), ...(google ? { google } : {}), ...(code ? { pulih: recovery(code) } : {}), created: Date.now() };
  try { await writeJson(userPath(username), user, { overwrite: false }); }
  catch { return false; } // already exists
  // The very first account receives the migrated starting data, if any.
  const first = !(await readJson('bukuuang/meta.json'));
  if (first) {
    await writeJson('bukuuang/meta.json', { owner: username, at: Date.now() });
    let init = EMPTY;
    try { if (process.env.INITIAL_DATA) init = { ...EMPTY, ...JSON.parse(process.env.INITIAL_DATA) }; } catch {}
    if (!(await blobInfo(dataPath(username)))) {
      const written = await saveData(username, init, { overwrite: false });
      const current = await getUser(username);
      if (!current || current.salt !== user.salt || current.deleting) await discardWrite(dataPath(username), written);
    }
  }
  return user;
}
export function verifyPassword(user, password) {
  if (typeof password !== 'string' || password.length > 128) return false;
  const a = Buffer.from(hash(password, user?.hash ? user.salt : 'x'), 'hex');
  const b = Buffer.from(user?.hash || '', 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
export async function checkPassword(username, password) {
  const u = await getUser(username);
  return verifyPassword(u, password) && !u.deleting ? u : null;
}
export async function usernameAvailable(u) {
  const cur = await readUser(u);
  if (!cur) return true;
  if (!cur.data.deleting || Date.now() - cur.data.deleting < DELETE_STALE_MS) return false;
  await purgeDeletingAccount(u, cur);
  return true;
}

/* ---------- recovery codes ---------- */
// 20 random characters (100 bits), so a plain hash cannot be guessed back. The code itself is never stored.
const CODE_CHARS = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const newCode = () => Array.from(randomBytes(20), b => CODE_CHARS[b & 31]).join('').replace(/.{5}(?=.)/g, '$&-');
const cleanCode = code => String(code).toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
const codeHash = code => createHash('sha256').update('cashlog-pulih:' + cleanCode(code)).digest('hex');
const recovery = code => ({ hash: codeHash(code), at: Date.now() });
function verifyCode(user, code) {
  if (typeof code !== 'string' || code.length > 64 || typeof user?.pulih?.hash !== 'string' || !user.hash) return false;
  const a = Buffer.from(codeHash(code), 'hex'), b = Buffer.from(user.pulih.hash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
// The salt identifies the account, so it stays. Raising "v" ends every session made before.
const withPassword = ({ revoked, ...user }, password) => ({ ...user, hash: hash(password, user.salt), v: (user.v || 0) + 1 });

/** Both return the changed user, or null when the session ended or the password is no longer the verified one. */
async function changeOwn(session, change) {
  let next = null;
  const ok = await changeUser(session.u, session.account, d => next = isLive(d, session) && d.hash === session.user.hash && change(d));
  return ok && next ? next : null;
}
export const changePassword = (session, password) => changeOwn(session, d => withPassword(d, password));
export const replaceCode = (session, code) => changeOwn(session, d => ({ ...d, pulih: recovery(code) }));

/** Returns the user, or null when the name or code is wrong. Each code works once. A deleting account is returned unchanged. */
export async function recoverAccount(u, code, password, nextCode) {
  const user = await getUser(u);
  if (!verifyCode(user, code)) return null;
  if (user.deleting) return user;
  let next = null;
  const ok = await changeUser(u, accountId(user), d => next = !d.deleting && verifyCode(d, code) && { ...withPassword(d, password), pulih: recovery(nextCode) });
  return ok && next ? next : null;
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
  const body = b64(JSON.stringify({ u, sid, account: accountId(user), v: user.v || 0, exp: Date.now() + SESSION_TTL }));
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
      (p.v === undefined || Number.isSafeInteger(p.v)) && typeof p.account === 'string' && /^[a-f0-9]{64}$/.test(p.account) ? p : null;
  }
  catch { return null; }
}

export const accountGone = (user, session) => !user || !!user.deleting || accountId(user) !== session.account;
export const isDeleteSession = (user, { sid, account, exp, v = 0 }) => !!user && exp > Date.now() && account === accountId(user) && v === (user.v || 0) && !(user.revoked?.[sid] > Date.now());
export const isLive = (user, session) => !user?.deleting && isDeleteSession(user, session);

/** Returns the authenticated session and user, or answers with an error and returns null. */
export async function guard(req, res, validate = isLive, blobError = 'simpan') {
  res.setHeader('Cache-Control', 'no-store');
  const h = req.headers.authorization || '';
  const session = typeof h === 'string' && h.startsWith('Bearer ') ? readToken(h.slice(7)) : null;
  if (session) {
    try {
      const user = await getUser(session.u);
      if (validate(user, session)) return { ...session, user };
    } catch (e) {
      console.error(e);
      res.status(503).json({ error: blobError });
      return null;
    }
  }
  res.status(401).json({ error: 'login' });
  return null;
}
export const guardDelete = (req, res) => guard(req, res, isDeleteSession, DELETE_FAILED);

/** Changes the user file of this exact account. Returns false when the account was reset meanwhile. */
async function changeUser(u, account, change) {
  for (let i = 0; ; i++) {
    const cur = await readUser(u);
    if (!cur || accountId(cur.data) !== account) return false;
    const next = change(cur.data);
    if (!next) return next !== false;
    if (!cur.etag) throw new Error('missing user etag');
    try {
      await writeJson(userPath(u), next, { etag: cur.etag });
      return true;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || i >= 5) throw e;
    }
  }
}
export const revokeSession = session => changeUser(session.u, session.account, d => {
  const { sid } = session;
  const now = Date.now();
  if (!isLive(d, session)) return d.revoked?.[sid] > now && !d.deleting ? null : false;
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
  const owner = user?.google === g ? { username: link.data.u, user } : null;
  return { link, account: owner?.user.deleting ? null : owner, deleting: owner?.user.deleting ? owner : null };
}
export async function googleAccount(g, recover = false) {
  const { account, deleting } = await readGoogle(g);
  return account || (recover ? deleting : null);
}
/** Points a Google account at a username. False when it already opens another account. */
async function reserveGoogle(g, u) {
  let { link, account, deleting } = await readGoogle(g);
  if (deleting) {
    if (Date.now() - deleting.user.deleting < DELETE_STALE_MS) return null;
    await resumeDeletingAccount(deleting.username, deleting.user);
    ({ link, account, deleting } = await readGoogle(g));
    if (deleting) return null;
  }
  if (account) return account.username === u ? {} : null;
  // Another sign-up with this Google account may be between its two writes.
  if (link && link.data.u !== u && link.data.at > Date.now() - 60e3) return null;
  if (link && !link.etag) throw new Error('missing Google link etag');
  return writeJson(googlePath(g), { u, at: Date.now(), nonce: randomBytes(16).toString('hex') }, link ? { etag: link.etag } : { overwrite: false });
}
export const claimGoogle = async (g, u) => !!(await reserveGoogle(g, u));
export async function linkGoogle(session, g) {
  const user = await getUser(session.u);
  if (!isLive(user, session)) return 'gagal';
  if (user.google) return user.google === g ? 'terhubung' : 'sudah';
  const claim = await reserveGoogle(g, session.u);
  if (!claim) return 'dipakai';
  let hasil = 'terhubung';
  const ada = await changeUser(session.u, session.account, d => {
    if (!isLive(d, session)) { hasil = 'gagal'; return null; }
    if (d.google) { hasil = d.google === g ? 'terhubung' : 'sudah'; return null; }
    return { ...d, google: g };
  });
  if ((!ada || hasil !== 'terhubung') && claim.etag && (await getUser(session.u))?.google !== g) {
    await discardWrite(googlePath(g), claim);
  }
  return ada ? hasil : 'gagal';
}
export const unlinkGoogle = session => changeUser(session.u, session.account, d => {
  if (!isLive(d, session)) return false;
  if (!d.google) return null;
  const { google, ...rest } = d;
  return rest;
});

/* ---------- push reminders, one file per device ---------- */
const PUSH = 'bukuuang/push/', MAX_PUSH = 10;
const pushName = endpoint => createHash('sha256').update(endpoint).digest('hex').slice(0, 40) + '.json';
const pushPath = (u, endpoint) => PUSH + u + '/' + pushName(endpoint);
// Only known push services: the server sends requests to this address.
const PUSH_HOST = /^(?:fcm\.googleapis\.com|android\.googleapis\.com|jmt17\.google\.com|(?:[a-z0-9-]+\.)*push\.services\.mozilla\.com|(?:[a-z0-9-]+\.)*push\.apple\.com|(?:[a-z0-9-]+\.)*notify\.windows\.com)$/;
export function pushEndpoint(x) {
  if (typeof x !== 'string' || x.length > 1000) return false;
  try { const a = new URL(x); return a.href === x && !x.includes('#') && a.protocol === 'https:' && !a.port && !a.username && !a.password && PUSH_HOST.test(a.hostname); } catch { return false; }
}
/** The VAPID pair is derived from the session key, so there is no extra secret to install. */
export function pushKeys() {
  const ecdh = createECDH('prime256v1'), secret = createHmac('sha256', KEY()).update('cashlog-vapid').digest();
  ecdh.setPrivateKey(secret);
  return { publicKey: ecdh.getPublicKey('base64url'), privateKey: secret.toString('base64url') };
}
/** Stores a device together with its session, so a logout or a new password ends its reminders too. */
export async function savePush(session, push) {
  const { u, sid, account, v = 0, exp } = session, path = pushPath(u, push.endpoint);
  let written;
  for (let i = 0; !written; i++) {
    const old = await readBlob(path);
    // After the read: a late request of an ended session must not replace, or then discard, a newer registration.
    if (!isLive(await getUser(u), session)) throw AUTH_DEAD;
    const same = old?.data.account === account && old.data.kirim ? { kirim: old.data.kirim } : {};
    try { written = await writeJson(path, { ...push, sid, account, v, exp, ...same }, old ? { etag: old.etag } : { overwrite: false }); }
    catch (e) { if (i >= 3) throw e; await new Promise(r => setTimeout(r, 50 + Math.random() * 100 * (i + 1))); }
  }
  // The account or session may have ended meanwhile. Then this write must not stay behind.
  if (!isLive(await getUser(u), session)) { await discardWrite(path, written); throw AUTH_DEAD; }
  const all = [];
  for await (const page of blobPages(PUSH + u + '/')) all.push(...page);
  const old = all.filter(b => b.pathname !== path).sort((a, b) => when(b) - when(a)).slice(MAX_PUSH - 1);
  await Promise.all(old.map(b => deleteVersion(b.pathname, etagOf(b)).catch(console.error)));
}
export const readPush = (u, endpoint, path = pushPath(u, endpoint)) => readBlob(path);
export async function dropPush(u, endpoint, etag) {
  const path = pushPath(u, endpoint);
  if (etag) return void await deleteVersion(path, etag);
  for (let i = 0; i < 4; i++) { const info = await blobInfo(path); if (!info || await deleteVersion(path, etagOf(info))) return; }
  throw new Error('push kept changing');
}
/** Returns the new ETag, or null when another run or device update came first. */
export async function claimPush(u, { data, etag }, day) {
  try { return etagOf(await writeJson(pushPath(u, data.endpoint), { ...data, kirim: day }, { etag })); }
  catch (e) { if (e instanceof BlobPreconditionFailedError) return null; throw e; }
}
/** username -> its stored devices. A browser has one owner: when two accounts registered it, the older one is marked. */
export async function allPushes() {
  const out = new Map(), newest = new Map();
  for await (const page of blobPages(PUSH)) for (const b of page) {
    const [u, name] = b.pathname.slice(PUSH.length).split('/');
    if (!name || !USERNAME.test(u)) continue;
    const item = { path: b.pathname, waktu: when(b) }, other = newest.get(name);
    if (!other || other.waktu < item.waktu) { if (other) other.lama = true; newest.set(name, item); } else item.lama = true;
    out.set(u, [...(out.get(u) || []), item]);
  }
  return out;
}

/* ---------- permanent account deletion ---------- */
async function* blobPages(prefix) {
  let cursor;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    yield page.blobs;
    cursor = page.hasMore ? page.cursor : undefined;
    if (page.hasMore && !cursor) throw new Error('missing blob cursor');
  } while (cursor);
}

async function purgeDeletingAccount(u, tombstone) {
  const salt = tombstone.data.salt;
  const current = async () => {
    const cur = await readUser(u);
    return cur?.data.salt === salt && cur.data.deleting ? cur : null;
  };
  for (let i = 0; i < 3; i++) {
    // Read each version before checking ownership, so a delayed purge cannot target a replacement account.
    const main = await blobInfo(dataPath(u));
    if (!(await current())) return;
    if (main && !(await deleteVersion(dataPath(u), etagOf(main))) && await blobInfo(dataPath(u))) continue;
    const artifacts = [];
    for (const kind of ['backup', 'media', 'push']) {
      for await (const page of blobPages('bukuuang/' + kind + '/' + u + '/')) artifacts.push(...page);
    }
    if (!(await current())) return;
    let clash = false;
    for (let j = 0; j < artifacts.length; j += 20) {
      const deleted = await Promise.allSettled(artifacts.slice(j, j + 20).map(async b =>
        await deleteVersion(b.pathname, etagOf(b)) || !(await blobInfo(b.pathname))));
      for (const result of deleted) {
        if (result.status === 'rejected') throw result.reason;
        if (!result.value) clash = true;
      }
    }
    if (clash) continue;
    const g = tombstone.data.google;
    const link = g && await readBlob(googlePath(g));
    const cur = await current();
    if (!cur) return;
    if (!(await deleteVersion(userPath(u), cur.etag))) continue;
    // Last, so a Google-only owner can still sign in to finish a failed cleanup. Without its user the link opens nothing.
    if (link?.data.u === u) await deleteVersion(googlePath(g), link.etag).catch(console.error);
    return;
  }
  if (await current()) throw new Error('deleting account changed during cleanup');
}

export async function resumeDeletingAccount(u, user) {
  const cur = await readUser(u);
  if (cur?.data.salt === user.salt && cur.data.deleting) await purgeDeletingAccount(u, cur);
}

export async function deleteAccount(session) {
  const { u, account } = session;
  for (let i = 0; ; i++) {
    const cur = await readUser(u);
    if (!cur || accountId(cur.data) !== account) return true;
    if (!isDeleteSession(cur.data, session)) return false;
    if (cur.data.deleting) { await purgeDeletingAccount(u, cur); return true; }
    if (!cur.etag) throw new Error('missing user etag');
    try { await writeJson(userPath(u), { ...cur.data, deleting: Date.now() }, { etag: cur.etag }); }
    catch (e) { if (!(e instanceof BlobPreconditionFailedError) || i >= 5) throw e; }
  }
}
