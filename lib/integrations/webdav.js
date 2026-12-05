// Explorateur de fichiers : une machine = une intégration WebDAV.
// Fonctionne avec Nextcloud (https://cloud.exemple.fr/remote.php/dav/files/<utilisateur>),
// rclone serve webdav, SFTPGo, Apache/nginx dav, Synology, etc.
// Les chemins reçus du navigateur sont relatifs à l'adresse de l'intégration ; « .. » est refusé.
import { XMLParser } from 'fast-xml-parser';
import { request } from '../http.js';

const xml = new XMLParser({ removeNSPrefix: true, ignoreAttributes: true, parseTagValue: false });
const arr = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const txt = v => (v == null ? '' : typeof v === 'object' ? String(v['#text'] ?? '') : String(v)).trim();
const LONG = 6 * 3600e3; // envois et copies : jusqu'à 6 h

const base = c => String(c.url || '').trim().replace(/\/+$/, '');
const auth = c => ({ insecure: !!c.insecure, basicAuth: c.username ? { username: c.username, password: c.password } : null });
const err = (msg, status = 400, code) => Object.assign(new Error(msg), { status, code });

// « /Documents//Photos/ » → ['Documents', 'Photos'] ; « .. » interdit
export function segments(p) {
  const parts = String(p || '').split('/').filter(s => s && s !== '.');
  for (const s of parts) if (s === '..' || /[\0\\]/.test(s) || s.length > 255) throw err('Chemin invalide');
  return parts;
}
export const clean = p => '/' + segments(p).join('/');
const urlOf = (c, p, dir = false) => {
  const s = segments(p);
  return base(c) + '/' + s.map(encodeURIComponent).join('/') + (dir && s.length ? '/' : '');
};

function fail(res, what) {
  const m = {
    401: 'Identifiants refusés (sur Nextcloud, utilise un mot de passe d\'application)',
    403: 'Accès refusé par le serveur', 404: 'Introuvable (déplacé ou supprimé ?)',
    405: 'Opération refusée (un élément du même nom existe peut-être déjà)', 409: 'Dossier parent introuvable',
    412: 'Un élément du même nom existe déjà', 413: 'Fichier trop gros pour le serveur', 423: 'Élément verrouillé',
    507: 'Espace disque insuffisant sur le serveur'
  }[res.status];
  return err(`${what} : ${m || `le serveur a répondu ${res.status}`}`, res.status === 404 ? 404 : 400, res.status === 412 ? 'exists' : undefined);
}

const PROPS = `<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:oc="http://owncloud.org/ns"><d:prop>
<d:resourcetype/><d:getcontentlength/><d:getlastmodified/><d:getcontenttype/><d:displayname/>
<d:quota-available-bytes/><d:quota-used-bytes/><oc:size/></d:prop></d:propfind>`;

async function propfind(c, p, depth) {
  const res = await request(urlOf(c, p, true), {
    ...auth(c), method: 'PROPFIND', timeout: 30000, body: PROPS,
    headers: { Depth: String(depth), 'Content-Type': 'application/xml; charset=utf-8' }
  });
  if (res.status !== 207) { res.body?.cancel?.().catch(() => {}); throw fail(res, 'Lecture du dossier'); }
  const doc = xml.parse(await res.text());
  const basePath = decodeURIComponent(new URL(base(c) + '/').pathname);
  return arr(doc.multistatus?.response).map(r => {
    // propriétés trouvées (statut 200) ; les autres propstat (404) sont ignorés
    const prop = Object.assign({}, ...arr(r.propstat).filter(ps => /\s2\d\d\s/.test(txt(ps.status)) || !txt(ps.status)).map(ps => ps.prop || {}));
    let href = txt(r.href);
    try { href = decodeURIComponent(new URL(href, base(c) + '/').pathname); } catch { /* href brut */ }
    const rel = href.startsWith(basePath) ? href.slice(basePath.length) : href;
    const dir = prop.resourcetype != null && typeof prop.resourcetype === 'object' && 'collection' in prop.resourcetype;
    const name = rel.replace(/\/+$/, '').split('/').pop() || '';
    const num = v => { const n = Number(txt(v)); return Number.isFinite(n) && txt(v) !== '' ? n : null; };
    const mt = Date.parse(txt(prop.getlastmodified));
    return {
      path: '/' + rel.replace(/^\/+|\/+$/g, ''), name, dir,
      size: dir ? num(prop.size) : num(prop.getcontentlength),
      mtime: Number.isFinite(mt) ? new Date(mt).toISOString() : null,
      type: dir ? '' : txt(prop.getcontenttype).split(';')[0],
      free: num(prop['quota-available-bytes']), used: num(prop['quota-used-bytes'])
    };
  });
}

// opérations sur les fichiers, communes à tout fournisseur « files »
export const files = {
  async list(c, p) {
    const want = clean(p);
    const all = await propfind(c, want, 1);
    const self = all.find(i => i.path === want) || all[0];
    const items = all.filter(i => i !== self && i.path !== want && i.name)
      .map(({ path: _p, free: _f, used: _u, ...i }) => i);
    // quota négatif (= inconnu sur certains serveurs) ignoré
    return { path: want, items, free: self?.free >= 0 ? self.free : null, used: self?.used >= 0 ? self.used : null };
  },
  async stat(c, p) {
    try { const [i] = await propfind(c, p, 0); return i ? { ...i, path: clean(p) } : null; }
    catch (e) { if (e.status === 404) return null; throw e; }
  },
  // réponse brute (flux) ; range = en-tête Range du navigateur (lecture vidéo)
  async get(c, p, range) {
    const res = await request(urlOf(c, p), { ...auth(c), timeout: 30000, headers: range ? { Range: range } : {} });
    if (!res.ok) { res.body?.cancel?.().catch(() => {}); throw fail(res, 'Lecture du fichier'); }
    return res;
  },
  async put(c, p, body, { length, type } = {}) {
    if (!segments(p).length) throw err('Nom de fichier manquant');
    const headers = { 'Content-Type': type || 'application/octet-stream' };
    if (Number.isFinite(length) && length >= 0) headers['Content-Length'] = String(length);
    const res = await request(urlOf(c, p), { ...auth(c), method: 'PUT', timeout: LONG, body, headers });
    res.body?.cancel?.().catch(() => {});
    if (!res.ok) throw fail(res, 'Envoi');
  },
  async mkdir(c, p) {
    const res = await request(urlOf(c, p, true), { ...auth(c), method: 'MKCOL', timeout: 30000 });
    res.body?.cancel?.().catch(() => {});
    if (res.status === 405) throw err('Un élément du même nom existe déjà', 400, 'exists');
    if (!res.ok) throw fail(res, 'Création du dossier');
  },
  async remove(c, p, dir) {
    if (!segments(p).length) throw err('Impossible de supprimer la racine');
    const res = await request(urlOf(c, p, dir), { ...auth(c), method: 'DELETE', timeout: 120000 });
    res.body?.cancel?.().catch(() => {});
    if (!res.ok && res.status !== 404) throw fail(res, 'Suppression');
  },
  // copie ou déplacement sur le même serveur (le serveur fait le travail)
  async server(c, op, from, to, dir, overwrite = false) {
    if (!segments(from).length || !segments(to).length) throw err('Opération impossible sur la racine');
    const res = await request(urlOf(c, from, dir), {
      ...auth(c), method: op === 'move' ? 'MOVE' : 'COPY', timeout: LONG,
      headers: { Destination: urlOf(c, to, dir), Overwrite: overwrite ? 'T' : 'F', Depth: 'infinity' }
    });
    res.body?.cancel?.().catch(() => {});
    if (!res.ok) throw fail(res, op === 'move' ? 'Déplacement' : 'Copie');
  }
};

export default {
  label: 'WebDAV (fichiers)',
  help: 'Une intégration par machine. Nextcloud : https://cloud.exemple.fr/remote.php/dav/files/<utilisateur> avec un mot de passe d\'application (Paramètres → Sécurité). Autre machine : rclone serve webdav, SFTPGo, Synology, nginx/Apache dav… L\'adresse indiquée est la racine affichée.',
  provides: ['files'],
  fields: [
    { key: 'url', label: 'Adresse WebDAV (racine affichée)', placeholder: 'https://cloud.exemple.fr/remote.php/dav/files/moi', required: true },
    { key: 'username', label: 'Utilisateur' },
    { key: 'insecure', label: 'Accepter un certificat auto-signé', type: 'checkbox' },
    { key: 'password', label: 'Mot de passe', type: 'password', secret: true }
  ],
  files,
  async test(c) {
    const r = await files.list(c, '/');
    const d = r.items.filter(i => i.dir).length;
    const gb = n => (n / 1e9).toFixed(n > 1e11 ? 0 : 1).replace('.', ',') + ' Go';
    return `Connecté · ${d} dossier${d > 1 ? 's' : ''}, ${r.items.length - d} fichier${r.items.length - d > 1 ? 's' : ''} à la racine${r.free != null ? ` · ${gb(r.free)} libres` : ''}`;
  },
  async fetch() { return {}; }
};
