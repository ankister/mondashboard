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

// démonstration : rien n'est envoyé
export const demoreadlater = {
  label: 'Démo (lire plus tard)',
  help: 'Faux Karakeep pour tester le bouton « Lire plus tard » sans rien envoyer.',
  provides: ['readlater'],
  fields: [],
  async test() { return 'Compte de démonstration'; },
  async save(_c, { url }) {
    await new Promise(r => setTimeout(r, 400));
    const seen = (demoreadlater.seen ||= new Set());
    const existed = seen.has(url);
    seen.add(url);
    return { id: 'demo', existed, url: 'https://exemple.invalid/karakeep/dashboard' };
  }
};
