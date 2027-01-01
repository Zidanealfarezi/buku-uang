import { COLS, AUTH_DEAD, BACKUP_ID, guard, listBackups, readBackup, validBackup, restoreBackup } from './_lib.js';

// GET  /api/cadangan                 -> { daftar: [{ id, waktu }] }, newest first
// GET  /api/cadangan?id=...          -> { id, waktu, jumlah: { akun, tx, ... }, terakhir }
// POST /api/cadangan { id, waktu }   -> the restored data; 409 when that backup was replaced since it was listed
export default async function handler(req, res) {
  const session = await guard(req, res); if (!session) return;
  const { u } = session;
  if (req.method !== 'GET' && req.method !== 'POST') return res.status(405).end();
  const id = req.method === 'GET' ? req.query?.id : req.body?.id;
  try {
    if (req.method === 'GET' && id === undefined) return res.json({ daftar: await listBackups(u) });
    if (typeof id !== 'string' || !BACKUP_ID.test(id)) return res.status(400).json({ error: 'id' });
    const c = await readBackup(u, id);
    if (!c) return res.status(404).json({ error: 'Cadangan ini sudah tidak ada' });
    if (!validBackup(c.data)) return res.status(422).json({ error: 'Cadangan ini rusak dan tidak bisa dipakai' });
    if (req.method === 'GET') return res.json({
      id, waktu: c.waktu, jumlah: Object.fromEntries(COLS.map(k => [k, Object.keys(c.data[k] || {}).length])),
      terakhir: Object.values(c.data.tx || {}).reduce((m, t) => t?.tgl > m ? t.tgl : m, ''),
    });
    if (req.body.waktu !== c.waktu) return res.status(409).json({ error: 'Cadangan ini sudah berganti. Pilih lagi' });
    return res.json(await restoreBackup(session, id, c.data));
  } catch (e) {
    if (e === AUTH_DEAD) return res.status(401).json({ error: 'login' });
    console.error(e);
    return res.status(503).json({ error: 'Server sedang sibuk, coba lagi sebentar' });
  }
}
