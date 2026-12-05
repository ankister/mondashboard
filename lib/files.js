// Routes de l'explorateur de fichiers (widget « files ») : liste, aperçu / téléchargement,
// envoi, création de dossier, renommage, suppression, copie et déplacement entre machines.
// Tout est réservé à l'admin connecté ; une machine doit être liée au widget pour être utilisée.
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import crypto from 'node:crypto';
import { findWidget, getIntegration } from './store.js';
import { INTEGRATIONS } from './integrations/index.js';
import { clean, segments } from './integrations/webdav.js';

const join = (dir, name) => clean(`${dir}/${name}`);
// nom de fichier ou de dossier saisi par l'utilisateur
function okName(n) {
  n = String(n ?? '').trim();
  if (!n || n === '.' || n === '..' || /[/\\\0]/.test(n) || n.length > 255) throw Object.assign(new Error('Nom invalide (pas de / ni de \\)'), { status: 400 });
  return n;
}
// types affichés directement dans le navigateur ; tout le reste est téléchargé
const INLINE = /^(image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)|video\/(mp4|webm|ogg)|audio\/(mpeg|mp4|ogg|wav|x-wav|webm|flac|aac)|application\/pdf|text\/plain)$/i;
const EXT_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', svg: 'image/svg+xml',
  mp4: 'video/mp4', m4v: 'video/mp4', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', oga: 'audio/ogg',
  wav: 'audio/wav', flac: 'audio/flac', aac: 'audio/aac', pdf: 'application/pdf',
  txt: 'text/plain', md: 'text/plain', log: 'text/plain', csv: 'text/plain', json: 'text/plain', yml: 'text/plain', yaml: 'text/plain', xml: 'text/plain',
  conf: 'text/plain', ini: 'text/plain', env: 'text/plain', sh: 'text/plain', js: 'text/plain', py: 'text/plain', html: 'text/plain', css: 'text/plain', toml: 'text/plain', nfo: 'text/plain', srt: 'text/plain'
};

const jobs = new Map(); // id -> état d'une copie / d'un déplacement

export function filesRoutes(app, { requireAdmin, wrap, bad }) {
  // machine (intégration « files ») liée à ce widget
  function machine(req, src) {
    const w = findWidget(req.params.pageId, req.params.widgetId);
    if (!w || w.type !== 'files') throw bad('Explorateur introuvable', 404);
    if (!(w.integrations || []).includes(src)) throw bad('Machine non liée à cet explorateur', 403);
    const it = getIntegration(src);
    const def = INTEGRATIONS[it?.type];
    if (!def?.files) throw bad('Machine inconnue', 404);
    return { id: it.id, name: it.name, c: it.config, fs: def.files };
  }
  const P = '/api/files/:pageId/:widgetId';

  app.get(`${P}/ls`, requireAdmin, wrap(async req => {
    const m = machine(req, String(req.query.src || ''));
    return m.fs.list(m.c, String(req.query.path || '/'));
  }));

  // aperçu (inline) ou téléchargement (dl=1) ; Range transmis pour la lecture vidéo
  app.get(`${P}/get`, requireAdmin, async (req, res) => {
    try {
      const m = machine(req, String(req.query.src || ''));
      const p = clean(String(req.query.path || ''));
      const name = segments(p).pop();
      if (!name) throw bad('Fichier manquant');
      const up = await m.fs.get(m.c, p, req.headers.range);
      const ext = (name.split('.').pop() || '').toLowerCase();
      let type = (up.headers.get('content-type') || '').split(';')[0].trim();
      if (!type || type === 'application/octet-stream' || EXT_TYPES[ext] === 'text/plain') type = EXT_TYPES[ext] || type || 'application/octet-stream';
      const inline = req.query.dl !== '1' && INLINE.test(type);
      res.status(up.status === 206 ? 206 : 200);
      res.setHeader('Content-Type', inline ? (type === 'text/plain' ? 'text/plain; charset=utf-8' : type) : 'application/octet-stream');
      for (const h of ['content-length', 'content-range', 'accept-ranges', 'last-modified', 'etag']) { const v = up.headers.get(h); if (v) res.setHeader(h, v); }
      res.setHeader('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`);
      res.setHeader('Cache-Control', 'private, no-store');
      // un fichier du serveur ne doit jamais pouvoir exécuter de script sur le dashboard
      if (type !== 'application/pdf') res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox");
      if (!up.body) return res.end();
      await pipeline(Readable.fromWeb(up.body), res);
    } catch (e) {
      if (!res.headersSent) res.status(e.status || 500).json({ error: e.message });
      else res.destroy();
    }
  });

  // envoi d'un fichier : le corps de la requête est transmis tel quel (sans tout charger en mémoire)
  app.put(`${P}/put`, requireAdmin, async (req, res) => {
    try {
      const m = machine(req, String(req.query.src || ''));
      const p = join(String(req.query.dir || '/'), okName(req.query.name));
      const length = Number(req.headers['content-length']);
      // type laissé au serveur WebDAV (il le déduit de l'extension)
      await m.fs.put(m.c, p, req, { length: Number.isFinite(length) ? length : undefined });
      res.json({ ok: true });
    } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
  });

  app.post(`${P}/op`, requireAdmin, wrap(async req => {
    const b = req.body || {};
    const m = machine(req, String(b.src || ''));
    const dir = clean(b.dir || '/');
    if (b.op === 'mkdir') { await m.fs.mkdir(m.c, join(dir, okName(b.name))); return { ok: true }; }
    if (b.op === 'rename') {
      const from = join(dir, okName(b.from)), to = join(dir, okName(b.name));
      if (from === to) return { ok: true };
      await m.fs.server(m.c, 'move', from, to, !!b.isDir, false);
      return { ok: true };
    }
    if (b.op === 'delete') {
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 500);
      if (!items.length) throw bad('Rien à supprimer');
      const errors = [];
      for (const i of items) {
        try { await m.fs.remove(m.c, join(dir, okName(i.name)), !!i.dir); } catch (e) { errors.push({ name: i.name, error: e.message }); }
      }
      return { ok: !errors.length, errors };
    }
    throw bad('Action inconnue');
  }));

  // copie / déplacement (même machine ou entre deux machines) : tâche suivie par /jobs/:id
  app.post(`${P}/transfer`, requireAdmin, wrap(async req => {
    const b = req.body || {};
    const op = b.op === 'move' ? 'move' : 'copy';
    const from = machine(req, String(b.from?.src || '')), to = machine(req, String(b.to?.src || ''));
    const fromDir = clean(b.from?.dir || '/'), toDir = clean(b.to?.dir || '/');
    const items = (Array.isArray(b.items) ? b.items : []).slice(0, 500).map(i => ({ name: okName(i.name), dir: !!i.dir, size: Number(i.size) || 0 }));
    if (!items.length) throw bad('Rien à copier');
    const same = from.id === to.id;
    if (same && fromDir === toDir) throw bad('La source et la destination sont le même dossier');
    for (const i of items) {
      const sp = join(fromDir, i.name);
      if (same && i.dir && (toDir === sp || toDir.startsWith(sp + '/'))) throw bad(`Impossible de copier « ${i.name} » dans lui-même`);
    }
    // éléments déjà présents à l'arrivée : on demande avant d'écraser
    if (!b.overwrite) {
      const there = new Set((await to.fs.list(to.c, toDir)).items.map(i => i.name));
      const conflicts = items.filter(i => there.has(i.name)).map(i => i.name);
      if (conflicts.length) return { conflicts };
    }
    const job = {
      id: crypto.randomBytes(8).toString('hex'), op, from: from.name, to: to.name, count: items.length, done: 0,
      bytes: 0, total: items.every(i => !i.dir) ? items.reduce((s, i) => s + i.size, 0) : null,
      current: '', errors: [], finished: false, at: Date.now()
    };
    jobs.set(job.id, job);
    runTransfer(job, { from, to, fromDir, toDir, items, same, overwrite: !!b.overwrite });
    return { job: publicJob(job) };
  }));

  app.get('/api/files/jobs/:id', requireAdmin, wrap(req => {
    const j = jobs.get(req.params.id);
    if (!j) throw bad('Tâche inconnue (terminée depuis longtemps ?)', 404);
    return publicJob(j);
  }));
}

const publicJob = ({ at: _a, ...j }) => j;

async function runTransfer(job, { from, to, fromDir, toDir, items, same, overwrite }) {
  for (const i of items) {
    const sp = join(fromDir, i.name), dp = join(toDir, i.name);
    job.current = i.name;
    try {
      if (same) {
        await from.fs.server(from.c, job.op, sp, dp, i.dir, overwrite);
        job.bytes += i.dir ? 0 : i.size;
      } else {
        await copyAcross(job, from, sp, to, dp, i.dir);
        if (job.op === 'move') await from.fs.remove(from.c, sp, i.dir);
      }
    } catch (e) { job.errors.push({ name: i.name, error: e.message }); }
    job.done++;
  }
  job.current = '';
  job.finished = true;
  job.at = Date.now();
  // tâches terminées oubliées après 10 minutes
  for (const [k, j] of jobs) if (j.finished && Date.now() - j.at > 600e3) jobs.delete(k);
}

// copie entre deux machines : le fichier passe en flux par le dashboard (rien n'est stocké)
async function copyAcross(job, from, sp, to, dp, dir) {
  if (dir) {
    try { await to.fs.mkdir(to.c, dp); } catch (e) { if (e.code !== 'exists') throw e; }
    const { items } = await from.fs.list(from.c, sp);
    for (const i of items) {
      job.current = `${sp.split('/').pop()}/…/${i.name}`;
      await copyAcross(job, from, join(sp, i.name), to, join(dp, i.name), i.dir);
    }
    return;
  }
  const res = await from.fs.get(from.c, sp);
  const length = Number(res.headers.get('content-length'));
  const count = new Transform({ transform(chunk, _e, cb) { job.bytes += chunk.length; cb(null, chunk); } });
  const src = Readable.fromWeb(res.body);
  src.on('error', e => count.destroy(e));
  const body = src.pipe(count);
  await to.fs.put(to.c, dp, body, { length: Number.isFinite(length) ? length : undefined, type: res.headers.get('content-type') || undefined });
}
