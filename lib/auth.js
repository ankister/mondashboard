// Authentification admin : mot de passe haché en scrypt, cookie HttpOnly aléatoire,
// limitation des tentatives de connexion. Les sessions sont gardées dans data/sessions.json
// (empreinte SHA-256 du jeton, jamais le jeton lui-même) pour survivre aux redémarrages.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { load, save, encrypt, decrypt } from './store.js';
import { newSecret, verifyCode, otpauthUri, qrSvg, newRecoveryCodes, hashRecovery } from './totp.js';

const SESSIONS_FILE = path.join(process.env.DATA_DIR || path.resolve('data'), 'sessions.json');
const digest = t => crypto.createHash('sha256').update(t).digest('hex');
const sessions = new Map(); // empreinte -> { user, expires, remember }
try {
  for (const [k, v] of Object.entries(JSON.parse(fs.readFileSync(SESSIONS_FILE, 'utf8')))) {
    if (v && v.expires > Date.now()) sessions.set(k, v);
  }
} catch { /* pas encore de sessions */ }
function persist() {
  const now = Date.now();
  for (const [k, v] of sessions) if (v.expires < now) sessions.delete(k);
  try {
    const tmp = SESSIONS_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(sessions)), { mode: 0o600 });
    fs.renameSync(tmp, SESSIONS_FILE);
  } catch (e) { console.error('Sessions non enregistrées :', e.message); }
}
const attempts = new Map(); // ip -> { count, until }

export function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

function verify(password, { salt, hash }) {
  const h = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(h, Buffer.from(hash, 'hex'));
}

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach(p => {
    const i = p.indexOf('=');
    if (i > 0) out[p.slice(0, i).trim()] = decodeURIComponent(p.slice(i + 1).trim());
  });
  return out;
}

export function currentUser(req) {
  const token = parseCookies(req).hd_session;
  const key = token && digest(token);
  const s = key && sessions.get(key);
  if (!s) return null;
  if (s.expires < Date.now()) { sessions.delete(key); persist(); return null; }
  return s.user;
}

// maxAgeSec = null : cookie de session, effacé à la fermeture du navigateur
function setCookie(req, res, token, maxAgeSec) {
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.append('Set-Cookie',
    `hd_session=${token}; Path=/; HttpOnly; SameSite=Strict${maxAgeSec === null ? '' : `; Max-Age=${maxAgeSec}`}${secure ? '; Secure' : ''}`);
}

export function setup(req, res) {
  const st = load();
  if (st.auth) return res.status(409).json({ error: 'Compte déjà créé' });
  const { username, password } = req.body || {};
  if (!username || !password || password.length < 8) {
    return res.status(400).json({ error: 'Identifiant requis et mot de passe de 8 caractères minimum' });
  }
  st.auth = { username, ...hashPassword(password) };
  save();
  startSession(req, res, username, !!req.body.remember);
  res.json({ ok: true });
}

// « Rester connecté » : cookie persistant (rememberDays, 30 j par défaut).
// Sinon : cookie effacé à la fermeture du navigateur, et session limitée à sessionHours.
function startSession(req, res, user, remember) {
  const token = crypto.randomBytes(32).toString('hex');
  const st = load().settings;
  const sec = remember ? (st.rememberDays || 30) * 86400 : (st.sessionHours || 168) * 3600;
  sessions.set(digest(token), { user, expires: Date.now() + sec * 1000, remember });
  persist();
  setCookie(req, res, token, remember ? sec : null);
}

const blocked = ip => { const a = attempts.get(ip); return a && a.until > Date.now(); };
function fail(ip) {
  const n = (attempts.get(ip)?.count || 0) + 1;
  attempts.set(ip, { count: n, until: n >= 5 ? Date.now() + 5 * 60e3 : 0 });
}
const TOO_MANY = 'Trop de tentatives, réessaie dans quelques minutes';

// ---------- double authentification (TOTP) ----------
// DISABLE_2FA=1 au démarrage : connexion par mot de passe seul (en cas de téléphone perdu sans codes de secours)
const totpOn = st => !!st.auth?.totp?.secret && process.env.DISABLE_2FA !== '1';
if (process.env.DISABLE_2FA === '1') console.warn('[auth] DISABLE_2FA=1 : double authentification ignorée à la connexion');
const totpSecret = st => decrypt(st.auth.totp.secret).s;
const pendingLogins = new Map(); // jeton -> { user, remember, expires, tries } : mot de passe vérifié, code attendu
const TRUST_DAYS = 30;

function trusted(req, st) {
  const t = parseCookies(req).hd_trust;
  const list = st.auth?.totp?.trusted || {};
  const e = t && list[digest(t)];
  return !!e && e.expires > Date.now();
}
function trustDevice(req, res, st) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  const list = Object.fromEntries(Object.entries(st.auth.totp.trusted || {}).filter(([, v]) => v.expires > now));
  list[digest(token)] = { expires: now + TRUST_DAYS * 864e5, created: now, agent: String(req.headers['user-agent'] || '').slice(0, 160) };
  st.auth.totp.trusted = list;
  save();
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.append('Set-Cookie', `hd_trust=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${TRUST_DAYS * 86400}${secure ? '; Secure' : ''}`);
}

// code à 6 chiffres, ou code de secours (usage unique)
function checkSecondFactor(st, code) {
  const t = st.auth.totp;
  const c = String(code || '').trim();
  if (/^\d{6}$/.test(c.replace(/\s/g, ''))) {
    const step = verifyCode(totpSecret(st), c, t.lastStep ?? -1);
    if (step === null) return false;
    t.lastStep = step; save();
    return true;
  }
  const h = hashRecovery(c);
  const i = (t.recovery || []).indexOf(h);
  if (c.length < 8 || i < 0) return false;
  t.recovery.splice(i, 1); save();
  return 'recovery';
}

export function login(req, res) {
  const ip = req.ip;
  if (blocked(ip)) return res.status(429).json({ error: TOO_MANY });
  const st = load();
  const { username, password } = req.body || {};
  if (st.auth && username === st.auth.username && password && verify(password, st.auth)) {
    attempts.delete(ip);
    const remember = !!req.body.remember;
    if (totpOn(st) && !trusted(req, st)) {
      // mot de passe bon : il faut encore le code (jeton de 5 minutes, 5 essais)
      const pending = crypto.randomBytes(24).toString('hex');
      pendingLogins.set(pending, { user: username, remember, expires: Date.now() + 5 * 60e3, tries: 0 });
      return res.json({ totp: true, pending });
    }
    startSession(req, res, username, remember);
    return res.json({ ok: true });
  }
  fail(ip);
  res.status(401).json({ error: 'Identifiants incorrects' });
}

export function loginTotp(req, res) {
  const ip = req.ip;
  if (blocked(ip)) return res.status(429).json({ error: TOO_MANY });
  const { pending, code, trust } = req.body || {};
  const p = pending && pendingLogins.get(pending);
  if (!p || p.expires < Date.now()) { pendingLogins.delete(pending); return res.status(401).json({ error: 'Session de connexion expirée, recommence', restart: true }); }
  const st = load();
  if (!totpOn(st)) { pendingLogins.delete(pending); startSession(req, res, p.user, p.remember); return res.json({ ok: true }); }
  const ok = checkSecondFactor(st, code);
  if (!ok) {
    fail(ip);
    if (++p.tries >= 5) { pendingLogins.delete(pending); return res.status(401).json({ error: 'Trop de codes incorrects, recommence', restart: true }); }
    return res.status(401).json({ error: 'Code incorrect' });
  }
  pendingLogins.delete(pending);
  attempts.delete(ip);
  if (trust) trustDevice(req, res, st);
  startSession(req, res, p.user, p.remember);
  res.json({ ok: true, recoveryUsed: ok === 'recovery', recoveryLeft: st.auth.totp.recovery?.length || 0 });
}

// ---------- réglages de la double authentification (connecté) ----------
const setups = new Map(); // session -> { secret, expires } : clé proposée, pas encore confirmée
const sessionKey = req => digest(parseCookies(req).hd_session || '');

export function totpStatus(req, res) {
  const st = load();
  const t = st.auth?.totp;
  const now = Date.now();
  res.json({
    enabled: !!t?.secret, bypassed: process.env.DISABLE_2FA === '1',
    recoveryLeft: t?.recovery?.length || 0,
    trustedDevices: Object.values(t?.trusted || {}).filter(v => v.expires > now).length,
    thisDeviceTrusted: !!t?.secret && trusted(req, st)
  });
}

export async function totpSetup(req, res) {
  const st = load();
  if (st.auth.totp?.secret) return res.status(409).json({ error: 'La double authentification est déjà activée' });
  const secret = newSecret();
  setups.set(sessionKey(req), { secret, expires: Date.now() + 15 * 60e3 });
  const issuer = (st.settings.title || 'Mon dashboard').slice(0, 40);
  const uri = otpauthUri(secret, st.auth.username, issuer);
  res.json({ secret, uri, qr: await qrSvg(uri) });
}

export function totpEnable(req, res) {
  const st = load();
  const s = setups.get(sessionKey(req));
  if (!s || s.expires < Date.now()) return res.status(400).json({ error: 'Clé expirée : recommence l\'activation' });
  const step = verifyCode(s.secret, req.body?.code);
  if (step === null) return res.status(400).json({ error: 'Code incorrect : vérifie l\'heure du téléphone et réessaie' });
  const codes = newRecoveryCodes();
  st.auth.totp = { secret: encrypt({ s: s.secret }), lastStep: step, recovery: codes.map(hashRecovery), trusted: {}, enabledAt: new Date().toISOString() };
  setups.delete(sessionKey(req));
  save();
  res.json({ ok: true, recovery: codes });
}

// désactiver, ou refaire les codes de secours : mot de passe + code (ou code de secours)
function confirmIdentity(req, st) {
  const { password, code } = req.body || {};
  if (!password || !verify(password, st.auth)) return 'Mot de passe incorrect';
  if (!checkSecondFactor(st, code)) return 'Code incorrect';
  return null;
}

export function totpDisable(req, res) {
  const ip = req.ip;
  if (blocked(ip)) return res.status(429).json({ error: TOO_MANY });
  const st = load();
  if (!st.auth.totp?.secret) return res.json({ ok: true });
  const err = confirmIdentity(req, st);
  if (err) { fail(ip); return res.status(401).json({ error: err }); }
  delete st.auth.totp;
  save();
  res.json({ ok: true });
}

export function totpNewRecovery(req, res) {
  const ip = req.ip;
  if (blocked(ip)) return res.status(429).json({ error: TOO_MANY });
  const st = load();
  if (!st.auth.totp?.secret) return res.status(400).json({ error: 'Double authentification non activée' });
  const err = confirmIdentity(req, st);
  if (err) { fail(ip); return res.status(401).json({ error: err }); }
  const codes = newRecoveryCodes();
  st.auth.totp.recovery = codes.map(hashRecovery);
  save();
  res.json({ ok: true, recovery: codes });
}

export function totpForgetDevices(req, res) {
  const st = load();
  if (st.auth.totp) { st.auth.totp.trusted = {}; save(); }
  const secure = req.secure || req.headers['x-forwarded-proto'] === 'https';
  res.append('Set-Cookie', `hd_trust=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secure ? '; Secure' : ''}`);
  res.json({ ok: true });
}

export function logout(req, res) {
  const token = parseCookies(req).hd_session;
  if (token) { sessions.delete(digest(token)); persist(); }
  setCookie(req, res, '', 0);
  res.json({ ok: true });
}

export function changePassword(req, res) {
  const st = load();
  const { current, next } = req.body || {};
  if (!current || !verify(current, st.auth)) return res.status(401).json({ error: 'Mot de passe actuel incorrect' });
  if (!next || next.length < 8) return res.status(400).json({ error: '8 caractères minimum' });
  st.auth = { ...st.auth, ...hashPassword(next) }; // garde la double authentification
  save();
  // nouveau mot de passe : déconnecte tous les autres appareils
  const mine = digest(parseCookies(req).hd_session || '');
  for (const k of [...sessions.keys()]) if (k !== mine) sessions.delete(k);
  persist();
  res.json({ ok: true });
}

export const requireAdmin = (req, res, next) =>
  currentUser(req) ? next() : res.status(401).json({ error: 'Connexion requise' });

export const requireView = (req, res, next) =>
  (load().settings.publicView || currentUser(req)) ? next() : res.status(401).json({ error: 'Connexion requise' });
