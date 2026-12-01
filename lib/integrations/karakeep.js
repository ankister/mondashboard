// Karakeep : « lire plus tard » depuis le lecteur RSS.
// API : POST /api/v1/bookmarks (un lien déjà enregistré renvoie le favori existant avec le statut 200),
// POST /api/v1/bookmarks/:id/tags, GET /api/v1/lists, POST /api/v1/lists, PUT /api/v1/lists/:list/bookmarks/:id
import { request, joinUrl } from '../http.js';

const base = c => {
  const u = String(c.url || '').trim().replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  return /^https?:\/\//i.test(u) ? u : `https://${u}`;
};
async function kk(c, method, path, body) {
  const res = await request(joinUrl(base(c), `/api/v1${path}`), {
    method, timeout: 20000, insecure: !!c.insecure,
    headers: { Authorization: `Bearer ${c.apiKey}`, Accept: 'application/json', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  if (res.status === 401 || res.status === 403) throw new Error('Clé d\'API Karakeep refusée');
  if (!res.ok) {
    let detail = '';
    try { const t = await res.text(); try { const j = JSON.parse(t); detail = j.message || j.error || ''; } catch { detail = t.slice(0, 140); } } catch { /* ignoré */ }
    throw new Error(`Karakeep a répondu ${res.status}${detail ? ` : ${detail}` : ''}`);
  }
  if (res.status === 204) return {};
  const j = await res.json();
  if (j && typeof j === 'object') Object.defineProperty(j, 'httpStatus', { value: res.status });
  return j;
}
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return ''; } };
// un favori Karakeep ramené à ce qu'affiche le widget
function mapBookmark(c, b, full = false) {
  const ct = b.content || {};
  const url = ct.url || ct.sourceUrl || '';
  const out = {
    id: b.id, type: ct.type, url,
    title: b.title || ct.title || ct.fileName || (ct.type === 'text' ? String(ct.text || '').slice(0, 80) : '') || url || 'Sans titre',
    source: ct.publisher || host(url) || (ct.type === 'text' ? 'Note' : ct.type === 'asset' ? (ct.assetType === 'pdf' ? 'PDF' : 'Image') : ''),
    favicon: /^https?:/i.test(ct.favicon || '') ? ct.favicon : '',
    image: /^https?:/i.test(ct.imageUrl || '') ? ct.imageUrl : '',
    description: String(ct.description || b.summary || (ct.type === 'text' ? ct.text : '') || '').slice(0, 400),
    author: ct.author || '', saved: b.createdAt, published: ct.datePublished || null,
    archived: !!b.archived, favourited: !!b.favourited,
    tags: (b.tags || []).map(t => t.name).slice(0, 8),
    kkUrl: `${base(c)}/dashboard/preview/${b.id}`
  };
  if (full) {
    out.html = String(ct.htmlContent || '').slice(0, 400000);
    out.text = ct.type === 'text' ? String(ct.text || '') : '';
    out.summary = b.summary || '';
    out.note = b.note || '';
    out.readable = ct.readerViewStatus !== 'not_readable';
  }
  return out;
}
const splitTags = s => String(s || '').split(',').map(t => t.trim().replace(/^#/, '')).filter(Boolean).slice(0, 20);
const listCache = new Map(); // `${url}|${nom}` -> id

// identifiant de la liste à partir de son nom (créée si elle n'existe pas encore)
async function listId(c) {
  const name = String(c.list || '').trim();
  if (!name) return null;
  const key = `${base(c)}|${name.toLowerCase()}`;
  if (listCache.has(key)) return listCache.get(key);
  const { lists = [] } = await kk(c, 'GET', '/lists');
  let l = lists.find(x => x.name.toLowerCase() === name.toLowerCase() && x.type !== 'smart');
  if (!l) {
    if (lists.some(x => x.name.toLowerCase() === name.toLowerCase())) throw new Error(`« ${name} » est une liste intelligente : on ne peut pas y ajouter d'article à la main`);
    l = await kk(c, 'POST', '/lists', { name, icon: '📚', type: 'manual' });
  }
  listCache.set(key, l.id);
  return l.id;
}

export default {
  label: 'Karakeep',
  help: 'Dans Karakeep : icône de profil en haut à droite → Paramètres → Clés d\'API → Nouvelle clé. La liste est créée si elle n\'existe pas.',
  provides: ['readlater'],
  fields: [
    { key: 'url', label: 'Adresse de Karakeep', placeholder: 'https://karakeep.exemple.fr', required: true },
    { key: 'list', label: 'Ranger dans la liste (facultatif)', placeholder: 'À lire' },
    { key: 'tags', label: 'Tags ajoutés (facultatif, séparés par des virgules)', placeholder: 'rss, à lire' },
    { key: 'insecure', label: 'Accepter un certificat auto-signé', type: 'checkbox' },
    { key: 'apiKey', label: 'Clé d\'API', type: 'password', secret: true, required: true }
  ],
  async test(c) {
    const { lists = [] } = await kk(c, 'GET', '/lists');
    const name = String(c.list || '').trim();
    const found = name && lists.find(x => x.name.toLowerCase() === name.toLowerCase());
    return `Connecté · ${lists.length} liste${lists.length > 1 ? 's' : ''}${name ? (found ? ` · « ${found.name} » trouvée` : ` · « ${name} » sera créée au premier ajout`) : ''}`;
  },
  // widget « Karakeep » : liste paginée (curseur) et contenu complet d'un article
  async fetch(_kind, c, w) {
    if (w._item) return { item: mapBookmark(c, await kk(c, 'GET', `/bookmarks/${encodeURIComponent(w._item)}?includeContent=true`), true) };
    const n = Math.min(100, Math.max(5, Number(w.limit) || 30));
    const q = [`limit=${n}`, 'includeContent=false', `sortOrder=${w.order === 'Plus anciens d\'abord' ? 'asc' : 'desc'}`];
    if (w._c) q.push(`cursor=${encodeURIComponent(w._c)}`);
    let path;
    if (w._v === 'list') {
      const id = await listId(c);
      if (!id) throw new Error('Aucune liste indiquée dans l\'intégration Karakeep');
      path = `/lists/${id}/bookmarks`;
    } else {
      path = '/bookmarks';
      if (w._v === 'fav') q.push('favourited=true');
      else if (w._v === 'archived') q.push('archived=true');
      else if (w._v !== 'all') q.push('archived=false');
    }
    const r = await kk(c, 'GET', `${path}?${q.join('&')}`);
    return { items: (r.bookmarks || []).map(b => mapBookmark(c, b)), continuation: r.nextCursor || null, list: String(c.list || '').trim() || null, web: base(c) };
  },
  async action(c, p) {
    const id = String(p.id || '');
    if (!/^[\w-]{1,80}$/.test(id)) throw new Error('Article inconnu');
    const fields = { archive: { archived: true }, unarchive: { archived: false }, fav: { favourited: true }, unfav: { favourited: false } }[p.op];
    if (!fields) throw new Error('Action inconnue');
    await kk(c, 'PATCH', `/bookmarks/${id}`, fields);
    return { ok: true };
  },
  async save(c, { url, title }) {
    const b = await kk(c, 'POST', '/bookmarks', { type: 'link', url, ...(title ? { title: String(title).slice(0, 500) } : {}), source: 'api' });
    const existed = b.httpStatus === 200; // 200 = lien déjà enregistré, 201 = nouveau favori
    const tags = splitTags(c.tags);
    const warn = [];
    if (tags.length) {
      try { await kk(c, 'POST', `/bookmarks/${b.id}/tags`, { tags: tags.map(tagName => ({ tagName })) }); }
      catch (e) { warn.push(`tags non ajoutés (${e.message})`); }
    }
    try { const id = await listId(c); if (id) await kk(c, 'PUT', `/lists/${id}/bookmarks/${b.id}`); }
    catch (e) { warn.push(`liste non mise à jour (${e.message})`); }
    return { id: b.id, existed, url: `${base(c)}/dashboard/preview/${b.id}`, warning: warn.join(' ; ') };
  }
};

// démonstration : rien n'est envoyé, des articles fictifs alimentent le widget
const DEMO_KK = [
  ['Comprendre les sauvegardes 3-2-1 sans se ruiner', 'korben.info', ['sauvegarde', 'serveur']],
  ['Le guide complet de Docker Compose en 2026', 'next.ink', ['docker']],
  ['Pourquoi le Wi-Fi 7 change la donne à la maison', 'numerama.com', ['réseau']],
  ['Home Assistant : 10 automatisations vraiment utiles', 'domo-blog.fr', ['domotique']],
  ['Bien choisir ses disques pour un NAS', 'selfh.st', ['stockage', 'nas']],
  ['Photographier la Voie lactée avec un hybride', 'phototrend.fr', ['photo']],
  ['Immich face à Google Photos : le comparatif', 'noted.lol', ['photo', 'auto-hébergement']],
  ['Reverse proxy : NPM, Caddy ou Traefik ?', 'reddit.com', ['réseau']],
  ['Les bases de ZFS expliquées simplement', 'linuxfr.org', ['stockage']],
  ['Chauffage : réduire sa facture avec des têtes connectées', 'domo-blog.fr', ['domotique', 'énergie']],
  ['Lightroom ou darktable pour débuter ?', 'fstoppers.com', ['photo']],
  ['Surveiller ses serveurs avec Uptime Kuma', 'korben.info', ['monitoring']],
  ['IA locale : quel mini-PC choisir ?', 'next.ink', ['ia']],
  ['Plex ou Jellyfin en 2026 ?', 'numerama.com', ['médias']],
  ['Faire son propre lecteur RSS', 'noted.lol', ['rss']],
  ['Le chiffrement de bout en bout expliqué', 'linuxfr.org', ['sécurité']],
  ['Monter un rack 10 pouces chez soi', 'selfh.st', ['serveur']],
  ['Tailscale ou WireGuard ?', 'reddit.com', ['réseau', 'vpn']],
  ['Composter en appartement', 'exemple.org', []],
  ['Les meilleures applis de prise de notes libres', 'korben.info', ['productivité']]
];
const demoState = { archived: new Set([3, 9, 15]), fav: new Set([1, 6, 12]), added: [] };
function demoList() {
  const now = Date.now();
  const base0 = DEMO_KK.map(([title, site, tags], n) => ({
    id: `kk-${n}`, n, type: 'link', url: `https://${site}/article-${n}`, title, source: site, favicon: '',
    image: n % 4 === 3 ? '' : `/demo/thumb/${n + 3}.svg`,
    description: 'Résumé de l\'article enregistré dans Karakeep : quelques lignes pour savoir de quoi il parle avant de l\'ouvrir.',
    author: ['Camille D.', 'Thomas L.', 'Léa M.', ''][n % 4], saved: new Date(now - (n * 9 + 2) * 3.6e6).toISOString(), published: null,
    tags, kkUrl: 'https://exemple.invalid/karakeep/dashboard'
  }));
  return [...demoState.added, ...base0].map(b => ({ ...b, archived: demoState.archived.has(b.n), favourited: demoState.fav.has(b.n) }));
}
export const demoreadlater = {
  label: 'Démo (lire plus tard)',
  help: 'Faux Karakeep pour tester le bouton « Lire plus tard » et le widget Karakeep sans rien envoyer.',
  provides: ['readlater'],
  fields: [],
  async test() { return 'Compte de démonstration'; },
  async fetch(_k, _c, w) {
    const all = demoList();
    if (w._item) {
      const b = all.find(x => x.id === w._item);
      if (!b) throw new Error('Article introuvable');
      return { item: { ...b, summary: b.n % 2 ? 'Résumé automatique : l\'article présente les points essentiels et les erreurs à éviter, avec des exemples concrets.' : '', note: '', readable: true,
        html: `<p><strong>${b.title}.</strong> Voici le texte de l'article tel que Karakeep l'a extrait de la page : lisible directement dans le dashboard, sans publicité.</p><h2>L'essentiel</h2><p>Karakeep enregistre une copie lisible de chaque page. Le widget l'affiche ici, avec les intertitres, les listes et les images.</p><ul><li>Lecture sans quitter le dashboard</li><li>Archiver quand c'est lu</li><li>Favoris synchronisés avec Karakeep</li></ul><blockquote>Une citation pour vérifier la mise en forme.</blockquote><p>Fin de l'article de démonstration.</p>` } };
    }
    let L = all.filter(b => (w._v === 'fav' ? b.favourited : w._v === 'archived' ? b.archived : w._v === 'all' ? true : !b.archived));
    if (w.order === 'Plus anciens d\'abord') L = L.reverse();
    const n = Math.min(100, Math.max(5, Number(w.limit) || 30)), start = Number(w._c) || 0;
    return { items: L.slice(start, start + n), continuation: start + n < L.length ? String(start + n) : null, list: null, web: 'https://exemple.invalid/karakeep' };
  },
  async action(_c, p) {
    const b = demoList().find(x => x.id === p.id);
    if (!b) throw new Error('Article inconnu');
    const set = { archive: ['archived', 1], unarchive: ['archived', 0], fav: ['fav', 1], unfav: ['fav', 0] }[p.op];
    if (!set) throw new Error('Action inconnue');
    if (set[1]) demoState[set[0]].add(b.n); else demoState[set[0]].delete(b.n);
    return { ok: true };
  },
  async save(_c, { url, title }) {
    await new Promise(r => setTimeout(r, 400));
    const seen = (demoreadlater.seen ||= new Set());
    const existed = seen.has(url);
    seen.add(url);
    if (!existed) {
      const n = 1000 + demoState.added.length;
      demoState.added.unshift({ id: `kk-${n}`, n, type: 'link', url, title: title || url, source: host(url), favicon: '', image: '', description: '', author: '', saved: new Date().toISOString(), published: null, tags: [], kkUrl: 'https://exemple.invalid/karakeep/dashboard' });
    }
    return { id: 'demo', existed, url: 'https://exemple.invalid/karakeep/dashboard' };
  }
};
