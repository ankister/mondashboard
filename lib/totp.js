// Double authentification TOTP (RFC 6238) : codes à 6 chiffres toutes les 30 s, HMAC-SHA1,
// compatibles avec Vaultwarden / Bitwarden, Aegis, 2FAS, Google Authenticator…
import crypto from 'node:crypto';
import QRCode from 'qrcode';

const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP = 30;

export function base32(buf) {
  let bits = 0, val = 0, out = '';
  for (const b of buf) {
    val = (val << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(val >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(val << (5 - bits)) & 31];
  return out;
}

export function unbase32(str) {
  const s = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0, val = 0;
  const out = [];
  for (const ch of s) {
    val = (val << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((val >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export const newSecret = () => base32(crypto.randomBytes(20)); // 160 bits, 32 caractères

export function codeAt(secret, step) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = crypto.createHmac('sha1', unbase32(secret)).update(msg).digest();
  const o = h[h.length - 1] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, '0');
}

const nowStep = () => Math.floor(Date.now() / 1000 / STEP);

// Vérifie un code (± 1 pas de 30 s pour les horloges un peu décalées).
// Renvoie le pas accepté, ou null. Un pas déjà utilisé (lastStep) est refusé : un code ne sert qu'une fois.
export function verifyCode(secret, code, lastStep = -1) {
  const c = String(code || '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(c)) return null;
  const now = nowStep();
  for (const st of [now, now - 1, now + 1]) {
    if (st <= lastStep) continue;
    const ok = crypto.timingSafeEqual(Buffer.from(codeAt(secret, st)), Buffer.from(c));
    if (ok) return st;
  }
  return null;
}

export function otpauthUri(secret, account, issuer = 'Mon dashboard') {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP}`;
}

export const qrSvg = uri => QRCode.toString(uri, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#000000', light: '#ffffff' } });

// Codes de secours : 10 codes « abcd-efgh » à usage unique ; seule leur empreinte est gardée
export const hashRecovery = c => crypto.createHash('sha256').update(String(c).toLowerCase().replace(/[^a-z0-9]/g, '')).digest('hex');
export function newRecoveryCodes(n = 10) {
  const alpha = 'abcdefghjkmnpqrstuvwxyz23456789'; // sans 0/o, 1/l/i
  return Array.from({ length: n }, () => {
    const b = crypto.randomBytes(8);
    const s = [...b].map(x => alpha[x % alpha.length]).join('');
    return `${s.slice(0, 4)}-${s.slice(4)}`;
  });
}
