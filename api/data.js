import { COLS as NAMES, guard, loadData, changeData, AUTH_DEAD } from './_lib.js';

const COLS = new Set(NAMES);
const ID = /^[A-Za-z0-9_-]{1,40}$/;

// GET  /api/data                     -> { akun, tx, hutang, rutin, atur, paket }
// POST /api/data { ops:[{col,id,obj}] } -> obj=null deletes; returns the saved state
export default async function handler(req, res) {
  const session = await guard(req, res); if (!session) return;
  const { u } = session;
  if (req.method === 'GET') return res.json(await loadData(u));
  if (req.method !== 'POST') return res.status(405).end();
  const ops = req.body && Array.isArray(req.body.ops) ? req.body.ops : null;
  if (!ops || !ops.length || ops.length > 200) return res.status(400).json({ error: 'ops' });
  for (const o of ops) {
    if (!o || !COLS.has(o.col) || !ID.test(String(o.id))) return res.status(400).json({ error: 'op' });
    if (o.obj !== null && (typeof o.obj !== 'object' || Array.isArray(o.obj))) return res.status(400).json({ error: 'obj' });
  }
  try {
    const d = await changeData(u, d => {
      const before = JSON.stringify(d).length;
      for (const o of ops) { if (o.obj === null) delete d[o.col][o.id]; else d[o.col][o.id] = o.obj; }
      if (JSON.stringify(d).length > Math.max(4_000_000, before)) throw Object.assign(new Error('penuh'), { full: true });
    }, session);
    return res.json(d);
  } catch (e) {
    if (e === AUTH_DEAD) return res.status(401).json({ error: 'login' });
    if (e.full) return res.status(413).json({ error: 'penuh' });
    console.error(e);
    return res.status(503).json({ error: 'simpan' });
  }
}
