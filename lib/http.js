// Client HTTP commun à toutes les intégrations : timeout, auth basique,
// certificats auto-signés optionnels (fréquents en auto-hébergement).
import { fetch, Agent, EnvHttpProxyAgent } from 'undici';

// Respecte HTTP(S)_PROXY / NO_PROXY s'ils sont définis
const useProxy = !!(process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy);
const insecureAgent = useProxy
  ? new EnvHttpProxyAgent({ connect: { rejectUnauthorized: false } })
  : new Agent({ connect: { rejectUnauthorized: false } });
const secureAgent = useProxy ? new EnvHttpProxyAgent() : new Agent();

// « 192.168.1.10 », « nas.local:5000 » ou « monsite.fr/app » saisis sans http:// : on ajoute http://
// (les liens comme mailto:, tel: ou les chemins /… restent tels quels)
export function withScheme(u) {
  u = String(u || '').trim();
  if (!u || /^[a-z][a-z0-9+.-]*:\/\//i.test(u) || /^(mailto|tel|sms|magnet|steam|obsidian):/i.test(u) || u.startsWith('/') || u.startsWith('#')) return u;
  return 'http://' + u;
}

export function joinUrl(base, path) {
  return String(base || '').replace(/\/+$/, '') + path;
}

export async function request(url, opts = {}) {
  const {
    method = 'GET', headers = {}, body, timeout = 8000,
    insecure = false, basicAuth, redirect = 'follow'
  } = opts;
  const h = { 'User-Agent': 'HomeDash/1.0', ...headers };
  if (basicAuth && basicAuth.username) {
    h.Authorization = 'Basic ' + Buffer.from(`${basicAuth.username}:${basicAuth.password || ''}`).toString('base64');
  }
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeout);
  try {
    // corps en flux (envoi de fichier) : undici exige duplex: 'half'
    const streamed = body && typeof body === 'object' && (typeof body.pipe === 'function' || typeof body.getReader === 'function');
    const res = await fetch(url, {
      method, headers: h, body, redirect, signal: ctrl.signal, ...(streamed ? { duplex: 'half' } : {}),
      dispatcher: insecure ? insecureAgent : secureAgent
    });
    return res;
  } catch (e) {
    if (e.name === 'AbortError') throw new Error(`Délai dépassé (${timeout / 1000}s) : ${url}`);
    const cause = e.cause?.code || e.cause?.message || e.message;
    throw new Error(`Connexion impossible à ${url} (${cause})`);
  } finally {
    clearTimeout(t);
  }
}

export async function getJson(url, opts = {}) {
  const res = await request(url, { ...opts, headers: { Accept: 'application/json', ...(opts.headers || {}) } });
  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status} sur ${url}${txt ? ' : ' + txt.slice(0, 150) : ''}`);
  }
  return res.json();
}

export async function getText(url, opts = {}) {
  const res = await request(url, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status} sur ${url}`);
  return res.text();
}

// Ping pour les favoris : en ligne si le serveur répond (même 401/403),
// hors ligne si timeout, refus de connexion ou erreur 5xx.
export async function ping(url, { timeout = 5000, insecure = true } = {}) {
  const start = Date.now();
  try {
    url = withScheme(url);
    let res = await request(url, { method: 'HEAD', timeout, insecure, redirect: 'manual' });
    if (res.status === 405 || res.status === 501) {
      res = await request(url, { method: 'GET', timeout, insecure, redirect: 'manual' });
    }
    res.body?.cancel?.().catch(() => {});
    const ms = Date.now() - start;
    return { online: res.status < 500, status: res.status, ms };
  } catch (e) {
    // raison lisible (affichée au survol ou au toucher de la pastille)
    const m = e.message;
    const why = /ECONNREFUSED/.test(m) ? 'connexion refusée : rien n\'écoute sur ce port'
      : /EHOSTUNREACH|ENETUNREACH/.test(m) ? 'adresse injoignable depuis le serveur Mon dashboard (réseau du conteneur ?)'
      : /Délai dépassé/.test(m) ? 'pas de réponse dans le délai (machine éteinte, ou réseau du conteneur ?)'
      : /ENOTFOUND|EAI_AGAIN/.test(m) ? 'nom introuvable (DNS)'
      : /ERR_INVALID_URL/.test(m) ? 'adresse invalide'
      : /CERT|SSL|TLS/i.test(m) ? 'certificat HTTPS refusé' : null;
    return { online: false, status: 0, ms: Date.now() - start, error: why ? `${why} · ${url}` : m };
  }
}
