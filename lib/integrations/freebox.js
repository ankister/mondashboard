// Freebox OS (Ultra, Pop, Delta, Revolution, Mini 4K) : API officielle https://dev.freebox.fr/sdk/os/
// Association une seule fois (validation sur la Freebox) → jeton d'application ; ensuite, sessions par challenge HMAC-SHA1.
import crypto from 'node:crypto';
import { request } from '../http.js';

const APP = { app_id: 'fr.mondashboard', app_name: 'Mon dashboard', app_version: '1.0' };
const RIGHTS = {
  settings: 'Modification des réglages de la Freebox', calls: 'Accès au journal d\'appels', contacts: 'Accès à la base de contacts',
  explorer: 'Accès au gestionnaire de fichiers', downloader: 'Accès au gestionnaire de téléchargements', parental: 'Accès au contrôle parental',
  pvr: 'Programmation des enregistrements', player: 'Contrôle du Freebox Player', profile: 'Gestion des profils utilisateur',
  home: 'Gestion de l\'alarme et maison connectée', camera: 'Accès aux caméras', tv: 'Accès à la télévision', vm: 'Contrôle de la VM', wdo: 'Accès au WDO'
};
const rightName = r => RIGHTS[r] || r;

const baseUrl = c => String(c.url || 'http://mafreebox.freebox.fr').trim().replace(/\/+$/, '');
const apiCache = new Map();   // url -> { base, info, at }
const sessions = new Map();   // integrationId -> session_token

class FbxError extends Error {
  constructor(msg, code, right) { super(msg); this.code = code; this.right = right; }
}

// Version de l'API et préfixe (/api/vN/) : https://mafreebox.freebox.fr/api_version
async function apiInfo(c) {
  const url = baseUrl(c);
  const hit = apiCache.get(url);
  if (hit && Date.now() - hit.at < 3600e3) return hit;
  const res = await request(`${url}/api_version`, { insecure: true, timeout: 8000 });
  if (!res.ok) throw new Error(`Freebox introuvable à ${url} (réponse ${res.status})`);
  const info = await res.json();
  const major = parseInt(String(info.api_version || '8'), 10) || 8;
  const out = { base: `${url}${info.api_base_url || '/api/'}v${major}/`, info, at: Date.now() };
  apiCache.set(url, out);
  return out;
}

async function call(c, path, { method = 'GET', body, token } = {}) {
  const { base } = await apiInfo(c);
  const res = await request(base + path, {
    method, insecure: true, timeout: 10000,
    headers: { 'Content-Type': 'application/json', ...(token ? { 'X-Fbx-App-Auth': token } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  let j;
  try { j = await res.json(); } catch { throw new Error(`Réponse inattendue de la Freebox (${res.status})`); }
  if (!j.success) {
    if (j.error_code === 'insufficient_rights') throw new FbxError(`Droit « ${rightName(j.missing_right)} » à accorder dans Freebox OS › Paramètres › Gestion des accès › Applications › Mon dashboard`, j.error_code, j.missing_right);
    throw new FbxError(j.msg || j.error_code || `Erreur Freebox ${res.status}`, j.error_code);
  }
  return j.result;
}

// une seule ouverture de session à la fois par Freebox (le challenge change à chaque session)
const opening = new Map();
function openSession(c, id) {
  if (!opening.has(id)) opening.set(id, doOpenSession(c, id).finally(() => opening.delete(id)));
  return opening.get(id);
}
async function doOpenSession(c, id) {
  if (!c.appToken) throw new Error('Freebox pas encore associée : clique « Associer la Freebox » dans l\'intégration');
  const { challenge } = await call(c, 'login/');
  const password = crypto.createHmac('sha1', c.appToken).update(challenge).digest('hex');
  try {
    const r = await call(c, 'login/session/', { method: 'POST', body: { app_id: APP.app_id, password } });
    sessions.set(id, r.session_token);
    return r.session_token;
  } catch (e) {
    if (e.code === 'invalid_token' || e.code === 'pending_token') throw new Error('Jeton refusé par la Freebox (association révoquée ou non validée) : refais « Associer la Freebox »');
    throw e;
  }
}

// appel authentifié ; une session expirée est rouverte une fois
async function authed(c, id, path, opts = {}) {
  let token = sessions.get(id) || await openSession(c, id);
  const first = token;
  try { return await call(c, path, { ...opts, token }); }
  catch (e) {
    if (e.code !== 'auth_required' && e.code !== 'invalid_session') throw e;
    if (sessions.get(id) === first) sessions.delete(id);
    token = sessions.get(id) || await openSession(c, id);
    return call(c, path, { ...opts, token });
  }
}

// ---------- association (une fois, validée sur la Freebox)
const pairs = new Map(); // pairId -> { url, app_token, track_id, expires }
export async function pairStart(url) {
  const c = { url };
  const { info } = await apiInfo(c);
  const r = await call(c, 'login/authorize/', { method: 'POST', body: { ...APP, device_name: 'Mon dashboard' } });
  const id = crypto.randomBytes(12).toString('hex');
  pairs.set(id, { url, app_token: r.app_token, track_id: r.track_id, expires: Date.now() + 5 * 60e3 });
  return { pairId: id, model: info.box_model_name || info.device_name || 'Freebox' };
}
export async function pairStatus(id) {
  const p = pairs.get(id);
  if (!p || p.expires < Date.now()) { pairs.delete(id); return { status: 'timeout' }; }
  const r = await call({ url: p.url }, `login/authorize/${p.track_id}`);
  // unknown (jeton invalide) · pending · timeout · granted · denied
  if (r.status === 'granted') { pairs.delete(id); return { status: 'granted', appToken: p.app_token }; }
  if (r.status !== 'pending') pairs.delete(id);
  return { status: r.status };
}

// ---------- lecture et mise en forme
const BANDS = { '2d4g': '2,4 GHz', '5g': '5 GHz', '6g': '6 GHz', '60g': '60 GHz' };
const ipsOf = (h, af) => (h.l3connectivities || []).filter(l => l.af === af && l.addr).sort((a, b) => (b.active === true) - (a.active === true)).map(l => l.addr);

function hostsOf(list, statics) {
  const fixed = new Set((statics || []).map(s => String(s.mac).toLowerCase()));
  return (list || []).map(h => {
    const ap = h.access_point || {};
    const wi = ap.wifi_information || {};
    const mac = (h.l2ident?.type === 'mac_address' || !h.l2ident?.type) ? String(h.l2ident?.id || '').toLowerCase() : '';
    return {
      id: h.id, name: h.primary_name || h.names?.[0]?.name || mac || 'Appareil', type: h.host_type || 'other', vendor: h.vendor_name || '',
      mac, ipv4: ipsOf(h, 'ipv4'), ipv6: ipsOf(h, 'ipv6').filter(a => !a.startsWith('fe80')).slice(0, 2),
      active: !!h.active, reachable: !!h.reachable, lastSeen: h.last_activity || h.last_time_reachable || 0, firstSeen: h.first_activity || 0,
      link: ap.connectivity_type === 'wifi' ? 'wifi' : ap.connectivity_type === 'ethernet' ? 'ethernet' : null,
      band: BANDS[wi.band] || null, ssid: wi.ssid || null, signal: wi.signal ?? null, fixed: fixed.has(mac)
    };
  }).sort((a, b) => (b.active - a.active) || a.name.localeCompare(b.name, 'fr'));
}

const SECTIONS = { // chaque section lit l'API via get(chemin)
  conn: async get => {
    const r = await get('connection/');
    return { state: r.state, media: r.media, type: r.type, ipv4: r.ipv4, ipv6: r.ipv6, rateDown: r.rate_down, rateUp: r.rate_up, bwDown: r.bandwidth_down, bwUp: r.bandwidth_up, bytesDown: r.bytes_down, bytesUp: r.bytes_up };
  },
  system: async get => {
    const r = await get('system/');
    const sensors = r.sensors || [r.temp_cpum != null && { name: 'CPU (M)', value: r.temp_cpum }, r.temp_cpub != null && { name: 'CPU (B)', value: r.temp_cpub }, r.temp_sw != null && { name: 'Switch', value: r.temp_sw }].filter(Boolean);
    const fans = r.fans || (r.fan_rpm != null ? [{ name: 'Ventilateur', value: r.fan_rpm }] : []);
    return { model: r.model_info?.pretty_name || r.board_name || 'Freebox', firmware: r.firmware_version, uptime: r.uptime, uptimeVal: r.uptime_val, mac: r.mac, serial: r.serial, sensors: sensors.map(s => ({ name: s.name, value: s.value })), fans: fans.map(f => ({ name: f.name, value: f.value })), disk: r.disk_status || null };
  },
  hosts: async get => {
    const [list, statics] = await Promise.all([get('lan/browser/pub/'), get('dhcp/static_lease/').catch(() => [])]);
    return hostsOf(list, statics);
  },
  net: async get => {
    const [lan, dhcp, statics, dyn] = await Promise.all([
      get('lan/config/'), get('dhcp/config/'),
      get('dhcp/static_lease/').catch(() => []), get('dhcp/dynamic_lease/').catch(() => [])
    ]);
    return {
      ip: lan.ip, name: lan.name, dnsName: lan.name_dns, mode: lan.mode,
      dhcp: { enabled: !!dhcp.enabled, gateway: dhcp.gateway, netmask: dhcp.netmask, start: dhcp.ip_range_start, end: dhcp.ip_range_end, dns: (dhcp.dns || []).filter(Boolean), sticky: !!dhcp.sticky_assign },
      statics: (statics || []).map(s => ({ mac: s.mac, ip: s.ip, name: s.hostname || s.host?.primary_name || '', comment: s.comment || '' })).sort((a, b) => a.ip.localeCompare(b.ip, 'en', { numeric: true })),
      leases: (dyn || []).length
    };
  },
  wifi: async get => {
    const [cfg, aps, bss] = await Promise.all([get('wifi/config/'), get('wifi/ap/').catch(() => []), get('wifi/bss/').catch(() => [])]);
    return {
      enabled: !!cfg.enabled,
      aps: (aps || []).map(a => ({ id: a.id, name: a.name, band: BANDS[a.config?.band] || a.name, state: a.status?.state, channel: a.status?.primary_channel, width: a.status?.channel_width })),
      bss: (bss || []).map(b => {
        const cf = b.config || {}, sh = b.shared_bss_params || {};
        return { id: b.id, ssid: cf.ssid ?? sh.ssid, enabled: cf.enabled ?? sh.enabled ?? true, encryption: cf.encryption ?? sh.encryption, hidden: !!(cf.hide_ssid ?? sh.hide_ssid), stations: b.status?.sta_count ?? 0, state: b.status?.state, phy: b.phy_id };
      })
    };
  },
  ports: async get => {
    const r = await get('fw/redir/');
    return (r || []).map(p => ({ id: p.id, enabled: !!p.enabled, proto: p.ip_proto, wanStart: p.wan_port_start, wanEnd: p.wan_port_end, lanIp: p.lan_ip, lanPort: p.lan_port, comment: p.comment || '', host: p.hostname || p.host?.primary_name || '', src: p.src_ip && p.src_ip !== '0.0.0.0' ? p.src_ip : '' }));
  },
  calls: async get => {
    const r = await get('call/log/');
    return (r || []).slice(0, 30).map(x => ({ type: x.type, date: x.datetime, number: x.number, name: x.name && x.name !== x.number ? x.name : '', duration: x.duration, isNew: !!x.new }));
  }
};

// sections lues selon le widget
export const NEEDS = {
  all: ['conn', 'system', 'hosts', 'net', 'wifi', 'ports', 'calls'],
  devices: ['hosts'], conn: ['conn', 'system'], wifi: ['wifi', 'hosts'], net: ['net'], ports: ['ports'], system: ['system', 'conn']
};

// mêmes calculs sur des réponses d'API enregistrées (démo)
export async function fromRaw(raw, section) {
  const want = NEEDS[section] || NEEDS.all;
  const get = async path => { if (!(path in raw)) throw new Error('Section absente'); return raw[path]; };
  const out = { section: section || 'all', fbxErrors: {} };
  for (const k of want) { try { out[k] = await SECTIONS[k](get); } catch (e) { out.fbxErrors[k] = e.message; } }
  return out;
}

export default {
  label: 'Freebox',
  help: 'Freebox Ultra, Pop, Delta, Revolution ou Mini 4K. 1) Dans Freebox OS (http://mafreebox.freebox.fr) › Paramètres › Gestion des accès, coche « Permettre les nouvelles demandes d\'associations ». 2) Garde l\'adresse par défaut si Mon dashboard tourne sur le même réseau que la Freebox, clique « Associer la Freebox » et accepte la demande sur la façade de la Freebox (flèche droite). 3) Pour couper le Wi-Fi, activer une redirection ou redémarrer depuis le tableau de bord, ajoute le droit « Modification des réglages de la Freebox » à « Mon dashboard » dans Gestion des accès › Applications ; le journal d\'appels demande « Accès au journal d\'appels ».',
  provides: ['freebox'],
  fields: [
    { key: 'url', label: 'Adresse de la Freebox', placeholder: 'http://mafreebox.freebox.fr', default: 'http://mafreebox.freebox.fr', required: true },
    { key: 'appToken', label: 'Jeton d\'application (rempli par « Associer la Freebox »)', type: 'password', secret: true, freeboxPair: true }
  ],

  async test(c, it) {
    const { info } = await apiInfo(c);
    sessions.delete(it?.id || 'test');
    await openSession(c, 'test');
    const s = await SECTIONS.system(path => authed(c, 'test', path)).catch(() => null);
    sessions.delete('test');
    return `${s?.model || info.box_model_name || 'Freebox'} joignable · API v${info.api_version}${s?.firmware ? ` · firmware ${s.firmware}` : ''}`;
  },

  async fetch(_k, c, w, integration) {
    const want = NEEDS[w.section] || NEEDS.all;
    const out = { section: w.section || 'all', fbxErrors: {}, integrationId: integration.id, name: integration.name };
    const get = path => authed(c, integration.id, path);
    const res = await Promise.allSettled(want.map(k => SECTIONS[k](get)));
    want.forEach((k, i) => {
      if (res[i].status === 'fulfilled') out[k] = res[i].value;
      else out.fbxErrors[k] = res[i].reason?.message || String(res[i].reason);
    });
    if (want.every(k => out.fbxErrors[k])) throw new Error(Object.values(out.fbxErrors)[0]);
    return out;
  },

  async action(c, payload, integration) {
    const id = integration.id;
    if (payload.op === 'wol') {
      const mac = String(payload.mac || '').toLowerCase();
      if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/.test(mac)) throw new Error('Adresse MAC invalide');
      await authed(c, id, 'lan/wol/pub/', { method: 'POST', body: { mac, password: '' } });
      return { ok: true };
    }
    if (payload.op === 'wifi') { await authed(c, id, 'wifi/config/', { method: 'PUT', body: { enabled: !!payload.enabled } }); return { ok: true }; }
    if (payload.op === 'port') {
      const pid = Number(payload.id);
      if (!Number.isInteger(pid)) throw new Error('Redirection invalide');
      await authed(c, id, `fw/redir/${pid}`, { method: 'PUT', body: { enabled: !!payload.enabled } });
      return { ok: true };
    }
    if (payload.op === 'reboot') { await authed(c, id, 'system/reboot/', { method: 'POST', body: {} }); return { ok: true }; }
    throw new Error('Action inconnue');
  }
};
