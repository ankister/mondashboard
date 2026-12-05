// Cache des icônes des favoris.
// Le serveur cherche une seule fois l'icône (catalogue dashboard-icons, puis icône du site),
// la garde sur disque et la sert depuis Mon dashboard avec une durée de cache longue :
// le navigateur ne refait plus la recherche à chaque changement d'onglet ou rechargement.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { request, withScheme } from './http.js';

const DIR = path.join(process.env.DATA_DIR || path.resolve('data'), 'icons');
const CDN = (process.env.ICON_CDN || 'https://cdn.jsdelivr.net/gh/homarr-labs/dashboard-icons').replace(/\/+$/, '');
const OK_TTL = 30 * 864e5;      // icône trouvée : revérifiée au bout de 30 jours
const MISS_TTL = 12 * 3600e3;   // rien trouvé : nouvel essai au bout de 12 h
const MAX_BYTES = 1024 * 1024;
const MAX_PARALLEL = 6;

fs.mkdirSync(DIR, { recursive: true });

const slugify = v => String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

// Même ordre d'essai que l'ancienne recherche faite par le navigateur
export function candidates(icon, name, url) {
  icon = String(icon || '').trim();
  const list = [];
  if (/^https?:\/\//i.test(icon)) list.push(icon);
  else {
    for (const sl of new Set([slugify(icon), slugify(name)].filter(Boolean))) list.push(`${CDN}/svg/${sl}.svg`, `${CDN}/png/${sl}.png`);
  }
  try {
    const u = new URL(withScheme(url));
    if (/^https?:$/.test(u.protocol)) for (const f of ['apple-touch-icon.png', 'favicon.svg', 'favicon.ico', 'favicon.png']) list.push(`${u.origin}/${f}`);
  } catch { /* pas d'adresse exploitable */ }
  return list;
}

// Type réel d'après le contenu (beaucoup de serveurs envoient les .ico en application/octet-stream)
function sniff(buf) {
  if (buf.length < 4) return null;
  if (buf[0] === 0x89 && buf.toString('ascii', 1, 4) === 'PNG') return 'image/png';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf[0] === 0 && buf[1] === 0 && buf[2] === 1 && buf[3] === 0) return 'image/x-icon';
  const head = buf.toString('utf8', 0, Math.min(buf.length, 2048)).replace(/^﻿/, '').trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*(<!DOCTYPE svg[^>]*>\s*)?<svg[\s>]/i.test(head)) return 'image/svg+xml';
  return null;
}

// Largeur en pixels quand elle est facile à lire : une image minuscule (favicon vide, pixel de suivi) est refusée
function width(buf, type) {
  if (type === 'image/png' && buf.length >= 24) return buf.readUInt32BE(16);
  if (type === 'image/gif' && buf.length >= 10) return buf.readUInt16LE(6);
  if (type === 'image/x-icon' && buf.length >= 7) return buf[6] || 256;
  return null;
}

async function tryOne(url) {
  try {
    const res = await request(url, { timeout: 4000, insecure: true, headers: { Accept: 'image/*' } });
    if (!res.ok) { res.body?.cancel?.().catch(() => {}); return null; }
    if (Number(res.headers.get('content-length')) > MAX_BYTES) { res.body?.cancel?.().catch(() => {}); return null; }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 60 || buf.length > MAX_BYTES) return null;
    const type = sniff(buf);
    if (!type) return null;
    const w = width(buf, type);
    if (w !== null && w < 8) return null;
    return { type, buf };
  } catch { return null; }
}

const fileOf = key => path.join(DIR, key);
const keyOf = (icon, name, url) => crypto.createHash('sha1').update(JSON.stringify([String(icon || '').trim(), slugify(name), String(url || '')])).digest('hex');

function readCached(key) {
  try {
    const meta = JSON.parse(fs.readFileSync(fileOf(key) + '.json', 'utf8'));
    const age = Date.now() - meta.at;
    if (meta.type ? age > OK_TTL : age > MISS_TTL) return null;
    if (!meta.type) return { miss: true };
    return { type: meta.type, buf: fs.readFileSync(fileOf(key) + '.bin') };
  } catch { return null; }
}

function writeCached(key, found) {
  try {
    if (found) fs.writeFileSync(fileOf(key) + '.bin', found.buf);
    fs.writeFileSync(fileOf(key) + '.json', JSON.stringify({ at: Date.now(), type: found?.type || null }));
  } catch { /* disque plein ou en lecture seule : on sert quand même */ }
}

// Recherches en cours partagées, et nombre limité de recherches simultanées
const inflight = new Map();
let running = 0;
const queue = [];
const slot = () => new Promise(r => (running < MAX_PARALLEL ? (running++, r()) : queue.push(r)));
const release = () => { const n = queue.shift(); if (n) n(); else running--; };

export async function getIcon(icon, name, url) {
  const key = keyOf(icon, name, url);
  const hit = readCached(key);
  if (hit) return hit.miss ? null : hit;
  if (inflight.has(key)) return inflight.get(key);
  const job = (async () => {
    await slot();
    try {
      let found = null;
      for (const c of candidates(icon, name, url)) if ((found = await tryOne(c))) break;
      writeCached(key, found);
      return found;
    } finally { release(); }
  })();
  inflight.set(key, job);
  try { return await job; } finally { inflight.delete(key); }
}

export function clearIcons() {
  let n = 0;
  for (const f of fs.readdirSync(DIR)) { try { fs.unlinkSync(path.join(DIR, f)); n++; } catch { /* déjà supprimé */ } }
  return Math.ceil(n / 2);
}
