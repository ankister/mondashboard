// Mon dashboard — interface (JavaScript natif, sans étape de build)
import { md, toggleTask } from '/markdown.js';

// ================= Utilitaires =================
const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => [...el.querySelectorAll(sel)];
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// adresse saisie sans http:// (« 192.168.1.10 », « nas.local:5000 ») : on ajoute http://
const withScheme = u => { u = String(u || '').trim(); return !u || /^[a-z][a-z0-9+.-]*:\/\//i.test(u) || /^[a-z]+:/i.test(u) && !/^[^/:]+:\d/.test(u) || u.startsWith('/') || u.startsWith('#') ? u : 'http://' + u; };
const safeUrl = u => { u = withScheme(u); return /^(https?:)?\/\//i.test(u) ? u : '#'; };
const uid = () => Math.random().toString(16).slice(2, 14);
const clone = o => JSON.parse(JSON.stringify(o));

const UNITS = ['o', 'Ko', 'Mo', 'Go', 'To'];
function fmtBytes(n) {
  if (n == null || isNaN(n)) return '—';
  let i = 0; n = Number(n);
  while (n >= 1024 && i < UNITS.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0).replace('.', ',')} ${UNITS[i]}`;
}
const fmtSpeed = n => `${fmtBytes(n)}/s`;
const pct = n => (n == null || isNaN(n) ? '—' : `${Math.round(n)} %`);
function fmtEta(s) {
  if (!s || s >= 8640000) return '∞';
  if (s < 60) return `${s} s`;
  if (s < 3600) return `${Math.round(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)}`;
  return `${Math.round(s / 86400)} j`;
}
function relTime(iso) {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso)) / 1000;
  if (d < 60) return 'à l\'instant';
  if (d < 3600) return `il y a ${Math.round(d / 60)} min`;
  if (d < 86400) return `il y a ${Math.round(d / 3600)} h`;
  return `il y a ${Math.round(d / 86400)} j`;
}
const level = v => (v >= 90 ? 'bad' : v >= 75 ? 'warn' : '');

function toast(msg, ko = false) {
  const t = document.createElement('div');
  t.className = 'toast' + (ko ? ' ko' : '');
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), ko ? 5000 : 2500);
}

async function api(path, opts = {}) {
  const res = await fetch('/api' + path, {
    method: opts.method || 'GET',
    headers: opts.body ? { 'Content-Type': 'application/json' } : {},
    body: opts.body ? JSON.stringify(opts.body) : undefined,
    credentials: 'same-origin'
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Erreur ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return data;
}

// Icônes : URL, emoji, icône Lucide ou nom du catalogue dashboard-icons (ex. « plex »).
// La recherche (catalogue SVG puis PNG → icône du site) est faite une seule fois par le serveur,
// qui garde le résultat : l'adresse /icon reste la même et le navigateur la sert depuis son cache.
function iconHtml(icon, name, url) {
  const letter = `<span class="letter">${esc((name || '?').trim()[0]?.toUpperCase() || '?')}</span>`;
  icon = String(icon || '').trim();
  if (/^lucide:[a-z0-9-]+$/.test(icon)) return `<span class="lic" style="--i:url('/icons/lucide/${icon.slice(7)}.svg');width:26px;height:26px"></span>`;
  if (icon && /\p{Extended_Pictographic}/u.test(icon) && !/[a-z0-9]/i.test(icon)) return `<span style="font-size:26px">${esc(icon)}</span>`;
  let src;
  if (icon.startsWith('/') && !icon.startsWith('//')) src = icon;
  else if (icon || name || /^https?:/i.test(url || '')) {
    src = `/icon?i=${encodeURIComponent(icon)}&n=${encodeURIComponent(name || '')}&u=${encodeURIComponent(url || '')}&v=${S.session?.iconsV || 0}`;
  }
  if (!src) return letter;
  return `<img src="${esc(src)}" data-letter="${esc(name)}" alt="" decoding="async">`;
}
// pastille de statut d'un favori : un toucher affiche la raison (pas de survol sur téléphone)
document.addEventListener('click', e => {
  const d = e.target.closest('.app-tile .dot.up, .app-tile .dot.down, .bm-link .dot.up, .bm-link .dot.down');
  if (!d || !d.title) return;
  e.preventDefault(); e.stopPropagation();
  toast(d.title, d.classList.contains('down'));
}, true);
// aucune icône trouvée : initiale du favori
document.addEventListener('error', e => {
  const img = e.target;
  if (img.tagName === 'IMG' && img.closest('.reader-body')) { img.remove(); return; } // image d'article introuvable
  if (img.tagName !== 'IMG' || img.dataset.letter === undefined) return;
  const sp = document.createElement('span');
  sp.className = 'letter';
  sp.textContent = (img.dataset.letter || '?').trim()[0]?.toUpperCase() || '?';
  img.replaceWith(sp);
}, true);

// ================= État =================
const S = {
  session: null, dash: null, meta: null, integrations: [],
  edit: false, pageId: null, timers: [], cache: {}, filters: {}
};
// onglets masqués sur téléphone : invisibles hors mode Modifier (on bascule alors sur le premier onglet visible)
const tabShown = p => S.edit || !(p.hideMobile && MOBILE.matches);
const page = () => {
  const vis = S.dash.pages.filter(tabShown);
  return vis.find(p => p.id === S.pageId) || vis[0] || S.dash.pages.find(p => p.id === S.pageId) || S.dash.pages[0];
};
const canEdit = () => !!S.dash?.canEdit;

async function ensureAdminData() {
  if (!S.meta) S.meta = await api('/meta');
  S.integrations = await api('/integrations');
  // comptes de partage et Karakeep : à jour dès qu'une intégration est ajoutée ou supprimée
  S.shareAcc = null;
  const rl = S.integrations.find(i => S.meta.integrations[i.type]?.provides.includes('readlater'));
  S.readLater = rl ? { name: rl.name } : null;
}

// ================= Démarrage / connexion =================
// ---------- Mode clair / sombre ----------
// réglage par défaut (Paramètres → Apparence), remplaçable sur chaque appareil avec le bouton de l'en-tête
const MODE_ICON = { auto: '🌓', clair: '☀️', sombre: '🌙' };
const MODE_LABEL = { auto: 'Automatique (suit l\'appareil)', clair: 'Clair', sombre: 'Sombre' };
const LIGHT_MQ = window.matchMedia('(prefers-color-scheme: light)');
const deviceMode = () => localStorageGet('hd_mode') || '';
const currentMode = () => deviceMode() || S.session?.themeMode || 'auto';
function applyMode() {
  let m = currentMode();
  if (m === 'auto') m = LIGHT_MQ.matches ? 'clair' : 'sombre';
  document.documentElement.className = m === 'clair' ? 'th-light' : 'th-dark';
  requestAnimationFrame(() => $('#themeColor')?.setAttribute('content', getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#1f252c'));
}
LIGHT_MQ.addEventListener('change', applyMode);
function reloadThemeCss() {
  const l = $('#themeCss');
  if (l) l.href = '/theme.css?t=' + Date.now();
}

// onglet qui contient le widget (et pas l'onglet affiché : une requête différée peut partir après un changement d'onglet)
const pageOf = w => (S.dash.pages.find(p => p.widgets.some(x => x.id === w.id)) || page()).id;

// Réglage « Ouverture des liens » : en mode « même onglet », un clic simple sur un lien externe
// remplace la page (Ctrl/Cmd/Maj/clic molette gardent le comportement normal du navigateur).
document.addEventListener('click', e => {
  if (S.dash?.settings?.linkTarget !== 'same' || e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
  const a = e.target.closest('a[target="_blank"]');
  if (!a || !/^https?:/i.test(a.href) || a.closest('.modal')) return;
  e.preventDefault();
  location.href = a.href;
});

async function boot() {
  stopTimers();
  S.session = await api('/session');
  document.title = S.session.title || 'Mon dashboard';
  localStorageSet('hd_mode_default', S.session.themeMode || 'auto');
  applyMode();
  if (S.session.setupNeeded) return renderAuth('setup');
  try {
    S.dash = await api('/dashboard');
  } catch (e) {
    if (e.status === 401) return renderAuth('login');
    throw e;
  }
  S.pageId = location.hash.slice(2) || S.pageId || S.dash.pages[0]?.id;
  if (!S.dash.pages.find(p => p.id === S.pageId)) S.pageId = S.dash.pages[0]?.id;
  renderApp();
}

// bouton « œil » pour afficher le mot de passe en clair
const PW_EYE = `<button type="button" class="pw-eye" data-pw-eye aria-label="Afficher le mot de passe" title="Afficher le mot de passe">
  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/><path class="pw-slash" d="M3 3l18 18"/></svg></button>`;
function bindPwEyes(root) {
  $$('[data-pw-eye]', root).forEach(b => b.addEventListener('click', () => {
    const input = b.previousElementSibling;
    const show = input.type === 'password';
    input.type = show ? 'text' : 'password';
    b.classList.toggle('on', show);
    b.title = b.ariaLabel = show ? 'Masquer le mot de passe' : 'Afficher le mot de passe';
    input.focus();
  }));
}

function renderAuth(mode) {
  const setup = mode === 'setup';
  $('#root').innerHTML = `
  <div class="auth-wrap"><div class="auth">
    <h1>Mon <span>dashboard</span></h1>
    <div class="muted small">${setup ? 'Première ouverture : crée le compte administrateur.' : 'Connexion administrateur'}</div>
    <form class="form" id="authForm">
      <label>Identifiant<input name="username" autocomplete="username" required></label>
      <label>Mot de passe<span class="pw-wrap"><input name="password" type="password" autocomplete="${setup ? 'new-password' : 'current-password'}" required minlength="${setup ? 8 : 1}">${PW_EYE}</span></label>
      ${setup ? `<label>Confirmer le mot de passe<span class="pw-wrap"><input name="confirm" type="password" autocomplete="new-password" required>${PW_EYE}</span></label>` : ''}
      <label class="chk"><input type="checkbox" name="remember" ${localStorageGet('hd_remember') === '0' ? '' : 'checked'}> Rester connecté</label>
      <div class="err" id="authErr"></div>
      <button class="btn primary" type="submit">${setup ? 'Créer le compte' : 'Se connecter'}</button>
      ${!setup && S.session.publicView ? '<button class="btn" type="button" id="backView">Retour au tableau de bord</button>' : ''}
    </form>
  </div></div>`;
  $('#backView')?.addEventListener('click', boot);
  bindPwEyes($('#authForm'));
  $('#authForm').addEventListener('submit', async e => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    if (setup && f.password !== f.confirm) { $('#authErr').textContent = 'Les mots de passe ne correspondent pas'; return; }
    try {
      localStorageSet('hd_remember', f.remember ? '1' : '0');
      const r = await api(setup ? '/setup' : '/login', { method: 'POST', body: { username: f.username, password: f.password, remember: !!f.remember } });
      if (r.totp) return renderTotpStep(r.pending);
      boot();
    } catch (err) { $('#authErr').textContent = err.message; }
  });
  $('input', $('#authForm')).focus();
}

// deuxième étape de connexion : code de l'application d'authentification (ou code de secours)
function renderTotpStep(pending) {
  $('#root').innerHTML = `
  <div class="auth-wrap"><div class="auth">
    <h1>Mon <span>dashboard</span></h1>
    <div class="muted small">Double authentification : saisis le code à 6 chiffres de ton application (Vaultwarden, Aegis…).</div>
    <form class="form" id="totpForm">
      <label>Code de vérification<input name="code" class="totp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="9" pattern="[0-9 ]{6,7}" required placeholder="123 456"></label>
      <label class="chk"><input type="checkbox" name="trust"> Faire confiance à cet appareil pendant 30 jours</label>
      <div class="err" id="authErr"></div>
      <button class="btn primary" type="submit">Valider</button>
      <button class="btn" type="button" id="useRecovery">Utiliser un code de secours</button>
      <button class="btn ghost" type="button" id="backLogin">Retour</button>
    </form>
  </div></div>`;
  const f = $('#totpForm'), inp = f.code;
  $('#useRecovery').onclick = () => {
    const rec = inp.inputMode === 'numeric';
    inp.inputMode = rec ? 'text' : 'numeric';
    inp.removeAttribute('pattern'); if (!rec) inp.setAttribute('pattern', '[0-9 ]{6,7}');
    inp.maxLength = rec ? 12 : 9;
    inp.placeholder = rec ? 'abcd-efgh' : '123 456';
    inp.autocomplete = rec ? 'off' : 'one-time-code';
    f.querySelector('label').firstChild.textContent = rec ? 'Code de secours' : 'Code de vérification';
    $('#useRecovery').textContent = rec ? 'Utiliser le code de l\'application' : 'Utiliser un code de secours';
    inp.value = ''; inp.focus();
  };
  $('#backLogin').onclick = () => renderAuth('login');
  // 6 chiffres saisis (ou collés) : validation automatique
  inp.addEventListener('input', () => { if (inp.inputMode === 'numeric' && /^\d{6}$/.test(inp.value.replace(/\s/g, ''))) f.requestSubmit(); });
  f.addEventListener('submit', async e => {
    e.preventDefault();
    const btn = f.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const r = await api('/login/totp', { method: 'POST', body: { pending, code: inp.value, trust: f.trust.checked } });
      if (r.recoveryUsed) setTimeout(() => toast(`Code de secours utilisé : il t'en reste ${r.recoveryLeft}. Pense à en générer de nouveaux dans Paramètres.`, r.recoveryLeft < 3), 800);
      boot();
    } catch (err) {
      $('#authErr').textContent = err.message;
      btn.disabled = false; inp.select();
      if (err.restart) setTimeout(() => renderAuth('login'), 1500);
    }
  });
  inp.focus();
}

// copie dans le presse-papiers, y compris en http:// (navigator.clipboard n'y existe pas)
async function copyText(txt, msg = 'Copié ✓') {
  try { await navigator.clipboard.writeText(txt); return toast(msg); } catch { /* repli ci-dessous */ }
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  const ok = document.execCommand('copy'); ta.remove();
  toast(ok ? msg : 'Copie impossible : sélectionne le texte à la main', !ok);
}

// ---------- double authentification : réglages ----------
async function render2fa(box) {
  const el = $('[data-2fa]', box);
  if (!el) return;
  let st;
  try { st = await api('/2fa'); } catch (err) { el.innerHTML = `<div class="err">${esc(err.message)}</div>`; return; }
  if (!st.enabled) {
    el.innerHTML = `<div class="tfa-state off">Désactivée</div>
      <div class="help">En plus du mot de passe, la connexion demande le code à 6 chiffres d'une application d'authentification (Vaultwarden, Bitwarden, Aegis, 2FAS…). Recommandé si Mon dashboard est accessible depuis Internet.</div>
      <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn primary" type="button" data-tfa-start>Activer la double authentification</button></div>`;
    $('[data-tfa-start]', el).onclick = () => tfaSetupModal(() => render2fa(box));
    return;
  }
  el.innerHTML = `<div class="tfa-state on">Activée${st.bypassed ? ' <span class="badge warn">ignorée : DISABLE_2FA=1</span>' : ''}</div>
    <div class="help">${st.recoveryLeft} code${st.recoveryLeft > 1 ? 's' : ''} de secours restant${st.recoveryLeft > 1 ? 's' : ''} · ${st.trustedDevices} appareil${st.trustedDevices > 1 ? 's' : ''} de confiance${st.thisDeviceTrusted ? ' (dont celui-ci)' : ''}</div>
    ${st.recoveryLeft < 3 ? '<div class="help" style="color:var(--warn)">Il reste peu de codes de secours : génère-en de nouveaux.</div>' : ''}
    <div style="display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end;margin-top:8px">
      <button class="btn" type="button" data-tfa-forget ${st.trustedDevices ? '' : 'disabled'}>Oublier les appareils de confiance</button>
      <button class="btn" type="button" data-tfa-codes>Nouveaux codes de secours</button>
      <button class="btn danger" type="button" data-tfa-off>Désactiver</button>
    </div>`;
  $('[data-tfa-forget]', el).onclick = async () => {
    try { await api('/2fa/forget-devices', { method: 'POST' }); toast('Appareils oubliés : le code sera redemandé à la prochaine connexion'); render2fa(box); } catch (err) { toast(err.message, true); }
  };
  $('[data-tfa-codes]', el).onclick = () => tfaConfirmModal('Nouveaux codes de secours', 'Les anciens codes ne fonctionneront plus.', 'Générer', async body => {
    const r = await api('/2fa/recovery', { method: 'POST', body });
    tfaCodesModal(r.recovery); render2fa(box);
  });
  $('[data-tfa-off]', el).onclick = () => tfaConfirmModal('Désactiver la double authentification', 'La connexion ne demandera plus que le mot de passe.', 'Désactiver', async body => {
    await api('/2fa/disable', { method: 'POST', body });
    toast('Double authentification désactivée'); render2fa(box);
  }, true);
}

function tfaConfirmModal(title, text, label, action, danger = false) {
  const m = modal({
    title,
    body: `<form class="form" id="tfaConf"><div class="help">${esc(text)} Confirme avec ton mot de passe et un code.</div>
      <label>Mot de passe<span class="pw-wrap"><input type="password" name="password" autocomplete="current-password" required>${PW_EYE}</span></label>
      <label>Code de l'application (ou code de secours)<input name="code" class="totp-input" autocomplete="one-time-code" required placeholder="123 456"></label>
      <div class="err" data-err></div></form>`,
    footer: `<button class="btn" data-close2>Annuler</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(label)}</button>`
  });
  bindPwEyes(m.el);
  $('[data-close2]', m.el).onclick = m.close;
  const f = $('#tfaConf', m.el);
  const go = async e => {
    e?.preventDefault();
    if (!f.reportValidity()) return;
    try { await action({ password: f.password.value, code: f.code.value }); m.close(); } catch (err) { $('[data-err]', m.el).textContent = err.message; }
  };
  f.onsubmit = go; $('[data-ok]', m.el).onclick = go;
  f.password.focus();
}

async function tfaSetupModal(done) {
  let d;
  try { d = await api('/2fa/setup', { method: 'POST' }); } catch (err) { return toast(err.message, true); }
  const grouped = d.secret.match(/.{1,4}/g).join(' ');
  const m = modal({
    title: 'Activer la double authentification',
    wide: true,
    body: `<div class="tfa-setup">
      <div class="tfa-qr">${d.qr}</div>
      <div class="tfa-steps">
        <p><b>1.</b> Scanne le QR code avec ton application, <b>ou</b> copie la clé ci-dessous.</p>
        <div class="tfa-key"><code>${esc(grouped)}</code><button class="btn" type="button" data-copy-key>Copier la clé</button></div>
        <div class="help">Vaultwarden / Bitwarden : dans l'élément du coffre, colle cette clé dans le champ <b>Clé d'authentification (TOTP)</b>. Le lien complet fonctionne aussi :</div>
        <div class="tfa-key"><code class="small">${esc(d.uri)}</code><button class="btn" type="button" data-copy-uri>Copier le lien</button></div>
        <form class="form" id="tfaEn" style="margin-top:14px">
          <label><span><b>2.</b> Saisis le code à 6 chiffres affiché par l'application</span><input name="code" class="totp-input" inputmode="numeric" autocomplete="one-time-code" maxlength="7" required placeholder="123 456"></label>
          <div class="err" data-err></div>
        </form>
      </div></div>`,
    footer: `<button class="btn" data-close2>Annuler</button><button class="btn primary" data-ok>Activer</button>`
  });
  $('[data-close2]', m.el).onclick = m.close;
  $('[data-copy-key]', m.el).onclick = () => copyText(d.secret, 'Clé copiée ✓');
  $('[data-copy-uri]', m.el).onclick = () => copyText(d.uri, 'Lien copié ✓');
  const f = $('#tfaEn', m.el);
  const go = async e => {
    e?.preventDefault();
    try {
      const r = await api('/2fa/enable', { method: 'POST', body: { code: f.code.value } });
      m.close(); done?.(); tfaCodesModal(r.recovery, true);
    } catch (err) { $('[data-err]', m.el).textContent = err.message; f.code.select(); }
  };
  f.onsubmit = go; $('[data-ok]', m.el).onclick = go;
  f.code.focus();
}

function tfaCodesModal(codes, first = false) {
  const txt = codes.join('\n');
  const m = modal({
    title: first ? 'Double authentification activée ✓' : 'Nouveaux codes de secours',
    body: `<div class="help">Garde ces <b>codes de secours</b> en lieu sûr (par exemple dans une note de Vaultwarden). Chacun permet <b>une</b> connexion si tu n'as plus ton téléphone. Ils ne seront plus affichés.</div>
      <div class="tfa-codes">${codes.map(c => `<code>${esc(c)}</code>`).join('')}</div>`,
    footer: `<button class="btn" data-dl>Télécharger (.txt)</button><button class="btn" data-copy>Copier</button><button class="btn primary" data-close2>J'ai noté les codes</button>`
  });
  $('[data-close2]', m.el).onclick = m.close;
  $('[data-copy]', m.el).onclick = () => copyText(txt, 'Codes copiés ✓');
  $('[data-dl]', m.el).onclick = () => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`Codes de secours – ${S.session.title || 'Mon dashboard'}\n(un code = une connexion)\n\n${txt}\n`], { type: 'text/plain' }));
    a.download = 'codes-de-secours-mon-dashboard.txt'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
}

// ================= Rendu principal =================
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Bonne nuit' : h < 18 ? 'Bonjour' : 'Bonsoir';
}
// téléphone : largeur réglable (Paramètres → Général, 760 px par défaut), même seuil pour la grille à une colonne.
// Les règles CSS « max-width: 759px » de la feuille de style sont réécrites avec le seuil choisi.
let MOBILE_W = 760;
let MOBILE = window.matchMedia('(max-width: 759px)');
const MQ_RULES = [];
const onMobileChange = () => { if (!S.edit && S.dash) renderApp(); };
MOBILE.addEventListener('change', onMobileChange);
function applyMobileWidth(v) {
  const wd = Math.min(2000, Math.max(320, Math.round(Number(v)) || 760));
  if (!MQ_RULES.length) {
    for (const sh of document.styleSheets) {
      let rs; try { rs = sh.cssRules; } catch { continue; } // feuille d'une autre origine
      for (const r of rs) if (r instanceof CSSMediaRule && /max-width:\s*759px/.test(r.media.mediaText)) MQ_RULES.push(r);
    }
  }
  if (wd === MOBILE_W) return;
  MOBILE_W = wd;
  for (const r of MQ_RULES) r.media.mediaText = `(max-width: ${wd - 1}px)`;
  MOBILE.removeEventListener('change', onMobileChange);
  MOBILE = window.matchMedia(`(max-width: ${wd - 1}px)`);
  MOBILE.addEventListener('change', onMobileChange);
}
const shown = w => S.edit || !(w.hideMobile && MOBILE.matches);

function renderApp() {
  applyMobileWidth(S.dash?.settings?.mobileWidth);
  document.body.classList.toggle('tab-labels', !!S.dash?.settings?.mobileTabLabels);
  stopTimers();
  const st = S.dash.settings;
  const p = page();
  $('#root').innerHTML = `
  <div class="app ${S.edit ? 'editing' : ''}">
    <header class="top">
      <div class="greet">
        <h1>${st.greeting !== false ? `${greeting()}${S.session.user ? ` <span class="accent">${esc(S.session.user)}</span>` : ''} !` : esc(st.title)}</h1>
      </div>
      <div class="top-right">
        <div class="top-actions">
          <button class="btn icon-btn mode-btn" data-act="mode" title="Mode : ${esc(MODE_LABEL[currentMode()])}${deviceMode() ? ' (cet appareil)' : ''} — cliquer pour changer" aria-label="Mode clair / sombre">${MODE_ICON[currentMode()]}</button>
          ${canEdit() ? `
            <button class="btn icon-btn ${S.edit ? 'on' : ''}" data-act="toggle-edit" title="${S.edit ? 'Terminer la modification' : 'Modifier la page'}" aria-label="${S.edit ? 'Terminer' : 'Modifier'}">${S.edit ? '✓' : '✎'}</button>
            <button class="btn icon-btn" data-act="admin" title="Paramètres" aria-label="Paramètres">⚙</button>`
          : '<button class="btn" data-act="login">Connexion</button>'}
        </div>
      </div>
    </header>
    <nav class="tabs" id="tabs">
      ${S.dash.pages.filter(tabShown).map(pg => `
        <button class="tab ${pg.id === p?.id ? 'active' : ''} ${pg.icon ? 'has-ic' : ''}" data-tab="${pg.id}" title="${esc(pg.name)}" ${S.edit ? 'draggable="true"' : ''}>
          ${pg.icon ? symHtml(pg.icon) : ''}<span class="tab-name">${esc(pg.name)}</span>${S.edit && pg.hideMobile ? '<span class="tab-mob" title="Masqué sur téléphone">📵</span>' : ''}
          ${S.edit && pg.id === p?.id ? '<span class="tab-edit" data-act="edit-tab" title="Modifier l\'onglet">✎</span>' : ''}
        </button>`).join('')}
      ${S.edit ? '<button class="tab tab-add" data-act="add-tab">＋ Onglet</button>' : ''}
    </nav>
    <main>
      ${S.edit && p ? `<div class="place-bar">
        <span class="muted small">Placement</span>
        <div class="seg">
          <button class="btn sm ${p.free ? '' : 'on'}" data-act="place" data-free="0" title="Les widgets remontent tout seuls pour combler les vides">Compact</button>
          <button class="btn sm ${p.free ? 'on' : ''}" data-act="place" data-free="1" title="Les widgets restent où tu les poses, même avec de l'espace vide au-dessus">Libre</button>
        </div>
        <span class="muted small">${p.free ? 'Pose les widgets où tu veux. Pour caler un widget sur un autre : ⚙ → « Aligner le haut sur ».' : 'Les widgets se tassent vers le haut.'}</span>
      </div>` : ''}
      ${p ? `<div class="grid-stack" id="grid">${p.widgets.filter(shown).map(widgetShell).join('')}</div>` : '<div class="empty">Aucun onglet. Passe en mode « Modifier » pour en créer un.</div>'}
      ${S.edit && p ? '<button class="add-widget" data-act="add-widget">＋ Ajouter un widget</button>' : ''}
      ${!S.edit && p && !p.widgets.length ? `<div class="empty">Onglet vide.${canEdit() ? ' Clique sur « Modifier » pour ajouter des widgets.' : ''}</div>` : ''}
    </main>
    ${REPO_LINK}
  </div>`;
  bindApp();
  if (p) { initGrid(p); p.widgets.filter(shown).forEach(startWidget); }
}

// lien vers le dépôt du projet (en bas à gauche), blanc en mode sombre, noir en mode clair
const REPO_URL = 'https://github.com/ankister/mondashboard';
const REPO_LINK = `<a class="repo-link" href="${REPO_URL}" target="_blank" rel="noopener noreferrer" title="Mon dashboard sur GitHub" aria-label="Mon dashboard sur GitHub">
  <svg viewBox="0 0 16 16" width="22" height="22" aria-hidden="true"><path fill="currentColor" d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z"/></svg></a>`;

const WIDTHS = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const HEIGHTS = [0, 150, 250, 350, 450, 600, 800];
const heightOptions = h => {
  const list = HEIGHTS.includes(h) || h === -1 ? HEIGHTS : [...HEIGHTS, h].sort((a, b) => a - b);
  return `<option value="-1" ${h === -1 ? 'selected' : ''} title="Étire le bloc pour que son bas s'aligne sur celui des blocs d'à côté">Aligner</option>`
    + list.map(n => `<option value="${n}" ${n === h ? 'selected' : ''}>${n ? n + ' px' : 'Auto'}</option>`).join('');
};
// Grille libre (gridstack) : 12 colonnes, lignes de 10 px, marge de 9 px autour de chaque bloc
const CELL = 10, GAP = 9;
const rowsFor = px => Math.max(6, Math.round((px + 2 * GAP) / CELL));
const pxFor = rows => rows * CELL - 2 * GAP;
let GRID = null;

function widgetShell(w) {
  const r = RENDER[w.type] || {};
  // téléphone (une colonne) : hauteur automatique, sinon le widget défile dans la page et, sur Android,
  // le geste s'arrête au bout de ce défilement intérieur au lieu de continuer vers le bas de la page
  const h = rdFill(w) ? rdFillPx() : (MOBILE.matches && !S.edit ? 0 : (Number(w.h) || 0));
  const align = h === -1;
  const tcfg = w.type === 'title' ? { line: true, ...(w.config || {}) } : null;
  const pos = Number.isInteger(w.x) && Number.isInteger(w.y) ? `gs-x="${w.x}" gs-y="${w.y}"` : 'gs-auto-position="true"';
  return `
  <div class="grid-stack-item" gs-id="${w.id}" gs-min-w="2" gs-min-h="6" gs-w="${w.w}" gs-h="${h > 0 ? rowsFor(h) : 12}" ${pos} ${w.anchor ? `data-anchor="${esc(w.anchor.id)}:${w.anchor.edge}"` : ''} ${h ? '' : 'gs-size-to-content="true"'} ${align ? 'data-align="1"' : ''}>
  <div class="grid-stack-item-content">
  <section class="widget ${w.hideTitle ? 'no-title' : ''} ${w.type === 'bookmarks' || (tcfg && !tcfg.card) || (['search', 'sysbar'].includes(w.type) && !w.config?.card) ? 'bare' : ''} ${tcfg || (['search', 'sysbar'].includes(w.type) && !w.config?.card) ? 'title-w' : ''} ${w.type === 'reader' || w.type === 'files' ? 'rd-w' : ''} ${h ? 'fixed-h' : ''}" data-wid="${w.id}">
    <div class="w-head">
      ${S.edit ? '<span class="iconbtn handle" title="Glisser pour déplacer">⠿</span>' : ''}
      <div class="w-title">${esc(w.title)}${S.edit && w.hideMobile ? ' <span class="w-badge" title="Masqué sur téléphone">📵 masqué</span>' : ''}</div>
      <div class="w-tools">
        <select data-act="width" title="Largeur">${WIDTHS.map(n => `<option value="${n}" ${n === w.w ? 'selected' : ''}>${n}/12</option>`).join('')}</select>
        <select data-act="height" title="Hauteur (tu peux aussi tirer le coin bas-droit)">${heightOptions(h)}</select>
        <button class="iconbtn" data-act="config-widget" title="Configurer">⚙</button>
        <button class="iconbtn" data-act="delete-widget" title="Supprimer">✕</button>
      </div>
    </div>
    <div class="w-body">
      ${r.static ? `<div class="w-static">${r.static(w)}</div>` : ''}
      <div class="w-dyn">${r.static && ['bookmarks', 'title', 'search'].includes(w.type) ? '' : '<div class="skeleton"></div>'}</div>
    </div>
  </section>
  </div></div>`;
}

let RO = null;
// Hauteur « Aligner » : le bloc s'étire jusqu'au bas du groupe de blocs placés à côté de lui.
// Ex. : Plex à droite de « Home Assistant » + « Torrents » empilés → Plex finit au même niveau que Torrents.
let ALIGNING = false;
function alignBlocks() {
  if (!GRID || ALIGNING) return;
  ALIGNING = true;
  try {
    const nodes = GRID.engine.nodes;
    const single = GRID.getColumn() === 1;
    // placement libre : un widget ancré suit le haut (ou le bas) d'un autre widget
    if (!single) for (const n of nodes) {
      const a = n.el?.getAttribute('data-anchor');
      if (!a) continue;
      const [id, edge] = a.split(':');
      const t = nodes.find(o => o.id === id);
      if (!t || t === n) continue;
      const y = edge === 'bottom' ? t.y + t.h : t.y;
      if (y === n.y) continue;
      // on ne bouscule pas un widget qui occuperait déjà la place (évite les boucles)
      const clash = nodes.some(o => o !== n && o.x < n.x + n.w && o.x + o.w > n.x && o.y < y + n.h && o.y + o.h > y);
      if (!clash || y > n.y) GRID.update(n.el, { y });
    }
    for (const n of nodes) {
      if (!n.el?.hasAttribute('data-align')) continue;
      // hauteur minimale : celle du contenu
      const wEl = $('.widget', n.el);
      const natural = wEl ? $('.w-head', wEl).offsetHeight + $('.w-body', wEl).scrollHeight + 2 : 0;
      let bottom = n.y + Math.max(6, rowsFor(natural));
      if (!single) {
        // blocs côte à côte (sans recouvrement horizontal), de proche en proche
        const side = nodes.filter(o => o !== n && !o.el?.hasAttribute('data-align') && (o.x + o.w <= n.x || o.x >= n.x + n.w));
        let grew = true;
        while (grew) {
          grew = false;
          for (const o of side) {
            // y compris les blocs empilés juste en dessous dans la colonne d'à côté
            if (o.y <= bottom && o.y + o.h > n.y && o.y + o.h > bottom) { bottom = o.y + o.h; grew = true; }
          }
        }
      }
      if (bottom - n.y !== n.h) GRID.update(n.el, { h: bottom - n.y });
    }
  } finally { ALIGNING = false; }
}
function initGrid(p) {
  if (GRID) { try { GRID.destroy(false); } catch { /* déjà détruite */ } GRID = null; }
  const el = $('#grid');
  if (!el || !window.GridStack) return;
  GRID = GridStack.init({
    column: 12, cellHeight: CELL, margin: GAP, mode: p.free ? 'float' : 'top', animate: true,
    handle: '.handle', staticGrid: !S.edit,
    resizable: { handles: 'e,se,s,sw,w' },
    columnOpts: { breakpoints: [{ w: MOBILE_W - 1, c: 1 }], breakpointForWindow: true, layout: 'list' }
  }, el);
  // ajuste les blocs « Auto » à leur contenu une fois affichés
  setTimeout(() => { $$('.grid-stack-item[gs-size-to-content]', el).forEach(i => GRID?.resizeToContent(i)); rdFitAll(); alignBlocks(); }, 50);
  // un bloc « Auto » suit son contenu quand celui-ci change de taille
  // (volet déplié, image chargée, liste rallongée…) au lieu d'être recouvert par le bloc du dessous
  RO?.disconnect();
  const pending = new Set();
  RO = new ResizeObserver(entries => {
    for (const en of entries) { const it = en.target.closest('.grid-stack-item'); if (it) pending.add(it); }
    requestAnimationFrame(() => {
      for (const it of pending) if (GRID && it.isConnected && it.hasAttribute('gs-size-to-content')) GRID.resizeToContent(it);
      pending.clear();
      alignBlocks();
    });
  });
  $$('.grid-stack-item .w-body', el).forEach(b => RO.observe(b));
  let userResized = new Set();
  // dès qu'on attrape un coin, le bloc quitte le mode « Auto » pour garder la hauteur choisie
  GRID.on('resizestart', (_e, item) => {
    if (item.hasAttribute('gs-size-to-content')) {
      item.removeAttribute('gs-size-to-content');
      GRID.update(item, { sizeToContent: false });
      $('.widget', item)?.classList.add('fixed-h');
    }
  });
  GRID.on('resizestop', (_e, item) => userResized.add(item.getAttribute('gs-id')));
  // déplacer à la main un widget ancré retire son ancrage
  GRID.on('dragstop', (_e, item) => {
    const w = p.widgets.find(x => x.id === item.getAttribute('gs-id'));
    if (w?.anchor) { delete w.anchor; item.removeAttribute('data-anchor'); toast('Ancrage retiré : le widget reste où tu l\'as posé'); }
  });
  GRID.on('change', (_e, nodes) => {
    if (!ALIGNING) setTimeout(alignBlocks, 0);
    if (!S.edit) return;
    let dirty = false;
    for (const n of nodes) {
      const w = p.widgets.find(x => x.id === n.id);
      if (!w) continue;
      if (w.x !== n.x || w.y !== n.y || w.w !== n.w) {
        w.x = n.x; w.y = n.y; w.w = n.w; dirty = true;
        const ws = $('select[data-act=width]', n.el);
        if (ws) ws.value = String(n.w);
      }
      if (userResized.has(n.id)) {
        // hauteur choisie à la main : le bloc devient de hauteur fixe
        w.h = pxFor(n.h);
        n.el.removeAttribute('gs-size-to-content');
        GRID.update(n.el, { sizeToContent: false });
        $('.widget', n.el)?.classList.add('fixed-h');
        const sel = $('select[data-act=height]', n.el);
        if (sel) sel.innerHTML = heightOptions(w.h);
        dirty = true;
      }
    }
    // fige aussi la position des blocs placés automatiquement, pour une disposition stable
    for (const n of GRID.engine.nodes) {
      const w = p.widgets.find(x => x.id === n.id);
      if (w && (w.x !== n.x || w.y !== n.y)) { w.x = n.x; w.y = n.y; dirty = true; }
    }
    userResized = new Set();
    if (dirty) savePages(false);
  });
}

// après chaque rafraîchissement, un bloc « Auto » reprend la hauteur de son contenu
function fitWidget(id) {
  const item = $(`.grid-stack-item[gs-id="${id}"]`);
  if (GRID && item && item.hasAttribute('gs-size-to-content')) GRID.resizeToContent(item);
}

function stopTimers() { S.timers.forEach(clearInterval); S.timers = []; }

function startWidget(w) {
  if (w.type === 'notes') { RENDER.notes.bind(w, widgetEl(w.id)); return; }
  if (w.type === 'title') return;
  if (w.type === 'search') { RENDER.search.bind(w, widgetEl(w.id)); return; }
  const load = () => loadWidget(w);
  load();
  S.timers.push(setInterval(() => { if (!document.hidden) load(); }, Math.max(3, w.refresh) * 1000));
  RENDER[w.type]?.bind?.(w, widgetEl(w.id));
}
const widgetEl = id => $(`.widget[data-wid="${id}"]`);

async function loadWidget(w) {
  const el = widgetEl(w.id);
  if (!el) return;
  const dyn = $('.w-dyn', el);
  try {
    const q = RENDER[w.type]?.query?.(w) || '';
    const data = await api(`/widgets/${pageOf(w)}/${w.id}${q}`);
    S.cache[w.id] = data;
    paintWidget(w, data);
  } catch (e) {
    if (e.status === 401) { boot(); return; }
    dyn.innerHTML = `<div class="w-err">⚠ ${esc(e.message)}</div>`;
    fitWidget(w.id);
  }
}

function paintWidget(w, data) {
  const el = widgetEl(w.id);
  if (!el) return;
  const dyn = $('.w-dyn', el);
  if (data.empty) {
    dyn.innerHTML = `<div class="empty">Aucune intégration liée.${canEdit() ? ' Configure ce widget (⚙ en mode Modifier).' : ''}</div>`;
    fitWidget(w.id);
    return;
  }
  const html = RENDER[w.type].dyn(data, w, el);
  if (html !== undefined) {
    // garde ouverts les volets dépliés (mises à jour, stockage…) d'un rafraîchissement à l'autre
    // repérés par leur classe + rang, pour qu'un volet qui apparaît ne décale pas les autres
    const k = x => x.dataset.k || x.className;
    const key = (x, i, all) => k(x) + '#' + all.slice(0, i).filter(o => k(o) === k(x)).length;
    const was = $$('details', dyn), opened = new Set(was.filter(x => x.open).map((x, i) => key(x, was.indexOf(x), was)));
    dyn.innerHTML = html + errorsHtml(data.errors);
    const now = $$('details', dyn);
    now.forEach((x, i) => { if (opened.has(key(x, i, now))) x.open = true; });
  }
  fitWidget(w.id);
}
const errorsHtml = errs => (errs?.length ? errs.map(e => `<div class="w-warn">⚠ ${esc(e.name)} : ${esc(e.error)}</div>`).join('') : '');

// ---------- barre de recherche ----------
const SRCH = {
  DuckDuckGo: ['https://duckduckgo.com/?q={q}', 'duckduckgo', '#de5833'], Google: ['https://www.google.com/search?q={q}', 'google', '#4285f4'],
  Bing: ['https://www.bing.com/search?q={q}', '', '#0c8484'], Qwant: ['https://www.qwant.com/?q={q}', 'qwant', '#5c97ff'],
  Ecosia: ['https://www.ecosia.org/search?q={q}', 'ecosia', '#36a84f'], Brave: ['https://search.brave.com/search?q={q}', 'brave', '#fb542b'],
  Startpage: ['https://www.startpage.com/do/search?q={q}', 'startpage', '#6563ff'], SearXNG: ['', 'searxng', '#3050ff'], 'Personnalisé': ['', '', '']
};
let SRCH_SLASH = false;
const srchEngines = cfg => Object.keys(SRCH).filter(e => (e !== 'SearXNG' || /^https?:\/\//i.test(cfg.searxUrl || '')) && (e !== 'Personnalisé' || /\{q\}/.test(cfg.customUrl || '')));
function srchEngine(w) {
  const list = srchEngines(w.config || {});
  const mine = w.config?.switcher !== false && localStorageGet('hd_eng_' + w.id);
  return mine && list.includes(mine) ? mine : list.includes(w.config?.engine) ? w.config.engine : 'DuckDuckGo';
}
function srchUrl(w, q) {
  const e = srchEngine(w), cfg = w.config || {};
  const tpl = e === 'SearXNG' ? `${String(cfg.searxUrl || '').replace(/\/+$/, '')}/search?q={q}` : e === 'Personnalisé' ? cfg.customUrl : SRCH[e]?.[0];
  return tpl && /^https?:\/\//i.test(tpl) ? tpl.replace('{q}', encodeURIComponent(q)) : null;
}
function srchIcon(e) {
  const [, b, c] = SRCH[e] || [];
  return `<span class="srch-ic" style="${c ? `--c:${c}` : ''}"><span class="lic" style="--i:url('${b ? `/icons/brands/${b}.svg` : '/icons/lucide/search.svg'}')"></span></span>`;
}
// tous les liens des widgets Favoris (pour les proposer pendant la recherche)
function srchLinks() {
  const seen = new Set();
  return (S.dash?.pages || []).flatMap(p => p.widgets).filter(x => x.type === 'bookmarks').flatMap(x => (x.config?.categories || []).flatMap(c => c.links || []))
    .filter(l => { const k = (l.url || '').replace(/\/+$/, '').toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}

// ---------- Home Assistant : icônes, libellés et actions des entités ----------
const HA_DOM = {
  light: 'Lumières', switch: 'Interrupteurs & prises', input_boolean: 'Interrupteurs virtuels', fan: 'Ventilateurs', climate: 'Thermostats',
  water_heater: 'Chauffe-eau', cover: 'Volets & portails', lock: 'Serrures', scene: 'Scènes', script: 'Scripts', automation: 'Automatisations',
  button: 'Boutons', input_button: 'Boutons', media_player: 'Lecteurs média', sensor: 'Capteurs', binary_sensor: 'Détecteurs',
  person: 'Personnes', device_tracker: 'Appareils suivis', vacuum: 'Aspirateurs', weather: 'Météo', sun: 'Soleil', camera: 'Caméras',
  humidifier: 'Humidificateurs', siren: 'Sirènes', input_number: 'Valeurs', input_select: 'Listes', number: 'Valeurs', select: 'Listes'
};
function haIcon(e) {
  if (e.icon) return e.icon;
  const on = haOn(e), dc = e.deviceClass;
  const byDc = { temperature: 'thermometer', humidity: 'droplets', moisture: 'droplets', power: 'zap', energy: 'zap', current: 'zap', voltage: 'zap',
    battery: 'battery', illuminance: 'sun', pressure: 'gauge', co2: 'cloud', pm25: 'cloud', motion: 'footprints', occupancy: 'user', presence: 'user',
    door: on ? 'door-open' : 'door-closed', garage_door: on ? 'door-open' : 'door-closed', window: 'app-window', opening: on ? 'door-open' : 'door-closed',
    connectivity: 'wifi', plug: 'plug', outlet: 'plug', smoke: 'flame', gas: 'flame', timestamp: 'clock' };
  const byDom = { light: on ? 'lightbulb' : 'lightbulb-off', switch: 'power', input_boolean: on ? 'toggle-right' : 'toggle-left',
    fan: 'fan', climate: 'thermometer', water_heater: 'thermometer', cover: 'blinds', lock: e.state === 'locked' ? 'lock' : 'lock-open', scene: 'palette',
    script: 'scroll-text', automation: 'workflow', button: 'circle-dot', input_button: 'circle-dot', media_player: 'speaker', person: 'user',
    device_tracker: 'smartphone', vacuum: 'circle-power', sun: 'sun', weather: 'cloud-sun', camera: 'camera', humidifier: 'droplets', siren: 'bell' };
  return 'lucide:' + ((dc && byDc[dc]) || byDom[e.domain] || 'activity');
}
function haOn(e) {
  const st = e.state;
  if (['light', 'switch', 'input_boolean', 'fan', 'automation', 'humidifier', 'siren', 'binary_sensor'].includes(e.domain)) return st === 'on';
  if (e.domain === 'cover') return st === 'open' || st === 'opening';
  if (e.domain === 'lock') return st === 'unlocked' || st === 'open';
  if (e.domain === 'media_player') return st === 'playing';
  if (e.domain === 'climate') return st !== 'off' && st !== 'unavailable';
  if (e.domain === 'person' || e.domain === 'device_tracker') return st === 'home';
  if (e.domain === 'vacuum') return st === 'cleaning';
  return false;
}
function haState(e) {
  const st = e.state;
  if (st === 'missing') return 'Introuvable';
  if (st === 'unavailable') return 'Indisponible';
  if (st === 'unknown') return '—';
  const onOff = (a, b) => (st === 'on' ? a : st === 'off' ? b : st);
  switch (e.domain) {
    case 'light': return st === 'on' ? (e.brightness != null ? `Allumée · ${e.brightness} %` : 'Allumée') : 'Éteinte';
    case 'switch': case 'input_boolean': case 'fan': case 'humidifier': case 'siren': return onOff('Marche', 'Arrêt');
    case 'automation': return onOff('Activée', 'Désactivée');
    case 'binary_sensor': {
      const L = { door: ['Ouverte', 'Fermée'], garage_door: ['Ouverte', 'Fermée'], window: ['Ouverte', 'Fermée'], opening: ['Ouvert', 'Fermé'],
        motion: ['Mouvement', 'Calme'], occupancy: ['Occupé', 'Libre'], presence: ['Présent', 'Absent'], moisture: ['Humide', 'Sec'],
        battery: ['Faible', 'Normale'], connectivity: ['Connecté', 'Déconnecté'], plug: ['Branché', 'Débranché'], power: ['Sous tension', 'Hors tension'],
        smoke: ['Fumée !', 'RAS'], gas: ['Gaz !', 'RAS'], problem: ['Problème', 'OK'], lock: ['Déverrouillé', 'Verrouillé'] }[e.deviceClass] || ['Actif', 'Inactif'];
      return onOff(L[0], L[1]);
    }
    case 'lock': return { locked: 'Verrouillée', unlocked: 'Déverrouillée', locking: 'Verrouillage…', unlocking: 'Déverrouillage…', jammed: 'Bloquée', open: 'Ouverte' }[st] || st;
    case 'cover': return ({ open: 'Ouvert', closed: 'Fermé', opening: 'Ouverture…', closing: 'Fermeture…' }[st] || st) + (e.position != null && e.position > 0 && e.position < 100 ? ` · ${e.position} %` : '');
    case 'climate': return { off: 'Arrêt', heat: 'Chauffage', cool: 'Climatisation', heat_cool: 'Auto', auto: 'Auto', dry: 'Déshumidification', fan_only: 'Ventilation' }[st] || st;
    case 'media_player': return ({ playing: 'Lecture', paused: 'Pause', idle: 'Inactif', off: 'Éteint', on: 'Allumé', standby: 'Veille' }[st] || st) + (e.media && (st === 'playing' || st === 'paused') ? ` · ${e.media}` : '');
    case 'person': case 'device_tracker': return st === 'home' ? 'À la maison' : st === 'not_home' ? 'Absent' : st;
    case 'vacuum': return { cleaning: 'Nettoyage', docked: 'À la base', returning: 'Retour à la base', idle: 'Inactif', paused: 'Pause', error: 'Erreur' }[st] || st;
    case 'scene': return 'Scène';
    case 'script': return st === 'on' ? 'En cours…' : 'Script';
    case 'button': case 'input_button': return 'Bouton';
    case 'sun': return st === 'above_horizon' ? 'Levé' : 'Couché';
  }
  if (e.deviceClass === 'timestamp' && Date.parse(st)) return relTime(new Date(st).toISOString());
  const n = Number(st);
  if (st !== '' && !isNaN(n)) return `${n.toLocaleString('fr-FR', { maximumFractionDigits: Math.abs(n) >= 100 ? 0 : 1 })}${e.unit ? (e.unit === '%' ? ' %' : ' ' + e.unit) : ''}`;
  return st + (e.unit ? ' ' + e.unit : '');
}
// action principale (appui sur la tuile) : [service, données, confirmation]
function haMain(e) {
  if (['unavailable', 'missing'].includes(e.state)) return null;
  switch (e.domain) {
    case 'light': case 'switch': case 'input_boolean': case 'fan': case 'automation': case 'humidifier': return ['toggle'];
    case 'siren': return [e.state === 'on' ? 'turn_off' : 'turn_on'];
    case 'scene': case 'script': return ['turn_on'];
    case 'button': case 'input_button': return ['press'];
    case 'lock': return e.state === 'locked' ? ['unlock', null, `Déverrouiller « ${e.name} » ?`] : ['lock'];
    case 'cover': return e.state === 'open' || e.state === 'opening' ? ['close_cover'] : ['open_cover'];
    case 'media_player': return ['media_play_pause'];
    case 'vacuum': return e.state === 'cleaning' ? ['return_to_base'] : ['start'];
  }
  return null;
}
// fenêtre de choix des entités : renvoie [{ id, name }] ou null (annulé)
function pickHaEntities(intId, selected) {
  return new Promise(resolve => {
    let done = false, all = [], dom = '';
    const sel = new Set(selected);
    const m = modal({
      title: 'Entités Home Assistant', wide: true,
      body: `<div class="hap"><input class="input" type="search" placeholder="Rechercher (nom ou identifiant : salon, prise, température…)" data-hapq>
        <div class="hap-dom" data-hapd></div><div class="hap-list" data-hapl><div class="muted small" style="padding:12px">Chargement des entités…</div></div></div>`,
      footer: '<span class="muted small" data-hapn style="margin-right:auto"></span><button class="btn" data-hapx>Annuler</button><button class="btn primary" data-hapok>Valider</button>'
    });
    const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
    const list = $('[data-hapl]', m.el), q = $('[data-hapq]', m.el);
    const count = () => { $('[data-hapn]', m.el).textContent = `${sel.size} entité(s) sélectionnée(s)`; };
    const draw = () => {
      const t = q.value.trim().toLowerCase();
      const rows = all.filter(x => (!dom || x.domain === dom || (dom === '_sel' && sel.has(x.id))) && (!t || `${x.name} ${x.id}`.toLowerCase().includes(t)));
      list.innerHTML = rows.slice(0, 400).map(x => `
        <label class="hap-row ${sel.has(x.id) ? 'on' : ''}"><input type="checkbox" data-hapi="${esc(x.id)}" ${sel.has(x.id) ? 'checked' : ''}>
          ${symHtml(haIcon(x))}<span class="hap-n"><b>${esc(x.name)}</b><small class="mono">${esc(x.id)}</small></span>
          <span class="hap-s muted small">${esc(haState(x))}</span></label>`).join('')
        + (rows.length > 400 ? `<div class="muted small" style="padding:8px">${rows.length - 400} autres : affine la recherche.</div>` : '')
        || '<div class="muted small" style="padding:12px">Aucune entité trouvée.</div>';
      count();
    };
    api(`/integrations/${intId}/list`).then(r => {
      all = r;
      const counts = {};
      all.forEach(x => { counts[x.domain] = (counts[x.domain] || 0) + 1; });
      const doms = Object.keys(counts).sort((a, b) => (HA_DOM[a] ? 0 : 1) - (HA_DOM[b] ? 0 : 1) || counts[b] - counts[a]);
      $('[data-hapd]', m.el).innerHTML = `<button type="button" class="btn sm on" data-hapdom="">Tout (${all.length})</button><button type="button" class="btn sm" data-hapdom="_sel">Sélection</button>`
        + doms.map(d => `<button type="button" class="btn sm" data-hapdom="${esc(d)}">${esc(HA_DOM[d] || d)} (${counts[d]})</button>`).join('');
      draw();
    }).catch(err => { list.innerHTML = `<div class="w-err" style="padding:12px">${esc(err.message)}</div>`; });
    q.addEventListener('input', draw);
    m.el.addEventListener('change', e => {
      const c = e.target.closest('[data-hapi]'); if (!c) return;
      c.checked ? sel.add(c.dataset.hapi) : sel.delete(c.dataset.hapi);
      c.closest('.hap-row').classList.toggle('on', c.checked); count();
    });
    m.el.addEventListener('click', e => {
      const d = e.target.closest('[data-hapdom]');
      if (d) { dom = d.dataset.hapdom; $$('[data-hapdom]', m.el).forEach(b => b.classList.toggle('on', b === d)); return draw(); }
      if (e.target.closest('[data-hapx]')) return finish(null);
      if (e.target.closest('[data-hapok]')) {
        // garde l'ordre existant, puis ajoute les nouvelles dans l'ordre de la liste
        const order = [...selected.filter(id => sel.has(id)), ...all.filter(x => sel.has(x.id) && !selected.includes(x.id)).map(x => x.id)];
        return finish(order.map(id => { const x = all.find(y => y.id === id) || {}; return { id, name: x.name || id, dc: x.deviceClass || '' }; }));
      }
    });
    const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); finish(null); } });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => q.focus(), 50);
  });
}

// ---------- cours : échelle du graphique et format des montants ----------
function stkScale(pts, base) {
  const vals = pts.map(p => p[1]);
  if (base != null) vals.push(base);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (!isFinite(lo)) { lo = 0; hi = 1; }
  const pad = (hi - lo) * 0.08 || Math.abs(hi) * 0.01 || 1;
  return { lo: lo - pad, hi: hi + pad };
}
function stkMoney(v, d, noSym = false) {
  const a = Math.abs(d.price);
  const dg = a >= 1 ? 2 : a >= 0.01 ? 4 : 6;
  const num = Number(v).toLocaleString('fr-FR', { minimumFractionDigits: dg, maximumFractionDigits: dg });
  if (noSym || d.type === 'INDEX' || !d.currency) return num;
  if (d.currency === 'GBp') return num + ' p';
  try { return new Intl.NumberFormat('fr-FR', { style: 'currency', currency: d.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: dg, maximumFractionDigits: dg }).format(v); }
  catch { return `${num} ${d.currency}`; }
}

// ================= Widgets =================
const bar = (label, value, text) => `
  <div class="bar-row"><span class="lbl">${esc(label)}</span>
  <div class="bar"><i class="${level(value)}" style="width:${Math.min(100, Math.max(0, value || 0))}%"></i></div>
  <span class="val">${esc(text ?? pct(value))}</span></div>`;

// ---------- calendrier : utilitaires ----------
const calKey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const evDate = (s, allDay) => (allDay && s.length === 10 ? new Date(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) : new Date(s));
function monthRange(month) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const from = new Date(first); from.setDate(1 - ((first.getDay() + 6) % 7)); // lundi de la 1re semaine
  const to = new Date(from); to.setDate(from.getDate() + 42);
  return { from, to };
}
// jours (clés AAAA-MM-JJ) couverts par un événement
function evDays(e) {
  const s = evDate(e.start, e.allDay);
  let end = evDate(e.end || e.start, e.allDay);
  if (e.allDay) end = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1); // fin exclusive
  else if (+end > +s) end = new Date(+end - 1);
  const out = [];
  const d = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  for (let i = 0; i < 62 && d <= end; i++) { out.push(calKey(d)); d.setDate(d.getDate() + 1); }
  return out.length ? out : [calKey(s)];
}
const evLine = e => {
  const s = evDate(e.start, e.allDay);
  return `<div class="ev" style="border-color:${esc(e.color || 'var(--accent)')}">
    <span class="h">${e.allDay ? 'Journée' : s.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</span>
    <span><b style="font-weight:500">${esc(e.title)}</b>${e.location ? `<span class="muted small"> · ${esc(e.location)}</span>` : ''}
    <div class="muted small">${esc(e.calendar || '')}</div></span>
  </div>`;
};
function calList(evs) {
  if (!evs.length) return '<div class="empty">Rien de prévu 🎉</div>';
  const today = new Date(), todayKey = calKey(today), tomorrowKey = calKey(new Date(Date.now() + 864e5));
  const groups = new Map();
  for (const e of evs) {
    const s = evDate(e.start, e.allDay);
    if (!e.allDay && new Date(e.end) < today) continue;
    const k = e.allDay && s < today ? todayKey : calKey(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  return [...groups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, items]) => {
    const d = evDate(k, true);
    const lbl = k === todayKey ? 'Aujourd\'hui' : k === tomorrowKey ? 'Demain'
      : d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'short' });
    return `<div class="day"><div class="day-lbl">${esc(lbl)}</div>${items.map(evLine).join('')}</div>`;
  }).join('') || '<div class="empty">Rien de prévu 🎉</div>';
}
function calMonth(evs, st) {
  const byDay = new Map();
  for (const e of evs) for (const k of evDays(e)) {
    if (!byDay.has(k)) byDay.set(k, []);
    byDay.get(k).push(e);
  }
  const { from } = monthRange(st.month);
  const todayKey = calKey(new Date());
  const title = st.month.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const cells = [];
  for (let i = 0; i < 42; i++) {
    const d = new Date(from); d.setDate(from.getDate() + i);
    const k = calKey(d), list = byDay.get(k) || [];
    const colors = [...new Set(list.map(e => e.color || 'var(--accent)'))].slice(0, 3);
    cells.push(`<button type="button" class="cal-day${d.getMonth() !== st.month.getMonth() ? ' out' : ''}${k === todayKey ? ' today' : ''}${k === st.sel ? ' sel' : ''}" data-day="${k}" title="${list.length ? esc(list.map(e => e.title).join(' · ')) : ''}">
      <span class="n">${d.getDate()}</span>
      <span class="dots">${colors.map(c => `<i style="background:${esc(c)}"></i>`).join('')}</span>
    </button>`);
  }
  const selDate = evDate(st.sel, true);
  const selList = (byDay.get(st.sel) || []).slice().sort((a, b) => (b.allDay - a.allDay) || a.start.localeCompare(b.start));
  return `
    <div class="cal-head">
      <span class="cal-title">${esc(title)}</span>
      <span>
        <button type="button" class="iconbtn" data-cnav="today" title="Aujourd'hui">●</button>
        <button type="button" class="iconbtn" data-cnav="prev" title="Mois précédent">▲</button>
        <button type="button" class="iconbtn" data-cnav="next" title="Mois suivant">▼</button>
      </span>
    </div>
    <div class="cal-grid">
      ${['lu', 'ma', 'me', 'je', 've', 'sa', 'di'].map(j => `<span class="cal-wd">${j}</span>`).join('')}
      ${cells.join('')}
    </div>
    <div class="cal-sel">
      <div class="day-lbl">${esc(selDate.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
      ${selList.length ? selList.map(evLine).join('') : '<div class="muted small">Aucun événement</div>'}
    </div>`;
}

// ---------- conteneurs Docker : tri et suivi des mises à jour ----------
const jobActive = c => ['queued', 'pulling', 'recreating'].includes(c.job?.state);
function dockSort(w) {
  try { const v = JSON.parse(localStorageGet('hd_dsort_' + w.id) || 'null'); if (v?.sort) return { sort: v.sort, dir: v.dir === -1 ? -1 : 1 }; } catch { /* rien */ }
  return { sort: 'host', dir: 1 };
}

// ---------- mises à jour apt (agent Mon dashboard) ----------
function aptBar(d, w) {
  const a = d.apt;
  if (!canEdit() || !a.total) return '';
  if (a.old) return '<div class="muted small upd-all-bar">Mets à jour le conteneur de l\'agent pour lancer apt depuis ici.</div>';
  if (!a.can) return '<div class="muted small upd-all-bar">Pour installer depuis ici : Paramètres → Intégrations → cet agent → cocher « Autoriser les mises à jour du système (apt) ».</div>';
  if (a.job && !a.job.finishedAt) return '';
  if (S.aptAsk?.[w.id]) {
    const sec = S.aptAsk[w.id] === 'security';
    return `<div class="upd-ask upd-all">
      <span>${sec ? `Installer les ${a.security} mise(s) à jour de sécurité` : `Installer les ${a.total} mise(s) à jour (apt upgrade)`} sur ${esc(d.name || 'cette machine')} ?</span>
      <div class="help" style="flex:1 1 100%">apt s'exécute sur la machine ; les paquets bloqués (hold) ne bougent pas. Les fichiers de configuration modifiés sont conservés. Un redémarrage peut être demandé ensuite (noyau…).</div>
      <button type="button" class="btn sm primary" data-upd="apt-go" data-apt="${sec ? 'security' : 'upgrade'}" data-int="${esc(d.integrationId || '')}">Lancer</button>
      <button type="button" class="btn sm" data-upd="apt-cancel">Annuler</button>
    </div>`;
  }
  return `<div class="upd-all-bar">
    ${a.security ? `<button type="button" class="btn sm" data-upd="apt-ask" data-apt="security">🔒 Sécurité (${a.security})</button>` : ''}
    <button type="button" class="btn sm" data-upd="apt-ask" data-apt="upgrade">⬆ Tout mettre à jour (${a.total})</button></div>`;
}
function aptJobBox(d) {
  const j = d.apt?.job;
  let out = '';
  if (j) {
    const running = !j.finishedAt;
    const recent = running || Date.now() - Date.parse(j.finishedAt) < 30 * 60e3;
    if (recent) {
      const ok = j.code === 0;
      const what = j.op === 'upgrade' ? 'toutes les mises à jour' : j.op === 'security' ? 'mises à jour de sécurité' : `${j.packages.length} paquet(s)`;
      const last = (j.log || []).slice(-1)[0] || '';
      out += `<details data-k="apt-job" class="upd apt-job ${running ? 'run' : ok ? 'ok' : 'ko'}">
        <summary>${running ? `⏳ apt en cours (${esc(what)})…` : ok ? `✓ apt terminé (${esc(what)})` : `✗ apt a échoué (code ${esc(String(j.code))})`}
          ${running && last ? `<span class="muted small apt-last">${esc(last)}</span>` : ''}</summary>
        <pre class="apt-log">${esc((j.log || []).join('\n'))}</pre></details>`;
    }
  }
  if (d.apt?.reboot) out += '<div class="w-warn">⟳ Redémarrage de la machine nécessaire pour finir les mises à jour</div>';
  return out;
}

// ---------- mises à jour (widget Machine) ----------
// HA Core / OS / Supervisor redémarrent Home Assistant : on les installe en dernier
const isHaSelf = u => /^update\.home_assistant_/.test(u.entity || '');
// les systèmes d'exploitation (Unraid OS, HA OS…) redémarrent la machine : décochés par défaut
const isOsUpdate = u => /(^|\s)OS(\s|$)|operating system/i.test(u.name || '');
function updAll(d, w) {
  const list = (d.updates || []).filter(u => u.entity && u.canInstall && !u.inProgress && !(S.updBusy?.[u.entity] && Date.now() - S.updBusy[u.entity] < 20000));
  if (!canEdit() || list.length < 2) return '';
  if (S.updAllAsk?.[w.id]) {
    return `<div class="upd-ask upd-all">
      <span>Mettre à jour :</span>
      ${list.map(u => `<label class="chk"><input type="checkbox" data-upd-pick="${esc(u.entity)}" ${isOsUpdate(u) ? '' : 'checked'}> ${esc(u.name)} <span class="muted">${esc(u.to || '')}</span>${isOsUpdate(u) ? ' <span class="chip warn">redémarrage</span>' : ''}</label>`).join('')}
      ${list.some(u => isHaSelf(u) && u.canBackup) ? '<label class="chk"><input type="checkbox" data-upd-backup checked> Sauvegarde avant la mise à jour de Home Assistant</label>' : ''}
      <div class="help" style="flex:1 1 100%">Les mises à jour partent une par une ; celles de Home Assistant lui-même en dernier, car il redémarre.</div>
      <button type="button" class="btn sm primary" data-upd="all-go" data-int="${esc(d.integrationId || '')}">Lancer</button>
      <button type="button" class="btn sm" data-upd="all-cancel">Annuler</button>
    </div>`;
  }
  return `<div class="upd-all-bar"><button type="button" class="btn sm" data-upd="all-ask">⬆ Tout mettre à jour (${list.length})</button></div>`;
}
function updItem(u, w, d) {
  const ver = `<span class="muted">${esc(u.from || '')} → ${esc(u.to || '')}</span>`;
  const name = u.url && /^https?:\/\//.test(u.url) ? `<a href="${esc(u.url)}" target="_blank" rel="noopener" title="Notes de version">${esc(u.name)}</a>` : esc(u.name);
  // installation en cours (signalée par HA, ou lancée il y a moins de 20 s)
  const job = d.apt?.job && !d.apt.job.finishedAt ? d.apt.job : null;
  const inJob = job && u.entity?.startsWith('apt:') && (job.op === 'upgrade' || job.packages.includes(u.entity.slice(4)));
  const busy = inJob || u.inProgress || (S.updBusy?.[u.entity] && Date.now() - S.updBusy[u.entity] < 20000);
  let act = '';
  if (busy) act = `<span class="upd-busy">⏳ installation${u.percent != null ? ` ${Math.round(u.percent)} %` : '…'}</span>`;
  else if (u.entity && u.canInstall && canEdit()) act = `<button type="button" class="btn sm upd-btn" data-upd="ask" data-entity="${esc(u.entity)}">Installer</button>`;
  const ask = !busy && u.entity && u.canInstall && S.updAsk?.[w.id] === u.entity ? `<div class="upd-ask">
      <span>Installer ${esc(u.name)} ${esc(u.to || '')} ?</span>
      ${u.canBackup ? `<button type="button" class="btn sm primary" data-upd="backup" data-entity="${esc(u.entity)}" data-int="${esc(d.integrationId || '')}">Avec sauvegarde</button>` : ''}
      <button type="button" class="btn sm ${u.canBackup ? '' : 'primary'}" data-upd="install" data-entity="${esc(u.entity)}" data-int="${esc(d.integrationId || '')}">${u.canBackup ? 'Sans sauvegarde' : 'Installer'}</button>
      ${u.canSkip === false ? '' : `<button type="button" class="btn sm" data-upd="skip" data-entity="${esc(u.entity)}" data-int="${esc(d.integrationId || '')}" title="Ne plus proposer cette version">Ignorer cette version</button>`}
      <button type="button" class="btn sm" data-upd="cancel">Annuler</button>
    </div>` : '';
  return `<li class="${act ? 'upd-li' : ''}"><span class="upd-txt">${u.security ? '🔒 ' : ''}${name} ${ver}</span>${act}${ask}</li>`;
}

// ---------- torrents : utilitaires ----------
const isPaused = st => /^(paused|stopped)/.test(st || '');
const TOR_STATE = {
  downloading: ['⬇', 'Téléchargement', 'run'], forcedDL: ['⬇', 'Téléchargement forcé', 'run'], metaDL: ['🔍', 'Métadonnées', 'run'],
  stalledDL: ['⏳', 'En attente de pairs', 'wait'], queuedDL: ['…', 'En file', 'wait'], checkingDL: ['🔍', 'Vérification', 'wait'],
  uploading: ['⬆', 'En partage', 'seed'], forcedUP: ['⬆', 'Partage forcé', 'seed'], stalledUP: ['⬆', 'En partage', 'seed'],
  queuedUP: ['…', 'En file', 'wait'], checkingUP: ['🔍', 'Vérification', 'wait'],
  pausedDL: ['⏸', 'En pause', 'pause'], stoppedDL: ['⏸', 'En pause', 'pause'], pausedUP: ['✓', 'Terminé', 'done'], stoppedUP: ['✓', 'Terminé', 'done'],
  error: ['⚠', 'Erreur', 'err'], missingFiles: ['⚠', 'Fichiers manquants', 'err'], moving: ['⇄', 'Déplacement', 'wait']
};
const fmtDate = ts => (ts > 0 ? new Date(ts * 1000).toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
const ring = (pctv, cls) => {
  const r = 26, c = 2 * Math.PI * r;
  return `<svg class="ring ${cls}" viewBox="0 0 64 64"><circle cx="32" cy="32" r="${r}" class="bg"/><circle cx="32" cy="32" r="${r}" class="fg" stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.min(100, pctv) / 100)}"/><text x="32" y="37">${Math.floor(pctv)}%</text></svg>`;
};
// sélection du widget torrents : hashes cochés, « tous » (y compris non affichés), confirmation de suppression
const torSel = w => ((S.torSel ||= {})[w.id] ||= { set: new Set(), all: false, ask: false });
function torRow(t, open, intId, askDel, sel) {
  const [ico, label, cls] = TOR_STATE[t.state] || ['•', t.state, 'wait'];
  const paused = isPaused(t.state);
  const icoPlay = '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M7 4.5v15l13-7.5z" fill="currentColor"/></svg>';
  const icoPause = '<svg viewBox="0 0 24 24" width="15" height="15"><rect x="5.5" y="4.5" width="4.5" height="15" rx="1" fill="currentColor"/><rect x="14" y="4.5" width="4.5" height="15" rx="1" fill="currentColor"/></svg>';
  const btn = canEdit() ? `<button type="button" class="iconbtn tor-btn" data-tor-op="${paused ? 'resume' : 'pause'}" data-hash="${esc(t.hash)}" data-int="${esc(intId || '')}" title="${paused ? 'Reprendre' : 'Mettre en pause'}">${paused ? icoPlay : icoPause}</button>` : '';
  const right = t.progress < 100 && !paused ? `${fmtSpeed(t.dlspeed)} · ${fmtEta(t.eta)}` : fmtBytes(t.size);
  return `
    <div class="tor ${open ? 'open' : ''} ${sel ? 'sel' : ''} st-${cls}" data-hash="${esc(t.hash)}">
      <div class="tor-row ${canEdit() ? 'sel-on' : ''}" data-tor-toggle="${esc(t.hash)}">
        ${canEdit() ? `<input type="checkbox" class="tor-chk" data-tor-sel="${esc(t.hash)}" data-int="${esc(intId || '')}" ${sel ? 'checked' : ''} aria-label="Sélectionner ${esc(t.name)}">` : ''}
        <span class="tor-ico" title="${esc(label)}">${ico}</span>
        <span class="tor-name" title="${esc(t.name)}">${esc(t.name)}</span>
        <span class="tor-pct">${t.progress.toFixed(t.progress < 100 ? 1 : 0).replace('.', ',')} %</span>
        <span class="tor-bar"><span class="bar"><i class="${cls === 'err' ? 'bad' : cls === 'pause' ? 'warn' : ''}" style="width:${t.progress}%"></i></span></span>
        <span class="tor-right small">${right}</span>
        ${btn}
      </div>
      ${open ? `<div class="tor-det">
        ${ring(t.progress, cls)}
        <div class="tor-grid">
          <div><span>État</span><b>${esc(label)}</b></div>
          <div><span>Taille</span><b>${fmtBytes(t.downloaded)} / ${fmtBytes(t.totalSize || t.size)}</b></div>
          <div><span>Ratio</span><b>${t.ratio != null ? Number(t.ratio).toFixed(2).replace('.', ',') : '—'}</b></div>
          <div><span>Total envoyé</span><b>${fmtBytes(t.uploaded)}</b></div>
          <div><span>Vitesses</span><b>↓ ${fmtSpeed(t.dlspeed)} · ↑ ${fmtSpeed(t.upspeed)}</b></div>
          <div><span>Seeds / pairs</span><b>${t.seeds ?? '—'} (${t.seedsTotal ?? '?'}) / ${t.peers ?? '—'} (${t.peersTotal ?? '?'})</b></div>
          <div><span>Ajouté</span><b>${fmtDate(t.addedOn)}</b></div>
          <div><span>${t.completionOn > 0 ? 'Terminé' : 'Fin estimée'}</span><b>${t.completionOn > 0 ? relTime(new Date(t.completionOn * 1000).toISOString()) : (paused ? '—' : fmtEta(t.eta))}</b></div>
          <div><span>Catégorie</span><b>${esc(t.category || '—')}</b></div>
          <div class="wide"><span>Dossier</span><b class="mono">${esc(t.savePath || '—')}</b></div>
          <div class="wide"><span>Hash</span><b class="mono">${esc(t.hash)}</b></div>
        </div>
      </div>
      ${canEdit() ? (askDel ? `<div class="tor-del">
        <span>Supprimer ce torrent ?</span>
        <button type="button" class="btn sm" data-tor-del="keep" data-hash="${esc(t.hash)}" data-int="${esc(intId || '')}">Garder les fichiers</button>
        <button type="button" class="btn sm danger" data-tor-del="files" data-hash="${esc(t.hash)}" data-int="${esc(intId || '')}">Supprimer aussi les fichiers</button>
        <button type="button" class="btn sm" data-tor-del="cancel">Annuler</button>
      </div>` : `<div class="tor-actions"><button type="button" class="btn sm danger" data-tor-ask="${esc(t.hash)}">🗑 Supprimer</button></div>`) : ''}` : ''}
    </div>`;
}

// ---------- lecteur d'articles : nettoyage du HTML des flux ----------
const SAFE_TAGS = new Set(['P', 'BR', 'A', 'IMG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'UL', 'OL', 'LI', 'BLOCKQUOTE', 'PRE', 'CODE', 'EM', 'STRONG', 'B', 'I', 'U', 'S', 'DEL', 'SUP', 'SUB', 'SMALL', 'MARK', 'HR', 'FIGURE', 'FIGCAPTION', 'TABLE', 'THEAD', 'TBODY', 'TR', 'TH', 'TD', 'DIV', 'SPAN', 'PICTURE', 'SOURCE', 'DL', 'DT', 'DD', 'ABBR', 'CITE', 'Q', 'TIME']);
function sanitizeHtml(html, base) {
  const doc = new DOMParser().parseFromString(`<div>${html || ''}</div>`, 'text/html');
  const abs = v => { try { return new URL(v, base || undefined).href; } catch { return ''; } };
  const walk = node => {
    for (const el of [...node.children]) {
      if (!SAFE_TAGS.has(el.tagName)) {
        if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'FORM', 'INPUT', 'BUTTON', 'TEXTAREA', 'SELECT', 'NOSCRIPT', 'SVG', 'MATH', 'LINK', 'META', 'BASE'].includes(el.tagName)) { el.remove(); continue; }
        el.replaceWith(...el.childNodes); // garde le texte, retire la balise
        continue;
      }
      for (const a of [...el.attributes]) {
        const n = a.name.toLowerCase();
        const keep = (n === 'href' && el.tagName === 'A') || (['src', 'srcset', 'alt', 'width', 'height'].includes(n) && ['IMG', 'SOURCE'].includes(el.tagName)) || (n === 'title') || (['colspan', 'rowspan'].includes(n));
        if (!keep) { el.removeAttribute(a.name); continue; }
        if (n === 'href' || n === 'src') {
          const u = abs(a.value);
          if (!/^(https?:|mailto:)/i.test(u) || (n === 'src' && !/^https?:/i.test(u))) el.removeAttribute(a.name);
          else el.setAttribute(a.name, u);
        }
        if (n === 'srcset') el.removeAttribute(a.name);
      }
      if (el.tagName === 'A') { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener noreferrer'); }
      if (el.tagName === 'IMG') { el.setAttribute('loading', 'lazy'); el.setAttribute('referrerpolicy', 'no-referrer'); }
      walk(el);
    }
  };
  walk(doc.body.firstChild);
  return doc.body.firstChild.innerHTML;
}

// ---------- flux RSS : liste défilante, chargement continu, lu au défilement ----------
function rssPaint(w, el, errors) {
  const st = RENDER.rss.st(w);
  const dyn = $('.w-dyn', el);
  let list = $('.rss-list', dyn);
  const prevScroll = list ? list.scrollTop : 0;
  if (!st.items.length) { dyn.innerHTML = '<div class="empty">Aucun article</div>' + errorsHtml(errors); fitWidget(w.id); return; }
  const unread = st.items.filter(i => i.integrationId && !i.read).length;
  dyn.innerHTML = `
    <div class="rss-meta muted small">${st.items.length} article(s)${unread ? ` · <b style="color:var(--accent)">${unread} non lu(s)</b>` : ''}</div>
    <div class="rss-list">${st.items.map((i, k) => `
      <a class="rss-item ${i.read ? 'read' : ''}" href="${esc(safeUrl(i.link))}" data-k="${k}" target="_blank" rel="noopener">
        <div class="t">${i.integrationId && !i.read ? '<i class="unread-dot"></i>' : ''}${esc(i.title)}</div>
        <div class="s">${esc(i.source)}${i.date ? ` · ${relTime(i.date)}` : ''}</div>
      </a>`).join('')}
      ${st.cont ? '<div class="rss-more muted small">Chargement des articles suivants…</div>' : '<div class="rss-end muted small">— Fin des articles —</div>'}
    </div>${errorsHtml(errors)}`;
  list = $('.rss-list', dyn);
  list.scrollTop = prevScroll;
  rssObserve(w, el, list);
  fitWidget(w.id);
}
function rssObserve(w, el, list) {
  const st = RENDER.rss.st(w);
  st.obs?.disconnect();
  const markOnScroll = w.config?.markOnScroll !== false && canEdit();
  // un article qui sort par le haut de la liste a été « vu » : on le marque lu
  st.obs = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (en.isIntersecting || !en.rootBounds || en.boundingClientRect.bottom > en.rootBounds.top + 4) continue;
      const it = st.items[Number(en.target.dataset.k)];
      if (it && it.integrationId && !it.read && markOnScroll) rssMarkRead(w, el, [it]);
    }
  }, { root: list, threshold: 0 });
  $$('.rss-item:not(.read)', list).forEach(a => st.obs.observe(a));
  list.onscroll = () => {
    if (st.cont && !st.loading && list.scrollTop + list.clientHeight > list.scrollHeight - 200) rssMore(w, el);
  };
  list.onclick = e => {
    const a = e.target.closest('.rss-item');
    if (!a || e.ctrlKey || e.metaKey || e.button === 1) return; // Ctrl+clic : nouvel onglet
    if (w.config?.openInPage === false) {
      // ouverture dans un nouvel onglet : l'article est quand même marqué lu
      const it = st.items[Number(a.dataset.k)];
      if (it && canEdit()) rssMarkRead(w, el, [it]);
      return;
    }
    e.preventDefault();
    const it = st.items[Number(a.dataset.k)];
    rssReader(w, el, it);
  };
}
async function rssMore(w, el) {
  const st = RENDER.rss.st(w);
  st.loading = true;
  try {
    const d = await api(`/widgets/${pageOf(w)}/${w.id}?c=${encodeURIComponent(st.cont)}`);
    const add = (d.items || []).filter(i => !st.ids.has(i.id || i.link));
    add.forEach(i => st.ids.add(i.id || i.link));
    st.items.push(...add);
    st.cont = d.continuation || null;
    rssPaint(w, el);
  } catch (e) { toast(e.message, true); }
  st.loading = false;
}
function rssMarkRead(w, el, items) {
  const st = RENDER.rss.st(w);
  for (const it of items) {
    if (!it.integrationId || it.read) continue;
    it.read = true;
    if (!st.queue.has(it.integrationId)) st.queue.set(it.integrationId, new Set());
    st.queue.get(it.integrationId).add(it.id);
    const a = $(`.rss-item[data-k="${st.items.indexOf(it)}"]`, el);
    if (a) { a.classList.add('read'); a.querySelector('.unread-dot')?.remove(); }
  }
  const meta = $('.rss-meta', el);
  if (meta) {
    const unread = st.items.filter(i => i.integrationId && !i.read).length;
    meta.innerHTML = `${st.items.length} article(s)${unread ? ` · <b style="color:var(--accent)">${unread} non lu(s)</b>` : ''}`;
  }
  clearTimeout(st.flushT);
  st.flushT = setTimeout(async () => {
    for (const [integrationId, ids] of st.queue) {
      st.queue.delete(integrationId);
      try { await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'read', integrationId, ids: [...ids] } }); }
      catch (e) { toast(`FreshRSS : ${e.message}`, true); }
    }
  }, 1200);
}
function rssReader(w, el, it) {
  if (!it) return;
  if (canEdit()) rssMarkRead(w, el, [it]);
  const body = it.content ? sanitizeHtml(it.content, it.link) : '<p class="muted">Pas de contenu dans le flux pour cet article.</p>';
  const m = modal({
    title: it.source || 'Article', wide: true,
    body: `<article class="reader">
      <h1>${esc(it.title)}</h1>
      <div class="muted small">${esc([it.author, it.date ? new Date(it.date).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }) : ''].filter(Boolean).join(' · '))}</div>
      <div class="reader-body md">${body}</div>
    </article>`,
    footer: `<a class="btn" href="${esc(safeUrl(it.link))}" target="_blank" rel="noopener">Ouvrir l'article original ↗</a><button class="btn primary" data-close2>Fermer</button>`
  });
  $('[data-close2]', m.el).onclick = m.close;
}

// ---------- widget Karakeep : articles enregistrés, à lire dans la page ----------
const KK_VIEWS = [['unread', 'À lire'], ['fav', 'Favoris'], ['archived', 'Archivés'], ['all', 'Tous'], ['list', 'Liste']];
const KK_OPT = { 'À lire': 'unread', 'Favoris': 'fav', 'Archivés': 'archived', 'Tous': 'all', 'Liste de l\'intégration': 'list' };
function kkState(w) {
  S.kk ||= {};
  if (!S.kk[w.id]) {
    const saved = localStorageGet(`kk_${w.id}`);
    const dens = localStorageGet(`kk_c_${w.id}`);
    S.kk[w.id] = { view: KK_VIEWS.some(v => v[0] === saved) ? saved : (KK_OPT[w.config?.view] || 'unread'),
      compact: dens ? dens === '1' : w.config?.listMode === 'Compacte', items: [], ids: new Set(), cont: null, loading: false, ready: false, list: null, web: '' };
  }
  return S.kk[w.id];
}
const kkInt = w => w.integrations?.[0];
function kkFav(it) {
  const letter = esc((it.source || '?').charAt(0).toUpperCase());
  const hue = [...String(it.source || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
  const fb = `<span class="rd-fav l" style="--h:${hue}">${letter}</span>`;
  return it.favicon ? `<img class="rd-fav" src="${esc(it.favicon)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='${fb.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}'">` : fb;
}
function kkPaint(w, el, errors) {
  const st = kkState(w);
  const dyn = $('.w-dyn', el);
  const prev = $('.kk-list', dyn)?.scrollTop || 0;
  const views = KK_VIEWS.filter(([k]) => k !== 'list' || st.list);
  const edit = canEdit();
  const showImg = w.config?.showImages !== false, showTags = w.config?.showTags !== false;
  const empty = { unread: 'Rien à lire : tout est archivé 🎉', fav: 'Aucun favori', archived: 'Aucun article archivé', all: 'Aucun article enregistré', list: 'Cette liste est vide' }[st.view];
  dyn.innerHTML = `
    <div class="kk-bar">
      <div class="seg">${views.map(([k, l]) => `<button type="button" class="btn sm ${st.view === k ? 'on' : ''}" data-kv="${k}">${k === 'list' ? esc(st.list) : l}</button>`).join('')}</div>
      <span class="muted small kk-n">${st.ready ? `${st.items.length}${st.cont ? '+' : ''} article${st.items.length > 1 ? 's' : ''}` : ''}</span>
      <button type="button" class="btn sm rd-dens" data-kdens="${st.compact ? '0' : '1'}" title="${st.compact ? 'Affichage détaillé (résumé, vignette, tags)' : 'Affichage compact (une ligne par article)'}"><span class="lic" style="--i:url('/icons/lucide/${st.compact ? 'rows-3' : 'align-justify'}.svg')"></span></button>
      ${st.web ? `<a class="btn sm kk-open" href="${esc(safeUrl(st.web))}" target="_blank" rel="noopener" title="Ouvrir Karakeep"><span class="lic kk-ic" style="--i:url('/icons/brands/karakeep.svg')"></span></a>` : ''}
    </div>
    <div class="rss-list kk-list">${!st.ready ? '<div class="skeleton"></div><div class="skeleton" style="margin-top:10px"></div>'
      : !st.items.length ? `<div class="empty">${empty}</div>`
      : st.items.map((i, k) => st.compact ? `
      <a class="kk-item kk-c ${i.archived && st.view !== 'archived' ? 'done' : ''}" href="${esc(safeUrl(w.config?.openInPage === false ? i.kkUrl : (i.url || i.kkUrl)))}" data-kk="${k}" target="_blank" rel="noopener" title="${esc(i.description ? `${i.title}\n\n${i.description.slice(0, 160)}` : i.title)}">
        ${edit ? `<button type="button" class="rd-c-star ${i.favourited ? 'on' : ''}" data-kact="${i.favourited ? 'unfav' : 'fav'}" data-k="${k}" title="${i.favourited ? 'Retirer des favoris' : 'Favori'}">${i.favourited ? '★' : '☆'}</button>` : ''}
        <span class="rd-c-src">${kkFav(i)}<span>${esc(i.source)}</span></span>
        <span class="rd-c-t">${esc(i.title)}</span>
        <span class="rd-c-dt">${i.saved ? rdShortDate(i.saved) : ''}</span>
        ${edit ? `<span class="rd-c-acts"><button type="button" data-kact="${i.archived ? 'unarchive' : 'archive'}" data-k="${k}" title="${i.archived ? 'Remettre dans « À lire »' : 'Lu : archiver'}">${i.archived ? '↺' : '✓'}</button></span>` : ''}
      </a>` : `
      <a class="kk-item ${i.archived && st.view !== 'archived' ? 'done' : ''}" href="${esc(safeUrl(w.config?.openInPage === false ? i.kkUrl : (i.url || i.kkUrl)))}" data-kk="${k}" target="_blank" rel="noopener">
        <div class="kk-m">
          <div class="rd-src">${kkFav(i)}<span>${esc(i.source)}</span><span class="rd-dt">${i.saved ? relTime(i.saved) : ''}</span></div>
          <div class="kk-t">${i.favourited ? '<span class="kk-star">★</span> ' : ''}${esc(i.title)}</div>
          ${i.description ? `<div class="rd-ex">${esc(i.description)}</div>` : ''}
          ${showTags && i.tags?.length ? `<div class="kk-tags">${i.tags.slice(0, 4).map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
        </div>
        ${showImg && rdImg(i.image) ? `<img class="rd-th" src="${esc(i.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        ${edit ? `<span class="kk-acts">
          <button type="button" class="${i.favourited ? 'on' : ''}" data-kact="${i.favourited ? 'unfav' : 'fav'}" data-k="${k}" title="${i.favourited ? 'Retirer des favoris' : 'Favori'}">★</button>
          <button type="button" data-kact="${i.archived ? 'unarchive' : 'archive'}" data-k="${k}" title="${i.archived ? 'Remettre dans « À lire »' : 'Lu : archiver'}">${i.archived ? '↺' : '✓'}</button>
        </span>` : ''}
      </a>`).join('') + (st.cont ? '<div class="rss-more muted small">Chargement des articles suivants…</div>' : '<div class="rss-end muted small">— Fin des articles —</div>')}
    </div>${errorsHtml(errors)}`;
  const list = $('.kk-list', dyn);
  list.scrollTop = prev;
  list.onscroll = () => { if (st.cont && !st.loading && list.scrollTop + list.clientHeight > list.scrollHeight - 200) kkMore(w, el); };
  fitWidget(w.id);
}
async function kkMore(w, el) {
  const st = kkState(w);
  st.loading = true;
  try {
    const d = await api(`/widgets/${pageOf(w)}/${w.id}?v=${st.view}&c=${encodeURIComponent(st.cont)}`);
    const add = (d.items || []).filter(i => !st.ids.has(i.id));
    add.forEach(i => st.ids.add(i.id));
    st.items.push(...add);
    st.cont = d.continuation || null;
    kkPaint(w, el);
  } catch (e) { toast(e.message, true); }
  st.loading = false;
}
// archiver, désarchiver, favori : mis à jour tout de suite à l'écran, puis envoyé à Karakeep
async function kkAct(w, el, it, op) {
  if (!it || !canEdit()) return;
  const st = kkState(w);
  const before = { archived: it.archived, favourited: it.favourited };
  if (op === 'archive' || op === 'unarchive') it.archived = op === 'archive';
  else it.favourited = op === 'fav';
  // l'article sort de la vue « À lire » quand il est archivé (et inversement pour « Archivés »)
  const leaves = (st.view === 'unread' && it.archived) || (st.view === 'archived' && !it.archived) || (st.view === 'fav' && !it.favourited);
  if (leaves) { st.items = st.items.filter(x => x !== it); st.ids.delete(it.id); }
  kkPaint(w, el);
  try {
    await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op, id: it.id, integrationId: kkInt(w) } });
    toast({ archive: 'Archivé ✓', unarchive: 'Remis dans « À lire »', fav: 'Ajouté aux favoris ★', unfav: 'Retiré des favoris' }[op]);
  } catch (e) {
    Object.assign(it, before);
    if (leaves) { st.items.unshift(it); st.ids.add(it.id); }
    kkPaint(w, el);
    toast(`Karakeep : ${e.message}`, true);
  }
}
async function kkReader(w, el, it) {
  const st = kkState(w);
  const edit = canEdit();
  const foot = () => `${edit ? `<button class="btn ${it.favourited ? 'on' : ''}" data-ka="${it.favourited ? 'unfav' : 'fav'}">${it.favourited ? '★ En favori' : '☆ Favori'}</button>
      <button class="btn" data-ka="${it.archived ? 'unarchive' : 'archive'}">${it.archived ? '↺ Remettre à lire' : '✓ Lu, archiver'}</button>` : ''}
    <span style="flex:1"></span>
    <a class="btn" href="${esc(safeUrl(it.kkUrl))}" target="_blank" rel="noopener"><span class="lic kk-ic" style="--i:url('/icons/brands/karakeep.svg')"></span> Karakeep</a>
    ${it.url ? `<a class="btn" href="${esc(safeUrl(it.url))}" target="_blank" rel="noopener">Original ↗</a>` : ''}
    <button class="btn primary" data-close2>Fermer</button>`;
  const m = modal({
    title: it.source || 'Karakeep', wide: true,
    body: `<article class="reader"><h1>${esc(it.title)}</h1>
      <div class="muted small">${esc([it.author, it.saved ? `enregistré ${relTime(it.saved)}` : ''].filter(Boolean).join(' · '))}</div>
      <div class="kk-body"><div class="skeleton" style="margin-top:18px"></div><div class="skeleton" style="margin-top:10px"></div></div></article>`,
    footer: foot(),
    onClose: () => { if (edit && w.config?.archiveOnRead && !it.archived) kkAct(w, el, it, 'archive'); }
  });
  const bindFoot = () => {
    $('[data-close2]', m.el).onclick = m.close;
    $$('[data-ka]', m.el).forEach(b => { b.onclick = async () => { await kkAct(w, el, it, b.dataset.ka); $('.modal-f', m.el).innerHTML = foot(); bindFoot(); }; });
  };
  bindFoot();
  try {
    const { item } = await api(`/widgets/${pageOf(w)}/${w.id}?v=${st.view}&item=${encodeURIComponent(it.id)}`);
    const body = item.html ? sanitizeHtml(item.html, item.url)
      : item.text ? `<p>${esc(item.text).replace(/\n/g, '<br>')}</p>`
      : `<p class="muted">Karakeep n'a pas (encore) extrait le texte de cette page.${item.description ? '' : ' Ouvre l\'original pour la lire.'}</p>${item.description ? `<p>${esc(item.description)}</p>` : ''}`;
    const hero = rdImg(item.image) && !/<img\s/i.test(item.html || '') ? `<img class="rd-hero" src="${esc(item.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
    $('.kk-body', m.el).innerHTML = `${item.tags?.length ? `<div class="kk-tags big">${item.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}
      ${item.summary ? `<div class="kk-sum"><b>Résumé</b><p>${esc(item.summary)}</p></div>` : ''}
      ${item.note ? `<div class="kk-sum"><b>Ma note</b><p>${esc(item.note)}</p></div>` : ''}
      ${hero}<div class="reader-body md">${body}</div>`;
  } catch (e) {
    $('.kk-body', m.el).innerHTML = `<div class="w-err">${esc(e.message)}</div>`;
  }
}

// ---------- lecteur RSS complet (FreshRSS) : catégories, liste, lecture ----------
const RD_KEY = id => `rd_${id}`;
function rdState(w) {
  S.rd ||= {};
  if (!S.rd[w.id]) {
    let saved = {};
    try { saved = JSON.parse(localStorageGet(RD_KEY(w.id)) || '{}'); } catch { /* ignoré */ }
    S.rd[w.id] = {
      stream: saved.stream || 'all', filter: saved.filter || (w.config?.unreadOnly === false ? 'all' : 'unread'),
      collapsed: new Set(saved.collapsed || []), sideUnread: !!saved.sideUnread,
      compact: saved.compact ?? w.config?.listMode === 'Compacte', items: [], ids: new Set(), cont: null, loading: false,
      sel: null, tree: null, q: '', side: false, intId: null, loadedAt: null, queue: new Map(), ready: false
    };
  }
  return S.rd[w.id];
}
function rdSave(w) {
  const st = rdState(w);
  localStorageSet(RD_KEY(w.id), JSON.stringify({ stream: st.stream, filter: st.filter, collapsed: [...st.collapsed], sideUnread: st.sideUnread, compact: st.compact }));
}
const rdText = html => { const d = document.createElement('div'); d.innerHTML = String(html || '').replace(/<(script|style)[\s\S]*?<\/\1>/gi, ''); return (d.textContent || '').replace(/\s+/g, ' ').trim(); };
const rdImg = u => (u && (/^https?:\/\//i.test(u) || /^\/[^/]/.test(u)) ? u : '');
function rdFeed(st, id) {
  for (const c of st.tree?.categories || []) { const f = c.feeds.find(x => x.id === id); if (f) return { f, c }; }
  return {};
}
function rdFavicon(feed, name) {
  const letter = esc((name || '?').trim().charAt(0).toUpperCase());
  const hue = [...String(name || '')].reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 360, 7);
  const fb = `<span class="rd-fav l" style="--h:${hue}">${letter}</span>`;
  const src = rdImg(feed?.icon);
  return src ? `<img class="rd-fav" src="${esc(src)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.outerHTML='${fb.replace(/"/g, '&quot;').replace(/'/g, '&#39;')}'">` : fb;
}
function rdStreamName(st) {
  if (st.stream === 'all') return 'Tous les articles';
  if (st.stream === 'starred') return 'Favoris';
  const c = st.tree?.categories?.find(x => x.id === st.stream);
  if (c) return c.name;
  return rdFeed(st, st.stream).f?.name || 'Flux';
}
const rdCount = n => (n ? `<span class="rd-n">${n > 999 ? '999+' : n}</span>` : '');

function rdSideHtml(st) {
  const t = st.tree;
  const it = (id, icon, name, n, extra = '') => `<button type="button" class="rd-s ${st.stream === id ? 'on' : ''} ${extra}" data-rs="${esc(id)}">${icon}<span class="nm">${esc(name)}</span>${rdCount(n)}</button>`;
  return `
    ${it('all', '<span class="rd-ico">≡</span>', 'Tous les articles', t?.unread)}
    ${it('starred', '<span class="rd-ico star">★</span>', 'Favoris', 0)}
    <div class="rd-sep rd-sep-f"><span>Catégories</span>
      <span class="seg seg-xs" title="Abonnements affichés dans cette colonne">
        <button type="button" class="btn sm ${st.sideUnread ? 'on' : ''}" data-rsf="unread">Non lus</button>
        <button type="button" class="btn sm ${st.sideUnread ? '' : 'on'}" data-rsf="all">Tous</button>
      </span></div>
    ${(t?.categories || []).filter(c => !st.sideUnread || c.unread || c.id === st.stream || c.feeds.some(f => f.id === st.stream)).map(c => {
      const closed = st.collapsed.has(c.id);
      return `<div class="rd-cat ${closed ? 'closed' : ''}">
        <div class="rd-crow">
          <button type="button" class="rd-tw" data-rtw="${esc(c.id)}" title="${closed ? 'Déplier' : 'Replier'}">▾</button>
          ${it(c.id, '', c.name, c.unread, 'cat')}
        </div>
        <div class="rd-feeds">${c.feeds.filter(f => !st.sideUnread || f.unread || f.id === st.stream).map(f => it(f.id, rdFavicon(f, f.name), f.name, f.unread, `feed ${f.unread ? '' : 'zero'}`)).join('')}</div>
      </div>`;
    }).join('') || `<div class="muted small" style="padding:8px 12px">${st.sideUnread && t?.categories?.length ? 'Aucun abonnement avec des articles non lus 🎉' : 'Aucun abonnement'}</div>`}`;
}

function rdItemHtml(st, i, k, showImg) {
  const { f } = rdFeed(st, i.feedId);
  const img = showImg ? rdImg(i.image) : '';
  if (i._ex === undefined) {
    // l'extrait ne répète pas le titre quand l'article commence par lui
    let t = rdText(i.content);
    const head = (i.title || '').trim();
    if (head && t.toLowerCase().startsWith(head.toLowerCase())) t = t.slice(head.length).replace(/^[\s.:;,—–-]+/, '');
    i._ex = t.slice(0, 220);
  }
  const ex = i._ex;
  const later = S.readLater ? `<button type="button" class="rd-later ${i._kk?.url ? 'on' : ''}" data-rlater="${k}" title="${i._kk?.url ? 'Déjà dans Karakeep' : 'Lire plus tard dans Karakeep'}"><span class="lic kk-ic" style="--i:url('/icons/brands/karakeep.svg')"></span></button>` : '';
  if (st.compact) {
    // une ligne par article, comme dans FreshRSS : favori, source, titre, date
    return `<div class="rd-item rd-c ${i.read ? 'read' : ''} ${st.sel === i.id ? 'sel' : ''}" data-rk="${k}" tabindex="-1" title="${esc(ex ? `${i.title}\n\n${ex.slice(0, 160)}…` : i.title)}">
      <span class="rd-c-dot">${!i.read ? '<i class="unread-dot"></i>' : ''}</span>
      ${canEdit() ? `<button type="button" class="rd-c-star ${i.starred ? 'on' : ''}" data-rstar="${k}" title="${i.starred ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${i.starred ? '★' : '☆'}</button>` : ''}
      <span class="rd-c-src">${rdFavicon(f, i.source)}<span>${esc(i.source)}</span></span>
      <span class="rd-c-t">${esc(i.title)}</span>
      <span class="rd-c-dt">${i.date ? rdShortDate(i.date) : ''}</span>
      <span class="rd-c-acts"><button type="button" class="rd-share" data-rshare="${k}" title="Partager">↗</button>${later}</span>
    </div>`;
  }
  return `<div class="rd-item ${i.read ? 'read' : ''} ${st.sel === i.id ? 'sel' : ''}" data-rk="${k}" tabindex="-1">
    <div class="rd-im">
      <div class="rd-src">${rdFavicon(f, i.source)}<span>${esc(i.source)}</span><span class="rd-dt">${i.date ? relTime(i.date) : ''}</span></div>
      <div class="rd-t">${!i.read ? '<i class="unread-dot"></i>' : ''}${esc(i.title)}</div>
      ${ex ? `<div class="rd-ex">${esc(ex)}</div>` : ''}
    </div>
    ${img ? `<img class="rd-th" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
    ${canEdit() ? `<button type="button" class="rd-star ${i.starred ? 'on' : ''}" data-rstar="${k}" title="${i.starred ? 'Retirer des favoris' : 'Ajouter aux favoris'}">★</button>` : ''}
    <button type="button" class="rd-share" data-rshare="${k}" title="Partager">↗</button>
    ${later}
  </div>`;
}
// date courte du mode compact : heure aujourd'hui, « hier », sinon jour et mois
function rdShortDate(iso) {
  const d = new Date(iso), now = new Date();
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 864e5);
  if (diff === 0) return d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
  if (diff === 1) return 'hier';
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(d.getFullYear() !== now.getFullYear() ? { year: '2-digit' } : {}) });
}
function rdVisible(st) {
  const q = st.q.trim().toLowerCase();
  return st.items.map((i, k) => [i, k]).filter(([i]) => !q || `${i.title} ${i.source} ${i._ex ?? rdText(i.content)}`.toLowerCase().includes(q));
}
function rdListHtml(w, st) {
  const showImg = w.config?.showImages !== false;
  const vis = rdVisible(st);
  if (!st.ready) return '<div class="rd-pad"><div class="skeleton"></div><div class="skeleton" style="margin-top:10px"></div><div class="skeleton" style="margin-top:10px"></div></div>';
  if (!vis.length) return `<div class="rd-none"><div class="e">${st.q ? '🔍' : '🎉'}</div>${st.q ? 'Aucun article chargé ne correspond à la recherche' : st.filter === 'unread' ? 'Tout est lu ici !' : 'Aucun article'}
    ${st.q && st.cont ? '<button type="button" class="btn sm" data-rb="more">Chercher dans les articles plus anciens</button>' : ''}</div>`;
  return vis.map(([i, k]) => rdItemHtml(st, i, k, showImg)).join('')
    + (st.cont ? (st.q ? `<div class="rd-more"><button type="button" class="btn sm" data-rb="more">Chercher aussi dans les ${st.items.length > 1 ? 'articles plus anciens' : 'articles suivants'}</button></div>` : '<div class="rd-more muted small">Chargement des articles suivants…</div>')
      : `<div class="rd-end muted small">— Fin des articles —</div>${(() => {
        const n = vis.filter(([i]) => !i.read).length;
        return canEdit() && n ? `<div class="rd-end-act"><button type="button" class="btn sm" data-rb="readvis">✓ Marquer comme lu${n > 1 ? `s les ${n} articles` : ' l\'article'} ci-dessus</button></div>` : '';
      })()}`);
}
function rdViewHtml(st) {
  const it = st.items.find(i => i.id === st.sel);
  if (!it) {
    return `<div class="rd-empty"><div class="e">📖</div><div>Choisis un article dans la liste</div>
      <div class="muted small rd-keys"><kbd>j</kbd> <kbd>k</kbd> article suivant / précédent · <kbd>s</kbd> favori · <kbd>m</kbd> lu / non lu · <kbd>p</kbd> partager · <kbd>l</kbd> lire plus tard (Karakeep) · <kbd>o</kbd> ouvrir l'original</div></div>`;
  }
  const { f } = rdFeed(st, it.feedId);
  const body = it.content ? sanitizeHtml(it.content, it.link) : '<p class="muted">Pas de contenu dans le flux pour cet article.</p>';
  const hero = rdImg(it.image) && !/<img\s/i.test(it.content || '') ? `<img class="rd-hero" src="${esc(it.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : '';
  return `<div class="rd-vbar">
      <button type="button" class="btn sm rd-back" data-rb="back">← Liste</button>
      ${canEdit() ? `<button type="button" class="btn sm ${it.starred ? 'on' : ''}" data-rb="star" title="Favori (s)">${it.starred ? '★<span class="lbl"> En favori</span>' : '☆<span class="lbl"> Favori</span>'}</button>
      <button type="button" class="btn sm" data-rb="toggle" title="Lu / non lu (m)">${it.read ? '●<span class="lbl"> Marquer non lu</span>' : '✓<span class="lbl"> Marquer lu</span>'}</button>` : ''}
${S.readLater ? (it._kk?.url
        ? `<a class="btn sm on" href="${esc(safeUrl(it._kk.url))}" target="_blank" rel="noopener" title="Déjà enregistré : ouvrir dans ${esc(S.readLater.name)}"><span class="lic kk-ic" style="--i:url('/icons/brands/karakeep.svg')"></span><span class="lbl"> Dans Karakeep ✓</span></a>`
        : `<button type="button" class="btn sm" data-rb="later" title="Lire plus tard dans ${esc(S.readLater.name)} (l)" ${it._kk === 'saving' ? 'disabled' : ''}><span class="lic kk-ic" style="--i:url('/icons/brands/karakeep.svg')"></span><span class="lbl"> ${it._kk === 'saving' ? 'Ajout…' : 'Lire plus tard'}</span></button>`) : ''}
      <button type="button" class="btn sm" data-rb="share" title="Partager sur les réseaux (p)">↗<span class="lbl"> Partager</span></button>
      <span style="flex:1"></span>
      <button type="button" class="btn sm" data-rb="prev" title="Article précédent (k)">↑</button>
      <button type="button" class="btn sm" data-rb="next" title="Article suivant (j)">↓</button>
      <a class="btn sm" href="${esc(safeUrl(it.link))}" target="_blank" rel="noopener" title="Ouvrir l'original (o)"><span class="lbl">Ouvrir l'original </span>🔗</a>
    </div>
    <div class="rd-scroll"><article class="reader rd-art">
      <div class="rd-src big">${rdFavicon(f, it.source)}<span>${esc(it.source)}</span></div>
      <h1>${esc(it.title)}</h1>
      <div class="muted small">${esc([it.author, it.date ? new Date(it.date).toLocaleString('fr-FR', { dateStyle: 'full', timeStyle: 'short' }) : ''].filter(Boolean).join(' · '))}</div>
      ${hero}
      <div class="reader-body md">${body}</div>
      <div class="rd-foot"><a class="btn" href="${esc(safeUrl(it.link))}" target="_blank" rel="noopener">Lire l'article sur ${esc(it.source || 'le site')} ↗</a></div>
    </article></div>`;
}
function rdBarHtml(w, st) {
  const total = st.stream === 'all' ? st.tree?.unread : st.stream === 'starred' ? null
    : (st.tree?.categories?.find(c => c.id === st.stream)?.unread ?? rdFeed(st, st.stream).f?.unread);
  return `
    <button type="button" class="btn sm rd-burger" data-rb="side" title="Abonnements">☰</button>
    <div class="rd-title"><b>${esc(rdStreamName(st))}</b>${total != null ? `<span class="muted small">${total ? `${total} non lu${total > 1 ? 's' : ''}` : 'tout est lu'}</span>` : ''}</div>
    <input class="input rd-q" type="search" placeholder="Rechercher dans la liste…" value="${esc(st.q)}" data-rq>
    <div class="seg">
      <button type="button" class="btn sm ${st.filter === 'unread' ? 'on' : ''}" data-rf="unread">Non lus</button>
      <button type="button" class="btn sm ${st.filter === 'all' ? 'on' : ''}" data-rf="all">Tous</button>
    </div>
    ${canEdit() && st.stream !== 'starred' ? '<button type="button" class="btn sm" data-rb="readall" title="Marquer comme lus tous les articles de ce flux">✓<span class="lbl"> Tout lu</span></button>' : ''}
    <button type="button" class="btn sm rd-dens" data-rdens="${st.compact ? '0' : '1'}" title="${st.compact ? 'Passer à l\'affichage détaillé (extrait et vignette)' : 'Passer à l\'affichage compact (une ligne par article)'}"><span class="lic" style="--i:url('/icons/lucide/${st.compact ? 'rows-3' : 'align-justify'}.svg')"></span><span class="lbl"> ${st.compact ? 'Détaillé' : 'Compact'}</span></button>
    <button type="button" class="btn sm" data-rb="refresh" title="Actualiser (r)">↻</button>`;
}
function rdPaint(w, el, parts = 'all') {
  const st = rdState(w);
  const dyn = $('.w-dyn', el);
  let root = $('.rd', dyn);
  if (!root) {
    dyn.innerHTML = `<div class="rd"><div class="rd-bar"></div><div class="rd-main">
      <aside class="rd-side"></aside><div class="rd-list"></div><section class="rd-view"></section></div><div class="rd-errs"></div></div>`;
    root = $('.rd', dyn);
    rdBindScroll(w, el, root);
  }
  const all = parts === 'all';
  root.classList.toggle('reading', !!st.sel);
  root.classList.toggle('compact', !!st.compact);
  root.classList.toggle('side-open', st.side);
  if (all || parts.includes('bar')) {
    const q = $('[data-rq]', root), focused = document.activeElement === q, pos = q?.selectionStart;
    $('.rd-bar', root).innerHTML = rdBarHtml(w, st);
    if (focused) { const n = $('[data-rq]', root); n.focus(); n.setSelectionRange(pos, pos); }
  }
  if (all || parts.includes('side')) { const s = $('.rd-side', root), y = s.scrollTop; s.innerHTML = rdSideHtml(st); s.scrollTop = y; }
  if (all || parts.includes('list')) {
    const l = $('.rd-list', root), y = l.scrollTop;
    l.innerHTML = rdListHtml(w, st);
    l.scrollTop = y;
    rdObserve(w, el, l);
    // liste plus courte que la colonne : on charge la suite sans attendre un défilement impossible
    if (!st.q && st.cont && !st.loading && l.scrollHeight <= l.clientHeight + 40) setTimeout(() => rdMore(w, el), 0);
  }
  if (all || parts.includes('view')) { $('.rd-view', root).innerHTML = rdViewHtml(st); }
}
function rdBindScroll(w, el, root) {
  const st = rdState(w);
  const l = $('.rd-list', root);
  l.addEventListener('scroll', () => {
    if (st.cont && !st.loading && l.scrollTop + l.clientHeight > l.scrollHeight - 300) rdMore(w, el);
  });
}
function rdObserve(w, el, list) {
  const st = rdState(w);
  st.obs?.disconnect();
  if (!(w.config?.markOnScroll && canEdit())) return;
  st.obs = new IntersectionObserver(entries => {
    for (const en of entries) {
      if (en.isIntersecting || !en.rootBounds || en.boundingClientRect.bottom > en.rootBounds.top + 4) continue;
      const it = st.items[Number(en.target.dataset.rk)];
      if (it && !it.read) rdMark(w, el, [it], true);
    }
  }, { root: list, threshold: 0 });
  $$('.rd-item:not(.read)', list).forEach(a => st.obs.observe(a));
}
async function rdMore(w, el) {
  const st = rdState(w);
  if (!st.cont || st.loading) return;
  st.loading = true;
  try {
    const d = await api(`/widgets/${pageOf(w)}/${w.id}${RENDER.reader.query(w)}&c=${encodeURIComponent(st.cont)}`);
    const add = (d.items || []).filter(i => !st.ids.has(i.id));
    add.forEach(i => st.ids.add(i.id));
    st.items.push(...add);
    st.cont = d.continuation || null;
    rdPaint(w, el, ['list']);
  } catch (e) { toast(e.message, true); }
  st.loading = false;
}
// change le compteur de non lus d'un article dans l'arborescence (abonnement, catégorie, total)
function rdBump(st, it, delta) {
  const { f, c } = rdFeed(st, it.feedId);
  if (f) f.unread = Math.max(0, f.unread + delta);
  if (c) c.unread = Math.max(0, c.unread + delta);
  if (st.tree) st.tree.unread = Math.max(0, (st.tree.unread || 0) + delta);
}
function rdSend(w, op, ids) {
  const st = rdState(w);
  return api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op, integrationId: st.intId, ids } })
    .catch(e => toast(`FreshRSS : ${e.message}`, true));
}
function rdMark(w, el, items, read) {
  if (!canEdit()) return;
  const st = rdState(w);
  const ch = items.filter(i => !!i.read !== read);
  if (!ch.length) return;
  ch.forEach(i => { i.read = read; rdBump(st, i, read ? -1 : 1); st.queue.set(i.id, read); });
  ch.forEach(i => {
    const row = $(`.rd-item[data-rk="${st.items.indexOf(i)}"]`, el);
    if (!row) return;
    row.classList.toggle('read', read);
    if (read) $('.unread-dot', row)?.remove();
    else if (!$('.unread-dot', row)) $('.rd-t, .rd-c-dot', row).insertAdjacentHTML('afterbegin', '<i class="unread-dot"></i>');
  });
  rdPaint(w, el, ['bar', 'side']);
  clearTimeout(st.flushT);
  st.flushT = setTimeout(() => rdFlush(w), 800);
}
// envoie à FreshRSS les articles marqués lus / non lus en attente
function rdFlush(w) {
  const st = rdState(w);
  clearTimeout(st.flushT);
  const r = [], u = [];
  for (const [id, v] of st.queue) (v ? r : u).push(id);
  st.queue.clear();
  return Promise.all([r.length && rdSend(w, 'read', r), u.length && rdSend(w, 'unread', u)]);
}
function rdStar(w, el, it) {
  if (!canEdit() || !it) return;
  it.starred = !it.starred;
  rdSend(w, it.starred ? 'star' : 'unstar', [it.id]);
  const k = st => st.items.indexOf(it);
  const st = rdState(w);
  const b = $(`[data-rstar="${k(st)}"]`, el);
  if (b) { b.classList.toggle('on', it.starred); if (b.classList.contains('rd-c-star')) b.textContent = it.starred ? '★' : '☆'; }
  if (st.sel === it.id) rdPaint(w, el, ['view']);
  toast(it.starred ? 'Ajouté aux favoris ★' : 'Retiré des favoris');
}
// « Lire plus tard » : envoie l'article dans Karakeep, puis le marque comme lu (réglable)
async function rdLater(w, el, it) {
  if (!it || !canEdit() || !S.readLater || it._kk === 'saving') return;
  const st = rdState(w);
  if (it._kk?.url) { window.open(safeUrl(it._kk.url), '_blank', 'noopener'); return; }
  if (!/^https?:\/\//i.test(it.link || '')) { toast('Cet article n\'a pas de lien à enregistrer', true); return; }
  it._kk = 'saving';
  const repaint = () => {
    if (st.sel === it.id) rdPaint(w, el, ['view']);
    const b = $(`[data-rlater="${st.items.indexOf(it)}"]`, el);
    if (b) { b.classList.toggle('on', !!it._kk?.url); b.title = it._kk?.url ? 'Déjà dans Karakeep' : 'Lire plus tard'; }
  };
  repaint();
  try {
    const r = await api('/readlater', { method: 'POST', body: { url: it.link, title: it.title } });
    it._kk = { url: r.url, existed: r.existed };
    toast(`${r.existed ? 'Déjà dans' : 'Ajouté à'} ${S.readLater.name} ✓${r.warning ? ` (${r.warning})` : ''}`, !!r.warning);
    if (w.config?.readLaterRead !== false) rdMark(w, el, [it], true);
  } catch (e) { it._kk = null; toast(e.message, true); }
  repaint();
}
function rdOpen(w, el, it, scroll = true) {
  const st = rdState(w);
  if (!it) return;
  st.sel = it.id;
  $$('.rd-item.sel', el).forEach(x => x.classList.remove('sel'));
  const row = $(`.rd-item[data-rk="${st.items.indexOf(it)}"]`, el);
  row?.classList.add('sel');
  if (scroll) row?.scrollIntoView({ block: 'nearest' });
  rdMark(w, el, [it], true);
  rdPaint(w, el, ['view']);
  $('.rd', el)?.classList.add('reading');
  $('.rd-scroll', el)?.scrollTo(0, 0);
}
function rdStep(w, el, dir) {
  const st = rdState(w);
  const vis = rdVisible(st).map(([i]) => i);
  if (!vis.length) return;
  const cur = vis.findIndex(i => i.id === st.sel);
  const next = vis[cur < 0 ? 0 : Math.min(vis.length - 1, Math.max(0, cur + dir))];
  rdOpen(w, el, next);
  if (dir > 0 && vis.indexOf(next) > vis.length - 4) rdMore(w, el);
}
async function rdSwitch(w, el, patch) {
  const st = rdState(w);
  const pending = st.queue.size ? rdFlush(w) : null;
  Object.assign(st, patch, { items: [], ids: new Set(), cont: null, sel: null, ready: false, q: '', side: false });
  rdSave(w);
  rdPaint(w, el);
  await pending; // les marquages en attente partent avant de recharger la liste
  loadWidget(w);
}

// un seul écouteur clavier pour tous les lecteurs : il agit sur celui de l'onglet affiché
let RD_KEYS = false;
function rdKeys() {
  if (RD_KEYS) return;
  RD_KEYS = true;
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName) || e.target.isContentEditable || $('.overlay')) return;
    const el = $('.widget[data-wid] .rd')?.closest('.widget');
    if (!el) return;
    const w = page()?.widgets.find(x => x.id === el.dataset.wid);
    if (!w) return;
    const st = rdState(w);
    const it = st.items.find(i => i.id === st.sel);
    const k = e.key;
    if (k === 'j' || k === 'ArrowDown' && e.shiftKey) { e.preventDefault(); rdStep(w, el, 1); }
    else if (k === 'k' || k === 'ArrowUp' && e.shiftKey) { e.preventDefault(); rdStep(w, el, -1); }
    else if (k === 's' && it) rdStar(w, el, it);
    else if (k === 'm' && it) { rdMark(w, el, [it], !it.read); rdPaint(w, el, ['view']); }
    else if ((k === 'o' || k === 'v') && it?.link) window.open(safeUrl(it.link), '_blank', 'noopener');
    else if (k === 'p' && it) { e.preventDefault(); shareDialog(w, it); }
    else if (k === 'l' && it) { e.preventDefault(); rdLater(w, el, it); }
    else if (k === 'r') loadWidget(w);
    else if (k === 'Escape' && st.sel) { st.sel = null; rdPaint(w, el, ['view']); $('.rd', el)?.classList.remove('reading'); }
  });
}

// ---------- explorateur de fichiers (WebDAV) : une ou deux colonnes, plusieurs machines ----------
// Le contenu des dossiers est chargé à la demande (/api/files/…) ; copier / déplacer va d'une colonne à l'autre,
// y compris entre deux machines différentes (le fichier passe alors en flux par le serveur du dashboard).
const FM = {};
function fmState(w) {
  if (FM[w.id]) return FM[w.id];
  let saved = {};
  try { saved = JSON.parse(localStorageGet(`fm_${w.id}`) || '{}'); } catch { /* réglage illisible */ }
  const pane = (p = {}) => ({ src: p.src || '', path: p.path || '/', sort: ['name', 'size', 'mtime'].includes(p.sort) ? p.sort : 'name', desc: !!p.desc, items: null, view: [], sel: new Set(), anchor: null, loading: false, err: '', free: null, q: '', seq: 0 });
  return (FM[w.id] = { panes: [pane(saved.p?.[0]), pane(saved.p?.[1])], active: saved.a === 1 ? 1 : 0, machines: [], ready: false, busy: false });
}
function fmSave(w) {
  const st = FM[w.id];
  localStorageSet(`fm_${w.id}`, JSON.stringify({ a: st.active, p: st.panes.map(p => ({ src: p.src, path: p.path, sort: p.sort, desc: p.desc })) }));
}
const fmDual = w => w.config?.dual !== false;
const fmUrl = (w, path, q) => `/api/files/${pageOf(w)}/${w.id}${path}?${new URLSearchParams(q)}`;
const fmApi = (w, path, q, opts) => api(fmUrl(w, path, q).slice(4), opts);
const fmJoin = (dir, name) => `${dir.replace(/\/+$/, '')}/${name}`;
const fmParent = p => p.replace(/\/[^/]+\/?$/, '') || '/';
const fmName = (st, id) => st.machines.find(m => m.id === id)?.name || '?';
const fmExt = n => (/\.([^.]+)$/.exec(n)?.[1] || '').toLowerCase();
const FM_ICONS = [
  [/^(jpe?g|png|gif|webp|avif|bmp|svg|heic|tiff?|raw|cr2|nef|arw|dng)$/, 'file-image', '#c084fc'],
  [/^(mp4|mkv|avi|mov|m4v|webm|wmv|ts|ogv|mpe?g)$/, 'file-video', '#f472b6'],
  [/^(mp3|flac|m4a|aac|ogg|oga|wav|opus|m3u8?)$/, 'file-music', '#fb923c'],
  [/^(zip|rar|7z|tar|gz|tgz|bz2|xz|zst|iso|img)$/, 'file-archive', '#eab308'],
  [/^pdf$/, 'file-text', '#f87171'],
  [/^(xlsx?|ods|csv)$/, 'file-spreadsheet', '#4ade80'],
  [/^(docx?|odt|rtf|txt|md|nfo|log|pages)$/, 'file-text', '#60a5fa'],
  [/^(js|mjs|ts|py|sh|json|ya?ml|toml|ini|conf|env|xml|html?|css|php|go|rs|c|cpp|h|java|sql|lua)$/, 'file-code', '#2dd4bf'],
  [/^(dwg|dxf|dwf|ifc|skp|stl|3mf|gcode)$/, 'file-axis-3d', '#a3e635']
];
function fmIcon(i) {
  if (i.dir) return `<span class="lic fm-ic dir" style="--i:url('/icons/lucide/folder.svg')"></span>`;
  const e = fmExt(i.name);
  const [, ic, col] = FM_ICONS.find(([re]) => re.test(e)) || [0, 'file', ''];
  return `<span class="lic fm-ic" style="--i:url('/icons/lucide/${ic}.svg')${col ? `;color:${col}` : ''}"></span>`;
}
// aperçu dans la page : images, vidéos, sons, PDF et texte
const fmKind = n => {
  const e = fmExt(n);
  if (/^(jpe?g|png|gif|webp|avif|bmp|svg)$/.test(e)) return 'image';
  if (/^(mp4|m4v|webm|ogv)$/.test(e)) return 'video';
  if (/^(mp3|m4a|ogg|oga|wav|flac|aac)$/.test(e)) return 'audio';
  if (e === 'pdf') return 'pdf';
  if (/^(txt|md|log|csv|json|ya?ml|xml|conf|ini|env|sh|js|py|html?|css|toml|nfo|srt|m3u8?)$/.test(e) || /^(\.env|dockerfile|readme)$/i.test(n)) return 'text';
  return '';
};
const fmDate = iso => (iso ? new Date(iso).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '') : '');
const fmLic = (n, cls = '') => `<span class="lic ${cls}" style="--i:url('/icons/lucide/${n}.svg')"></span>`;

function fmShell(w) {
  const st = fmState(w), dual = fmDual(w);
  const opt = id => st.machines.map(m => `<option value="${esc(m.id)}" ${m.id === id ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
  const pane = i => `<div class="fm-pane ${st.active === i ? 'on' : ''}" data-pane="${i}">
      <div class="fm-ph">
        <label class="fm-src" title="Machine">${fmLic('hard-drive')}<select data-fsrc>${opt(st.panes[i].src)}</select></label>
        <button type="button" class="iconbtn" data-fcd=".." title="Dossier parent (Retour arrière)">${fmLic('corner-left-up')}</button>
        <nav class="fm-crumbs"></nav>
        <input class="fm-q" data-fq type="search" placeholder="Filtrer…" aria-label="Filtrer ce dossier">
      </div>
      <div class="fm-head"><span class="fm-ckh"><input type="checkbox" data-fall title="Tout sélectionner"></span>
        <button type="button" data-fsort="name">Nom</button><button type="button" data-fsort="size">Taille</button><button type="button" data-fsort="mtime">Modifié</button></div>
      <div class="fm-list" tabindex="0"></div>
      <div class="fm-foot"></div>
    </div>`;
  return `<div class="fm ${dual ? 'dual' : 'single'}" tabindex="-1">
    <div class="fm-bar">
      <div class="fm-title">${fmLic('folder-open')}<b>${esc(w.title)}</b></div>
      ${dual ? `<div class="fm-switch">${[0, 1].map(i => `<button type="button" data-fsw="${i}" class="${st.active === i ? 'on' : ''}"></button>`).join('')}</div>` : ''}
      <div class="fm-ops">
        <button type="button" class="btn sm" data-fop="mkdir" title="Nouveau dossier (F7)">${fmLic('folder-plus')}<span class="lbl"> Dossier</span></button>
        <button type="button" class="btn sm" data-fop="upload" title="Envoyer des fichiers ici (ou glisse-les dans la colonne)">${fmLic('upload')}<span class="lbl"> Envoyer</span></button>
        <span class="fm-sep"></span>
        ${dual ? `<button type="button" class="btn sm" data-fop="copy">${fmLic('copy')}<span class="lbl"> Copier</span><span class="fm-dir"></span></button>
        <button type="button" class="btn sm" data-fop="move">${fmLic('folder-input')}<span class="lbl"> Déplacer</span><span class="fm-dir"></span></button>` : ''}
        <button type="button" class="btn sm" data-fop="cut" title="Couper (Ctrl+X) : la sélection sera déplacée là où tu colleras">${fmLic('scissors')}<span class="lbl"> Couper</span></button>
        <button type="button" class="btn sm" data-fop="paste">${fmLic('clipboard-paste')}<span class="lbl"> Coller</span><span class="fm-clipn"></span></button>
        <button type="button" class="btn sm" data-fop="rename" title="Renommer (F2)">${fmLic('pencil')}<span class="lbl"> Renommer</span></button>
        <button type="button" class="btn sm" data-fop="download" title="Télécharger">${fmLic('download')}<span class="lbl"> Télécharger</span></button>
        <button type="button" class="btn sm danger" data-fop="delete" title="Supprimer (Suppr)">${fmLic('trash-2')}<span class="lbl"> Supprimer</span></button>
        <button type="button" class="btn sm" data-fop="refresh" title="Actualiser">${fmLic('refresh-cw')}</button>
      </div>
      <input type="file" multiple hidden data-fupload>
    </div>
    <div class="fm-job" hidden></div>
    <div class="fm-panes">${pane(0)}${dual ? pane(1) : ''}</div>
  </div>`;
}

// liste triée et filtrée d'une colonne
function fmView(w, p) {
  const cfg = w.config || {};
  let items = (p.items || []).filter(i => cfg.showHidden || !i.name.startsWith('.'));
  const q = p.q.trim().toLowerCase();
  if (q) items = items.filter(i => i.name.toLowerCase().includes(q));
  const k = p.sort, dir = p.desc ? -1 : 1;
  const coll = new Intl.Collator('fr', { numeric: true, sensitivity: 'base' });
  items.sort((a, b) => {
    if (cfg.foldersFirst !== false && a.dir !== b.dir) return a.dir ? -1 : 1;
    const r = k === 'size' ? (a.size ?? -1) - (b.size ?? -1) : k === 'mtime' ? String(a.mtime || '').localeCompare(String(b.mtime || '')) : 0;
    return (r || coll.compare(a.name, b.name)) * dir;
  });
  return items;
}

function fmPaintPane(w, el, i) {
  const st = fmState(w), p = st.panes[i];
  const pe = $(`.fm-pane[data-pane="${i}"]`, el);
  if (!pe) return;
  pe.classList.toggle('on', st.active === i);
  const sel = $('[data-fsrc]', pe);
  if (sel && sel.value !== p.src) sel.value = p.src;
  // fil d'Ariane
  const parts = p.path.split('/').filter(Boolean);
  $('.fm-crumbs', pe).innerHTML = `<button type="button" data-fcd="/" class="${parts.length ? '' : 'cur'}">${esc(fmName(st, p.src))}</button>` +
    parts.map((s, k) => `<span class="fm-cs">›</span><button type="button" data-fcd="${esc('/' + parts.slice(0, k + 1).join('/'))}" class="${k === parts.length - 1 ? 'cur' : ''}">${esc(s)}</button>`).join('');
  $$('[data-fsort]', pe).forEach(b => { b.classList.toggle('on', b.dataset.fsort === p.sort); b.dataset.dir = p.sort === b.dataset.fsort ? (p.desc ? '↓' : '↑') : ''; });
  p.view = fmView(w, p);
  const list = $('.fm-list', pe);
  if (p.err) list.innerHTML = `<div class="fm-msg"><span class="e">⚠</span>${esc(p.err)}<button type="button" class="btn sm" data-fop="refresh">Réessayer</button></div>`;
  else if (!p.items) list.innerHTML = '<div class="fm-msg"><span class="spin"></span>Chargement…</div>';
  else {
    const clip = st.clip?.op === 'cut' && st.clip.src === p.src && st.clip.dir === p.path ? new Set(st.clip.items.map(x => x.name)) : null;
    const rows = p.view.map((it, k) => `<div class="fm-row ${p.sel.has(it.name) ? 'sel' : ''} ${it.dir ? 'is-dir' : ''} ${clip?.has(it.name) ? 'cut' : ''}" data-k="${k}" draggable="true" title="${esc(it.name)}">
        <span class="fm-ck"><input type="checkbox" tabindex="-1" ${p.sel.has(it.name) ? 'checked' : ''}></span>
        <span class="fm-nm">${fmIcon(it)}<span>${esc(it.name)}</span></span>
        <span class="fm-sz">${it.dir ? (it.size != null ? fmtBytes(it.size) : '') : fmtBytes(it.size)}</span>
        <span class="fm-dt">${fmDate(it.mtime)}</span></div>`).join('');
    const up = p.path !== '/' && !p.q ? `<div class="fm-row fm-up" data-up="1"><span class="fm-ck"></span><span class="fm-nm">${fmLic('corner-left-up', 'fm-ic')}<span>..</span></span><span class="fm-sz"></span><span class="fm-dt"></span></div>` : '';
    list.innerHTML = up + (rows || `<div class="fm-msg small">${p.q ? 'Aucun élément ne correspond au filtre' : 'Dossier vide'}${p.q ? '' : ' — glisse des fichiers ici pour les envoyer'}</div>`);
  }
  if (p.loading && p.items) list.classList.add('dim'); else list.classList.remove('dim');
  fmPaintSel(w, el, i);
}
// sélection seule : les lignes ne sont pas recréées (sinon un double-clic tomberait sur une ligne remplacée)
function fmPaintSel(w, el, i) {
  const st = fmState(w), p = st.panes[i];
  const pe = $(`.fm-pane[data-pane="${i}"]`, el);
  if (!pe) return;
  $$('.fm-row[data-k]', pe).forEach(r => {
    const on = p.sel.has(p.view[Number(r.dataset.k)]?.name);
    r.classList.toggle('sel', on);
    const c = $('input', r);
    if (c) c.checked = on;
  });
  const all = $('[data-fall]', pe);
  all.checked = p.view.length > 0 && p.view.every(x => p.sel.has(x.name));
  all.indeterminate = !all.checked && p.view.some(x => p.sel.has(x.name));
  // pied : nombre d'éléments, sélection, espace libre
  const dirs = p.view.filter(x => x.dir).length;
  const chosen = p.view.filter(x => p.sel.has(x.name));
  const selSize = chosen.reduce((s, x) => s + (x.dir ? 0 : x.size || 0), 0);
  $('.fm-foot', pe).innerHTML = p.items ? `<span>${dirs} dossier${dirs > 1 ? 's' : ''} · ${p.view.length - dirs} fichier${p.view.length - dirs > 1 ? 's' : ''}</span>
    ${chosen.length ? `<span class="fm-selinfo">${chosen.length} sélectionné${chosen.length > 1 ? 's' : ''}${selSize ? ` · ${fmtBytes(selSize)}` : ''}</span>` : ''}
    ${p.free != null ? `<span class="fm-free">${fmtBytes(p.free)} libres</span>` : ''}` : '';
  fmPaintBar(w, el);
}

// boutons de la barre selon la colonne active et sa sélection
function fmPaintBar(w, el) {
  const st = fmState(w), p = st.panes[st.active], o = st.panes[1 - st.active];
  const chosen = (p.view || []).filter(x => p.sel.has(x.name));
  const dis = (op, v) => { const b = $(`[data-fop="${op}"]`, el); if (b) b.disabled = v; };
  const ok = !!p.items && !p.err && !st.busy;
  dis('mkdir', !ok); dis('upload', !ok);
  dis('rename', !ok || chosen.length !== 1);
  dis('delete', !ok || !chosen.length);
  dis('download', !ok || !chosen.some(x => !x.dir));
  dis('cut', !ok || !chosen.length);
  const pb = $('[data-fop="paste"]', el);
  if (pb) {
    const c = st.clip;
    const here = c && c.src === p.src && c.dir === p.path;
    pb.disabled = !ok || !c || here;
    $('.fm-clipn', pb).textContent = c ? ` (${c.items.length})` : '';
    pb.title = !c ? 'Coller (Ctrl+V) : coupe ou copie d\'abord des éléments (Ctrl+X ou Ctrl+C)'
      : `Coller ici (Ctrl+V) ${c.items.length} élément${c.items.length > 1 ? 's' : ''} ${c.op === 'cut' ? 'coupé' : 'copié'}${c.items.length > 1 ? 's' : ''} depuis ${fmName(st, c.src)} : ${c.dir}${here ? ' — ouvre un autre dossier pour coller' : ''}`;
  }
  const target = `${fmName(st, o.src)} : ${o.path}`;
  for (const op of ['copy', 'move']) {
    const b = $(`[data-fop="${op}"]`, el);
    if (!b) continue;
    b.disabled = !ok || !chosen.length || !o.items || (o.src === p.src && o.path === p.path);
    b.title = `${op === 'copy' ? 'Copier' : 'Déplacer'} la sélection vers l'autre colonne (${target}) — ${op === 'copy' ? 'F5' : 'F6'}`;
    $('.fm-dir', b).textContent = st.active === 0 ? ' →' : ' ←';
  }
  $$('[data-fsw]', el).forEach(b => {
    const i = Number(b.dataset.fsw);
    b.classList.toggle('on', st.active === i);
    b.innerHTML = `${fmLic(i ? 'panel-right' : 'panel-left')} ${esc(fmName(st, st.panes[i].src))}`;
  });
}

async function fmLoad(w, el, i, keepSel = true) {
  const st = fmState(w), p = st.panes[i];
  if (!p.src) return;
  const seq = ++p.seq;
  p.loading = true;
  if (!keepSel) { p.items = null; p.sel = new Set(); p.anchor = null; }
  fmPaintPane(w, el, i);
  try {
    const r = await fmApi(w, '/ls', { src: p.src, path: p.path });
    if (seq !== p.seq) return;
    Object.assign(p, { items: r.items, path: r.path, free: r.free, err: '' });
    const names = new Set(r.items.map(x => x.name));
    p.sel = new Set([...p.sel].filter(n => names.has(n)));
  } catch (e) {
    if (seq !== p.seq) return;
    if (e.status === 401 && !canEdit()) e.message = 'Connexion requise pour parcourir les fichiers';
    // dossier disparu : on remonte à la racine
    if (e.status === 404 && p.path !== '/') { p.path = fmParent(p.path); fmSave(w); p.loading = false; return fmLoad(w, el, i, false); }
    Object.assign(p, { items: null, err: e.message });
  }
  p.loading = false;
  fmPaintPane(w, el, i);
}
function fmCd(w, el, i, path) {
  const p = fmState(w).panes[i];
  p.path = path || '/';
  p.q = '';
  const q = $(`.fm-pane[data-pane="${i}"] [data-fq]`, el);
  if (q) q.value = '';
  fmSave(w);
  return fmLoad(w, el, i, false);
}
function fmActivate(w, el, i) {
  const st = fmState(w);
  if (st.active === i) return;
  st.active = i;
  fmSave(w);
  $$('.fm-pane', el).forEach(x => x.classList.toggle('on', Number(x.dataset.pane) === i));
  fmPaintBar(w, el);
}
const fmChosen = p => (p.view || []).filter(x => p.sel.has(x.name));

// barre de progression (envois, copies)
function fmJob(el, html) {
  const j = $('.fm-job', el);
  if (!j) return;
  j.hidden = !html;
  j.innerHTML = html || '';
}
const fmBar = (label, done, total, extra = '') => `<div class="fm-jl"><span class="spin"></span><span class="fm-jt">${label}</span><span class="muted small">${extra}</span></div>
  <div class="fm-jb"><i style="width:${total ? Math.min(100, (done / total) * 100).toFixed(1) : 100}%" class="${total ? '' : 'indet'}"></i></div>`;

async function fmMkdir(w, el) {
  const st = fmState(w), i = st.active, p = st.panes[i];
  const name = prompt(`Nouveau dossier dans ${fmName(st, p.src)} : ${p.path}`, 'Nouveau dossier');
  if (!name?.trim()) return;
  try {
    await fmApi(w, '/op', {}, { method: 'POST', body: { op: 'mkdir', src: p.src, dir: p.path, name: name.trim() } });
    p.sel = new Set([name.trim()]);
    await fmLoad(w, el, i);
    toast('Dossier créé');
  } catch (e) { toast(e.message, true); }
}
async function fmRename(w, el) {
  const st = fmState(w), i = st.active, p = st.panes[i];
  const [it] = fmChosen(p);
  if (!it) return;
  const name = prompt('Nouveau nom', it.name);
  if (!name?.trim() || name.trim() === it.name) return;
  try {
    await fmApi(w, '/op', {}, { method: 'POST', body: { op: 'rename', src: p.src, dir: p.path, from: it.name, name: name.trim(), isDir: it.dir } });
    p.sel = new Set([name.trim()]);
    await fmLoad(w, el, i);
  } catch (e) { toast(e.message, true); }
}
async function fmDelete(w, el) {
  const st = fmState(w), i = st.active, p = st.panes[i];
  const items = fmChosen(p);
  if (!items.length) return;
  const dirs = items.filter(x => x.dir).length;
  const what = items.length === 1 ? `« ${items[0].name} »${items[0].dir ? ' et tout son contenu' : ''}` : `ces ${items.length} éléments${dirs ? ` (dont ${dirs} dossier${dirs > 1 ? 's' : ''} avec leur contenu)` : ''}`;
  if (w.config?.confirmDelete !== false && !confirm(`Supprimer ${what} sur ${fmName(st, p.src)} ?\n\n${items.slice(0, 12).map(x => (x.dir ? '📁 ' : '· ') + x.name).join('\n')}${items.length > 12 ? '\n…' : ''}\n\nAttention : selon le serveur, il n'y a pas de corbeille.`)) return;
  st.busy = true; fmPaintBar(w, el);
  fmJob(el, fmBar(`Suppression de ${items.length} élément${items.length > 1 ? 's' : ''}…`, 0, 0));
  try {
    const r = await fmApi(w, '/op', {}, { method: 'POST', body: { op: 'delete', src: p.src, dir: p.path, items: items.map(x => ({ name: x.name, dir: x.dir })) } });
    if (r.errors?.length) toast(r.errors.map(e => `${e.name} : ${e.error}`).join(' · '), true);
    else toast(`${items.length} élément${items.length > 1 ? 's' : ''} supprimé${items.length > 1 ? 's' : ''}`);
  } catch (e) { toast(e.message, true); }
  st.busy = false;
  fmJob(el, '');
  p.sel = new Set();
  await fmLoad(w, el, i);
  fmRefreshTwin(w, el, i);
}
// l'autre colonne affiche le même dossier : on l'actualise aussi
function fmRefreshTwin(w, el, i) {
  const st = fmState(w), a = st.panes[i], b = st.panes[1 - i];
  if (fmDual(w) && b.src === a.src && b.path === a.path) fmLoad(w, el, 1 - i);
}

function fmDownload(w) {
  const st = fmState(w), p = st.panes[st.active];
  const files = fmChosen(p).filter(x => !x.dir);
  if (fmChosen(p).some(x => x.dir)) toast('Les dossiers ne se téléchargent pas d\'un bloc : seuls les fichiers sélectionnés sont téléchargés');
  files.forEach((f, k) => setTimeout(() => {
    const a = document.createElement('a');
    a.href = fmUrl(w, '/get', { src: p.src, path: fmJoin(p.path, f.name), dl: '1' });
    a.download = f.name;
    document.body.appendChild(a); a.click(); a.remove();
  }, k * 400));
}

// copie / déplacement vers l'autre colonne (tâche suivie côté serveur)
async function fmTransfer(w, el, op, items, fromI) {
  const st = fmState(w);
  fromI ??= st.active;
  const a = st.panes[fromI], b = st.panes[1 - fromI];
  items ??= fmChosen(a);
  if (!items.length || st.busy || !b.items) return;
  await fmRun(w, el, op, { src: a.src, dir: a.path }, items, 1 - fromI);
  if (op === 'move') a.sel = new Set();
}
// copie ou déplacement de « items » depuis from (machine + dossier) vers le dossier ouvert dans la colonne « toI »
async function fmRun(w, el, op, from, items, toI) {
  const st = fmState(w), b = st.panes[toI];
  const body = { op, from, to: { src: b.src, dir: b.path }, items: items.map(x => ({ name: x.name, dir: x.dir, size: x.size })) };
  let ok = false;
  const verb = op === 'move' ? 'Déplacement' : 'Copie';
  st.busy = true; fmPaintBar(w, el);
  try {
    let r = await fmApi(w, '/transfer', {}, { method: 'POST', body });
    if (r.conflicts) {
      if (!confirm(`Déjà présent dans ${fmName(st, b.src)} : ${b.path}\n\n${r.conflicts.slice(0, 12).join('\n')}${r.conflicts.length > 12 ? '\n…' : ''}\n\nRemplacer ${r.conflicts.length > 1 ? 'ces éléments' : 'cet élément'} ?`)) { st.busy = false; fmPaintBar(w, el); return; }
      r = await fmApi(w, '/transfer', {}, { method: 'POST', body: { ...body, overwrite: true } });
    }
    let j = r.job;
    const label = `${verb} de ${items.length === 1 ? `« ${esc(items[0].name)} »` : `${items.length} éléments`} vers ${esc(fmName(st, b.src))} : ${esc(b.path)}`;
    while (!j.finished) {
      fmJob(el, fmBar(label, j.total ? j.bytes : j.done, j.total || (items.length > 1 ? items.length : 0),
        `${j.current ? esc(j.current) + ' · ' : ''}${j.total ? `${fmtBytes(j.bytes)} / ${fmtBytes(j.total)}` : j.bytes ? `${fmtBytes(j.bytes)} copiés` : ''}`));
      await new Promise(res => setTimeout(res, 700));
      j = await api(`/files/jobs/${j.id}`);
    }
    if (j.errors.length) toast(`${verb} : ${j.errors.map(e => `${e.name} — ${e.error}`).join(' · ')}`, true);
    else toast(`${verb} terminé${op === 'copy' ? 'e' : ''} (${items.length} élément${items.length > 1 ? 's' : ''})`);
    b.sel = new Set(items.map(x => x.name));
    ok = true;
  } catch (e) { toast(e.message, true); }
  st.busy = false;
  fmJob(el, '');
  await Promise.all([fmLoad(w, el, 0), fmDual(w) ? fmLoad(w, el, 1) : null]);
  return ok;
}

// presse-papiers : couper (Ctrl+X) ou copier (Ctrl+C), puis coller (Ctrl+V) dans n'importe quel dossier, sur n'importe quelle machine
function fmClip(w, el, op) {
  const st = fmState(w), p = st.panes[st.active];
  const items = fmChosen(p);
  if (!items.length) return;
  st.clip = { op, src: p.src, dir: p.path, items: items.map(x => ({ name: x.name, dir: x.dir, size: x.size })) };
  toast(`${items.length} élément${items.length > 1 ? 's' : ''} ${op === 'cut' ? 'coupé' : 'copié'}${items.length > 1 ? 's' : ''} : ouvre le dossier de destination puis « Coller » (Ctrl+V)`);
  for (let i = 0; i < (fmDual(w) ? 2 : 1); i++) fmPaintPane(w, el, i);
}
async function fmPaste(w, el) {
  const st = fmState(w), c = st.clip, p = st.panes[st.active];
  if (!c || st.busy || !p.items) return;
  if (c.src === p.src && c.dir === p.path) { toast('Ces éléments sont déjà dans ce dossier : ouvre un autre dossier pour coller', true); return; }
  const done = await fmRun(w, el, c.op === 'cut' ? 'move' : 'copy', { src: c.src, dir: c.dir }, c.items, st.active);
  // après « couper », les éléments ne sont plus à l'endroit d'origine : le presse-papiers est vidé
  if (done && c.op === 'cut' && st.clip === c) { st.clip = null; for (let i = 0; i < (fmDual(w) ? 2 : 1); i++) fmPaintPane(w, el, i); }
}

// envoi de fichiers depuis l'ordinateur (barre de progression réelle)
async function fmUpload(w, el, i, files) {
  const st = fmState(w), p = st.panes[i];
  files = [...files].filter(f => f.size || f.type || /\./.test(f.name)); // ignore les dossiers glissés
  if (!files.length || !p.items || st.busy) return;
  const there = new Set(p.items.map(x => x.name));
  const clash = files.filter(f => there.has(f.name));
  if (clash.length && !confirm(`Déjà présent dans ${p.path} :\n\n${clash.slice(0, 12).map(f => f.name).join('\n')}\n\nRemplacer ?`)) return;
  st.busy = true; fmPaintBar(w, el);
  const total = files.reduce((s, f) => s + f.size, 0);
  let done = 0;
  const errors = [];
  for (const [k, f] of files.entries()) {
    try {
      await new Promise((resolve, reject) => {
        const x = new XMLHttpRequest();
        x.open('PUT', fmUrl(w, '/put', { src: p.src, dir: p.path, name: f.name }));
        x.setRequestHeader('Content-Type', 'application/octet-stream');
        x.upload.onprogress = e => fmJob(el, fmBar(`Envoi vers ${esc(fmName(st, p.src))} : ${esc(p.path)}`, done + e.loaded, total, `${esc(f.name)} (${k + 1}/${files.length}) · ${fmtBytes(done + e.loaded)} / ${fmtBytes(total)}`));
        x.onload = () => { if (x.status < 300) resolve(); else { let m = `Erreur ${x.status}`; try { m = JSON.parse(x.responseText).error || m; } catch { /* réponse non JSON */ } reject(new Error(m)); } };
        x.onerror = () => reject(new Error('Connexion interrompue'));
        x.send(f);
      });
    } catch (e) { errors.push(`${f.name} : ${e.message}`); }
    done += f.size;
  }
  st.busy = false;
  fmJob(el, '');
  if (errors.length) toast(errors.join(' · '), true); else toast(`${files.length} fichier${files.length > 1 ? 's' : ''} envoyé${files.length > 1 ? 's' : ''}`);
  p.sel = new Set(files.map(f => f.name));
  await fmLoad(w, el, i);
  fmRefreshTwin(w, el, i);
}

// ouverture : dossier → on y entre ; fichier → aperçu si possible, sinon téléchargement
function fmOpen(w, el, i, it) {
  const st = fmState(w), p = st.panes[i];
  if (it.dir) return fmCd(w, el, i, fmJoin(p.path, it.name));
  const kind = fmKind(it.name);
  if (!kind) { p.sel = new Set([it.name]); return fmDownload(w); }
  fmPreview(w, el, i, it);
}
async function fmPreview(w, el, i, it) {
  const st = fmState(w), p = st.panes[i];
  const imgs = p.view.filter(x => !x.dir && fmKind(x.name) === 'image');
  let cur = it;
  const src = x => fmUrl(w, '/get', { src: p.src, path: fmJoin(p.path, x.name) });
  const m = modal({ title: it.name, wide: true, body: '<div class="fm-pv"></div>',
    footer: `<span class="muted small fm-pvi" style="margin-right:auto"></span>
      <button class="btn" data-pv="-1" title="Précédente (←)">‹</button><button class="btn" data-pv="1" title="Suivante (→)">›</button>
      <a class="btn" data-pvdl>${fmLic('download')} Télécharger</a><button class="btn primary" data-close2>Fermer</button>` });
  m.el.classList.add('fm-ov');
  const show = async x => {
    cur = x;
    $('h2', m.el).textContent = x.name;
    $('.fm-pvi', m.el).textContent = `${fmtBytes(x.size)} · ${fmDate(x.mtime)}`;
    $('[data-pvdl]', m.el).href = fmUrl(w, '/get', { src: p.src, path: fmJoin(p.path, x.name), dl: '1' });
    const k = fmKind(x.name), box = $('.fm-pv', m.el);
    const nav = k === 'image' && imgs.length > 1;
    $$('[data-pv]', m.el).forEach(b => { b.hidden = !nav; });
    if (k === 'image') box.innerHTML = `<img src="${esc(src(x))}" alt="">`;
    else if (k === 'video') box.innerHTML = `<video src="${esc(src(x))}" controls autoplay playsinline></video>`;
    else if (k === 'audio') box.innerHTML = `<audio src="${esc(src(x))}" controls autoplay></audio>`;
    else if (k === 'pdf') box.innerHTML = `<iframe src="${esc(src(x))}" title="${esc(x.name)}"></iframe>`;
    else {
      box.innerHTML = '<div class="fm-msg"><span class="spin"></span>Chargement…</div>';
      if (x.size > 2e6) { box.innerHTML = `<div class="fm-msg">Fichier texte trop gros pour l'aperçu (${fmtBytes(x.size)}) : télécharge-le.</div>`; return; }
      try {
        const r = await fetch(src(x), { credentials: 'same-origin' });
        if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || `Erreur ${r.status}`);
        const t = await r.text();
        if (cur === x) box.innerHTML = `<pre class="fm-txt">${esc(t)}</pre>`;
      } catch (e) { box.innerHTML = `<div class="fm-msg">⚠ ${esc(e.message)}</div>`; }
    }
  };
  const step = d => { const k = imgs.indexOf(cur); if (k >= 0) show(imgs[(k + d + imgs.length) % imgs.length]); };
  $$('[data-pv]', m.el).forEach(b => b.addEventListener('click', () => step(Number(b.dataset.pv))));
  $('[data-close2]', m.el).onclick = m.close;
  m.el.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); });
  m.el.tabIndex = -1; m.el.focus();
  show(it);
}

function fmSelect(w, el, i, k, e) {
  const st = fmState(w), p = st.panes[i], it = p.view[k];
  if (!it) return;
  if (e?.shiftKey && p.anchor != null) {
    const a = p.view.findIndex(x => x.name === p.anchor);
    const [lo, hi] = a < 0 ? [k, k] : [Math.min(a, k), Math.max(a, k)];
    if (!(e.ctrlKey || e.metaKey)) p.sel = new Set();
    p.view.slice(lo, hi + 1).forEach(x => p.sel.add(x.name));
  } else if (e?.ctrlKey || e?.metaKey || e?.toggle) {
    if (p.sel.has(it.name)) p.sel.delete(it.name); else p.sel.add(it.name);
    p.anchor = it.name;
  } else { p.sel = new Set([it.name]); p.anchor = it.name; }
  fmPaintSel(w, el, i);
  $(`.fm-pane[data-pane="${i}"] .fm-row[data-k="${k}"]`, el)?.scrollIntoView({ block: 'nearest' });
}

function fmBind(w, el) {
  const st = fmState(w);
  const paneOf = t => { const pe = t.closest?.('.fm-pane'); return pe ? Number(pe.dataset.pane) : null; };
  const coarse = matchMedia('(pointer: coarse)');
  el.addEventListener('pointerdown', e => { const i = paneOf(e.target); if (i != null) fmActivate(w, el, i); });
  el.addEventListener('focusin', e => { const i = paneOf(e.target); if (i != null) fmActivate(w, el, i); });
  el.addEventListener('change', e => {
    const s = e.target.closest('[data-fsrc]');
    if (s) { const i = paneOf(s); st.panes[i].src = s.value; fmCd(w, el, i, '/'); fmPaintBar(w, el); return; }
    const all = e.target.closest('[data-fall]');
    if (all) { const p = st.panes[paneOf(all)]; p.sel = all.checked ? new Set(p.view.map(x => x.name)) : new Set(); fmPaintSel(w, el, paneOf(all)); return; }
    const up = e.target.closest('[data-fupload]');
    if (up) { fmUpload(w, el, st.active, up.files); up.value = ''; }
  });
  el.addEventListener('input', e => {
    if (!e.target.matches('[data-fq]')) return;
    const i = paneOf(e.target);
    st.panes[i].q = e.target.value;
    fmPaintPane(w, el, i);
  });
  el.addEventListener('click', e => {
    const t = e.target, i = paneOf(t);
    const op = t.closest('[data-fop]');
    if (op && !op.disabled) {
      const o = op.dataset.fop;
      if (o === 'refresh') { fmLoad(w, el, 0); if (fmDual(w)) fmLoad(w, el, 1); }
      else if (o === 'mkdir') fmMkdir(w, el);
      else if (o === 'upload') $('[data-fupload]', el).click();
      else if (o === 'rename') fmRename(w, el);
      else if (o === 'delete') fmDelete(w, el);
      else if (o === 'download') fmDownload(w);
      else if (o === 'cut') fmClip(w, el, 'cut');
      else if (o === 'paste') fmPaste(w, el);
      else fmTransfer(w, el, o);
      return;
    }
    const sw = t.closest('[data-fsw]');
    if (sw) { fmActivate(w, el, Number(sw.dataset.fsw)); return; }
    const cd = t.closest('[data-fcd]');
    if (cd) { const p = st.panes[i]; fmCd(w, el, i, cd.dataset.fcd === '..' ? fmParent(p.path) : cd.dataset.fcd); return; }
    const so = t.closest('[data-fsort]');
    if (so) { const p = st.panes[i]; if (p.sort === so.dataset.fsort) p.desc = !p.desc; else { p.sort = so.dataset.fsort; p.desc = p.sort !== 'name'; } fmSave(w); fmPaintPane(w, el, i); return; }
    const row = t.closest('.fm-row');
    if (!row) { if (t.closest('.fm-list') && !e.ctrlKey && !e.shiftKey) { st.panes[i].sel = new Set(); fmPaintSel(w, el, i); } return; }
    if (row.dataset.up) { fmCd(w, el, i, fmParent(st.panes[i].path)); return; }
    const k = Number(row.dataset.k);
    if (t.closest('.fm-ck')) { fmSelect(w, el, i, k, { toggle: true, shiftKey: e.shiftKey }); return; }
    // écran tactile : un appui ouvre (la case à cocher sert à sélectionner)
    if (coarse.matches && !e.shiftKey && !e.ctrlKey) { fmOpen(w, el, i, st.panes[i].view[k]); return; }
    fmSelect(w, el, i, k, e);
  });
  el.addEventListener('dblclick', e => {
    const row = e.target.closest('.fm-row');
    if (!row || row.dataset.up || e.target.closest('.fm-ck') || coarse.matches) return;
    const i = paneOf(row);
    fmOpen(w, el, i, st.panes[i].view[Number(row.dataset.k)]);
  });
  el.addEventListener('keydown', e => {
    if (e.target.matches('input, select, textarea') || $('.overlay')) return;
    const i = st.active, p = st.panes[i];
    const cur = p.view.findIndex(x => x.name === p.anchor);
    const k = e.key;
    const go = n => { e.preventDefault(); if (p.view.length) fmSelect(w, el, i, Math.max(0, Math.min(p.view.length - 1, n)), { shiftKey: e.shiftKey }); };
    if (k === 'ArrowDown') go(cur + 1);
    else if (k === 'ArrowUp') go(cur < 0 ? 0 : cur - 1);
    else if (k === 'Home') go(0);
    else if (k === 'End') go(p.view.length - 1);
    else if (k === 'Enter' && p.view[cur]) { e.preventDefault(); fmOpen(w, el, i, p.view[cur]); }
    else if (k === 'Backspace') { e.preventDefault(); if (p.path !== '/') fmCd(w, el, i, fmParent(p.path)); }
    else if (k === 'Tab' && fmDual(w) && !e.shiftKey && !e.ctrlKey) { e.preventDefault(); fmActivate(w, el, 1 - i); $(`.fm-pane[data-pane="${1 - i}"] .fm-list`, el)?.focus(); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'x') { e.preventDefault(); if (p.sel.size) fmClip(w, el, 'cut'); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'c') { e.preventDefault(); if (p.sel.size) fmClip(w, el, 'copy'); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'v') { e.preventDefault(); if (!$('[data-fop=paste]', el).disabled) fmPaste(w, el); }
    else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'a') { e.preventDefault(); p.sel = new Set(p.view.map(x => x.name)); fmPaintSel(w, el, i); }
    else if (k === 'Delete' && !$('[data-fop=delete]', el).disabled) { e.preventDefault(); fmDelete(w, el); }
    else if (k === 'F2' && !$('[data-fop=rename]', el).disabled) { e.preventDefault(); fmRename(w, el); }
    else if (k === 'F5' && fmDual(w)) { e.preventDefault(); if (!$('[data-fop=copy]', el).disabled) fmTransfer(w, el, 'copy'); }
    else if (k === 'F6' && fmDual(w)) { e.preventDefault(); if (!$('[data-fop=move]', el).disabled) fmTransfer(w, el, 'move'); }
    else if (k === 'F7') { e.preventDefault(); fmMkdir(w, el); }
    else if (k === 'Escape' && p.sel.size) { p.sel = new Set(); fmPaintSel(w, el, i); }
    else if (k === 'Escape' && st.clip) { st.clip = null; for (let n = 0; n < (fmDual(w) ? 2 : 1); n++) fmPaintPane(w, el, n); toast('Presse-papiers vidé'); }
  });
  // glisser-déposer : d'une colonne à l'autre (copie ; Maj = déplacement) ou depuis l'ordinateur (envoi)
  el.addEventListener('dragstart', e => {
    const row = e.target.closest?.('.fm-row');
    if (!row || row.dataset.up) return;
    const i = paneOf(row), p = st.panes[i], it = p.view[Number(row.dataset.k)];
    if (!p.sel.has(it.name)) { p.sel = new Set([it.name]); fmPaintSel(w, el, i); }
    e.dataTransfer.setData('application/x-fm', JSON.stringify({ w: w.id, i }));
    e.dataTransfer.effectAllowed = 'copyMove';
  });
  el.addEventListener('dragover', e => {
    const pe = e.target.closest?.('.fm-pane');
    if (!pe) return;
    const types = [...e.dataTransfer.types];
    if (!types.includes('Files') && !types.includes('application/x-fm')) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.shiftKey && types.includes('application/x-fm') ? 'move' : 'copy';
    $$('.fm-pane.drop', el).forEach(x => x !== pe && x.classList.remove('drop'));
    pe.classList.add('drop');
  });
  el.addEventListener('dragleave', e => { const pe = e.target.closest?.('.fm-pane'); if (pe && !pe.contains(e.relatedTarget)) pe.classList.remove('drop'); });
  el.addEventListener('drop', e => {
    const pe = e.target.closest?.('.fm-pane');
    $$('.fm-pane.drop', el).forEach(x => x.classList.remove('drop'));
    if (!pe) return;
    e.preventDefault();
    const to = Number(pe.dataset.pane);
    const fm = e.dataTransfer.getData('application/x-fm');
    if (fm) {
      let d = {};
      try { d = JSON.parse(fm); } catch { return; }
      if (d.w !== w.id || d.i === to) return;
      fmTransfer(w, el, e.shiftKey ? 'move' : 'copy', fmChosen(st.panes[d.i]), d.i);
    } else if (e.dataTransfer.files?.length) fmUpload(w, el, to, e.dataTransfer.files);
  });
}

// hauteur « pleine fenêtre » : le lecteur occupe l'écran sous les onglets
const rdFill = w => (w.type === 'reader' || w.type === 'files') && w.config?.fill !== false;
function rdFillPx() {
  const g = $('#grid');
  const top = g ? g.getBoundingClientRect().top + window.scrollY : 190;
  // téléphone : tout l'écran (on fait défiler l'en-tête), sinon l'espace restant sous les onglets
  return MOBILE.matches ? window.innerHeight - 24 : Math.max(420, window.innerHeight - top - 22);
}
function rdFitAll() {
  if (!GRID) return;
  for (const w of page()?.widgets || []) {
    if (!rdFill(w)) continue;
    const item = $(`.grid-stack-item[gs-id="${w.id}"]`);
    if (item) GRID.update(item, { h: rowsFor(rdFillPx()) });
  }
}
let RD_RESIZE = null;
window.addEventListener('resize', () => { clearTimeout(RD_RESIZE); RD_RESIZE = setTimeout(rdFitAll, 120); });

// ---------- partage d'un article sur les réseaux sociaux (texte modifiable avant publication) ----------
// Deux façons de publier :
// - comptes connectés (Administration → Intégrations) : publication directe, plusieurs réseaux en un clic ;
// - sinon, « Ouvrir » ouvre la fenêtre de publication du réseau avec le texte déjà rempli.
const SHARE_NETS = [
  { key: 'X', opt: 'shareX', label: 'X', max: 280, urlLen: 23, color: '#8b98a5',
    href: t => `https://x.com/intent/tweet?text=${encodeURIComponent(t)}` },
  { key: 'Mastodon', opt: 'shareMastodon', label: 'Mastodon', max: 500, urlLen: 23, color: '#8c8dff',
    href: (t, inst) => (inst ? `https://${inst}/share?text=${encodeURIComponent(t)}` : '') },
  { key: 'Threads', opt: 'shareThreads', label: 'Threads', max: 500, color: '#c9c9c9',
    href: t => `https://www.threads.com/intent/post?text=${encodeURIComponent(t)}` },
  { key: 'Bluesky', opt: 'shareBluesky', label: 'Bluesky', max: 300, color: '#3b9dff',
    href: t => `https://bsky.app/intent/compose?text=${encodeURIComponent(t)}` }
];
const SHARE_DEFAULT = '{titre} - {lien}';
const URL_RE = /https?:\/\/[^\s]+/g;
function shareLen(text, net) {
  // X et Mastodon comptent chaque lien pour 23 caractères ; Bluesky et Threads comptent le texte entier
  const t = net.urlLen ? text.replace(URL_RE, 'x'.repeat(net.urlLen)) : text;
  try { return [...new Intl.Segmenter('fr', { granularity: 'grapheme' }).segment(t)].length; } catch { return [...t].length; }
}
const cleanInstance = v => String(v || '').trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '').toLowerCase();
const shareApply = (tpl, it) => String(tpl || SHARE_DEFAULT).replace(/\\n/g, '\n')
  .replace(/\{titre\}/g, it.title || '').replace(/\{lien\}/g, it.link || '').replace(/\{source\}/g, it.source || '')
  .replace(/[ \t]+\n/g, '\n').trim();
async function shareAccounts(force) {
  if (!canEdit()) return [];
  if (!force && S.shareAcc && Date.now() - S.shareAcc.at < 300000) return S.shareAcc.list;
  try { S.shareAcc = { at: Date.now(), list: await api('/share/accounts') }; } catch { return S.shareAcc?.list || []; }
  return S.shareAcc.list;
}
async function shareDialog(w, it) {
  if (!it) return;
  const c = w.config || {};
  const accounts = await shareAccounts();
  // un réseau apparaît s'il est activé dans les réglages du lecteur ou s'il a un compte connecté
  const nets = SHARE_NETS.map(n => ({ ...n, acc: accounts.filter(a => a.network === n.key) }))
    .filter(n => c[n.opt] !== false || n.acc.length);
  if (!nets.length) { toast('Aucun réseau activé pour le partage (⚙ du lecteur)', true); return; }
  let tpl = c.shareTemplate || SHARE_DEFAULT;
  let base = shareApply(tpl, it);
  const texts = Object.fromEntries(nets.map(n => [n.key, base]));
  const own = new Set(); // réseaux dont le texte a été adapté à part
  let inst = cleanInstance(accounts.find(a => a.network === 'Mastodon' && a.instance)?.instance || localStorageGet('share_mastodon') || c.mastodonInstance);
  let picked;
  try { picked = new Set(JSON.parse(localStorageGet('share_picked') || 'null') || []); } catch { picked = new Set(); }
  if (!localStorageGet('share_picked')) nets.forEach(n => n.acc.forEach(a => picked.add(a.id)));
  const allAcc = nets.flatMap(n => n.acc);
  const accHtml = a => `<label class="share-acc"><input type="checkbox" data-acc="${esc(a.id)}" ${picked.has(a.id) ? 'checked' : ''}>
    <span>${esc(a.handle || a.name)}</span><span class="share-st" data-st="${esc(a.id)}"></span></label>`;
  const m = modal({
    title: 'Partager l\'article',
    body: `<div class="share">
      <div class="share-art">${rdImg(it.image) ? `<img src="${esc(it.image)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}
        <div><b>${esc(it.title)}</b><div class="muted small">${esc(it.source || '')} · <span class="mono">${esc((it.link || '').replace(/^https?:\/\//, '').slice(0, 70))}</span></div></div></div>
      <div class="share-fmt">
        <label>Format<input class="input mono" data-fmt value="${esc(tpl)}" spellcheck="false"></label>
        <div class="share-chips">${['{titre}', '{lien}', '{source}', '\\n'].map(t => `<button type="button" class="chip" data-ins="${t}" title="${t === '\\n' ? 'Retour à la ligne' : 'Insérer'}">${t === '\\n' ? '↵ ligne' : t}</button>`).join('')}
          <span style="flex:1"></span>
          ${canEdit() ? '<button type="button" class="btn sm" data-fmtsave disabled>Enregistrer comme format par défaut</button>' : ''}</div>
      </div>
      <label class="share-main">Texte du message<textarea data-sh="all" rows="4">${esc(base)}</textarea></label>
      <div class="share-nets">${nets.map(n => `
        <div class="share-net" data-net="${n.key}" style="--nc:${n.color}">
          <div class="share-row">
            <span class="share-name">${n.label}</span>
            <span class="share-cnt small" data-cnt></span>
            <button type="button" class="btn sm" data-adapt></button>
            <a class="btn sm share-go" data-go target="_blank" rel="noopener">↗<span class="lbl"> Ouvrir</span></a>
          </div>
          ${n.acc.length ? `<div class="share-accs">${n.acc.map(accHtml).join('')}</div>`
            : `<div class="muted small share-off">Pas de compte connecté : « Ouvrir » pour publier à la main${canEdit() ? ' · <a href="#" data-connect>connecter un compte</a>' : ''}</div>`}
          ${n.key === 'Mastodon' && !n.acc.length ? `<div class="share-inst"><span class="muted small">Instance</span><input class="input" data-inst placeholder="mastodon.social" value="${esc(inst)}"></div>` : ''}
          <textarea data-sh="${n.key}" rows="3" hidden></textarea>
        </div>`).join('')}</div>
    </div>`,
    footer: `<button class="btn" data-copy title="Copier le texte">📋<span class="lbl"> Copier</span></button><span style="flex:1"></span><button class="btn" data-close2>Fermer</button>
      ${allAcc.length ? '<button class="btn primary" data-pub></button>' : ''}`
  });
  const main = $('[data-sh=all]', m.el);
  const fmt = $('[data-fmt]', m.el);
  const pubBtn = $('[data-pub]', m.el);
  let busy = false, done = false;
  const netOfAcc = id => nets.find(n => n.acc.some(a => a.id === id));
  const refresh = () => {
    for (const n of nets) {
      const box = $(`[data-net="${n.key}"]`, m.el);
      const t = texts[n.key];
      const len = shareLen(t, n);
      const cnt = $('[data-cnt]', box);
      cnt.textContent = `${len} / ${n.max}`;
      cnt.className = `share-cnt small ${len > n.max ? 'over' : len > n.max * 0.9 ? 'near' : ''}`;
      const go = $('[data-go]', box);
      const href = n.href(t, inst);
      const bad = !t.trim() || len > n.max || !href;
      go.classList.toggle('disabled', bad);
      if (bad) go.removeAttribute('href'); else go.href = href;
      go.title = !href ? 'Indique d\'abord ton instance Mastodon' : len > n.max ? `Trop long pour ${n.label} : raccourcis le texte` : `Ouvre ${n.label} avec ce texte, pour publier à la main`;
      $('[data-adapt]', box).innerHTML = own.has(n.key) ? '↺<span class="lbl"> Texte commun</span>' : '✎<span class="lbl"> Adapter</span>';
      $('[data-adapt]', box).title = own.has(n.key) ? 'Reprendre le texte commun' : `Texte propre à ${n.label}`;
      box.classList.toggle('too-long', len > n.max);
    }
    if (pubBtn) {
      const sel = allAcc.filter(a => picked.has(a.id));
      const tooLong = sel.filter(a => { const n = netOfAcc(a.id); return shareLen(texts[n.key], n) > n.max; });
      const nNets = new Set(sel.map(a => netOfAcc(a.id).key)).size;
      pubBtn.disabled = busy || !sel.length || !!tooLong.length || !main.value.trim();
      pubBtn.textContent = busy ? 'Publication…' : !sel.length ? (done ? '✓ Publié' : 'Coche au moins un compte')
        : tooLong.length ? `Trop long pour ${[...new Set(tooLong.map(a => netOfAcc(a.id).label))].join(', ')}`
        : `Publier sur ${sel.length > nNets ? `${sel.length} comptes` : nNets > 1 ? `${nNets} réseaux` : netOfAcc(sel[0].id).label}`;
    }
    const sv = $('[data-fmtsave]', m.el);
    if (sv) sv.disabled = (fmt.value || SHARE_DEFAULT) === (c.shareTemplate || SHARE_DEFAULT);
  };
  const setBase = v => { base = v; main.value = v; for (const n of nets) if (!own.has(n.key)) texts[n.key] = v; };
  main.addEventListener('input', () => { for (const n of nets) if (!own.has(n.key)) texts[n.key] = main.value; refresh(); });
  fmt.addEventListener('input', () => { tpl = fmt.value; setBase(shareApply(tpl, it)); refresh(); });
  m.el.addEventListener('input', e => {
    const k = e.target.dataset.sh;
    if (k && k !== 'all') { texts[k] = e.target.value; refresh(); }
    if (e.target.matches('[data-inst]')) { inst = cleanInstance(e.target.value); localStorageSet('share_mastodon', inst); refresh(); }
  });
  m.el.addEventListener('change', e => {
    const id = e.target.dataset.acc;
    if (!id) return;
    if (e.target.checked) picked.add(id); else picked.delete(id);
    localStorageSet('share_picked', JSON.stringify([...picked]));
    refresh();
  });
  m.el.addEventListener('click', async e => {
    const ins = e.target.closest('[data-ins]');
    if (ins) {
      const v = ins.dataset.ins, s0 = fmt.selectionStart ?? fmt.value.length, s1 = fmt.selectionEnd ?? s0;
      fmt.value = fmt.value.slice(0, s0) + v + fmt.value.slice(s1);
      fmt.focus(); fmt.setSelectionRange(s0 + v.length, s0 + v.length);
      fmt.dispatchEvent(new Event('input'));
      return;
    }
    if (e.target.closest('[data-fmtsave]')) {
      w.config = { ...w.config, shareTemplate: fmt.value.trim() || SHARE_DEFAULT };
      try { await savePages(false); toast('Format enregistré pour les prochains partages ✓'); } catch (err) { toast(err.message, true); }
      refresh();
      return;
    }
    if (e.target.closest('[data-connect]')) { e.preventDefault(); m.close(); openAdmin('int'); return; }
    const ad = e.target.closest('[data-adapt]');
    if (ad) {
      const box = ad.closest('[data-net]'), k = box.dataset.net, ta = $('textarea', box);
      if (own.has(k)) { own.delete(k); texts[k] = main.value; ta.hidden = true; }
      else { own.add(k); ta.value = texts[k]; ta.hidden = false; ta.focus(); }
      refresh();
      return;
    }
    const go = e.target.closest('[data-go]');
    if (go?.classList.contains('disabled')) { e.preventDefault(); toast(go.title, true); }
  });
  pubBtn?.addEventListener('click', async () => {
    const sel = allAcc.filter(a => picked.has(a.id));
    if (!sel.length || busy) return;
    busy = true;
    sel.forEach(a => { const st = $(`[data-st="${a.id}"]`, m.el); st.className = 'share-st wait'; st.textContent = 'envoi…'; });
    refresh();
    const desc = (it._ex ?? rdText(it.content)).slice(0, 280);
    try {
      const res = await api('/share/publish', {
        method: 'POST',
        body: { posts: sel.map(a => ({ id: a.id, text: texts[netOfAcc(a.id).key] })), article: { title: it.title, link: it.link, description: desc, image: /^https?:/i.test(it.image || '') ? it.image : '' } }
      });
      let ok = 0;
      for (const r of res) {
        const st = $(`[data-st="${r.id}"]`, m.el);
        if (!st) continue;
        if (r.ok) { ok++; st.className = 'share-st ok'; st.innerHTML = `✓ publié${r.url ? ` · <a href="${esc(safeUrl(r.url))}" target="_blank" rel="noopener">voir ↗</a>` : ''}`; picked.delete(r.id); $(`[data-acc="${r.id}"]`, m.el).checked = false; }
        else { st.className = 'share-st ko'; st.textContent = `✗ ${r.error}`; }
      }
      const ko = res.length - ok;
      done = ok > 0;
      toast(ko ? `${ok} publié${ok > 1 ? 's' : ''}, ${ko} en échec` : `Publié sur ${ok} compte${ok > 1 ? 's' : ''} ✓`, !!ko);
    } catch (err) { toast(err.message, true); sel.forEach(a => { const st = $(`[data-st="${a.id}"]`, m.el); st.className = 'share-st ko'; st.textContent = '✗ non envoyé'; }); }
    busy = false;
    refresh();
  });
  $('[data-copy]', m.el).onclick = async () => {
    try { await navigator.clipboard.writeText(main.value); toast('Texte copié ✓'); }
    catch { main.select(); toast('Sélectionné : Ctrl+C pour copier'); }
  };
  $('[data-close2]', m.el).onclick = m.close;
  refresh();
  main.focus();
  main.setSelectionRange(main.value.length, main.value.length);
}

// ---------- météo : pictogrammes au trait et couleurs de température ----------
function tempColor(t) {
  const stops = [[-10, [110, 160, 255]], [0, [120, 190, 235]], [8, [120, 205, 200]], [15, [130, 215, 150]], [22, [235, 215, 110]], [28, [245, 165, 85]], [35, [235, 95, 85]]];
  if (t <= stops[0][0]) return `rgb(${stops[0][1]})`;
  for (let i = 1; i < stops.length; i++) {
    const [t1, c1] = stops[i];
    const [t0, c0] = stops[i - 1];
    if (t <= t1) {
      const k = (t - t0) / (t1 - t0);
      return `rgb(${c0.map((v, j) => Math.round(v + (c1[j] - v) * k)).join(',')})`;
    }
  }
  return `rgb(${stops.at(-1)[1]})`;
}
function wxIcon(kind, day = true, size = 64) {
  const cloud = (x = 0, y = 0, s = 1, fill = 'none') => `<path transform="translate(${x} ${y}) scale(${s})" d="M18 46h28a11 11 0 0 0 1-22 15 15 0 0 0-28-4 10 10 0 0 0-1 26z" fill="${fill}" stroke="var(--wx-cloud)" stroke-width="${3 / s}" stroke-linejoin="round"/>`;
  const sun = (x, y, r) => `<g stroke="#ffc94a" stroke-width="2.6" stroke-linecap="round" fill="none"><circle cx="${x}" cy="${y}" r="${r}"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(a => {
    const rad = a * Math.PI / 180, r1 = r + 4, r2 = r + 8;
    return `<line x1="${x + r1 * Math.cos(rad)}" y1="${y + r1 * Math.sin(rad)}" x2="${x + r2 * Math.cos(rad)}" y2="${y + r2 * Math.sin(rad)}"/>`;
  }).join('')}</g>`;
  const moon = (x, y, r) => `<path d="M${x + r * 0.35} ${y - r} a${r} ${r} 0 1 0 ${r * 0.9} ${r * 1.55} a${r * 0.8} ${r * 0.8} 0 0 1 ${-r * 0.9} ${-r * 1.55}z" fill="#7cc4f0"/>`;
  const drops = n => [...Array(n)].map((_, i) => `<line x1="${24 + i * 8}" y1="50" x2="${21 + i * 8}" y2="58" stroke="#5aa9ff" stroke-width="2.6" stroke-linecap="round"/>`).join('');
  const flakes = `<g fill="var(--wx-cloud)">${[24, 34, 44].map(x => `<circle cx="${x}" cy="54" r="2.2"/>`).join('')}</g>`;
  let g;
  switch (kind) {
    case 'clear': g = day ? sun(32, 32, 11) : moon(30, 32, 14); break;
    case 'mostly-clear': g = (day ? sun(24, 22, 8) : moon(20, 20, 9)) + cloud(14, 10, 0.75, 'var(--card)'); break;
    case 'partly': g = (day ? sun(22, 20, 8) : moon(18, 16, 9)) + cloud(6, 6, 0.9, 'var(--card)'); break;
    case 'cloudy': g = cloud(0, 2, 1); break;
    case 'fog': g = cloud(0, -4, 1) + [50, 56].map(y => `<line x1="14" y1="${y}" x2="50" y2="${y}" stroke="#9fb3c5" stroke-width="2.6" stroke-linecap="round"/>`).join(''); break;
    case 'drizzle': g = cloud(0, -4, 1) + drops(2); break;
    case 'rain': case 'showers': g = (kind === 'showers' && day ? sun(46, 14, 6) : '') + cloud(0, -4, 1, kind === 'showers' ? 'var(--card)' : 'none') + drops(3); break;
    case 'heavy-rain': g = cloud(0, -4, 1) + drops(4); break;
    case 'snow': g = cloud(0, -4, 1) + flakes; break;
    case 'storm': g = cloud(0, -4, 1) + '<path d="M33 46l-6 9h7l-4 8" fill="none" stroke="#ffc94a" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/>'; break;
    default: g = cloud(0, 2, 1);
  }
  return `<svg class="wxi" width="${size}" height="${size}" viewBox="0 0 64 64" aria-hidden="true">${g}</svg>`;
}

const RENDER = {
  bookmarks: {
    static(w) {
      const c = w.config || {};
      const cats = c.categories || [];
      if (!cats.length) return `<div class="empty">Aucun favori.${canEdit() ? ' Configure ce widget pour en ajouter.' : ''}</div>`;
      const links = cat => (bmAlpha(w) ? [...cat.links].sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base', numeric: true })) : cat.links);
      const dot = l => (c.showStatus !== false && !l.noPing ? `<span class="dot" data-link="${l.id}"></span>` : '');
      const catName = cat => (c.showCats === false ? '' : `<div class="bm-cat">${esc(cat.name)}</div>`);
      const nodrag = S.edit ? ' draggable="false"' : '';
      if (c.style === 'liste') {
        return `<div class="bm-cols">${cats.map(cat => `
          <div data-bmcat="${cat.id}">${catName(cat)}
          ${links(cat).map(l => `<a class="bm-link" data-tile="${l.id}" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener" title="${esc(l.url)}"${nodrag}>
            ${iconHtml(l.icon, l.name, l.url)}<span class="app-name">${esc(l.name)}</span>${dot(l)}</a>`).join('')}
          </div>`).join('')}</div>`;
      }
      return cats.map(cat => `
        <div class="bm-section">${catName(cat)}
        <div class="apps" data-bmcat="${cat.id}">${links(cat).map(l => `
          <a class="app-tile" data-tile="${l.id}" href="${esc(safeUrl(l.url))}" target="_blank" rel="noopener" title="${esc(l.url)}"${nodrag}>
            <div class="app-ico">${iconHtml(l.icon, l.name, l.url)}</div>
            <div class="app-txt"><div class="app-name">${esc(l.name)}</div>
            <div class="app-url">${esc(l.desc || l.url.replace(/^https?:\/\//, '').replace(/\/$/, ''))}</div></div>
            ${dot(l)}
          </a>`).join('')}</div></div>`).join('');
    },
    bind: bmBindDrag,
    dyn(data, w, el) {
      for (const [id, s] of Object.entries(data.status || {})) {
        const d = $(`[data-link="${id}"]`, el);
        if (d) {
          d.className = 'dot ' + (s.online ? 'up' : 'down');
          d.title = s.online ? `En ligne · HTTP ${s.status} · ${s.ms} ms` : `Hors ligne${s.error ? ' · ' + s.error : ''}`;
        }
        $(`[data-tile="${id}"]`, el)?.classList.toggle('is-down', !s.online);
      }
      return undefined;
    }
  },

  // bandeau compact : CPU, RAM, disque, température… d'une ou plusieurs machines, sur une ligne
  sysbar: {
    dyn(d, w) {
      const c = w.config || {};
      const ms = (d.machines || []);
      if (!ms.length) return '<div class="empty">Aucune machine joignable</div>';
      const sel = c.items || 'CPU · RAM · Disque · Température';
      const all = /^Tout/.test(sel);
      const want = k => all || sel.includes(k);
      const libre = c.memMode !== 'Espace utilisé';
      const warn = Number(c.warn) || 75, crit = Number(c.crit) || 90, tmax = Number(c.tempMax) || 100;
      const lvl = p => (p >= crit ? 'crit' : p >= warn ? 'warn' : '');
      const item = (icon, val, lbl, p, title) => `<div class="sb-item ${lvl(p)}" title="${esc(title || '')}">
        <span class="lic" style="--i:url('/icons/lucide/${icon}.svg')"></span>
        <div class="sb-txt"><div class="sb-top"><b>${val}</b><span>${lbl}</span></div><div class="sb-bar"><i style="width:${Math.max(0, Math.min(100, p ?? 0))}%"></i></div></div></div>`;
      const rows = ms.map(m => {
        if (m.offline) return `<div class="sb-row"><span class="sb-name">${esc(m.name)}</span><span class="small" style="color:var(--bad)"><span class="dot down"></span> Hors ligne${m.error ? ` · ${esc(m.error)}` : ''}</span></div>`;
        const out = [];
        if (want('CPU') && m.cpu?.percent != null) out.push(item('cpu', `${Math.round(m.cpu.percent)} %`, 'CPU', m.cpu.percent, m.load ? `Charge ${m.load.map(x => Number(x).toFixed(2)).join(' · ')}` : ''));
        if (want('RAM') && m.mem?.percent != null) {
          const tot = m.mem.total, used = m.mem.used ?? (tot ? tot * m.mem.percent / 100 : null);
          const v = tot ? fmtBytes(libre ? tot - used : used) : `${Math.round(libre ? 100 - m.mem.percent : m.mem.percent)} %`;
          out.push(item('memory-stick', v, libre ? 'Libre' : 'RAM', m.mem.percent, tot ? `RAM : ${fmtBytes(used)} utilisés sur ${fmtBytes(tot)}` : ''));
        }
        if (want('GPU')) for (const g of m.gpus || []) if (g.util != null) out.push(item('gpu', `${Math.round(g.util)} %`, 'GPU', g.util, [g.name, g.temp != null ? `${g.temp} °C` : '', g.memPercent != null ? `VRAM ${Math.round(g.memPercent)} %` : ''].filter(Boolean).join(' · ')));
        if (want('Disque')) {
          const fs = m.fs || [];
          const f = (c.disk && fs.find(x => x.mount === c.disk.trim())) || fs.find(x => x.mount === '/mnt/user') || fs.find(x => x.mount === '/') || fs[0];
          if (f) out.push(item('hard-drive', fmtBytes(libre ? f.total - f.used : f.used), libre ? 'Libre' : 'Disque', f.percent, `${f.mount} : ${fmtBytes(f.used)} utilisés sur ${fmtBytes(f.total)} (${Math.round(f.percent)} %)`));
        }
        if (want('Température')) {
          const ts = (m.temps || []).filter(t => t.value != null);
          const t = ts.find(x => /package|tctl|tdie|cpu/i.test(x.label)) || ts.sort((a, b) => b.value - a.value)[0];
          if (t) out.push(item('thermometer', `${Math.round(t.value)} °C`, 'Température', t.value / tmax * 100, ts.map(x => `${x.label} ${Math.round(x.value)} °C`).join(' · ')));
        }
        if (want('Réseau') && m.net) out.push(item('arrow-down-up', `↓ ${fmtSpeed(m.net.rx)}`, `↑ ${fmtSpeed(m.net.tx)}`, null, 'Débit réseau'));
        if (want('charge') && m.load) out.push(item('activity', Number(m.load[0]).toFixed(2), 'Charge', m.cpu?.cores ? m.load[0] / m.cpu.cores * 100 : null, `Charge sur 1, 5 et 15 min : ${m.load.map(x => Number(x).toFixed(2)).join(' · ')}`));
        const nom = ms.length > 1 || c.showName ? `<span class="sb-name" title="${esc(m.name)}">${esc(m.name)}</span>` : '';
        return `<div class="sb-row">${nom}${out.join('') || '<span class="muted small">Aucune mesure disponible</span>'}</div>`;
      });
      return `<div class="sb-wrap">${rows.join('')}</div>`;
    }
  },
  machine: {
    bind(w, el) {
      // acquittement des alertes SMART
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-sack]');
        if (!b) return;
        const d = S.cache[w.id];
        if (!d?.integrationId) return;
        const clear = b.dataset.sack === 'clear';
        const disks = (d.disks || []).filter(k => Object.keys(k.counters || {}).length).map(k => ({ key: k.ackKey, counters: k.counters }));
        if (!clear && !confirm(`Acquitter les alertes SMART de ${disks.length} disque(s) ?\n\nElles seront masquées tant qu'aucun compteur n'augmente. Les alertes graves (test SMART en échec, disque qui ne répond plus) restent toujours affichées.`)) return;
        try {
          await api('/smart-ack', { method: 'POST', body: { integrationId: d.integrationId, disks, clear } });
          toast(clear ? 'Alertes SMART réaffichées' : 'Alertes SMART acquittées ✓');
          loadWidget(w);
        } catch (err) { toast(err.message, true); }
      });
      // mises à jour Home Assistant : installer / ignorer depuis le widget
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-upd]');
        if (!b) return;
        e.preventDefault();
        const ask = (S.updAsk ||= {});
        const op = b.dataset.upd;
        if (op === 'apt-ask' || op === 'apt-cancel') {
          (S.aptAsk ||= {})[w.id] = op === 'apt-ask' ? b.dataset.apt : null;
          if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
          return;
        }
        if (op === 'apt-go') {
          S.aptAsk[w.id] = null;
          $$('[data-upd]', el).forEach(x => { x.disabled = true; });
          try {
            const r = await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'apt', aptOp: b.dataset.apt, integrationId: b.dataset.int || undefined } });
            toast(r.queued ? 'Mise à jour envoyée : l\'agent la lancera à son prochain contact' : 'Mise à jour apt lancée ✓');
          } catch (err) { toast(err.message, true); }
          setTimeout(() => loadWidget(w), 1500);
          return;
        }
        if (op === 'all-ask' || op === 'all-cancel') {
          (S.updAllAsk ||= {})[w.id] = op === 'all-ask';
          ask[w.id] = null;
          if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
          return;
        }
        if (op === 'all-go') {
          const picked = $$('[data-upd-pick]', el).filter(c => c.checked).map(c => c.dataset.updPick);
          const backup = !!$('[data-upd-backup]', el)?.checked;
          const all = (S.cache[w.id]?.updates || []).filter(u => picked.includes(u.entity));
          if (!all.length) { toast('Rien de coché', true); return; }
          // ordre : le reste, puis Supervisor, OS et enfin Core
          const rank = u => (!isHaSelf(u) ? 0 : /supervisor/.test(u.entity) ? 1 : /operating_system|_os_/.test(u.entity) ? 2 : 3);
          all.sort((a, c) => rank(a) - rank(c));
          S.updAllAsk[w.id] = false;
          $$('[data-upd]', el).forEach(x => { x.disabled = true; });
          let ok = 0; const fails = [];
          for (const u of all) {
            (S.updBusy ||= {})[u.entity] = Date.now();
            if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
            try {
              await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'install', backup: backup && isHaSelf(u) && u.canBackup, entity: u.entity, integrationId: b.dataset.int || undefined } });
              ok++;
            } catch (err) { fails.push(`${u.name} : ${err.message}`); delete S.updBusy[u.entity]; }
          }
          toast(fails.length ? `${ok} lancée(s), ${fails.length} échec(s) — ${fails[0]}` : `${ok} mise(s) à jour lancée(s) ✓`, !!fails.length);
          setTimeout(() => loadWidget(w), 1500);
          return;
        }
        if (op === 'ask' || op === 'cancel') {
          ask[w.id] = op === 'ask' ? b.dataset.entity : null;
          if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
          return;
        }
        ask[w.id] = null;
        $$('[data-upd]', el).forEach(x => { x.disabled = true; });
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: op === 'skip' ? 'skip' : 'install', backup: op === 'backup', entity: b.dataset.entity, integrationId: b.dataset.int || undefined } });
          toast(op === 'skip' ? 'Version ignorée' : 'Installation lancée ✓');
          (S.updBusy ||= {})[b.dataset.entity] = Date.now();
        } catch (err) { toast(err.message, true); }
        setTimeout(() => loadWidget(w), 1500);
      });
    },
    dyn(d, w) {
      if (d.offline) return '<div class="m-head"><div class="small" style="display:flex;align-items:center;gap:8px;color:var(--bad)"><span class="dot down"></span>Hors ligne</div></div>';
      const c = w.config || {};
      const rows = [
        d.cpu?.percent != null ? bar('CPU', d.cpu.percent) : '',
        d.mem?.percent != null ? bar('RAM', d.mem.percent, d.mem.total ? `${fmtBytes(d.mem.used)}` : pct(d.mem.percent)) : '',
        ...(d.gpus || []).map(g => bar('GPU', g.util, pct(g.util))),
        ...(d.fs || []).slice(0, 2).map(f => bar(f.mount.length > 7 ? '…' + f.mount.slice(-6) : f.mount, f.percent))
      ].join('');
      const kv = [
        d.net ? `<span>↓ <b>${fmtSpeed(d.net.rx)}</b></span><span>↑ <b>${fmtSpeed(d.net.tx)}</b></span>` : '',
        d.load ? `<span class="muted">Charge <b>${d.load.map(x => Number(x).toFixed(2)).join(' · ')}</b></span>` : '',
        ...(d.temps || []).slice(0, 3).map(t => `<span>🌡 ${esc(t.label)} <b>${Math.round(t.value)} °C</b></span>`),
        ...(d.gpus || []).map(g => `<span class="muted">${esc(g.name)}${g.temp != null ? ` <b>${g.temp} °C</b>` : ''}${g.memPercent != null ? ` · VRAM <b>${Math.round(g.memPercent)} %</b>` : ''}${g.enc != null ? ` · enc <b>${g.enc} %</b> · déc <b>${g.dec} %</b>` : ''}</span>`)
      ].join('');
      let disks = '';
      if (c.showDisks !== false && d.disks?.length) {
        disks = `<div class="section-lbl">Disques · SMART</div><div class="chips">${d.disks.map(k => `
          <span class="chip ${k.standby ? 'sleep' : k.health}" title="${esc([k.model, k.hours != null ? `${k.hours} h de fonctionnement` : '', k.wear != null ? `usure ${k.wear} %` : '', k.standby ? 'en veille (non réveillé pour la lecture SMART)' : '', ...(k.notes || [])].filter(Boolean).join(' · '))}">
            ${k.standby ? '💤' : k.health === 'ok' ? '●' : k.health === 'unknown' ? '○' : '⚠'} ${esc(k.name)}${k.temp && !k.standby ? ` · ${k.temp}°` : ''}
          </span>`).join('')}</div>`;
        const issues = d.disks.filter(k => k.notes?.length);
        if (issues.length) disks += issues.map(k => `<div class="w-warn">⚠ ${esc(k.name)} : ${esc(k.notes.join(', '))}</div>`).join('');
        // acquittement : masque les alertes tant qu'aucun compteur n'augmente
        const ackable = issues.filter(k => Object.keys(k.counters || {}).length);
        if (canEdit() && d.integrationId && (ackable.length || d.smartAcked)) {
          disks += `<div class="smart-ack">
            ${ackable.length ? `<button class="btn sm" data-sack="ack" title="Masque ces alertes tant qu'aucun compteur n'augmente (les alertes graves restent affichées)">✓ Acquitter</button>` : ''}
            ${d.smartAcked ? `<span class="muted small">${d.smartAcked} disque(s) avec alertes acquittées</span> <button class="btn sm link" data-sack="clear">Réafficher</button>` : ''}
          </div>`;
        }
      } else if (c.showDisks !== false && d.smartAvailable === false) {
        disks = '<div class="muted small" style="margin-top:8px">SMART indisponible (Glances doit tourner en root avec accès aux disques).</div>';
      }
      const sec = (d.updates || []).filter(u => u.security).length;
      let upd = d.updates?.length ? `
        <details class="upd"><summary>${d.updates.length} mise(s) à jour disponible(s)${sec ? ` <span class="chip fail" style="margin-left:4px">🔒 ${sec} sécurité</span>` : ''}</summary>
        ${d.apt ? aptBar(d, w) : updAll(d, w)}<ul>${d.updates.map(u => updItem(u, w, d)).join('')}</ul></details>`
        : (d.updates ? '<div class="muted small" style="margin-top:10px">✓ Système à jour</div>' : '');
      upd = aptJobBox(d) + upd;
      if (d.imageUpdates) upd += `<div class="w-warn">⬆ ${d.imageUpdates} conteneur(s) avec une image plus récente disponible</div>`;
      if ((d.fs || []).length > 2) {
        upd += `<details class="upd store"><summary>Stockage (${d.fs.length} volumes)</summary>${d.fs.map(f => bar(f.mount.length > 12 ? '…' + f.mount.slice(-11) : f.mount, f.percent, `${fmtBytes(f.used)} / ${fmtBytes(f.total)}`)).join('')}</details>`;
      }
      return `
        <div class="m-head">
          <div class="small muted" style="display:flex;align-items:center;gap:8px"><span class="dot up" title="En ligne"></span>${d.name && d.name !== w.title ? `<b style="color:var(--text)">${esc(d.name)}</b> · ` : ''}${esc(d.os || '')}</div>
          <div class="muted small">${d.uptime ? `⏱ ${esc(d.uptime)}` : ''}</div>
        </div>
        ${rows}<div class="kv">${kv}</div>${disks}${upd}`;
    }
  },

  docker: {
    query: w => (S.dockLive?.[w.id] ? '?live=1' : ''),
    static: w => `<div class="toolbar"><input class="input" data-filter placeholder="Filtrer (nom, image, hôte)…" style="flex:1;min-width:180px">
      <label class="small muted"><input type="checkbox" data-stopped ${w.config?.onlyStopped ? 'checked' : ''}> Arrêtés uniquement</label>
      <label class="small muted"><input type="checkbox" data-upd-only> Mises à jour uniquement</label></div>`,
    bind(w, el) {
      const f = S.filters[w.id] ||= { q: '', stopped: !!w.config?.onlyStopped, upd: false, ...dockSort(w) };
      const inp = $('[data-filter]', el), chk = $('[data-stopped]', el), upd = $('[data-upd-only]', el);
      inp.value = f.q; chk.checked = f.stopped; upd.checked = f.upd;
      const re = () => S.cache[w.id] && paintWidget(w, S.cache[w.id]);
      inp.addEventListener('input', () => { f.q = inp.value.toLowerCase(); re(); });
      chk.addEventListener('change', () => { f.stopped = chk.checked; re(); });
      upd.addEventListener('change', () => { f.upd = upd.checked; re(); });
      el.addEventListener('click', async e => {
        // tri par colonne (mémorisé sur l'appareil)
        const th = e.target.closest('[data-sort]');
        if (th) {
          const k = th.dataset.sort;
          f.dir = f.sort === k ? -f.dir : 1; f.sort = k;
          localStorageSet('hd_dsort_' + w.id, JSON.stringify({ sort: f.sort, dir: f.dir }));
          return re();
        }
        // vérifier maintenant les mises à jour sur toutes les machines du widget
        if (e.target.closest('[data-dcheck]')) {
          const checks = (S.cache[w.id]?.checks || []).filter(x => x.canCheck);
          (S.dockCheck ||= {})[w.id] = Date.now();
          re();
          const res = await Promise.allSettled(checks.map(x => api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'check', integrationId: x.integrationId } })));
          const ko = res.filter(r => r.status === 'rejected');
          toast(ko.length ? `Vérification refusée sur ${ko.length} machine(s) : ${ko[0].reason.message}` : `Vérification lancée sur ${checks.length} machine(s)`, !!ko.length);
          (S.dockLive ||= {})[w.id] = true;
          setTimeout(() => loadWidget(w), 2500);
          return;
        }
        // mise à jour de l'image : un conteneur ou tous
        const u = e.target.closest('[data-cupd]');
        if (u) {
          const all = (S.cache[w.id]?.containers || []);
          const targets = u.dataset.cupd === 'all'
            ? all.filter(c => c.imageUpdate && c.canUpdate && !jobActive(c) && !/mondashboard-agent|homedash-agent/.test(c.image))
                .sort((a, b) => /mondashboard/.test(a.image) - /mondashboard/.test(b.image))
            : all.filter(c => c.id === u.dataset.cid);
          if (!targets.length) return;
          const msg = targets.length === 1
            ? `Mettre à jour « ${targets[0].name} » (${targets[0].host}) ?\n\nLa nouvelle image est téléchargée puis le conteneur est recréé avec la même configuration (volumes, ports, réseaux, variables). En cas d'échec, l'ancien est remis en place.`
            : `Mettre à jour ${targets.length} conteneurs ?\n\n${targets.map(c => `• ${c.name} (${c.host})`).join('\n')}\n\nChaque machine les traite un par un. En cas d'échec, l'ancien conteneur est remis en place.`;
          if (!confirm(msg)) return;
          u.disabled = true;
          let ok = 0; const fails = [];
          for (const c of targets) {
            try { await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { integrationId: c.integrationId, containerId: c.id, op: 'update' } }); ok++; c.job = { state: 'queued', at: new Date().toISOString() }; }
            catch (err) { fails.push(`${c.name} : ${err.message}`); }
          }
          toast(fails.length ? `${ok} lancée(s), ${fails.length} refusée(s) — ${fails[0]}` : `${ok} mise(s) à jour lancée(s) : suivi dans la colonne État`, !!fails.length);
          (S.dockLive ||= {})[w.id] = true;
          re();
          setTimeout(() => loadWidget(w), 2000);
          return;
        }
        const b = e.target.closest('[data-op]');
        if (!b) {
          const x = e.target.closest('[data-dkx]');
          if (x && !e.target.closest('button, a, .dkm-det')) {
            const open = (S.dkOpen ||= {})[w.id] ||= new Set();
            open.has(x.dataset.dkx) ? open.delete(x.dataset.dkx) : open.add(x.dataset.dkx);
            re();
          }
          return;
        }
        const verb = { start: 'Démarrer', stop: 'Arrêter', restart: 'Redémarrer' }[b.dataset.op];
        if (b.dataset.op !== 'start' && !confirm(`${verb} le conteneur « ${b.dataset.name} » ?`)) return;
        const row = b.closest('tr, .dkm-row');
        $$('[data-op]', row).forEach(x => { x.disabled = true; });
        const st = $('.st-cell', row);
        if (st) st.innerHTML = `<span class="st-restarting">◌ <span class="small">${{ start: 'Démarrage', stop: 'Arrêt', restart: 'Redémarrage' }[b.dataset.op]} en cours…</span></span>`;
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { integrationId: b.dataset.int, containerId: b.dataset.cid, op: b.dataset.op } });
          toast(`${b.dataset.name} : ${{ start: 'démarré', stop: 'arrêté', restart: 'redémarré' }[b.dataset.op]} ✓`);
        } catch (err) { toast(err.message, true); }
        delete S.cache[w.id];
        loadWidget(w);
      });
    },
    dyn(d, w) {
      const f = S.filters[w.id] || { q: '', stopped: false, upd: false, ...dockSort(w) };
      const all = d.containers || [];
      const running = all.filter(c => c.state === 'running').length;
      const outdated = all.filter(c => c.imageUpdate).length;
      const updatable = all.filter(c => c.imageUpdate && c.canUpdate && !jobActive(c) && !/mondashboard-agent|homedash-agent/.test(c.image)).length;
      // tri : clé choisie, puis hôte, puis nom
      const ST = { running: 0, restarting: 1, paused: 2, created: 3, exited: 4, dead: 5 };
      const val = {
        host: c => c.host.toLowerCase(), name: c => c.name.toLowerCase(),
        update: c => (jobActive(c) ? 0 : c.imageUpdate ? 1 : c.imageUpdate === false ? 2 : 3),
        state: c => (jobActive(c) ? -1 : ST[c.state] ?? 9)
      }[f.sort] || (c => c.host);
      const cmp = (a, b) => { const x = val(a), y = val(b); return x < y ? -1 : x > y ? 1 : 0; };
      const list = all.filter(c => (!f.stopped || c.state !== 'running') && (!f.upd || c.imageUpdate || jobActive(c))
        && (!f.q || `${c.name} ${c.image} ${c.host}`.toLowerCase().includes(f.q)))
        .sort((a, b) => cmp(a, b) * f.dir || a.host.localeCompare(b.host) || a.name.localeCompare(b.name));
      const th = (k, label) => `<th data-sort="${k}" class="sortable ${f.sort === k ? 'on' : ''}" title="Trier">${label}${f.sort === k ? (f.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`;
      // suivi des mises à jour en cours : on rafraîchit vite tant qu'il y en a
      // vérification des images : état par machine
      const checks = d.checks || [];
      const since = S.dockCheck?.[w.id] || 0;
      const checking = checks.some(x => x.running) || (since && Date.now() - since < 300e3 && checks.some(x => x.canCheck && !(Date.parse(x.at || 0) > since)));
      if (since && !checking) S.dockCheck[w.id] = 0;
      const newest = Math.max(0, ...checks.map(x => Date.parse(x.at || 0) || 0));
      const ago = t => { const m = Math.round((Date.now() - t) / 60e3); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.round(m / 60)} h`; };
      const checkInfo = checking ? `<span class="small" style="color:var(--accent)">⏳ Vérification en cours (${esc(checks.filter(x => x.running || !(Date.parse(x.at || 0) > since)).map(x => x.host).join(', '))})…</span>`
        : newest ? `<span class="small muted" title="${esc(checks.map(x => `${x.host} : ${x.at ? new Date(x.at).toLocaleString('fr-FR') : 'jamais'}`).join('\n'))}">vérifié ${ago(newest)}</span>` : '';
      (S.dockLive ||= {})[w.id] = all.some(jobActive) || checking;
      if (S.dockLive[w.id]) { clearTimeout(S.dockPoll?.[w.id]); (S.dockPoll ||= {})[w.id] = setTimeout(() => loadWidget(w), 4000); }
      const jobCell = c => {
        const j = c.job; if (!j) return '';
        const age = Date.now() - Date.parse(j.at || 0);
        if (j.state === 'queued') return '<span class="st-restarting">◌ <span class="small">En attente de mise à jour…</span></span>';
        if (j.state === 'pulling') return '<span class="st-restarting">⬇ <span class="small">Téléchargement de l\'image…</span></span>';
        if (j.state === 'recreating') return '<span class="st-restarting">♻ <span class="small">Recréation du conteneur…</span></span>';
        if (j.state === 'error' && age < 30 * 60e3) return `<span class="st-exited" title="${esc(j.error || '')}">✗ <span class="small">Échec de la mise à jour</span></span><div class="small muted ellip" style="max-width:260px" title="${esc(j.error || '')}">${esc(j.error || '')}</div>`;
        if (j.state === 'done' && age < 15 * 60e3) return `<div class="small" style="color:var(--ok)">✓ ${j.note ? esc(j.note) : 'mis à jour'}</div>`;
        return '';
      };
      const updChip = c => {
        if (!c.imageUpdate || jobActive(c)) return '';
        return c.canUpdate && canEdit() && !/mondashboard-agent|homedash-agent/.test(c.image)
          ? `<button class="chip warn chip-btn" data-cupd="one" data-cid="${c.id}" title="Mettre à jour ce conteneur">⬆ MAJ</button>`
          : `<span class="chip warn" style="margin-right:6px" title="${/mondashboard-agent|homedash-agent/.test(c.image) ? 'Mets à jour l\'agent depuis sa stack (Dockhand)' : 'Nouvelle version disponible'}">⬆ MAJ</span>`;
      };
      const actions = c => (c.canAct && canEdit() && !jobActive(c) ? `
        <span style="white-space:nowrap">${c.state === 'running'
          ? `<button class="iconbtn" data-op="restart" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}" title="Redémarrer">↻</button>
             <button class="iconbtn" data-op="stop" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}" title="Arrêter">■</button>`
          : `<button class="iconbtn" data-op="start" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}" title="Démarrer">▶</button>`}</span>` : '');
      const noActs = canEdit() && all.length && !all.some(c => c.canAct)
        ? '<div class="help" style="margin-bottom:8px">Actions indisponibles sur ces sources. Pour démarrer / arrêter / redémarrer, installe l\'agent Mon dashboard sur la machine (⚙ Paramètres → Intégrations → Agent Mon dashboard) avec « Autoriser start / stop / restart », puis sélectionne-le dans ce widget.</div>' : '';
      const head = `${noActs}
        <div class="dk-sum muted small"><span>${all.length} conteneur(s) · <span class="st-running">${running} actif(s)</span> · <span class="st-exited">${all.length - running} arrêté(s)</span>${outdated ? ` · <span style="color:var(--warn)">⬆ ${outdated} image(s) à mettre à jour</span>` : ''}</span>
          <span class="dk-act">${checkInfo}
          ${canEdit() && checks.some(x => x.canCheck) ? `<button class="btn sm" data-dcheck ${checking ? 'disabled' : ''} title="Interroge les registres maintenant${checks.some(x => x.unraid) ? ' ; sur Unraid, lance aussi « Check for Updates »' : ''}">⟳ Vérifier les mises à jour</button>` : ''}
          ${updatable > 1 && canEdit() ? `<button class="btn sm" data-cupd="all">⬆ Tout mettre à jour (${updatable})</button>` : ''}</span></div>`;
      // téléphone : liste compacte (hôte, conteneur, état) ; un appui déplie image, détails et boutons
      if (MOBILE.matches) {
        const open = (S.dkOpen ||= {})[w.id] ||= new Set();
        const stLbl = { running: 'actif', exited: 'arrêté', restarting: 'redémarre', paused: 'en pause', created: 'créé', dead: 'mort' };
        const jobLbl = { queued: 'en attente', pulling: 'téléchargement', recreating: 'recréation' };
        const mActs = c => (c.canAct && canEdit() && !jobActive(c) ? (c.state === 'running'
          ? `<button class="btn sm" data-op="restart" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}">↻ Redémarrer</button>
             <button class="btn sm" data-op="stop" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}">■ Arrêter</button>`
          : `<button class="btn sm" data-op="start" data-cid="${c.id}" data-int="${c.integrationId}" data-name="${esc(c.name)}">▶ Démarrer</button>`) : '');
        return `${head}
        <div class="dkm-sort"><span class="muted small">Tri</span>${[['host', 'Hôte'], ['name', 'Nom'], ['update', 'MAJ'], ['state', 'État']].map(([k, l]) => `<button class="btn sm ${f.sort === k ? 'on' : ''}" data-sort="${k}">${l}${f.sort === k ? (f.dir > 0 ? ' ▲' : ' ▼') : ''}</button>`).join('')}</div>
        <div class="dkm">${list.map(c => { const o = open.has(c.id); const act = jobActive(c); return `
          <div class="dkm-row ${o ? 'open' : ''}" data-dkx="${c.id}">
            <div class="dkm-main"><span class="host-pill">${esc(c.host)}</span>
              <b class="dkm-n"><span>${esc(c.name)}</span>${c.imageUpdate && !act ? '<i class="dkm-up" title="Mise à jour disponible">⬆</i>' : ''}</b>
              <span class="dkm-st st-cell ${act ? 'st-restarting' : `st-${esc(c.state)}`}">● <span class="small">${act ? esc(jobLbl[c.job.state] || 'en cours') : esc(stLbl[c.state] || c.state)}</span></span>
              <span class="dkm-chev">›</span></div>
            ${o ? `<div class="dkm-det">
              <div class="mono small muted dkm-img">${esc(c.image)}</div>
              <div class="small muted">${esc(c.status)}</div>${jobCell(c)}
              <div class="dkm-acts">${updChip(c)}${mActs(c)}</div></div>` : ''}
          </div>`; }).join('') || '<div class="empty">Aucun conteneur</div>'}</div>`;
      }
      return `${head}
        <div style="overflow-x:auto"><table class="tbl">
          <thead><tr>${th('host', 'Hôte')}${th('name', 'Conteneur')}${th('update', 'Image / MAJ')}${th('state', 'État')}<th></th></tr></thead>
          <tbody>${list.map(c => `<tr>
            <td><span class="host-pill">${esc(c.host)}</span></td>
            <td><b>${esc(c.name)}</b></td>
            <td class="ellip muted mono" title="${esc(c.image)}${c.imageUpdate ? ' — nouvelle version disponible' : ''}">${updChip(c)}${esc(c.image)}</td>
            <td class="st-cell st-${esc(c.state)}">${jobActive(c) ? jobCell(c) : `● <span class="small">${esc(c.status)}</span>${jobCell(c)}`}</td>
            <td style="text-align:right">${actions(c)}</td></tr>`).join('')
            || '<tr><td colspan="5" class="empty">Aucun conteneur</td></tr>'}</tbody>
        </table></div>`;
    }
  },

  media: {
    dyn(d) {
      const s = d.sessions || [];
      if (!s.length) return '<div class="empty">Rien en lecture pour le moment 🍿</div>';
      return s.map(x => `
        <div class="sess">
          <div class="srv ${x.server}" title="${esc(x.serverName)}">${x.server === 'plex' ? 'P' : 'J'}</div>
          <div class="meta">
            <div class="t">${x.state === 'paused' ? '⏸ ' : '▶ '}${esc(x.title)} <span class="muted" style="font-weight:400">${esc(x.subtitle)}</span></div>
            <div class="small muted">${esc(x.user)} · ${esc(x.device)}</div>
            <div class="bar"><i style="width:${x.progress}%"></i></div>
          </div>
          <span class="tag ${x.method === 'Transcodage' ? 'tc' : ''}">${esc(x.method)}</span>
        </div>`).join('');
    }
  },

  torrents: {
    static: () => (canEdit() ? `
      <form class="add-row" data-add>
        <input class="input" name="magnet" placeholder="Lien magnet ou URL .torrent… (ou glisse un .torrent ici)">
        <label class="btn" title="Envoyer un ou plusieurs fichiers .torrent (ou glisse-les sur le widget)">📎<input type="file" accept=".torrent,application/x-bittorrent" multiple hidden name="file"></label>
        <button class="btn primary add-plus" type="submit" title="Ajouter le torrent" aria-label="Ajouter le torrent"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
      </form>` : ''),
    bind(w, el) {
      S.tor ||= {};
      const repaint = () => { if (S.cache[w.id]) paintWidget(w, S.cache[w.id]); };
      el.addEventListener('change', e => {
        const c = e.target.closest('[data-tor-sel]');
        const sel = torSel(w);
        if (c) { sel.all = false; sel.ask = false; c.checked ? sel.set.add(c.dataset.torSel) : sel.set.delete(c.dataset.torSel); repaint(); return; }
        if (e.target.closest('[data-tor-selall]')) {
          const list = S.cache[w.id]?.torrents || [];
          sel.ask = false; sel.all = false;
          if (e.target.checked) list.forEach(t => sel.set.add(t.hash)); else sel.set.clear();
          repaint();
        }
      });
      el.addEventListener('click', async e => {
        if (e.target.closest('.tor-chk')) { e.stopPropagation(); return; } // la case ne déplie pas la ligne
        const bk = e.target.closest('[data-tor-bulk]');
        if (bk) {
          const sel = torSel(w), k = bk.dataset.torBulk;
          if (k === 'none') { sel.set.clear(); sel.all = false; sel.ask = false; return repaint(); }
          if (k === 'all') { sel.all = true; return repaint(); }
          if (k === 'ask') { sel.ask = true; return repaint(); }
          if (k === 'cancel') { sel.ask = false; return repaint(); }
          const d = S.cache[w.id] || {};
          const op = k.startsWith('del') ? 'delete' : k;
          const body = { op, integrationId: d.integrationId || undefined, ...(sel.all ? { all: true } : { hashes: [...sel.set] }), ...(op === 'delete' ? { deleteFiles: k === 'del-files' } : {}) };
          const n = sel.all ? (d.total ?? 0) : sel.set.size;
          $$('[data-tor-bulk]', el).forEach(b => { b.disabled = true; });
          try {
            await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body });
            toast(op === 'delete' ? `${n} torrent${n > 1 ? 's' : ''} supprimé${n > 1 ? 's' : ''}${k === 'del-files' ? ', fichiers compris' : ' (fichiers conservés)'}` : op === 'pause' ? `${n} torrent${n > 1 ? 's' : ''} en pause` : `${n} torrent${n > 1 ? 's' : ''} repris`);
            if (op === 'delete') { sel.set.clear(); sel.all = false; S.tor[w.id] = null; }
            sel.ask = false;
          } catch (err) { toast(err.message, true); }
          setTimeout(() => loadWidget(w), 600);
          return;
        }
        const op = e.target.closest('[data-tor-op]');
        if (op) {
          e.stopPropagation();
          op.disabled = true;
          try {
            await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: op.dataset.torOp, hash: op.dataset.hash, integrationId: op.dataset.int || undefined } });
            toast(op.dataset.torOp === 'pause' ? 'Torrent mis en pause' : 'Torrent repris');
          } catch (err) { toast(err.message, true); }
          setTimeout(() => loadWidget(w), 600);
          return;
        }
        const ask = e.target.closest('[data-tor-ask]');
        if (ask) { (S.torDel ||= {})[w.id] = ask.dataset.torAsk; if (S.cache[w.id]) paintWidget(w, S.cache[w.id]); return; }
        const del = e.target.closest('[data-tor-del]');
        if (del) {
          (S.torDel ||= {})[w.id] = null;
          if (del.dataset.torDel === 'cancel') { if (S.cache[w.id]) paintWidget(w, S.cache[w.id]); return; }
          $$('[data-tor-del]', el).forEach(b => { b.disabled = true; });
          try {
            await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'delete', hash: del.dataset.hash, deleteFiles: del.dataset.torDel === 'files', integrationId: del.dataset.int || undefined } });
            toast(del.dataset.torDel === 'files' ? 'Torrent et fichiers supprimés' : 'Torrent retiré (fichiers conservés)');
            S.tor[w.id] = null;
          } catch (err) { toast(err.message, true); }
          setTimeout(() => loadWidget(w), 500);
          return;
        }
        const row = e.target.closest('[data-tor-toggle]');
        if (row) {
          (S.torDel ||= {})[w.id] = null;
          const h = row.dataset.torToggle;
          S.tor[w.id] = S.tor[w.id] === h ? null : h;
          if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
        }
      });
      const form = $('[data-add]', el);
      if (!form) return;
      const send = async (body, quiet) => {
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'add', ...body } });
          if (!quiet) toast('Torrent ajouté ✓');
          form.reset();
          setTimeout(() => loadWidget(w), 1000);
          return true;
        } catch (e) { toast(e.message, true); return false; }
      };
      const readB64 = file => new Promise((ok, ko) => { const rd = new FileReader(); rd.onload = () => ok(rd.result.split(',')[1]); rd.onerror = ko; rd.readAsDataURL(file); });
      // glisser-déposer : fichiers .torrent (un ou plusieurs) ou lien magnet / URL sur tout le widget
      const card = el.closest('.widget') || el;
      const wantDrop = e => [...(e.dataTransfer?.types || [])].some(t => t === 'Files' || t === 'text/uri-list' || t === 'text/plain');
      let depth = 0;
      card.addEventListener('dragenter', e => { if (!wantDrop(e)) return; e.preventDefault(); depth++; card.classList.add('tor-drop'); });
      card.addEventListener('dragover', e => { if (!wantDrop(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; });
      card.addEventListener('dragleave', () => { if (--depth <= 0) { depth = 0; card.classList.remove('tor-drop'); } });
      card.addEventListener('drop', async e => {
        if (!wantDrop(e)) return;
        e.preventDefault(); depth = 0; card.classList.remove('tor-drop');
        const files = [...(e.dataTransfer.files || [])];
        if (files.length) {
          const tor = files.filter(f => /\.torrent$/i.test(f.name) || f.type === 'application/x-bittorrent');
          if (!tor.length) return toast('Dépose un fichier .torrent (ou un lien magnet)', true);
          let ok = 0;
          for (const f of tor) if (await send({ fileBase64: await readB64(f), fileName: f.name }, true)) ok++;
          if (ok) toast(ok > 1 ? `${ok} torrents ajoutés ✓` : 'Torrent ajouté ✓');
          if (tor.length < files.length) toast(`${files.length - tor.length} fichier(s) ignoré(s) : ce ne sont pas des .torrent`, true);
          return;
        }
        const txt = (e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain') || '').split(/\r?\n/).map(x => x.trim()).filter(x => x && !x.startsWith('#'));
        const links = txt.filter(x => /^(magnet:\?|https?:\/\/)/i.test(x));
        if (!links.length) return toast('Lien magnet ou URL .torrent attendu', true);
        let ok = 0;
        for (const m of links) if (await send({ magnet: m }, true)) ok++;
        if (ok) toast(ok > 1 ? `${ok} torrents ajoutés ✓` : 'Torrent ajouté ✓');
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const m = form.magnet.value.trim();
        if (m) send({ magnet: m });
      });
      form.file.addEventListener('change', async () => {
        const files = [...form.file.files];
        let ok = 0;
        for (const f of files) if (await send({ fileBase64: await readB64(f), fileName: f.name }, true)) ok++;
        if (ok) toast(ok > 1 ? `${ok} torrents ajoutés ✓` : 'Torrent ajouté ✓');
      });
    },
    dyn(d, w) {
      if (d.offline) return '<div class="w-err">qBittorrent injoignable</div>';
      S.tor ||= {};
      const open = S.tor[w.id];
      const conn = { connected: '<span class="st-running">● Connecté</span>', firewalled: '<span class="st-paused">● Derrière un pare-feu</span>', disconnected: '<span class="st-exited">● Déconnecté</span>' }[d.connection] || '';
      const list = d.torrents || [];
      const active = list.filter(t => !isPaused(t.state) && t.progress < 100).length;
      const sel = torSel(w);
      queueMicrotask(() => $$('[data-tor-selall][data-mixed]').forEach(x => { x.indeterminate = true; }));
      // garder seulement les torrents encore présents
      const here = new Set(list.map(t => t.hash));
      for (const h of [...sel.set]) if (!here.has(h)) sel.set.delete(h);
      const total = d.total ?? list.length;
      if (sel.all && !list.length) sel.all = false;
      const n = sel.all ? total : sel.set.size;
      const allShown = list.length > 0 && list.every(t => sel.set.has(t.hash));
      const bar = canEdit() && n ? (sel.ask ? `<div class="tor-bulk ask">
          <span>Supprimer <b>${n === total && (sel.all || allShown) ? `les ${n}` : n} torrent${n > 1 ? 's' : ''}</b> ?</span>
          <button type="button" class="btn sm" data-tor-bulk="del-keep">Garder les fichiers</button>
          <button type="button" class="btn sm danger" data-tor-bulk="del-files">Supprimer aussi les fichiers</button>
          <button type="button" class="btn sm" data-tor-bulk="cancel">Annuler</button></div>`
        : `<div class="tor-bulk">
          <span><b>${n}</b> sélectionné${n > 1 ? 's' : ''}${sel.all ? ' (tous, y compris ceux non affichés)' : ''}</span>
          ${!sel.all && allShown && total > list.length ? `<button type="button" class="btn sm link" data-tor-bulk="all">Sélectionner les ${total} torrents</button>` : ''}
          <span class="sp"></span>
          <button type="button" class="btn sm" data-tor-bulk="pause">⏸ Pause</button>
          <button type="button" class="btn sm" data-tor-bulk="resume">▶ Reprendre</button>
          <button type="button" class="btn sm danger" data-tor-bulk="ask">🗑 Supprimer</button>
          <button type="button" class="btn sm" data-tor-bulk="none" title="Tout désélectionner">✕</button></div>`) : '';
      return `
        <div class="speeds">${canEdit() && list.length ? `<input type="checkbox" class="tor-chk" data-tor-selall ${allShown || sel.all ? 'checked' : ''} ${n && !allShown && !sel.all ? 'data-mixed' : ''} title="Tout sélectionner" aria-label="Tout sélectionner">` : ''}
          <span>↓ <b>${fmtSpeed(d.dl)}</b></span><span>↑ <b>${fmtSpeed(d.ul)}</b></span><span class="small">${conn}</span>
          <span class="muted small" style="margin-left:auto">${total > list.length ? `${list.length} affichés sur ${total}` : `${list.length} torrent(s)`} · ${active} en cours</span></div>
        ${bar}
        <div class="tor-list">${list.map(t => torRow(t, open === t.hash, d.integrationId, open === t.hash && S.torDel?.[w.id] === t.hash, sel.all || sel.set.has(t.hash))).join('') || `<div class="empty">Aucun torrent${canEdit() ? ' · glisse un fichier .torrent ou un lien magnet ici pour l\'ajouter' : ''}</div>`}</div>`;
    }
  },

  karakeep: {
    query(w) { return `?v=${kkState(w).view}`; },
    bind(w, el) {
      const st = kkState(w);
      el.addEventListener('click', e => {
        const v = e.target.closest('[data-kv]');
        if (v) {
          if (v.dataset.kv === st.view) return;
          Object.assign(st, { view: v.dataset.kv, items: [], ids: new Set(), cont: null, ready: false });
          localStorageSet(`kk_${w.id}`, st.view);
          kkPaint(w, el);
          loadWidget(w);
          return;
        }
        const dn = e.target.closest('[data-kdens]');
        if (dn) {
          st.compact = dn.dataset.kdens === '1';
          localStorageSet(`kk_c_${w.id}`, st.compact ? '1' : '0');
          const list = $('.kk-list', el);
          if (list) list.scrollTop = 0;
          kkPaint(w, el);
          return;
        }
        const a = e.target.closest('[data-kact]');
        if (a) { e.preventDefault(); e.stopPropagation(); kkAct(w, el, st.items[Number(a.dataset.k)], a.dataset.kact); return; }
        const row = e.target.closest('.kk-item');
        if (!row || e.ctrlKey || e.metaKey || e.button === 1 || w.config?.openInPage === false) return; // Ctrl+clic : nouvel onglet
        e.preventDefault();
        kkReader(w, el, st.items[Number(row.dataset.kk)]);
      });
    },
    dyn(d, w, el) {
      const st = kkState(w);
      if (d.view && d.view !== st.view) return undefined; // réponse d'une ancienne vue
      if (d.offline) { $('.w-dyn', el).innerHTML = `<div class="w-err">Karakeep injoignable</div>${errorsHtml(d.errors)}`; fitWidget(w.id); return undefined; }
      st.list = d.list || null;
      st.web = d.web || '';
      const items = d.items || [];
      if (!st.ready) { st.items = items; st.ids = new Set(items.map(i => i.id)); st.cont = d.continuation || null; }
      else {
        // rafraîchissement : nouveaux articles en tête, état (archivé, favori) mis à jour pour les autres
        const byId = new Map(items.map(i => [i.id, i]));
        const fresh = items.filter(i => !st.ids.has(i.id));
        fresh.forEach(i => st.ids.add(i.id));
        st.items = [...fresh, ...st.items.map(i => byId.get(i.id) || i)];
      }
      st.ready = true;
      kkPaint(w, el, d.errors);
      return undefined;
    }
  },

  rss: {
    // les articles sont gardés côté navigateur pour pouvoir défiler et charger la suite
    st(w) {
      S.rss ||= {};
      return (S.rss[w.id] ||= { items: [], ids: new Set(), cont: null, loading: false, queue: new Map(), scroll: 0 });
    },
    dyn(d, w, el) {
      const st = RENDER.rss.st(w);
      // rafraîchissement : nouveaux articles en tête, les articles déjà chargés sont conservés
      const fresh = (d.items || []).filter(i => !st.ids.has(i.id || i.link));
      fresh.forEach(i => st.ids.add(i.id || i.link));
      if (!st.items.length) { st.items = d.items || []; st.cont = d.continuation || null; }
      else {
        st.items = [...fresh, ...st.items];
        const byId = new Map((d.items || []).map(i => [i.id || i.link, i]));
        st.items = st.items.map(i => (byId.has(i.id || i.link) ? { ...byId.get(i.id || i.link), read: i.read || byId.get(i.id || i.link).read } : i));
      }
      rssPaint(w, el, d.errors);
      return undefined;
    }
  },

  files: {
    bind(w, el) { fmBind(w, el); },
    dyn(d, w, el) {
      const st = fmState(w);
      st.machines = d.machines || [];
      if (!canEdit()) return '<div class="empty">Connecte-toi pour parcourir les fichiers.</div>';
      if (!st.machines.length) return '<div class="empty">Aucune machine WebDAV liée à cet explorateur. Ajoute-en dans ⚙ Paramètres → Intégrations (WebDAV), puis coche-les dans le ⚙ de l\'explorateur.</div>';
      // machine retirée du widget : la colonne passe sur une machine encore liée
      st.panes.forEach((p, i) => {
        if (st.machines.some(m => m.id === p.src)) return;
        Object.assign(p, { src: (st.machines[i] || st.machines[0]).id, path: '/', items: null, sel: new Set(), err: '' });
      });
      const dyn = $('.w-dyn', el);
      const sig = `${st.machines.map(m => m.id + m.name).join('|')}|${fmDual(w)}|${w.title}`;
      if (st.sig === sig && $('.fm', dyn)) return undefined; // rafraîchissement périodique : rien à refaire
      st.sig = sig;
      dyn.innerHTML = fmShell(w);
      const n = fmDual(w) ? 2 : 1;
      if (n === 1) st.active = 0;
      for (let i = 0; i < n; i++) { fmPaintPane(w, el, i); fmLoad(w, el, i); }
      return undefined;
    }
  },

  reader: {
    query(w) {
      const st = rdState(w);
      return `?s=${encodeURIComponent(st.stream)}&f=${st.filter}`;
    },
    bind(w, el) {
      rdKeys();
      const st = rdState(w);
      // un Karakeep connecté fait apparaître le bouton « Lire plus tard »
      if (canEdit() && S.readLater === undefined) {
        S.readLater = null;
        api('/readlater').then(r => { S.readLater = r || null; if (r && st.ready) rdPaint(w, el, ['list', 'view']); }).catch(() => {});
      }
      el.addEventListener('input', e => {
        if (!e.target.matches('[data-rq]')) return;
        st.q = e.target.value;
        rdPaint(w, el, ['list']);
      });
      el.addEventListener('click', async e => {
        const t = e.target;
        const star = t.closest('[data-rstar]');
        if (star) { e.stopPropagation(); rdStar(w, el, st.items[Number(star.dataset.rstar)]); return; }
        const lt = t.closest('[data-rlater]');
        if (lt) { e.stopPropagation(); rdLater(w, el, st.items[Number(lt.dataset.rlater)]); return; }
        const sh = t.closest('[data-rshare]');
        if (sh) { e.stopPropagation(); shareDialog(w, st.items[Number(sh.dataset.rshare)]); return; }
        const s = t.closest('[data-rs]');
        if (s) { if (s.dataset.rs !== st.stream || st.side) rdSwitch(w, el, { stream: s.dataset.rs }); return; }
        const tw = t.closest('[data-rtw]');
        if (tw) {
          const id = tw.dataset.rtw;
          if (st.collapsed.has(id)) st.collapsed.delete(id); else st.collapsed.add(id);
          rdSave(w);
          rdPaint(w, el, ['side']);
          return;
        }
        const sf = t.closest('[data-rsf]');
        if (sf) { st.sideUnread = sf.dataset.rsf === 'unread'; rdSave(w); rdPaint(w, el, ['side']); return; }
        const dn = t.closest('[data-rdens]');
        if (dn) {
          const c = dn.dataset.rdens === '1';
          if (c === !!st.compact) return;
          // garder sous les yeux l'article sélectionné (ou le premier visible) en changeant d'affichage
          const list = $('.rd-list', el);
          const top0 = list.getBoundingClientRect().top;
          const anchor = list.scrollTop > 0 ? ($('.rd-item.sel', list) || [...$$('.rd-item', list)].find(x => x.getBoundingClientRect().bottom > top0)) : null;
          const k = anchor?.dataset.rk, delta = anchor ? anchor.getBoundingClientRect().top - top0 : 0;
          st.compact = c;
          rdSave(w);
          rdPaint(w, el, ['bar', 'list']);
          const again = k != null && $(`.rd-item[data-rk="${k}"]`, list);
          if (again) list.scrollTop += again.getBoundingClientRect().top - top0 - Math.max(0, Math.min(delta, list.clientHeight - 40));
          else list.scrollTop = 0;
          return;
        }
        const f = t.closest('[data-rf]');
        if (f) { if (f.dataset.rf !== st.filter) rdSwitch(w, el, { filter: f.dataset.rf }); return; }
        const row = t.closest('.rd-item');
        if (row) { rdOpen(w, el, st.items[Number(row.dataset.rk)], false); return; }
        const b = t.closest('[data-rb]');
        if (!b) return;
        const it = st.items.find(i => i.id === st.sel);
        switch (b.dataset.rb) {
          case 'back': st.sel = null; $('.rd', el).classList.remove('reading'); rdPaint(w, el, ['view']); $$('.rd-item.sel', el).forEach(x => x.classList.remove('sel')); break;
          case 'star': rdStar(w, el, it); break;
          case 'toggle': if (it) { rdMark(w, el, [it], !it.read); rdPaint(w, el, ['view']); } break;
          case 'prev': rdStep(w, el, -1); break;
          case 'more': rdMore(w, el); break;
          case 'share': shareDialog(w, it); break;
          case 'later': rdLater(w, el, it); break;
          case 'next': rdStep(w, el, 1); break;
          case 'refresh': await rdFlush(w); loadWidget(w); break;
          case 'side': st.side = !st.side; $('.rd', el).classList.toggle('side-open', st.side); break;
          case 'readvis': {
            // uniquement les articles affichés dans la liste (recherche comprise)
            const items = rdVisible(st).map(([i]) => i).filter(i => !i.read);
            rdMark(w, el, items, true);
            await rdFlush(w);
            rdPaint(w, el, ['list']);
            toast(`${items.length} article(s) marqué(s) comme lu${items.length > 1 ? 's' : ''} ✓`);
            break;
          }
          case 'readall': {
            const name = rdStreamName(st);
            if (!confirm(`Marquer comme lus tous les articles de « ${name} » ?`)) return;
            try {
              await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'readall', integrationId: st.intId, stream: st.stream, ts: st.loadedAt } });
              st.items.forEach(i => { i.read = true; });
              toast(`« ${name} » : tout est lu ✓`);
              loadWidget(w);
            } catch (err) { toast(`FreshRSS : ${err.message}`, true); }
            break;
          }
        }
      });
    },
    dyn(d, w, el) {
      const st = rdState(w);
      if (d.stream && (d.stream !== st.stream || d.filter !== st.filter)) return undefined; // réponse d'un ancien filtre
      if (d.offline) { $('.w-dyn', el).innerHTML = `<div class="w-err">FreshRSS injoignable</div>${errorsHtml(d.errors)}`; return undefined; }
      st.intId = d.integrationId;
      if (d.tree) st.tree = d.tree;
      st.loadedAt = d.loadedAt || st.loadedAt;
      const items = d.items || [];
      const first = !st.ready;
      if (first) {
        st.items = items; st.ids = new Set(items.map(i => i.id)); st.cont = d.continuation || null;
      } else {
        // rafraîchissement : les nouveaux articles arrivent en tête, ceux déjà chargés gardent leur état local
        const fresh = items.filter(i => !st.ids.has(i.id));
        fresh.forEach(i => st.ids.add(i.id));
        const desc = w.config?.order !== 'Plus anciens d\'abord';
        st.items = desc ? [...fresh, ...st.items] : [...st.items, ...fresh];
      }
      st.ready = true;
      rdPaint(w, el, first ? 'all' : ['bar', 'side', 'list']);
      const er = $('.rd-errs', el);
      if (er) er.innerHTML = errorsHtml(d.errors);
      return undefined;
    }
  },

  calendar: {
    // état par widget : vue (liste / mois), mois affiché, jour sélectionné
    state(w) {
      if (!S.cal) S.cal = {};
      if (!S.cal[w.id]) {
        const now = new Date();
        S.cal[w.id] = {
          view: localStorageGet(`cal_view_${w.id}`) || (w.config?.view === 'mois' ? 'month' : 'list'),
          month: new Date(now.getFullYear(), now.getMonth(), 1),
          sel: calKey(now)
        };
      }
      return S.cal[w.id];
    },
    query(w) {
      const st = RENDER.calendar.state(w);
      if (st.view !== 'month') return '';
      const { from, to } = monthRange(st.month);
      return `?from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    },
    static: w => `<div class="cal-switch" role="tablist">
        <button type="button" class="btn sm" data-cv="list">Liste</button>
        <button type="button" class="btn sm" data-cv="month">Mois</button>
      </div>`,
    bind(w, el) {
      const st = RENDER.calendar.state(w);
      const sync = () => $$('[data-cv]', el).forEach(b => b.classList.toggle('on', b.dataset.cv === st.view));
      sync();
      el.addEventListener('click', e => {
        const v = e.target.closest('[data-cv]');
        if (v && v.dataset.cv !== st.view) {
          st.view = v.dataset.cv;
          localStorageSet(`cal_view_${w.id}`, st.view);
          sync();
          $('.w-dyn', el).innerHTML = '<div class="skeleton"></div>';
          loadWidget(w);
          return;
        }
        const nav = e.target.closest('[data-cnav]');
        if (nav) {
          const n = nav.dataset.cnav;
          const now = new Date();
          st.month = n === 'today' ? new Date(now.getFullYear(), now.getMonth(), 1)
            : new Date(st.month.getFullYear(), st.month.getMonth() + (n === 'next' ? 1 : -1), 1);
          if (n === 'today') st.sel = calKey(now);
          loadWidget(w);
          return;
        }
        const day = e.target.closest('[data-day]');
        if (day) {
          st.sel = day.dataset.day;
          if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
        }
      });
    },
    dyn(d, w) {
      const st = RENDER.calendar.state(w);
      return st.view === 'month' ? calMonth(d.events || [], st) : calList(d.events || []);
    }
  },

  umami: {
    dyn(d, w) {
      if (d.empty) return '<div class="empty">Choisis une intégration Umami dans ⚙.</div>';
      const cfg = w.config || {};
      let sites = (d.sites || []).slice();
      if (cfg.hideEmpty) sites = sites.filter(x => x.visitors || x.pageviews);
      const sort = cfg.sort || 'Visiteurs';
      sites.sort(sort === 'Nom' ? (a, b) => a.name.localeCompare(b.name, 'fr')
        : sort === 'Vues' ? (a, b) => b.pageviews - a.pageviews : (a, b) => b.visitors - a.visitors || b.pageviews - a.pageviews);
      if (!sites.length) return '<div class="empty">Aucun site.</div>';
      const sum = k => sites.reduce((t, x) => t + (x[k] || 0), 0);
      const hasPrev = sites.some(x => x.prevVisitors != null);
      const sumPrev = k => sites.reduce((t, x) => t + (x[k] || 0), 0);
      const delta = (now, prev) => {
        if (prev == null) return '';
        if (!prev) return now ? '<span class="um-d up">nouveau</span>' : '';
        const p = Math.round(((now - prev) / prev) * 100);
        return p ? `<span class="um-d ${p > 0 ? 'up' : 'down'}">${p > 0 ? '▲' : '▼'} ${Math.abs(p)} %</span>` : '<span class="um-d">=</span>';
      };
      const n = v => Number(v || 0).toLocaleString('fr-FR');
      const dur = s => s == null ? '–' : s < 60 ? `${s} s` : `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}`;
      const spark = arr => {
        if (!arr || arr.length < 2) return '<span class="um-spark"></span>';
        const max = Math.max(1, ...arr), W = 100, H = 26;
        const pts = arr.map((v, i) => `${(i / (arr.length - 1) * W).toFixed(1)},${(H - 1 - v / max * (H - 3)).toFixed(1)}`);
        return `<svg class="um-spark" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><polygon points="0,${H} ${pts.join(' ')} ${W},${H}" fill="var(--accent-soft)"/><polyline points="${pts.join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>`;
      };
      const hue = str => [...str].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) % 360, 7);
      const online = sites.reduce((t, x) => t + (x.active || 0), 0);
      return `
        <div class="um-sum">
          <div><b>${n(sum('visitors'))}</b><span>visiteurs ${hasPrev ? delta(sum('visitors'), sumPrev('prevVisitors')) : ''}</span></div>
          <div><b>${n(sum('pageviews'))}</b><span>vues ${hasPrev ? delta(sum('pageviews'), sumPrev('prevPageviews')) : ''}</span></div>
          ${cfg.showActive !== false ? `<div><b class="um-live">${online ? '<i></i>' : ''}${n(online)}</b><span>en ligne</span></div>` : ''}
          <div class="um-per muted small">${esc((d.period || '24 heures').toLowerCase())} · ${sites.length} site(s)</div>
        </div>
        <div class="um-tbl"><div class="um-head"><span>Site</span>${cfg.showChart !== false ? '<span class="um-c-sp">Vues</span>' : ''}<span class="num">Visiteurs</span><span class="num">Vues</span><span class="num um-c-b">Rebond</span></div>
        <div class="um-list">${sites.map(x => `
          <a class="um-row" href="${esc(x.link)}" target="_blank" rel="noopener" title="Visites : ${n(x.visits)} · durée moyenne : ${dur(x.avgTime)}${x.error ? ' · ' + esc(x.error) : ''}">
            <span class="um-site">
              <span class="um-ava" style="background:hsl(${hue(x.domain || x.name)} 55% 45%)">${esc((x.name || '?').trim()[0]?.toUpperCase() || '?')}</span>
              <span class="um-nm"><b>${esc(x.name)}</b>${x.active ? `<span class="um-on" title="${x.active} visiteur(s) en ce moment"><i></i>${x.active}</span>` : ''}<small>${esc(x.domain)}</small></span>
            </span>
            ${cfg.showChart !== false ? spark(x.series) : ''}
            <span class="num"><b>${n(x.visitors)}</b>${delta(x.visitors, x.prevVisitors)}</span>
            <span class="num">${n(x.pageviews)}</span>
            <span class="num um-c-b">${x.bounce == null ? '–' : x.bounce + ' %'}</span>
          </a>`).join('')}</div></div>`;
    }
  },
  search: {
    static: w => {
      const cfg = w.config || {};
      const cur = srchEngine(w);
      const list = srchEngines(cfg);
      const eng = cfg.switcher !== false && list.length > 1
        ? `<details class="srch-eng"><summary title="Moteur : ${esc(cur)} (cliquer pour changer)">${srchIcon(cur)}</summary><div class="srch-menu">${list.map(e => `<button type="button" class="srch-mi ${e === cur ? 'on' : ''}" data-eng="${esc(e)}">${srchIcon(e)}<span>${esc(e)}</span></button>`).join('')}</div></details>`
        : `<span class="srch-eng srch-eng1" title="${esc(cur)}">${srchIcon(cur)}</span>`;
      return `<form class="srch" data-srch autocomplete="off" role="search">
        ${eng}<input type="search" name="q" placeholder="${esc(cfg.placeholder || `Rechercher avec ${cur}…`)}" enterkeyhint="search" spellcheck="false" aria-label="Rechercher">
        <button class="srch-go" title="Rechercher">${symHtml('lucide:search')}</button>
        <div class="srch-sug" hidden></div></form>`;
    },
    bind(w, el, rebind) {
      const cfg = w.config || {};
      const f = $('[data-srch]', el), inp = f.q, box = $('.srch-sug', f);
      let items = [], sel = -1, timer, seq = 0;
      const close = () => { box.hidden = true; sel = -1; };
      const go = url => { close(); if (S.dash?.settings?.linkTarget === 'same') location.href = url; else window.open(url, '_blank', 'noopener'); };
      const search = q => { const u = srchUrl(w, q); if (u) { go(u); inp.value = ''; } else toast('Adresse du moteur de recherche à configurer (⚙ du widget)', true); };
      const draw = () => {
        box.innerHTML = items.map((x, i) => `<button type="button" class="srch-it ${i === sel ? 'on' : ''}" data-i="${i}">${x.html}</button>`).join('');
        box.hidden = !items.length;
      };
      const refresh = async () => {
        const q = inp.value.trim(), my = ++seq;
        if (!q) { items = []; return close(); }
        const out = [];
        if (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(q) && !/\s/.test(q)) {
          const url = /^https?:\/\//i.test(q) ? q : 'https://' + q;
          out.push({ go: url, html: `${symHtml('lucide:globe')}<span>Aller sur <b>${esc(q)}</b></span>` });
        }
        if (cfg.bookmarks !== false) {
          const ql = q.toLowerCase();
          srchLinks().filter(l => `${l.name} ${l.desc || ''} ${l.url}`.toLowerCase().includes(ql)).slice(0, 4)
            .forEach(l => out.push({ go: safeUrl(l.url), html: `<span class="srch-bm">${iconHtml(l.icon, l.name, l.url)}</span><span>${esc(l.name)}<small>${esc(l.url.replace(/^https?:\/\//, ''))}</small></span><em>favori</em>` }));
        }
        items = out; sel = -1; draw();
        if (cfg.suggest === false) return;
        try {
          const sug = await api(`/search/suggest?p=${encodeURIComponent(pageOf(w))}&w=${encodeURIComponent(w.id)}&e=${encodeURIComponent(srchEngine(w))}&q=${encodeURIComponent(q)}`);
          if (my !== seq) return; // une autre frappe a eu lieu entre-temps
          items = [...out, ...sug.filter(x => x.toLowerCase() !== q.toLowerCase()).slice(0, 7).map(x => ({ q: x, html: `${symHtml('lucide:search')}<span>${esc(x)}</span>` }))];
          draw();
        } catch { /* suggestions indisponibles */ }
      };
      inp.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(refresh, 140); });
      inp.addEventListener('focus', () => { if (items.length) draw(); });
      inp.addEventListener('keydown', e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          if (!items.length) return;
          e.preventDefault();
          // -1 = le texte saisi ; on boucle de la dernière ligne vers le champ
          sel = e.key === 'ArrowDown' ? (sel + 1 >= items.length ? -1 : sel + 1) : (sel - 1 < -1 ? items.length - 1 : sel - 1);
          draw();
        } else if (e.key === 'Escape') { close(); inp.blur(); }
      });
      f.addEventListener('submit', e => {
        e.preventDefault();
        const it = items[sel];
        if (it) return it.go ? go(it.go) : search(it.q);
        const q = inp.value.trim();
        if (q) search(q);
      });
      box.addEventListener('mousedown', e => e.preventDefault()); // garde le focus dans le champ
      box.addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (!b) return; const it = items[+b.dataset.i]; it.go ? go(it.go) : search(it.q); });
      inp.addEventListener('blur', () => setTimeout(close, 120));
      // changement de moteur (mémorisé sur cet appareil)
      if (!rebind) el.addEventListener('click', e => {
        const b = e.target.closest('[data-eng]'); if (!b) return;
        localStorageSet('hd_eng_' + w.id, b.dataset.eng);
        const st = $('.w-static', el); if (st) st.innerHTML = RENDER.search.static(w);
        RENDER.search.bind(w, el, true);
        $('[data-srch] input', el)?.focus();
      });
      if (cfg.slash !== false && !SRCH_SLASH) {
        SRCH_SLASH = true;
        document.addEventListener('keydown', e => {
          if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable || $('.modal')) return;
          const i = $('[data-srch] input'); if (!i) return;
          e.preventDefault(); i.focus();
        });
      }
    }
  },

  title: {
    static: w => {
      const c = { size: 'Moyenne', align: 'Gauche', line: true, ...(w.config || {}) };
      const cls = { Petite: 's', Moyenne: 'm', Grande: 'l' }[c.size] || 'm';
      const al = { Gauche: 'left', Centre: 'center', Droite: 'right' }[c.align] || 'left';
      return `<div class="tbar tsz-${cls} ${c.line ? 'tbar-line' : ''}" style="text-align:${al}">
        <div class="tbar-t">${c.icon ? `<span class="tbar-i">${symHtml(c.icon)}</span>` : ''}${esc(w.title)}</div>
        ${c.subtitle ? `<div class="tbar-s">${esc(c.subtitle)}</div>` : ''}</div>`;
    }
  },
  notes: {
    static: w => `
      <div class="note-view">
        ${canEdit() ? '<button class="iconbtn note-edit" data-note="edit" title="Modifier la note">✎</button>' : ''}
        <div class="md">${(w.config?.content || '').trim() ? md(w.config.content) : `<div class="empty">Note vide.${canEdit() ? ' Clique sur ✎ pour écrire.' : ''}</div>`}</div>
      </div>
      <div class="note-editor hidden">
        <div class="toolbar note-bar">
          <button type="button" class="btn sm on" data-note="write">Écrire</button>
          <button type="button" class="btn sm" data-note="preview">Aperçu</button>
          <span style="flex:1"></span>
          <button type="button" class="btn sm" data-note="cancel">Annuler</button>
          <button type="button" class="btn sm primary" data-note="save">Enregistrer</button>
        </div>
        <textarea class="note-src mono" spellcheck="true" title="Markdown · Ctrl+S pour enregistrer · Échap pour annuler" placeholder="# Titre&#10;&#10;- [ ] une tâche&#10;- **gras**, *italique*, \`code\`, [lien](https://…)"></textarea>
        <div class="md note-preview hidden"></div>
      </div>`,
    bind(w, el) {
      const body = $('.w-body', el);
      const view = $('.note-view', el), editor = $('.note-editor', el);
      const ta = $('.note-src', el), prev = $('.note-preview', el);
      $('.w-dyn', el).remove();
      const save = async content => {
        try {
          const r = await api(`/widgets/${pageOf(w)}/${w.id}/note`, { method: 'PUT', body: { content } });
          w.config = { ...(w.config || {}), content, updatedAt: r.updatedAt };
          $('.md', view).innerHTML = content.trim() ? md(content) : '<div class="empty">Note vide. Clique sur ✎ pour écrire.</div>';
          return true;
        } catch (e) { toast(e.message, true); return false; }
      };
      const close = () => { editor.classList.add('hidden'); view.classList.remove('hidden'); body.classList.remove('editing-note'); };
      const open = () => {
        ta.value = w.config?.content || '';
        view.classList.add('hidden'); editor.classList.remove('hidden'); body.classList.add('editing-note');
        prev.classList.add('hidden'); ta.classList.remove('hidden');
        $$('[data-note=write],[data-note=preview]', el).forEach(b => b.classList.toggle('on', b.dataset.note === 'write'));
        ta.focus();
      };
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-note]');
        if (!b) return;
        const a = b.dataset.note;
        if (a === 'edit') open();
        else if (a === 'cancel') {
          if (ta.value !== (w.config?.content || '') && !confirm('Abandonner les modifications ?')) return;
          close();
        } else if (a === 'save') { if (await save(ta.value)) { toast('Note enregistrée ✓'); close(); } }
        else if (a === 'write' || a === 'preview') {
          const p = a === 'preview';
          if (p) prev.innerHTML = md(ta.value) || '<div class="empty">Rien à afficher</div>';
          prev.classList.toggle('hidden', !p); ta.classList.toggle('hidden', p);
          $$('[data-note=write],[data-note=preview]', el).forEach(x => x.classList.toggle('on', x === b));
        }
      });
      ta.addEventListener('keydown', async e => {
        if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); if (await save(ta.value)) toast('Note enregistrée ✓'); }
        else if (e.key === 'Escape') { e.preventDefault(); $('[data-note=cancel]', el).click(); }
        else if (e.key === 'Tab') {
          e.preventDefault();
          const st = ta.selectionStart;
          ta.setRangeText('  ', st, ta.selectionEnd, 'end');
        }
      });
      // cases à cocher cliquables directement dans la note
      view.addEventListener('change', async e => {
        const cb = e.target.closest('input[type=checkbox][data-line]');
        if (!cb) return;
        if (!canEdit()) { cb.checked = !cb.checked; return; }
        await save(toggleTask(w.config?.content || '', Number(cb.dataset.line)));
      });
    }
  },

  storage: {
    dyn(d, w) {
      const cfg = w.config || {};
      const ms = d.machines || [];
      if (!ms.length) return '<div class="empty">Aucune machine joignable</div>';
      const warn = Number(cfg.warn) || 80, crit = Number(cfg.crit) || 90;
      const ring = cfg.style === 'Anneau';
      const size = { Petite: 72, Grande: 128 }[cfg.size] || 96;
      const lvl = p => (p >= crit ? 'crit' : p >= warn ? 'warn' : 'ok');
      // part utilisée en camembert (ou anneau), le reste en gris ; pourcentage au centre de l'anneau
      const pie = v => {
        const p = Math.min(100, Math.max(0, v.percent));
        const r = 50, c = 2 * Math.PI * (ring ? 40 : 25);
        const tip = `${v.label} (${v.mount}) : ${fmtBytes(v.used)} utilisés sur ${fmtBytes(v.total)}, ${fmtBytes(v.free)} libres`;
        const arc = ring
          ? `<circle cx="${r}" cy="${r}" r="40" class="st-free" stroke-width="14" fill="none"/>
             <circle cx="${r}" cy="${r}" r="40" class="st-used ${lvl(p)}" stroke-width="14" fill="none" stroke-dasharray="${(c * p / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)" stroke-linecap="${p > 0 && p < 100 ? 'round' : 'butt'}"/>
             <text x="50" y="50" class="st-pct" text-anchor="middle" dominant-baseline="central">${Math.round(p)} %</text>`
          : `<circle cx="${r}" cy="${r}" r="50" class="st-bg"/>
             <circle cx="${r}" cy="${r}" r="25" class="st-used ${lvl(p)}" stroke-width="50" fill="none" stroke-dasharray="${(c * p / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 50 50)"/>`;
        return `<div class="st-vol" title="${esc(tip)}">
          <svg viewBox="0 0 100 100" width="${size}" height="${size}" role="img" aria-label="${esc(tip)}">${arc}</svg>
          <div class="st-name">${esc(v.label)}</div>
          <div class="st-val"><b class="st-${lvl(p)}">${ring ? fmtBytes(v.free) + ' libres' : Math.round(p) + ' %'}</b></div>
          <div class="muted small">${fmtBytes(v.used)} / ${fmtBytes(v.total)}</div>
        </div>`;
      };
      return `<div class="st-wrap" style="--st:${size + 24}px">${ms.map(m => {
        const vols = m.volumes || [];
        return `<div class="st-machine">
          ${ms.length > 1 || cfg.showName ? `<div class="section-lbl">${esc(m.name)}</div>` : ''}
          ${vols.length ? `<div class="st-grid" style="--n:${Math.min(vols.length, 4)}">${vols.map(pie).join('')}</div>` : '<div class="muted small">Aucun volume remonté par cette machine</div>'}
        </div>`;
      }).join('')}</div>`;
    }
  },
  backups: {
    bind(w, el) {
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-bkrun]');
        if (!b) return;
        if (!confirm(`Lancer maintenant la sauvegarde « ${b.dataset.bkrun} » ?`)) return;
        b.disabled = true;
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { integrationId: b.dataset.int, op: 'run', plan: b.dataset.bkrun } });
          toast(`Sauvegarde « ${b.dataset.bkrun} » lancée ✓`);
        } catch (err) { toast(err.message, true); }
        delete S.cache[w.id];
        setTimeout(() => loadWidget(w), 1500);
      });
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const items = d.items || [];
      if (!items.length) return '<div class="empty">Aucune sauvegarde trouvée</div>';
      const now = Date.now(), maxAge = Math.max(1, Number(cfg.maxAge) || 26) * 3600e3;
      const ago = t => { const m = Math.round((now - t) / 60e3); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : m < 2880 ? `il y a ${Math.round(m / 60)} h` : `il y a ${Math.round(m / 1440)} j`; };
      const inT = t => { const m = Math.round((t - now) / 60e3); return m <= 0 ? 'imminente' : m < 60 ? `dans ${m} min` : m < 2880 ? `dans ${Math.round(m / 60)} h` : `dans ${Math.round(m / 1440)} j`; };
      // état affiché : en cours > échec > retard > avertissement > ok
      const state = x => (x.status === 'running' ? 'running' : x.status === 'error' ? 'error' : !x.lastOk ? (x.status === 'unknown' ? 'unknown' : 'late') : now - x.lastOk > maxAge ? 'late' : x.status === 'warn' ? 'warn' : 'ok');
      const ICON = { ok: 'circle-check', warn: 'triangle-alert', error: 'circle-x', late: 'clock-alert', running: 'loader-circle', unknown: 'circle-dot' };
      const LBL = { ok: 'à jour', warn: 'avertissement', error: 'échec', late: 'en retard', running: 'en cours', unknown: 'inconnu' };
      const rows = items.map(x => ({ x, s: state(x) })).sort((a, b) => ['error', 'late', 'running', 'warn', 'unknown', 'ok'].indexOf(a.s) - ['error', 'late', 'running', 'warn', 'unknown', 'ok'].indexOf(b.s) || a.x.name.localeCompare(b.x.name));
      const cnt = k => rows.filter(r => r.s === k).length;
      const compact = cfg.layout === 'Compacte';
      const row = ({ x, s }) => {
        const hist = compact ? '' : `<span class="bk-hist" title="Dernières sauvegardes">${(x.recent || []).slice(-14).map(r => `<i class="${r.status}" title="${new Date(r.t).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} · ${LBL[r.status] || r.status}${r.bytes ? ` · +${fmtBytes(r.bytes)}` : ''}${r.ms ? ` · ${Math.max(1, Math.round(r.ms / 1000))} s` : ''}"></i>`).join('')}</span>`;
        const lastTxt = x.last ? `${x.approx ? '≈ ' : ''}${ago(x.last)}` : x.approx && x.snapshots ? 'avant le suivi' : 'jamais';
        const sub = s === 'running' ? 'sauvegarde en cours…' : x.next ? `prochaine ${inT(x.next)}` : x.lastOk && s === 'error' ? `dernière réussie ${ago(x.lastOk)}` : '';
        return `<div class="bk-row ${s}" title="${esc(x.source)}${x.instance && x.instance !== x.source ? ' · ' + esc(x.instance) : ''}${x.repoUri ? ' · ' + esc(x.repoUri) : ''}${x.counts ? ` · 30 j : ${x.counts.ok} réussies, ${x.counts.warn} avertissements, ${x.counts.error} échecs` : ''}${x.approx ? ' · heure déduite de l\'apparition du snapshot' : ''}">
          <span class="bk-ic">${symHtml('lucide:' + ICON[s])}</span>
          <span class="bk-n"><b>${esc(x.name)}</b><small>${esc(x.source)}${x.repo && x.repo !== x.name ? ' · ' + esc(x.repo) : ''}${x.error ? ` · <span class="up-err">${esc(x.error)}</span>` : ''}</small></span>
          <span class="bk-last"><b>${lastTxt}</b><small class="${s === 'late' ? 'bk-latec' : ''}">${s === 'late' ? LBL.late : esc(sub)}</small></span>
          ${hist}
          ${compact ? '' : `<span class="bk-size"><b>${x.size != null ? fmtBytes(x.size) : '—'}</b><small>${x.snapshots != null ? `${x.snapshots} snapshots` : ''}</small></span>`}
          ${canEdit() && x.canRun ? `<button class="iconbtn bk-run" data-bkrun="${esc(x.id)}" data-int="${x.integrationId}" title="Lancer maintenant" ${s === 'running' ? 'disabled' : ''}>${symHtml('lucide:play')}</button>` : (canEdit() && items.some(i => i.canRun) ? '<span class="bk-run"></span>' : '')}
        </div>`;
      };
      const bad = cnt('error') + cnt('late');
      return `<div class="up-sum"><span class="up-big ${bad ? 'ko' : 'ok'}">${symHtml(bad ? 'lucide:circle-alert' : 'lucide:circle-check')} ${cnt('ok') + cnt('warn')}/${items.length} à jour</span>
          ${cnt('error') ? `<span class="up-err">${cnt('error')} en échec</span>` : ''}${cnt('late') ? `<span class="bk-latec">${cnt('late')} en retard</span>` : ''}${cnt('running') ? `<span style="color:var(--accent)">${cnt('running')} en cours</span>` : ''}
          <span class="muted small up-avg">${fmtBytes(items.reduce((a, x) => a + (x.size || 0), 0))} protégés</span></div>
        <div class="bk-list ${compact ? 'cmp' : ''}">${rows.map(row).join('')}</div>`;
    }
  },

  proxy: {
    bind(w, el) {
      el.addEventListener('input', e => {
        const q = e.target.closest('[data-pxq]'); if (!q) return;
        (S.pxq ||= {})[w.id] = q.value.toLowerCase();
        $$('.px-row', el).forEach(r => { r.hidden = !!S.pxq[w.id] && !r.dataset.s.includes(S.pxq[w.id]); });
      });
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-pxt]');
        if (!b) return;
        e.preventDefault();
        const on = b.dataset.on !== '1';
        if (!on && !confirm(`Désactiver l'hôte « ${b.dataset.dom} » ? Le site ne sera plus accessible par ce domaine.`)) return;
        b.classList.add('busy');
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { integrationId: b.dataset.int, op: 'host', hostId: b.dataset.pxt, enabled: on } });
          toast(`${b.dataset.dom} : ${on ? 'activé' : 'désactivé'} ✓`);
        } catch (err) { toast(err.message, true); }
        for (const x of (page()?.widgets || []).filter(x => x.type === 'proxy')) { delete S.cache[x.id]; loadWidget(x); }
      });
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const sv = d.servers || [];
      if (!sv.length) return '<div class="empty">Nginx Proxy Manager injoignable</div>';
      const warn = Math.max(1, Number(cfg.certDays) || 21);
      const rows = cfg.rows === 0 || cfg.rows === '0' ? 0 : Math.max(2, Math.min(50, Number(cfg.rows) || 8));
      const now = Date.now();
      const days = t => Math.floor((t - now) / 864e5);
      const hosts = sv.flatMap(x => x.hosts);
      const certs = sv.flatMap(x => x.certs || []);
      const cnt = k => sv.reduce((a, x) => a + (x.counts?.[k] || 0), 0);
      const issue = h => !h.enabled || !h.online || (h.certExp && days(h.certExp) <= warn) || !h.ssl;
      const rank = h => (!h.online && h.enabled ? 0 : h.certExp && days(h.certExp) <= warn ? 1 : !h.enabled ? 2 : !h.ssl ? 3 : 4);
      const off = hosts.filter(h => !h.enabled).length, err = hosts.filter(h => h.enabled && !h.online).length;
      const soon = certs.filter(c => c.exp && days(c.exp) <= warn).sort((a, b) => a.exp - b.exp);
      const expired = soon.filter(c => days(c.exp) < 0).length;
      const ed = canEdit();
      const row = h => {
        const dom = h.domains[0] || '?';
        const st = !h.enabled ? 'off' : !h.online ? 'ko' : 'ok';
        const cd = h.certExp ? days(h.certExp) : null;
        const badges = [
          h.ssl ? `<span class="px-b ${cd != null && cd <= warn ? (cd <= 7 ? 'ko' : 'warn') : 'ok'}" title="${esc(h.certName || 'Certificat SSL')}${h.certExp ? ' · expire le ' + new Date(h.certExp).toLocaleDateString('fr-FR') : ''}">${symHtml('lucide:lock')}${cd != null && cd <= warn ? (cd < 0 ? 'expiré' : `${cd} j`) : 'SSL'}</span>` : '<span class="px-b warn" title="Pas de certificat : accès en HTTP uniquement">HTTP</span>',
          h.access ? `<span class="px-b" title="Liste d'accès : ${esc(h.access)}">${symHtml('lucide:key-round')}</span>` : '',
          h.domains.length > 1 ? `<span class="px-b" title="${esc(h.domains.join(', '))}">+${h.domains.length - 1}</span>` : ''
        ].join('');
        return `<div class="px-row ${st}" data-s="${esc((h.domains.join(' ') + ' ' + h.target).toLowerCase())}" ${S.pxq?.[w.id] && !(h.domains.join(' ') + ' ' + h.target).toLowerCase().includes(S.pxq[w.id]) ? 'hidden' : ''}>
          <span class="up-dot"></span>
          <span class="px-n"><a href="${h.ssl ? 'https' : 'http'}://${esc(dom)}" target="_blank" rel="noopener"><b>${esc(dom)}</b></a>${badges}
            <small>→ ${esc(h.target)}${!h.online && h.enabled ? ` · <span class="up-err" title="${esc(h.error)}">erreur nginx${h.error ? ' : ' + esc(h.error.slice(0, 80)) : ''}</span>` : ''}${!h.enabled ? ' · désactivé' : ''}</small></span>
          ${ed ? `<button class="hae-sw px-sw ${h.enabled ? 'on' : ''}" data-pxt="${h.id}" data-int="${h.integrationId}" data-on="${h.enabled ? 1 : 0}" data-dom="${esc(dom)}" title="${h.enabled ? 'Désactiver' : 'Activer'} cet hôte"><i></i></button>` : ''}
        </div>`;
      };
      const head = `<div class="px-sum">
          <div><b>${hosts.length}</b><span>hôtes proxy</span></div>
          <div><b>${hosts.length - off - err}</b><span>actifs</span></div>
          ${off ? `<div><b class="muted">${off}</b><span>désactivés</span></div>` : ''}
          ${err ? `<div><b class="dns-red">${err}</b><span>en erreur</span></div>` : ''}
          <div><b>${cnt('redirect')}</b><span>redirections</span></div>
          <div><b>${cnt('streams')}</b><span>flux</span></div>
          <div><b class="${expired ? 'dns-red' : soon.length ? 'px-warn' : ''}">${certs.length}</b><span>certificats</span></div>
        </div>
        ${soon.length ? `<div class="px-alert ${expired || days(soon[0].exp) <= 7 ? 'ko' : ''}">${symHtml('lucide:lock')} ${soon.slice(0, 3).map(c => `<b>${esc(c.name)}</b> ${days(c.exp) < 0 ? 'a expiré' : `expire dans ${days(c.exp)} j`}`).join(' · ')}${soon.length > 3 ? ` · +${soon.length - 3}` : ''}</div>` : ''}`;
      let list = [...hosts].sort((a, b) => rank(a) - rank(b) || (a.domains[0] || '').localeCompare(b.domains[0] || ''));
      if (cfg.layout === 'Compacte') {
        list = list.filter(issue);
        return `${head}${list.length ? `<div class="px-list ${rows ? 'px-scroll' : ''}" style="${rows ? `--rows:${rows}` : ''}">${list.map(row).join('')}</div>` : `<div class="px-okall">${symHtml('lucide:circle-check')} Tous les hôtes sont actifs, en HTTPS, sans certificat proche de l'expiration</div>`}`;
      }
      if (cfg.show === 'Problèmes uniquement') list = list.filter(issue);
      return `${head}${hosts.length > 8 ? `<input class="input px-q" data-pxq type="search" placeholder="Filtrer (domaine, cible)…" value="${esc(S.pxq?.[w.id] || '')}">` : ''}
        <div class="px-list ${rows ? 'px-scroll' : ''}" style="${rows ? `--rows:${rows}` : ''}">${list.map(row).join('') || '<div class="empty small">Aucun hôte à signaler</div>'}</div>`;
    }
  },

  kuma: {
    dyn(d, w) {
      const cfg = w.config || {};
      const sv = d.servers || [];
      if (!sv.length) return '<div class="empty">Uptime Kuma injoignable</div>';
      const nb = Math.max(10, Math.min(60, Number(cfg.beats) || 40));
      const rows = Math.max(0, Math.min(50, Number(cfg.rows) || 0));
      const pct = v => (v == null ? '—' : `${v >= 99.995 ? '100' : v.toLocaleString('fr-FR', { maximumFractionDigits: v >= 99 ? 2 : 1 })} %`);
      const dur = ms => { const m = Math.max(1, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} j`; };
      const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const all = sv.flatMap(x => x.groups.flatMap(g => g.monitors));
      const down = all.filter(m => m.status === 'down').length, up = all.filter(m => m.status === 'up').length;
      const maint = all.filter(m => m.status === 'maintenance').length;
      const compact = cfg.layout === 'Compacte';
      const CL = { up: 'ok', down: 'ko', pending: 'slow', maintenance: 'maint' };
      const row = m => {
        const st = CL[m.status] || 'na';
        const since = m.since ? (m.status === 'down' ? `<span class="up-err">hors ligne depuis ${dur(Date.now() - m.since)}</span>` : m.status === 'maintenance' ? 'en maintenance' : m.status === 'pending' ? 'en attente' : `en ligne depuis ${dur(Date.now() - m.since)}`) : '';
        const cert = m.cert && m.cert.days <= 21 ? `<span class="up-cert ${m.cert.days <= 7 || !m.cert.valid ? 'ko' : ''}" title="Certificat HTTPS">${symHtml('lucide:lock')} ${!m.cert.valid ? 'invalide' : m.cert.days < 0 ? 'expiré' : `expire dans ${m.cert.days} j`}</span>` : '';
        const bar = compact ? '' : `<span class="up-bar kuma-bar">${m.beats.slice(-nb).map(([s, ms, t]) => `<i class="${CL[s] || 'na'}" title="${t ? hm(t) : ''} · ${{ up: 'en ligne', down: 'en panne', pending: 'en attente', maintenance: 'maintenance' }[s] || s}${ms != null ? ` · ${ms} ms` : ''}"></i>`).join('')}</span>`;
        return `<a class="up-row ${st}" href="${esc(m.admin)}" target="_blank" rel="noopener" title="${esc(m.name)} · 24 h : ${pct(m.uptime24)}${m.checked ? ` · vérifié à ${hm(m.checked)}` : ''}">
          <span class="up-dot"></span>
          <span class="up-n"><b>${esc(m.name)}</b>${cert}${compact ? '' : `<small>${since}</small>`}</span>
          ${bar}
          <span class="up-pct" title="Disponibilité sur 24 h">${pct(m.uptime24)}</span>
          <span class="up-ms">${m.status === 'up' && m.ms != null ? `${Math.round(m.ms)} ms` : m.status === 'down' ? 'panne' : m.status === 'maintenance' ? 'maint.' : '—'}</span></a>`;
      };
      const order = list => (cfg.downFirst !== false ? [...list].sort((a, b) => (a.status === 'down' ? 0 : 1) - (b.status === 'down' ? 0 : 1)) : list);
      const body = sv.map(x => {
        const banners = [...x.incidents.map(i => `<div class="px-alert ${i.style === 'danger' ? 'ko' : ''}">${symHtml('lucide:triangle-alert')} <b>${esc(i.title)}</b>${i.content ? ` · ${esc(i.content)}` : ''}</div>`),
          ...x.maintenance.map(t => `<div class="px-alert kuma-maint">${symHtml('lucide:wrench')} Maintenance : <b>${esc(t)}</b></div>`)].join('');
        const head = sv.length > 1 ? `<div class="int-cat">${esc(x.title)}</div>` : '';
        const groups = cfg.groups !== false
          ? x.groups.filter(g => g.monitors.length).map(g => `${x.groups.length > 1 && g.name ? `<div class="kuma-g">${esc(g.name)}</div>` : ''}${order(g.monitors).map(row).join('')}`).join('')
          : order(x.groups.flatMap(g => g.monitors)).map(row).join('');
        return head + banners + groups;
      }).join('');
      return `<div class="up-sum"><span class="up-big ${down ? 'ko' : 'ok'}">${symHtml(down ? 'lucide:circle-alert' : 'lucide:circle-check')} ${up}/${all.length} en ligne</span>
          ${down ? `<span class="up-err">${down} en panne</span>` : ''}${maint ? `<span style="color:#60a5fa">${maint} en maintenance</span>` : ''}
          <a class="muted small up-avg kuma-link" href="${esc(sv[0].url)}" target="_blank" rel="noopener" title="Ouvrir la page de statut">${esc(sv.length === 1 ? sv[0].title : 'Uptime Kuma')} ↗</a></div>
        <div class="up-list ${compact ? 'cmp' : ''} ${rows ? 'px-scroll' : ''}" style="${rows ? `--rows:${rows}` : ''}">${body || '<div class="empty small">Aucune sonde sur cette page de statut</div>'}</div>`;
    }
  },

  uptime: {
    dyn(d, w) {
      const cfg = w.config || {};
      let ts = d.targets || [];
      if (!ts.length) return `<div class="empty">Aucun service surveillé.${canEdit() ? ' Ajoute-les dans les réglages du widget (⚙ en mode Modifier).' : ''}</div>`;
      if (cfg.downFirst !== false) ts = [...ts].sort((a, b) => (a.up === false ? 0 : 1) - (b.up === false ? 0 : 1));
      const pct = v => (v == null ? '—' : `${v >= 99.995 ? '100' : v.toLocaleString('fr-FR', { maximumFractionDigits: v >= 99 ? 2 : 1 })} %`);
      const dur = ms => { const m = Math.max(1, Math.round(ms / 60e3)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} j`; };
      const down = ts.filter(t => t.up === false).length, on = ts.filter(t => t.up).length;
      const u24 = ts.filter(t => t.uptime24 != null);
      const avg = u24.length ? u24.reduce((a, t) => a + t.uptime24, 0) / u24.length : null;
      const compact = cfg.layout === 'Compacte';
      const nb = ts[0]?.buckets?.length || 48, size = 864e5 / nb, t0 = Date.now() - 864e5;
      const hm = t => new Date(t).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const row = t => {
        const st = t.up == null ? 'na' : !t.up ? 'ko' : t.ms > d.slowMs ? 'slow' : 'ok';
        const addr = t.kind === 'tcp' ? t.url : t.url.replace(/^https?:\/\//, '').replace(/\/$/, '');
        const since = t.since ? (t.up ? `en ligne depuis ${dur(Date.now() - t.since)}` : `<span class="up-err">hors ligne depuis ${dur(Date.now() - t.since)}${t.error ? ` · ${esc(t.error)}` : ''}</span>`) : 'première vérification…';
        const cert = t.cert && t.cert.days <= 21 ? `<span class="up-cert ${t.cert.days <= 7 ? 'ko' : ''}" title="Certificat HTTPS${t.cert.issuer ? ' (' + esc(t.cert.issuer) + ')' : ''}">${symHtml('lucide:lock')} ${t.cert.days < 0 ? 'expiré' : `expire dans ${t.cert.days} j`}</span>` : '';
        const tip = `${esc(t.name)} · 24 h : ${pct(t.uptime24)} · 7 j : ${pct(t.uptime7)} · 30 j : ${pct(t.uptime30)}${t.avgMs != null ? ` · moyenne ${t.avgMs} ms` : ''}${t.checked ? ` · vérifié à ${hm(t.checked)}` : ''}`;
        const bar = compact ? '' : `<span class="up-bar">${t.buckets.map((b, i) => `<i class="${b == null ? 'na' : b[0] === 100 ? (b[1] > d.slowMs ? 'slow' : 'ok') : b[0] === 0 ? 'ko' : 'part'}" title="${hm(t0 + i * size)}–${hm(t0 + (i + 1) * size)} : ${b ? `${b[0]} % en ligne${b[1] != null ? ` · ${b[1]} ms` : ''}` : 'pas de mesure'}"></i>`).join('')}</span>`;
        const tag = t.kind === 'http' ? 'a' : 'div';
        return `<${tag} class="up-row ${st}" ${tag === 'a' ? `href="${esc(t.url)}" target="_blank" rel="noopener"` : ''} title="${tip}">
          <span class="up-dot"></span>
          <span class="up-n"><b>${esc(t.name)}</b>${cert}<small>${compact ? esc(addr) : `${esc(addr)} · ${since}`}</small></span>
          ${bar}
          <span class="up-pct" title="Disponibilité sur 24 h">${pct(t.uptime24)}</span>
          <span class="up-ms">${t.up && t.ms >= 0 ? `${t.ms} ms` : t.up === false ? 'panne' : '—'}</span>
        </${tag}>`;
      };
      return `<div class="up-sum"><span class="up-big ${down ? 'ko' : 'ok'}">${symHtml(down ? 'lucide:circle-alert' : 'lucide:circle-check')} ${on}/${ts.length} en ligne</span>
          ${down ? `<span class="up-err">${down} en panne</span>` : ''}<span class="muted small up-avg">disponibilité 24 h : <b>${pct(avg)}</b></span></div>
        <div class="up-list ${compact ? 'cmp' : ''}">${ts.map(row).join('')}</div>`;
    }
  },

  ha: {
    bind(w, el) {
      const run = async (id, service, data, ask) => {
        if (ask && !confirm(ask)) return;
        const tile = $(`[data-hx="${CSS.escape(id)}"]`, el);
        tile?.classList.add('busy');
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { op: 'service', entity: id, service, data } });
        } catch (err) { toast(err.message, true); }
        // tous les widgets Home Assistant de la page reflètent le nouvel état
        setTimeout(() => { for (const x of (page()?.widgets || []).filter(x => x.type === 'ha')) { delete S.cache[x.id]; loadWidget(x); } }, 450);
      };
      el.addEventListener('click', e => {
        if (!canEdit() || e.target.closest('input[type=range]')) return;
        const b = e.target.closest('[data-hsv]');
        const box = e.target.closest('[data-hx]');
        if (!box) return;
        const ent = (S.cache[w.id]?.entities || []).find(x => x.id === box.dataset.hx);
        if (!ent) return;
        if (b) {
          e.stopPropagation();
          const [sv, arg] = b.dataset.hsv.split(':');
          if (sv === 'set_temperature') {
            const t = Math.round(((ent.target ?? ent.current ?? 20) + Number(arg) * (ent.step || 0.5)) * 10) / 10;
            const lim = Math.min(ent.max ?? 35, Math.max(ent.min ?? 5, t));
            $('.hae-tgt', box) && ($('.hae-tgt', box).textContent = lim.toLocaleString('fr-FR') + '°');
            clearTimeout(box._t); ent.target = lim;
            box._t = setTimeout(() => run(ent.id, 'set_temperature', { temperature: lim }), 700); // regroupe les appuis successifs
            return;
          }
          return run(ent.id, sv);
        }
        const act = haMain(ent);
        if (act) run(ent.id, act[0], act[1], act[2]);
      });
      el.addEventListener('change', e => {
        const r = e.target.closest('[data-hbri]');
        if (r) run(r.dataset.hbri, 'turn_on', { brightness_pct: Number(r.value) });
      });
      el.addEventListener('input', e => {
        const r = e.target.closest('[data-hbri]');
        if (r) { const s = $('.hae-s', r.closest('[data-hx]')); if (s) s.textContent = `Allumée · ${r.value} %`; }
      });
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const ents = d.entities || [];
      if (!ents.length) return `<div class="empty">Aucune entité.${canEdit() ? ' Ajoute-les dans les réglages du widget (⚙ en mode Modifier).' : ''}</div>`;
      const list = (cfg.layout || 'Tuiles') === 'Liste';
      const ed = canEdit();
      const one = e => {
        const on = haOn(e), main = ed && haMain(e);
        const dead = ['unavailable', 'missing'].includes(e.state);
        const col = e.domain === 'light' && on && e.rgb ? `--hc:rgb(${e.rgb.join(',')})` : '';
        const isVal = ['sensor', 'input_number', 'number'].includes(e.domain);
        const bri = ed && e.domain === 'light' && on && e.dimmable ? `<input type="range" class="hae-bri" min="1" max="100" value="${e.brightness ?? 100}" data-hbri="${esc(e.id)}" title="Luminosité">` : '';
        const clim = (e.domain === 'climate' || e.domain === 'water_heater') ? `<span class="hae-clim">${list && e.current != null ? `<span class="muted small">${e.current.toLocaleString('fr-FR')}° →</span>` : ''}
          ${ed ? '<button class="iconbtn" data-hsv="set_temperature:-1" title="Baisser">−</button>' : ''}<b class="hae-tgt">${e.target != null ? e.target.toLocaleString('fr-FR') + '°' : '—'}</b>${ed ? '<button class="iconbtn" data-hsv="set_temperature:1" title="Monter">+</button>' : ''}</span>` : '';
        const cover = ed && e.domain === 'cover' && list ? `<span class="hae-btns"><button class="iconbtn" data-hsv="open_cover" title="Ouvrir">▲</button><button class="iconbtn" data-hsv="stop_cover" title="Stop">■</button><button class="iconbtn" data-hsv="close_cover" title="Fermer">▼</button></span>` : '';
        const ctl = list && main && !cover ? (['toggle'].includes(main[0]) ? `<span class="hae-sw ${on ? 'on' : ''}"><i></i></span>`
          : `<span class="btn sm hae-go">${{ turn_on: e.domain === 'scene' ? 'Activer' : 'Lancer', press: 'Appuyer', unlock: 'Déverrouiller', lock: 'Verrouiller', open_cover: 'Ouvrir', close_cover: 'Fermer', media_play_pause: on ? 'Pause' : 'Lecture', start: 'Démarrer', return_to_base: 'Retour base', turn_off: 'Arrêter' }[main[0]] || 'OK'}</span>`) : '';
        const heat = e.domain === 'climate' && e.hvacAction === 'heating';
        return list ? `
          <div class="hae-li ${on ? 'on' : ''} ${dead ? 'dead' : ''} ${main ? 'act' : ''} dom-${esc(e.domain)}" data-hx="${esc(e.id)}" style="${col}" title="${esc(e.id)}">
            <span class="hae-ic ${heat ? 'heat' : ''}">${symHtml(haIcon(e))}</span>
            <span class="hae-txt"><b class="hae-n">${esc(e.name)}</b>${isVal ? '' : `<span class="hae-s">${esc(haState(e))}</span>`}${bri}</span>
            ${isVal ? `<b class="hae-val">${esc(haState(e))}</b>` : ''}${clim}${cover}${ctl}
          </div>` : `
          <div class="hae-tile ${on ? 'on' : ''} ${dead ? 'dead' : ''} ${main ? 'act' : ''} ${isVal ? 'val' : ''} dom-${esc(e.domain)}" data-hx="${esc(e.id)}" style="${col}" title="${esc(e.id)}${main ? ' · appuyer pour ' + ({ toggle: on ? 'éteindre' : 'allumer' }[main[0]] || 'activer') : ''}">
            <span class="hae-ic ${heat ? 'heat' : ''}">${symHtml(haIcon(e))}</span>
            ${isVal ? `<b class="hae-val">${esc(haState(e))}</b>` : ''}
            <span class="hae-n">${esc(e.name)}</span>
            ${isVal ? '' : `<span class="hae-s">${esc(haState(e))}${clim && e.current != null ? ` · ${e.current.toLocaleString('fr-FR')}°` : ''}</span>`}${clim}
            ${bri}
          </div>`;
      };
      return `<div class="${list ? 'hae-lst' : 'hae-grid'}">${ents.map(one).join('')}</div>`;
    }
  },

  dns: {
    bind(w, el) {
      // compte à rebours de la pause
      S.timers.push(setInterval(() => {
        $$('[data-until]', el).forEach(x => {
          const ms = Number(x.dataset.until) - Date.now();
          if (ms <= 0) { x.textContent = 'reprise…'; return; }
          const s = Math.ceil(ms / 1000), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
          x.textContent = h ? `${h} h ${String(m).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`;
        });
      }, 1000));
      el.addEventListener('click', async e => {
        const b = e.target.closest('[data-prot]');
        if (!b) return;
        const [op, dur] = b.dataset.prot.split(':');
        if (op === 'off' && !confirm('Désactiver la protection d\'AdGuard Home jusqu\'à ce que tu la réactives ?')) return;
        b.closest('details')?.removeAttribute('open');
        $$('[data-prot]', el).forEach(x => { x.disabled = true; });
        try {
          await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { integrationId: b.dataset.int, op: 'protect', enabled: op === 'on', duration: dur ? Number(dur) : undefined } });
          toast(op === 'on' ? 'Protection réactivée ✓' : op === 'off' ? 'Protection désactivée' : `Protection en pause ${b.textContent.trim()}`);
        } catch (err) { toast(err.message, true); }
        // tous les widgets AdGuard de la page reflètent le nouvel état
        for (const x of (page()?.widgets || []).filter(x => x.type === 'dns')) { delete S.cache[x.id]; loadWidget(x); }
      });
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const sv = d.servers || [];
      if (!sv.length) return '<div class="empty">AdGuard Home injoignable</div>';
      const n = v => Number(v || 0).toLocaleString('fr-FR');
      const q = sv.reduce((a, x) => a + x.queries, 0), bl = sv.reduce((a, x) => a + x.blocked + (x.safe || 0), 0);
      const avg = sv.reduce((a, x) => a + x.avgMs * x.queries, 0) / Math.max(1, q);
      const len = Math.max(...sv.map(x => x.series.length), 0);
      const per = sv[0].units === 'days' ? `${len} jours` : `${len} h`;
      // séries additionnées (alignées sur la fin)
      const add = k => Array.from({ length: len }, (_, i) => sv.reduce((a, x) => a + (x[k][x[k].length - len + i] || 0), 0));
      const qs = add('series'), bs = add('blockedSeries');
      const max = Math.max(1, ...qs);
      const chart = cfg.showChart !== false && len > 1 ? `<div class="dns-chart" title="Requêtes (gris) et blocages (rouge) sur ${per}">${qs.map((v, i) => `<span title="${n(v)} requêtes · ${n(bs[i])} bloquées"><i style="height:${(v / max * 100).toFixed(1)}%"><b style="height:${v ? (bs[i] / v * 100).toFixed(1) : 0}%"></b></i></span>`).join('')}</div>
        <div class="dns-axis muted"><span>il y a ${per}</span><span>maintenant</span></div>` : '';
      const PAUSES = [['30 s', 30e3], ['1 min', 60e3], ['10 min', 600e3], ['1 h', 3600e3], ['8 h', 8 * 3600e3]];
      const prot = x => {
        const st = x.protection
          ? `<span class="dns-on">${symHtml('lucide:shield-check')} Protection active</span>`
          : x.pausedUntil ? `<span class="dns-off">${symHtml('lucide:shield-off')} En pause · <span data-until="${x.pausedUntil}"></span></span>`
          : `<span class="dns-off">${symHtml('lucide:shield-off')} Protection désactivée</span>`;
        const ctl = !canEdit() ? '' : x.protection
          ? `<details class="dns-pause"><summary class="btn sm">Pause ▾</summary><div class="dns-menu">${PAUSES.map(([l, ms]) => `<button class="btn sm" data-prot="pause:${ms}" data-int="${x.integrationId}">${l}</button>`).join('')}<button class="btn sm danger" data-prot="off" data-int="${x.integrationId}">Désactiver</button></div></details>`
          : `<button class="btn sm primary" data-prot="on" data-int="${x.integrationId}">Réactiver</button>`;
        return `<div class="dns-prot">${sv.length > 1 ? `<b class="dns-srv">${esc(x.name)}</b>` : ''}${st}<span class="dns-ctl">${ctl}</span></div>`;
      };
      const kind = cfg.top || 'Domaines bloqués';
      const key = { 'Domaines bloqués': 'topBlocked', 'Clients': 'topClients', 'Domaines demandés': 'topQueried' }[kind];
      let list = '';
      if (key) {
        const m = new Map();
        sv.forEach(x => (x[key] || []).forEach(([k, v]) => m.set(k, (m.get(k) || 0) + v)));
        const rows = [...m].sort((a, b) => b[1] - a[1]).slice(0, Math.max(1, Math.min(20, Number(cfg.topCount) || 5)));
        const tmax = rows[0]?.[1] || 1;
        list = rows.length ? `<div class="dns-top"><div class="dns-top-h muted"><span>${esc(kind)}</span><span>${per}</span></div>${rows.map(([k, v]) => `
          <div class="dns-row ${key === 'topBlocked' ? 'bl' : ''}"><span class="dns-k" title="${esc(k)}">${esc(k)}</span><span class="dns-v">${n(v)}</span><i style="width:${(v / tmax * 100).toFixed(1)}%"></i></div>`).join('')}</div>` : '';
      }
      const layout = cfg.layout || 'Complète';
      const pctTxt = q ? (bl / q * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : '0';
      // bouton de pause en icône (présentations Compacte et Mini)
      const ctlIcon = x => (!canEdit() ? '' : x.protection
        ? `<details class="dns-pause"><summary class="btn sm icon-sm" title="Mettre en pause">${symHtml('lucide:pause')}</summary><div class="dns-menu">${PAUSES.map(([l, ms]) => `<button class="btn sm" data-prot="pause:${ms}" data-int="${x.integrationId}">${l}</button>`).join('')}<button class="btn sm danger" data-prot="off" data-int="${x.integrationId}">Désactiver</button></div></details>`
        : `<button class="btn sm primary icon-sm" data-prot="on" data-int="${x.integrationId}" title="Réactiver la protection">${symHtml('lucide:play')}</button>`);
      const stIcon = x => (x.protection ? `<span class="dns-on" title="Protection active">${symHtml('lucide:shield-check')}</span>`
        : `<span class="dns-off" title="${x.pausedUntil ? 'En pause' : 'Protection désactivée'}">${symHtml('lucide:shield-off')}${x.pausedUntil ? `<span data-until="${x.pausedUntil}"></span>` : '<span>off</span>'}</span>`);
      const bars = h => (len > 1 ? `<div class="dns-chart" style="height:${h}px" title="Requêtes (gris) et blocages (rouge) sur ${per}">${qs.map((v, i) => `<span title="${n(v)} requêtes · ${n(bs[i])} bloquées"><i style="height:${(v / max * 100).toFixed(1)}%"><b style="height:${v ? (bs[i] / v * 100).toFixed(1) : 0}%"></b></i></span>`).join('')}</div>` : '');
      if (layout === 'Mini') return `<div class="dns-mini">${sv.map(x => `<span class="dns-mini-s">${stIcon(x)}${ctlIcon(x)}</span>`).join('')}
        <span class="dns-mini-t"><b class="dns-red">${n(bl)}</b> bloquées · <b>${pctTxt} %</b><span class="muted"> sur ${n(q)}</span></span></div>`;
      if (layout === 'Compacte') return `<div class="dns-cmp">
        <div class="dns-cmp-top">${sv.map(x => `<span class="dns-mini-s">${sv.length > 1 ? `<b class="dns-srv">${esc(x.name)}</b>` : ''}${stIcon(x)}${x.protection ? '<span class="dns-on small">active</span>' : ''}${ctlIcon(x)}</span>`).join('')}
          <span class="dns-cmp-avg muted small">${avg.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ms</span></div>
        <div class="dns-cmp-row">
          <div class="dns-cmp-n"><div><b>${n(q)}</b><span>requêtes</span></div><div><b class="dns-red">${n(bl)}</b><span>bloquées</span></div><div><b>${pctTxt} %</b><span>bloqué</span></div></div>
          ${cfg.showChart !== false ? bars(38) : ''}
        </div></div>`;
      return `${sv.map(prot).join('')}
        <div class="dns-sum">
          <div><b>${n(q)}</b><span>requêtes</span></div>
          <div><b class="dns-red">${n(bl)}</b><span>bloquées</span></div>
          <div><b>${q ? (bl / q * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 }) : 0} %</b><span>bloqué</span></div>
          <div><b>${avg.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ms</b><span>réponse</span></div>
        </div>${chart}${list}`;
    }
  },

  stock: {
    bind(w, el) {
      // survol / toucher du graphique : valeur et date du point
      const move = e => {
        const box = e.target.closest('.stk-chart'), d = S.cache[w.id];
        if (!box || !d?.points?.length) return;
        const r = box.getBoundingClientRect();
        const i = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (d.points.length - 1));
        const [t, v] = d.points[i];
        const { lo, hi } = stkScale(d.points, d.base);
        const x = i / Math.max(1, d.points.length - 1) * r.width, y = (1 - (v - lo) / (hi - lo)) * r.height;
        const tip = $('.stk-tip', box), line = $('.stk-vl', box), dot = $('.stk-dot', box);
        if (!tip) return;
        const intraday = d.range === '1 jour' || d.range === '5 jours';
        const dt = new Date(t).toLocaleString('fr-FR', intraday ? { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' });
        tip.innerHTML = `<b>${esc(stkMoney(v, d))}</b><span>${esc(dt)}</span>`;
        tip.hidden = line.hidden = dot.hidden = false;
        line.style.left = x + 'px'; dot.style.left = x + 'px'; dot.style.top = y + 'px';
        const tw = tip.offsetWidth;
        tip.style.left = Math.min(r.width - tw, Math.max(0, x - tw / 2)) + 'px';
      };
      const leave = () => $$('.stk-tip, .stk-vl, .stk-dot', el).forEach(x => { x.hidden = true; });
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerdown', move);
      el.addEventListener('pointerleave', leave);
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const layout = cfg.layout || 'Normale';
      const up = x => (x == null ? '' : x >= 0 ? 'up' : 'down');
      const sign = x => (x > 0 ? '+' : x < 0 ? '−' : '');
      const pctTxt = x => `${sign(x)}${Math.abs(x).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} %`;
      const pts = d.points || [];
      const trend = up(d.rangeChange ?? d.dayChange) || 'up';
      // graphique en aire : H = hauteur en px, hover = infobulle au survol
      const chart = (H, hover = true, cls = '') => {
        const W = 600;
        const { lo, hi } = stkScale(pts, d.base);
        const X = i => (i / Math.max(1, pts.length - 1) * W).toFixed(1), Y = v => ((1 - (v - lo) / (hi - lo)) * H).toFixed(1);
        const line = pts.map((p, i) => `${X(i)},${Y(p[1])}`).join(' ');
        const gid = 'stkg' + w.id;
        const svg = pts.length > 1 ? `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="${trend}">
          <defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".45"/><stop offset="1" stop-color="currentColor" stop-opacity=".03"/></linearGradient></defs>
          ${d.base != null && d.base >= lo && d.base <= hi ? `<line x1="0" x2="${W}" y1="${Y(d.base)}" y2="${Y(d.base)}" class="stk-base" vector-effect="non-scaling-stroke"/>` : ''}
          <polygon points="0,${H} ${line} ${W},${H}" fill="url(#${gid})"/>
          <polyline points="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg>` : '<div class="empty small">Pas assez de points</div>';
        return `<div class="stk-chart ${cls}" style="height:${H}px">${svg}${hover ? `<i class="stk-vl" hidden></i><i class="stk-dot ${trend}" hidden></i><div class="stk-tip" hidden></div>` : ''}</div>`;
      };
      const state = d.type === 'CRYPTOCURRENCY' ? '24 h/24' : d.open === true ? '<span style="color:var(--ok)">●</span> marché ouvert' : d.open === false ? 'marché fermé' : '';
      const time = d.time ? new Date(d.time).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
      const name = esc(cfg.label || d.name);
      const symTag = `<span class="stk-sym ${trend}">${symHtml(trend === 'down' ? 'lucide:trending-down' : 'lucide:trending-up')}<b>${esc(d.symbol)}</b></span>`;
      const price = `<span class="stk-price">${esc(stkMoney(d.price, d))}</span>`;
      const dayTxt = d.dayChange != null ? `<span class="stk-day ${up(d.dayChange)}" title="Variation depuis la clôture précédente">${sign(d.dayChange)}${esc(stkMoney(Math.abs(d.dayChange), d, true))} (${pctTxt(d.dayPct)})</span>` : '';
      const dayPct = d.dayPct != null ? `<span class="stk-day ${up(d.dayChange)}" title="Variation du jour">${pctTxt(d.dayPct)}</span>` : '';
      const rng = d.rangePct != null && d.range !== '1 jour' ? `<span class="stk-rg"><span class="muted">${esc(d.range)}</span><b class="${up(d.rangeChange)}">${pctTxt(d.rangePct)}</b></span>` : `<span class="stk-rg"><span class="muted">${esc(d.range)}</span></span>`;
      const foot = `<div class="stk-foot muted small"><span>${[d.exchange === 'CCC' ? '' : esc(d.exchange), state].filter(Boolean).join(' · ')}</span>${time ? `<span title="Dernier cours">${esc(time)}</span>` : ''}</div>`;

      if (layout === 'Mini') return `<div class="stk stk-mini" title="${esc(d.name)} · ${esc(d.range)}${d.rangePct != null && d.range !== '1 jour' ? ' : ' + pctTxt(d.rangePct) : ''}">
        <div class="stk-mini-l">${symTag}<span class="stk-name">${name}</span></div>
        ${chart(34, false, 'stk-spark')}
        <div class="stk-mini-r">${price}${dayPct}</div></div>`;
      if (layout === 'Bandeau') return `<div class="stk stk-band">
        <div class="stk-band-l">${symTag}<span class="stk-name">${name}</span></div>
        <div class="stk-band-p">${price}${dayTxt}</div>
        ${chart(58, true, 'stk-band-c')}
        ${rng}</div>`;
      if (layout === 'Compacte') return `<div class="stk stk-cmp">
        <div class="stk-cmp-h"><div class="stk-cmp-l">${symTag}<span class="stk-name">${name}</span></div>
          <div class="stk-cmp-r">${price}<span class="stk-cmp-ch">${dayTxt}${d.rangePct != null && d.range !== '1 jour' ? `<span class="muted small">${esc(d.range)} <b class="${up(d.rangeChange)}">${pctTxt(d.rangePct)}</b></span>` : ''}</span></div></div>
        ${chart(56)}</div>`;
      const H = Math.min(400, Math.max(40, Number(cfg.chartHeight) || 110));
      return `<div class="stk">
        <div class="stk-top">${symTag}${dayTxt}</div>
        <div class="stk-name" title="${esc(d.name)}">${name}</div>
        <div class="stk-mid">${price}${rng}</div>
        ${chart(H)}
        ${foot}
      </div>`;
    }
  },

  weather: {
    bind(w, el) {
      // molette verticale → défilement horizontal du bandeau des heures
      el.addEventListener('wheel', e => {
        const strip = e.target.closest('.wx-hours');
        if (!strip || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        if (strip.scrollWidth <= strip.clientWidth) return;
        e.preventDefault();
        strip.scrollLeft += e.deltaY;
      }, { passive: false });
      // horloge du widget, mise à jour toutes les 10 s
      S.timers.push(setInterval(() => {
        const c = $('.wx-clock', el);
        if (c) c.textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      }, 10000));
    },
    dyn(d, w) {
      const cfg = w.config || {};
      const c = d.current;
      const now = new Date();
      const layout = cfg.layout || 'Complète';
      const dayName = (x, i) => i === 0 ? 'Auj.' : esc(new Date(x.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' }));
      const clockTxt = now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const sub = `ressenti ${Math.round(c.feels)}° · 💧 ${c.humidity} % · 💨 ${Math.round(c.wind)} km/h`;
      const today = d.days?.[0];
      const minmax = today ? `<span class="wx-mm"><b style="color:${tempColor(today.max)}">↑ ${Math.round(today.max)}°</b> <span style="color:${tempColor(today.min)}">↓ ${Math.round(today.min)}°</span>${today.rain ? ` · 💧 ${today.rain} %` : ''}</span>` : '';
      const dayCols = n => `<div class="wx-cols">${(d.days || []).slice(0, n).map((x, i) => `
        <div class="wx-col" title="${esc(x.label)}${x.rain != null ? ` · pluie ${x.rain} %` : ''}">
          <span class="wx-ht">${dayName(x, i)}</span>${wxIcon(x.kind, true, 26)}
          <span><b>${Math.round(x.max)}°</b> <span class="muted">${Math.round(x.min)}°</span></span>
        </div>`).join('')}</div>`;
      const hourChips = () => `<div class="wx-hours wx-hours-s">${(d.hours || []).map(h => `
        <div class="wx-h" title="${esc(h.label)}${h.rain != null ? ` · pluie ${h.rain} %` : ''}">
          <span class="wx-ht">${esc(h.time.slice(0, 2))}h</span>${wxIcon(h.kind, h.day, 22)}<b>${Math.round(h.temp)}°</b>
          ${h.rain ? `<span class="wx-hr">${h.rain}%</span>` : '<span class="wx-hr"></span>'}
        </div>`).join('')}</div>`;

      if (layout === 'Mini') {
        return `<div class="wx-mini">${wxIcon(c.kind, c.day, 46)}
          <div class="wx-mini-t"><span class="wx-mini-deg">${Math.round(c.temp)}°</span>
          <div class="wx-mini-txt"><span>${esc(c.label)}</span>${minmax}</div></div>
          ${cfg.showClock !== false ? `<span class="wx-clock wx-clock-s">${clockTxt}</span>` : ''}</div>`;
      }
      if (layout === 'Bandeau') {
        return `<div class="wx-band">
          <div class="wx-band-now">${wxIcon(c.kind, c.day, 46)}
            <div><div class="wx-mini-deg">${Math.round(c.temp)}°</div><div class="small muted">${esc(c.label)}</div></div></div>
          ${cfg.showDaily !== false ? dayCols(Math.min(7, cfg.days || 5)) : cfg.showHourly !== false ? hourChips() : ''}
        </div>`;
      }
      if (layout === 'Compacte') {
        return `<div class="wx-cmp">
          <div class="wx-cmp-head">${wxIcon(c.kind, c.day, 52)}
            <div class="wx-cmp-main"><div><span class="wx-mini-deg">${Math.round(c.temp)}°</span> <span>${esc(c.label)}</span></div>
              <div class="wx-sub">${esc(d.city || '')}${d.city ? ' · ' : ''}${sub}</div></div>
            ${cfg.showClock !== false ? `<div class="wx-cmp-clock"><span class="wx-clock wx-clock-s">${clockTxt}</span><span class="small muted">${esc(now.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' }))}</span></div>` : ''}
          </div>
          ${cfg.showHourly !== false && d.hours?.length ? hourChips() : ''}
          ${cfg.showDaily !== false && d.days?.length ? dayCols(cfg.days || 5) : ''}
        </div>`;
      }
      const head = `
        <div class="wx-top">
          <div class="wx-big">${wxIcon(c.kind, c.day)}</div>
          <div class="wx-info">
            <div class="wx-line"><span class="wx-t">🌡 ${Math.round(c.temp)}°C</span><span>${esc(c.label)}</span></div>
            ${cfg.showClock !== false ? `
              <div class="wx-clock">${now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</div>
              <div class="wx-date">📅 ${esc(now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }))}</div>`
              : `<div class="wx-clock">${Math.round(c.temp)}°</div>`}
            <div class="wx-sub">${esc(d.city || '')}${d.city ? ' · ' : ''}ressenti ${Math.round(c.feels)}° · 💧 ${c.humidity} % · 💨 ${Math.round(c.wind)} km/h</div>
          </div>
        </div>`;
      const hourly = cfg.showHourly !== false && d.hours?.length ? `
        <div class="wx-hours">${d.hours.map(h => `
          <div class="wx-h" title="${esc(h.label)}${h.rain != null ? ` · pluie ${h.rain} %` : ''}">
            <span class="wx-ht">${esc(h.time)}</span>${wxIcon(h.kind, h.day, 30)}<b>${Math.round(h.temp)}°</b>
            ${h.rain ? `<span class="wx-hr">💧${h.rain}%</span>` : '<span class="wx-hr"></span>'}
          </div>`).join('')}</div>` : '';
      let daily = '';
      if (cfg.showDaily !== false && d.days?.length) {
        const lo = Math.min(...d.days.map(x => x.min)), hi = Math.max(...d.days.map(x => x.max));
        const span = Math.max(1, hi - lo), pos = t => ((t - lo) / span) * 100;
        daily = `<div class="wx-days2">${d.days.map((x, i) => {
          const left = pos(x.min), width = Math.max(4, pos(x.max) - left);
          const mark = i === 0 && c.temp >= x.min - 1 && c.temp <= x.max + 1
            ? `<i class="wx-mark" style="left:calc(${Math.min(100, Math.max(0, pos(c.temp)))}% - 9px)"></i>` : '';
          return `<div class="wx-d" title="${esc(x.label)}${x.rain != null ? ` · pluie ${x.rain} %` : ''}">
            <span class="wx-dn">${i === 0 ? 'Auj.' : esc(new Date(x.date + 'T12:00').toLocaleDateString('fr-FR', { weekday: 'short' }))}</span>
            ${wxIcon(x.kind, true, 24)}
            <span class="wx-mn">${Math.round(x.min)}°C</span>
            <span class="wx-track"><span class="wx-range" style="left:${left}%;width:${width}%;background:linear-gradient(90deg, ${tempColor(x.min)}, ${tempColor(x.max)})"></span>${mark}</span>
            <span class="wx-mx">${Math.round(x.max)}°C</span>
          </div>`;
        }).join('')}</div>`;
      }
      return head + hourly + daily;
    }
  }
};

// ================= Interactions =================
function bindApp() {
  const root = $('.app');
  root.addEventListener('click', async e => {
    const t = e.target.closest('[data-act], [data-tab]');
    if (!t) return;
    const act = t.dataset.act;
    if (!act && t.dataset.tab) {
      S.pageId = t.dataset.tab;
      history.replaceState(null, '', '#/' + S.pageId);
      renderApp();
      return;
    }
    const wEl = t.closest('.widget');
    const w = wEl && page().widgets.find(x => x.id === wEl.dataset.wid);
    switch (act) {
      case 'login': renderAuth('login'); break;
      case 'toggle-edit':
        S.edit = !S.edit;
        if (S.edit) await ensureAdminData();
        renderApp(); break;
      case 'admin': openAdmin(); break;
      case 'mode': {
        // auto → clair → sombre → auto ; revenir au réglage par défaut efface le choix de l'appareil
        const order = ['auto', 'clair', 'sombre'];
        const next = order[(order.indexOf(currentMode()) + 1) % 3];
        localStorageSet('hd_mode', next === (S.session.themeMode || 'auto') ? '' : next);
        applyMode();
        t.innerHTML = MODE_ICON[currentMode()];
        t.title = `Mode : ${MODE_LABEL[currentMode()]}${deviceMode() ? ' (cet appareil)' : ''} — cliquer pour changer`;
        toast(`Mode ${MODE_LABEL[currentMode()].toLowerCase()}${deviceMode() ? ' sur cet appareil' : ''}`);
        break;
      }
      case 'add-tab': e.stopPropagation(); editTab(null); break;
      case 'edit-tab': e.stopPropagation(); editTab(page()); break;
      case 'place': {
        const pg = page();
        pg.free = t.dataset.free === '1';
        if (!pg.free) pg.widgets.forEach(w => { delete w.anchor; });
        await savePages(false);
        renderApp();
        break;
      }
      case 'add-widget': pickWidgetType(); break;
      case 'config-widget': widgetForm(w); break;
      case 'delete-widget':
        if (confirm(`Supprimer le widget « ${w.title} » ?`)) {
          page().widgets = page().widgets.filter(x => x.id !== w.id);
          savePages();
        }
        break;
    }
  });
  root.addEventListener('change', e => {
    const act = e.target.dataset.act;
    if (act !== 'width' && act !== 'height') return;
    const w = page().widgets.find(x => x.id === e.target.closest('.widget').dataset.wid);
    if (act === 'width') w.w = Number(e.target.value);
    else if (Number(e.target.value) === -1) w.h = -1;
    else w.h = Number(e.target.value);
    savePages();
  });
  if (S.edit) bindTabDrag();
}

// Glisser-déposer des onglets pour les réordonner
function bindTabDrag() {
  let drag = null;
  $('#tabs').addEventListener('dragstart', e => {
    const t = e.target.closest('.tab[data-tab]');
    if (t) { drag = t.dataset.tab; e.dataTransfer.setData('text/plain', drag); }
  });
  $('#tabs').addEventListener('dragend', () => { drag = null; $$('.drop-target').forEach(x => x.classList.remove('drop-target')); });
  $('#tabs').addEventListener('dragover', e => {
    const t = e.target.closest('.tab[data-tab]');
    if (!drag || !t) return;
    e.preventDefault();
    $$('.drop-target').forEach(x => x.classList.remove('drop-target'));
    t.classList.add('drop-target');
  });
  $('#tabs').addEventListener('drop', e => {
    const t = e.target.closest('.tab[data-tab]');
    if (!drag || !t || drag === t.dataset.tab) return;
    e.preventDefault();
    const pages = S.dash.pages;
    const [m] = pages.splice(pages.findIndex(p => p.id === drag), 1);
    pages.splice(pages.findIndex(p => p.id === t.dataset.tab), 0, m);
    savePages();
  });
}

// rerender=false : sauvegarde silencieuse (déplacement / redimensionnement dans la grille)
let saveTimer = null;
async function savePages(rerender = true) {
  if (!rerender) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      try { await api('/pages', { method: 'PUT', body: { pages: S.dash.pages } }); }
      catch (e) { toast(e.message, true); }
    }, 400);
    return;
  }
  try {
    const r = await api('/pages', { method: 'PUT', body: { pages: S.dash.pages } });
    S.dash.pages = r.pages;
  } catch (e) { toast(e.message, true); }
  renderApp();
}

// ================= Modales =================
function modal({ title, body, footer = '', wide = false, onClose }) {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${wide ? 'wide' : ''}">
    <div class="modal-h"><h2>${esc(title)}</h2><button class="iconbtn" data-close>✕</button></div>
    <div class="modal-b">${body}</div>${footer ? `<div class="modal-f">${footer}</div>` : ''}</div>`;
  let closed = false;
  const close = () => { if (closed) return; closed = true; ov.remove(); document.removeEventListener('keydown', onKey); onClose?.(); };
  const onKey = e => { if (e.key === 'Escape') close(); };
  ov.addEventListener('mousedown', e => { if (e.target === ov) close(); });
  $('[data-close]', ov).addEventListener('click', close);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(ov);
  return { el: ov, close };
}

function editTab(pg) {
  const m = modal({
    title: pg ? 'Modifier l\'onglet' : 'Nouvel onglet',
    body: `<form class="form" id="tabForm"><div class="row2">
      <label>Nom<input name="name" value="${esc(pg?.name || '')}" required maxlength="40"></label>
      <label>Icône<span class="icon-field"><input type="hidden" name="icon" value="${esc(pg?.icon || '')}">
        <button type="button" class="btn icon-pick" data-iconpick>${pg?.icon ? symHtml(pg.icon) : '<span class="muted">Aucune</span>'}<span class="small muted">Choisir…</span></button></span></label></div>
      <label class="chk"><input type="checkbox" name="hideMobile" ${pg?.hideMobile ? 'checked' : ''}> Masquer cet onglet sur téléphone (écran de moins de ${MOBILE_W} px)</label>
      ${pg ? '' : `<label>Contenu de départ<select name="tpl">
        <option value="">Onglet vide</option>
        <option value="reader">Lecteur RSS (FreshRSS) en pleine page</option>
        <option value="files">Explorateur de fichiers (WebDAV) en pleine page</option>
      </select></label>
      <div class="help" data-tplhelp="reader" hidden>${(() => {
        const n = S.integrations.filter(i => S.meta.integrations[i.type]?.provides.includes('reader')).length;
        return n ? 'Le lecteur sera branché sur ta première intégration FreshRSS (modifiable avec ⚙).' : 'Aucune intégration FreshRSS pour l\'instant : ajoute-la dans ⚙ Paramètres → Intégrations, puis choisis-la dans le ⚙ du lecteur.';
      })()}</div>
      <div class="help" data-tplhelp="files" hidden>${(() => {
        const n = S.integrations.filter(i => S.meta.integrations[i.type]?.provides.includes('files')).length;
        return n ? `L'explorateur sera branché sur ${n > 1 ? `tes ${n} machines WebDAV` : 'ta machine WebDAV'} (modifiable avec ⚙), en deux colonnes. Pour le désactiver plus tard, supprime simplement l'onglet.` : 'Aucune machine WebDAV pour l\'instant : ajoute-en dans ⚙ Paramètres → Intégrations (WebDAV, une par machine), puis coche-les dans le ⚙ de l\'explorateur.';
      })()}</div>`}</form>`,
    footer: `${pg ? '<button class="btn danger" data-del style="margin-right:auto">Supprimer l\'onglet</button>' : ''}
      <button class="btn" data-close2>Annuler</button><button class="btn primary" data-ok>Enregistrer</button>`
  });
  $('[data-close2]', m.el).onclick = m.close;
  const tpl = $('[name=tpl]', m.el);
  tpl?.addEventListener('change', () => {
    $$('[data-tplhelp]', m.el).forEach(h => { h.hidden = h.dataset.tplhelp !== tpl.value; });
    const n = $('[name=name]', m.el), ic = $('[name=icon]', m.el);
    const def = { reader: ['Lecture', 'lucide:book-open'], files: ['Fichiers', 'lucide:folder-open'] }[tpl.value];
    if (def) {
      if (!n.value.trim() || ['Lecture', 'Fichiers'].includes(n.value.trim())) n.value = def[0];
      if (!ic.value.trim() || ['lucide:book-open', 'lucide:folder-open'].includes(ic.value)) { ic.value = def[1]; $('[data-iconpick]', m.el).innerHTML = symHtml(ic.value) + '<span class="small muted">Choisir…</span>'; }
    }
  });
  bindIconPick(m.el);
  $('[data-ok]', m.el).onclick = () => {
    const f = Object.fromEntries(new FormData($('#tabForm', m.el)));
    if (!f.name.trim()) return;
    if (pg) Object.assign(pg, { name: f.name.trim(), icon: f.icon.trim(), hideMobile: f.hideMobile === 'on' });
    else {
      const np = { id: uid(), name: f.name.trim(), icon: f.icon.trim(), hideMobile: f.hideMobile === 'on', widgets: [] };
      if (f.tpl === 'reader') {
        const d = S.meta.widgets.reader;
        const src = S.integrations.find(i => i.type === 'freshrss') || S.integrations.find(i => S.meta.integrations[i.type]?.provides.includes('reader'));
        np.widgets.push({
          id: uid(), type: 'reader', title: 'Lecteur RSS', w: 12, x: 0, y: 0, refresh: d.refresh, integrations: src ? [src.id] : [],
          config: Object.fromEntries((d.options || []).filter(o => o.default !== undefined).map(o => [o.key, o.default]))
        });
      }
      if (f.tpl === 'files') {
        const d = S.meta.widgets.files;
        np.widgets.push({
          id: uid(), type: 'files', title: 'Fichiers', w: 12, x: 0, y: 0, refresh: d.refresh,
          integrations: S.integrations.filter(i => S.meta.integrations[i.type]?.provides.includes('files')).map(i => i.id),
          config: Object.fromEntries((d.options || []).filter(o => o.default !== undefined).map(o => [o.key, o.default]))
        });
      }
      S.dash.pages.push(np);
      S.pageId = np.id;
      history.replaceState(null, '', '#/' + np.id);
    }
    m.close();
    savePages();
  };
  $('[data-del]', m.el)?.addEventListener('click', () => {
    if (!confirm(`Supprimer l'onglet « ${pg.name} » et ses ${pg.widgets.length} widget(s) ?`)) return;
    S.dash.pages = S.dash.pages.filter(p => p.id !== pg.id);
    S.pageId = S.dash.pages[0]?.id;
    m.close();
    savePages();
  });
  $('input', m.el).focus();
}

function pickWidgetType() {
  const m = modal({
    title: 'Ajouter un widget', wide: true,
    body: `<div class="type-grid">${Object.entries(S.meta.widgets).map(([k, d]) => `
      <button class="type-card" data-type="${k}"><div class="e">${d.icon}</div><b>${esc(d.label)}</b></button>`).join('')}</div>`
  });
  m.el.addEventListener('click', e => {
    const b = e.target.closest('[data-type]');
    if (!b) return;
    m.close();
    const d = S.meta.widgets[b.dataset.type];
    const cfg = Object.fromEntries((d.options || []).filter(o => o.default !== undefined).map(o => [o.key, o.default]));
    if (b.dataset.type === 'bookmarks') cfg.categories = [];
    widgetForm({ id: null, type: b.dataset.type, title: d.label, w: d.w, refresh: d.refresh, integrations: [], config: cfg });
  });
}

// ---------- icônes (onglets, barre de titre) : Lucide (ISC) ou emoji ----------
// ---------- Freebox ----------
const FBX_TYPES = {
  smartphone: 'smartphone', laptop: 'laptop', workstation: 'monitor', nas: 'hard-drive', tablet: 'tablet', printer: 'printer', television: 'tv',
  vg_console: 'gamepad-2', freebox_player: 'tv-minimal', freebox_server: 'router', freebox_delta: 'router', networking_device: 'router', ip_camera: 'camera',
  ip_phone: 'phone', multimedia_device: 'speaker', car: 'car', other: 'circle-help'
};
const FBX_MEDIA = { ftth: 'Fibre', xdsl: 'ADSL / VDSL', backup_4g: '4G (secours)', rfc2684: 'ADSL' };
const FBX_ENC = { wpa23_psk: 'WPA2/WPA3', wpa3_sae: 'WPA3', wpa2_psk_ccmp: 'WPA2', wpa2_psk_auto: 'WPA2', wpa12_psk_auto: 'WPA/WPA2', wpa_psk_auto: 'WPA', wep: 'WEP', none: 'Ouvert' };
const FBX_TABS = [['sum', 'Résumé'], ['devices', 'Appareils'], ['conn', 'Connexion'], ['wifi', 'Wi-Fi'], ['net', 'Réseau local'], ['ports', 'Redirections'], ['calls', 'Appels']];
const fbxBits = b => { // débit en bit/s
  if (!b) return '0';
  const u = ['bit/s', 'kbit/s', 'Mbit/s', 'Gbit/s']; let i = 0;
  while (b >= 1000 && i < 3) { b /= 1000; i++; }
  return `${b.toLocaleString('fr-FR', { maximumFractionDigits: b < 10 ? 1 : 0 })} ${u[i]}`;
};
const fbxAgo = s => (s ? relTime(new Date(s * 1000).toISOString()) : '');
const fbxErr = (d, k) => (d.fbxErrors?.[k] ? `<div class="w-warn">⚠ ${esc(d.fbxErrors[k])}</div>` : '');
const fbxIpSort = (a, b) => (a.ipv4[0] || '999').localeCompare(b.ipv4[0] || '999', 'en', { numeric: true });

function fbxRate(label, rate, max, cls) {
  const bits = (rate || 0) * 8, p = max ? Math.min(100, bits / max * 100) : 0;
  return `<div class="fbx-rate ${cls}"><div class="fbx-rate-h"><span>${label}</span><b>${fbxBits(bits)}</b><span class="muted small">/ ${fbxBits(max)}</span></div><div class="fbx-bar"><i style="width:${p.toFixed(1)}%"></i></div></div>`;
}

const FBX = {
  sum(d, w) {
    const c = d.conn, s = d.system, h = d.hosts || [], wf = d.wifi;
    const on = h.filter(x => x.active);
    return `<div class="fbx-head">${symHtml('lucide:router')}<b>${esc(s?.model || 'Freebox')}</b>
        ${c ? `<span class="fbx-pill ${c.state === 'up' ? 'ok' : 'ko'}">${c.state === 'up' ? 'En ligne' : 'Hors ligne'} · ${esc(FBX_MEDIA[c.media] || c.media || '')}</span>` : ''}
        ${s?.uptimeVal ? `<span class="muted small">allumée depuis ${esc(fmtEta(s.uptimeVal))}</span>` : ''}</div>
      ${c ? `<div class="fbx-rates">${fbxRate('↓ Réception', c.rateDown, c.bwDown, 'dn')}${fbxRate('↑ Envoi', c.rateUp, c.bwUp, 'up')}</div>` : fbxErr(d, 'conn')}
      <div class="fbx-tiles">
        <div data-fbx-go="devices"><b>${on.length}</b><span>appareils connectés</span><small class="muted">${h.length} connus</small></div>
        <div data-fbx-go="wifi"><b class="${wf ? (wf.enabled ? 'fbx-ok' : 'fbx-ko') : ''}">${wf ? (wf.enabled ? 'Actif' : 'Coupé') : '—'}</b><span>Wi-Fi</span><small class="muted">${wf ? wf.bss.reduce((a, b) => a + b.stations, 0) + ' en Wi-Fi' : ''}</small></div>
        <div data-fbx-go="conn"><b class="mono fbx-ip">${esc(c?.ipv4 || '—')}</b><span>IPv4 publique</span><small class="muted">${c?.ipv6 ? 'IPv6 active' : ''}</small></div>
        <div data-fbx-go="ports"><b>${d.ports ? d.ports.filter(x => x.enabled).length : '—'}</b><span>redirections actives</span><small class="muted">${d.ports ? d.ports.length + ' au total' : ''}</small></div>
      </div>`;
  },

  devices(d, w, opts = {}) {
    const cfg = w.config || {};
    let list = d.hosts;
    if (!list) return fbxErr(d, 'hosts') || '<div class="empty">Aucun appareil</div>';
    const f = opts.filter || cfg.filter || 'Tous';
    const counts = { Tous: list.length, Connectés: list.filter(x => x.active).length, 'Wi-Fi': list.filter(x => x.active && x.link === 'wifi').length, Ethernet: list.filter(x => x.active && x.link === 'ethernet').length };
    if (f === 'Connectés') list = list.filter(x => x.active);
    if (f === 'Wi-Fi') list = list.filter(x => x.active && x.link === 'wifi');
    if (f === 'Ethernet') list = list.filter(x => x.active && x.link === 'ethernet');
    if (opts.hideInactive) list = list.filter(x => x.active);
    if (cfg.sort === 'Adresse IP') list = [...list].sort(fbxIpSort);
    if (cfg.sort === 'Nom') list = [...list].sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const sig = x => (x.signal == null ? '' : x.signal >= -55 ? 'fort' : x.signal >= -67 ? 'moyen' : 'faible');
    const row = x => `<div class="fbx-dev ${x.active ? '' : 'off'}">
        <span class="fbx-ic" title="${esc(x.type)}">${symHtml('lucide:' + (FBX_TYPES[x.type] || 'circle-help'))}</span>
        <span class="fbx-dn"><span class="fbx-nm"><b title="${esc(x.vendor)}">${esc(x.name)}</b>${x.fixed ? '<span class="fbx-tag" title="Bail DHCP statique">IP fixe</span>' : ''}</span>
          <small class="muted">${x.active ? (x.link === 'wifi' ? `${symHtml('lucide:wifi')} ${esc(x.band || 'Wi-Fi')}${x.signal != null ? ` · ${x.signal} dBm (${sig(x)})` : ''}` : x.link === 'ethernet' ? `${symHtml('lucide:ethernet-port')} Ethernet` : 'connecté') : `vu ${esc(fbxAgo(x.lastSeen))}`}${(opts.showMac ?? cfg.showMac) && x.mac ? ` · <span class="mono">${esc(x.mac)}</span>` : ''}</small></span>
        <span class="fbx-ipc"><span class="mono" data-copyip="${esc(x.ipv4[0] || '')}" title="Copier">${esc(x.ipv4[0] || '—')}</span>${cfg.showV6 && x.ipv6[0] ? `<small class="mono muted">${esc(x.ipv6[0])}</small>` : ''}</span>
        ${canEdit() && !x.active && x.mac ? `<button class="btn sm icon-sm" data-fbx-wol="${esc(x.mac)}" data-name="${esc(x.name)}" title="Allumer à distance (Wake-on-LAN)">${symHtml('lucide:power')}</button>` : '<span></span>'}
      </div>`;
    return `<div class="fbx-chips">${Object.entries(counts).map(([k, n]) => `<button class="chip ${k === f ? 'on' : ''}" data-fbx-f="${k}">${k} <b>${n}</b></button>`).join('')}</div>
      <div class="fbx-devs">${list.map(row).join('') || '<div class="empty">Aucun appareil</div>'}</div>${fbxErr(d, 'hosts')}`;
  },

  conn(d) {
    const c = d.conn;
    if (!c) return fbxErr(d, 'conn');
    return `<div class="fbx-head"><span class="fbx-pill ${c.state === 'up' ? 'ok' : 'ko'}">${c.state === 'up' ? 'Connectée' : esc(c.state || 'Hors ligne')}</span><b>${esc(FBX_MEDIA[c.media] || c.media || '')}</b>${d.system?.model ? `<span class="muted small">${esc(d.system.model)}</span>` : ''}</div>
      <div class="fbx-rates">${fbxRate('↓ Réception', c.rateDown, c.bwDown, 'dn')}${fbxRate('↑ Envoi', c.rateUp, c.bwUp, 'up')}</div>
      <dl class="fbx-kv">
        <dt>IPv4 publique</dt><dd class="mono" data-copyip="${esc(c.ipv4 || '')}">${esc(c.ipv4 || '—')}</dd>
        <dt>IPv6</dt><dd class="mono">${esc(c.ipv6 || '—')}</dd>
        <dt>Débit maximal</dt><dd>${fbxBits(c.bwDown)} ↓ · ${fbxBits(c.bwUp)} ↑</dd>
        <dt>Échangé depuis l'allumage</dt><dd>${fmtBytes(c.bytesDown)} ↓ · ${fmtBytes(c.bytesUp)} ↑</dd>
      </dl>`;
  },

  wifi(d) {
    const wf = d.wifi;
    if (!wf) return fbxErr(d, 'wifi');
    const hosts = (d.hosts || []).filter(x => x.active && x.link === 'wifi');
    const perBand = b => hosts.filter(x => x.band === b).length;
    return `<div class="fbx-head">${symHtml(wf.enabled ? 'lucide:wifi' : 'lucide:wifi-off')}<b class="${wf.enabled ? 'fbx-ok' : 'fbx-ko'}">Wi-Fi ${wf.enabled ? 'actif' : 'coupé'}</b>
        ${canEdit() ? `<button class="btn sm ${wf.enabled ? 'danger' : 'primary'} fbx-right" data-fbx-wifi="${wf.enabled ? 0 : 1}">${wf.enabled ? 'Couper le Wi-Fi' : 'Activer le Wi-Fi'}</button>` : ''}</div>
      <div class="fbx-bands">${wf.aps.map(a => `<div class="fbx-band ${a.state === 'active' ? '' : 'off'}"><b>${esc(a.band)}</b>
        <span>canal ${esc(a.channel ?? '—')}${a.width ? ` · ${esc(a.width)} MHz` : ''}</span><small class="muted">${a.state === 'active' ? `${perBand(a.band)} appareil${perBand(a.band) > 1 ? 's' : ''}` : 'inactive'}</small></div>`).join('')}</div>
      <div class="fbx-ssids">${wf.bss.filter((b, i, all) => all.findIndex(o => o.ssid === b.ssid && o.enabled === b.enabled) === i).map(b => {
        const same = wf.bss.filter(o => o.ssid === b.ssid && o.enabled === b.enabled);
        return `<div class="fbx-ssid ${b.enabled ? '' : 'off'}">${symHtml(b.enabled ? 'lucide:wifi' : 'lucide:wifi-off')}<b>${esc(b.ssid || '(sans nom)')}</b>
          <span class="muted small">${esc(FBX_ENC[b.encryption] || b.encryption || '')}${b.hidden ? ' · masqué' : ''}${b.enabled ? '' : ' · désactivé'}</span>
          <span class="fbx-right small">${b.enabled ? same.reduce((a, o) => a + o.stations, 0) + ' connecté(s)' : ''}</span></div>`;
      }).join('')}</div>${fbxErr(d, 'wifi')}`;
  },

  net(d) {
    const n = d.net;
    if (!n) return fbxErr(d, 'net');
    const dh = n.dhcp;
    return `<dl class="fbx-kv">
        <dt>Adresse de la Freebox</dt><dd class="mono">${esc(n.ip)}</dd>
        <dt>Nom sur le réseau</dt><dd>${esc(n.name || '')}${n.dnsName ? ` <span class="mono muted">(${esc(n.dnsName)})</span>` : ''}</dd>
        <dt>Mode</dt><dd>${n.mode === 'bridge' ? 'Bridge (la Freebox ne fait pas routeur)' : 'Routeur'}</dd>
        <dt>Serveur DHCP</dt><dd>${dh.enabled ? `<span class="fbx-ok">actif</span> · <span class="mono">${esc(dh.start)} → ${esc(dh.end)}</span>` : '<span class="fbx-ko">désactivé</span>'}</dd>
        <dt>Passerelle · masque</dt><dd class="mono">${esc(dh.gateway || '—')} · ${esc(dh.netmask || '—')}</dd>
        <dt>DNS distribués</dt><dd>${dh.dns.length ? dh.dns.map(x => `<span class="mono fbx-dns">${esc(x)}</span>`).join('') : '<span class="muted">ceux de la Freebox</span>'}</dd>
        <dt>Baux</dt><dd>${n.statics.length} fixe${n.statics.length > 1 ? 's' : ''} · ${n.leases} dynamique${n.leases > 1 ? 's' : ''}${dh.sticky ? ' · même IP à chaque connexion' : ''}</dd>
      </dl>
      ${n.statics.length ? `<div class="fbx-sub muted">Baux DHCP statiques</div><table class="fbx-tab"><tbody>${n.statics.map(s => `<tr><td class="mono">${esc(s.ip)}</td><td>${esc(s.name || '—')}${s.comment ? ` <small class="muted">· ${esc(s.comment)}</small>` : ''}</td><td class="mono muted small">${esc(s.mac)}</td></tr>`).join('')}</tbody></table>` : ''}`;
  },

  ports(d) {
    const p = d.ports;
    if (!p) return fbxErr(d, 'ports');
    if (!p.length) return '<div class="empty">Aucune redirection de port</div>';
    const wan = x => (x.wanEnd && x.wanEnd !== x.wanStart ? `${x.wanStart}-${x.wanEnd}` : x.wanStart);
    return `<table class="fbx-tab fbx-ports"><thead><tr><th></th><th>Port</th><th>Vers</th><th>Description</th></tr></thead><tbody>${p.map(x => `
      <tr class="${x.enabled ? '' : 'off'}"><td>${canEdit() ? `<label class="fbx-sw" title="${x.enabled ? 'Désactiver' : 'Activer'}"><input type="checkbox" data-fbx-port="${x.id}" ${x.enabled ? 'checked' : ''}><i></i></label>` : (x.enabled ? '●' : '○')}</td>
        <td class="mono">${esc(String(wan(x)))} <small class="muted">${esc(String(x.proto || '').toUpperCase())}</small></td>
        <td class="mono">${esc(x.lanIp)}:${esc(String(x.lanPort))}${x.host ? ` <small class="muted">${esc(x.host)}</small>` : ''}</td>
        <td>${esc(x.comment)}${x.src ? ` <small class="muted">depuis ${esc(x.src)}</small>` : ''}</td></tr>`).join('')}</tbody></table>`;
  },

  system(d, w, opts = {}) {
    const s = d.system;
    if (!s) return fbxErr(d, 'system');
    const tc = v => (v >= 80 ? 'fbx-ko' : v >= 70 ? 'fbx-warn' : 'fbx-ok');
    const reboot = canEdit() ? `<button class="btn sm danger fbx-right" data-fbx-reboot>${symHtml('lucide:rotate-ccw')} Redémarrer</button>` : '';
    return `<div class="fbx-head">${opts.sub ? `<span class="fbx-sub muted">Boîtier</span>` : `${symHtml('lucide:router')}<b>${esc(s.model)}</b>`}${reboot}</div>
      <div class="fbx-sens">${s.sensors.map(x => `<div><b class="${tc(x.value)}">${x.value} °C</b><span>${esc(String(x.name).replace(/^Température /, ''))}</span></div>`).join('')}
        ${s.fans.map(x => `<div><b>${Number(x.value).toLocaleString('fr-FR')}</b><span>${esc(x.name)} (tr/min)</span></div>`).join('')}</div>
      <dl class="fbx-kv">
        <dt>Allumée depuis</dt><dd>${esc(s.uptimeVal ? fmtEta(s.uptimeVal) : s.uptime || '—')}</dd>
        <dt>Firmware</dt><dd>${esc(s.firmware || '—')}</dd>
        ${d.conn && !opts.sub ? `<dt>Connexion</dt><dd>${esc(FBX_MEDIA[d.conn.media] || d.conn.media || '')} · ${d.conn.state === 'up' ? '<span class="fbx-ok">en ligne</span>' : '<span class="fbx-ko">hors ligne</span>'}</dd>` : ''}
        <dt>Adresse MAC</dt><dd class="mono">${esc(s.mac || '—')}</dd>
      </dl>`;
  },

  calls(d) {
    const c = d.calls;
    if (!c) return fbxErr(d, 'calls');
    if (!c.length) return '<div class="empty">Aucun appel</div>';
    const IC = { missed: ['phone-missed', 'fbx-ko', 'manqué'], accepted: ['phone-incoming', 'fbx-ok', 'reçu'], outgoing: ['phone-outgoing', '', 'émis'] };
    return `<div class="fbx-calls">${c.map(x => {
      const [ic, cl, lb] = IC[x.type] || IC.accepted;
      return `<div class="fbx-call ${x.isNew ? 'new' : ''}"><span class="${cl}" title="Appel ${lb}">${symHtml('lucide:' + ic)}</span><b>${esc(x.name || x.number)}</b>${x.name ? `<span class="mono muted small">${esc(x.number)}</span>` : ''}
        <span class="fbx-right muted small">${esc(fbxAgo(x.date))}${x.duration ? ` · ${fmtEta(x.duration)}` : ''}</span></div>`;
    }).join('')}</div>`;
  }
};

async function fbxAction(w, body, okMsg) {
  try {
    await api(`/widgets/${pageOf(w)}/${w.id}/action`, { method: 'POST', body: { fbx: 1, ...body } });
    toast(okMsg);
  } catch (err) { toast(err.message, true); }
  for (const x of (page()?.widgets || []).filter(x => WIDGET_FBX.has(x.type))) { delete S.cache[x.id]; loadWidget(x); }
}
const WIDGET_FBX = new Set(['freebox', 'fbxdevices', 'fbxconn', 'fbxwifi', 'fbxnet', 'fbxports', 'fbxsystem']);
const fbxTabKey = w => 'hd_fbx_tab_' + w.id;
const fbxFilter = {}; // widgetId -> filtre d'appareils choisi

function fbxBind(w, el) {
  el.addEventListener('click', async e => {
    const t = e.target.closest('[data-fbx-tab],[data-fbx-go]');
    if (t && w.type === 'freebox') {
      localStorageSet(fbxTabKey(w), t.dataset.fbxTab || t.dataset.fbxGo);
      if (S.cache[w.id]) paintWidget(w, S.cache[w.id]);
      return;
    }
    const f = e.target.closest('[data-fbx-f]');
    if (f) { fbxFilter[w.id] = f.dataset.fbxF; if (S.cache[w.id]) paintWidget(w, S.cache[w.id]); return; }
    const ip = e.target.closest('[data-copyip]');
    if (ip && ip.dataset.copyip) { copyText(ip.dataset.copyip); return; }
    const intId = S.cache[w.id]?.integrationId;
    const wol = e.target.closest('[data-fbx-wol]');
    if (wol) return fbxAction(w, { integrationId: intId, op: 'wol', mac: wol.dataset.fbxWol }, `Demande de réveil envoyée à ${wol.dataset.name}`);
    const wf = e.target.closest('[data-fbx-wifi]');
    if (wf) {
      const on = wf.dataset.fbxWifi === '1';
      if (!on && !confirm('Couper le Wi-Fi de la Freebox ? Les appareils en Wi-Fi (et peut-être cet appareil) perdront la connexion ; il faudra le réactiver depuis un appareil en Ethernet ou l\'application Freebox.')) return;
      return fbxAction(w, { integrationId: intId, op: 'wifi', enabled: on }, on ? 'Wi-Fi activé ✓' : 'Wi-Fi coupé');
    }
    if (e.target.closest('[data-fbx-reboot]')) {
      if (!confirm('Redémarrer la Freebox ? Internet, le Wi-Fi, la télévision et le téléphone seront coupés quelques minutes.')) return;
      return fbxAction(w, { integrationId: intId, op: 'reboot' }, 'Redémarrage de la Freebox demandé');
    }
  });
  el.addEventListener('change', e => {
    const p = e.target.closest('[data-fbx-port]');
    if (!p) return;
    fbxAction(w, { integrationId: S.cache[w.id]?.integrationId, op: 'port', id: Number(p.dataset.fbxPort), enabled: p.checked }, p.checked ? 'Redirection activée ✓' : 'Redirection désactivée');
  });
}

const fbxRender = section => ({
  bind: fbxBind,
  dyn(d, w) {
    if (d.offline) return '<div class="empty">Freebox injoignable</div>';
    const cfg = w.config || {};
    if (section !== 'all') {
      const k = section === 'devices' ? 'devices' : section;
      return `<div class="fbx">${FBX[k](d, w, { filter: fbxFilter[w.id] })}</div>`;
    }
    const def = { 'Résumé': 'sum', 'Appareils': 'devices', 'Connexion': 'conn', 'Wi-Fi': 'wifi', 'Réseau local': 'net', 'Redirections': 'ports', 'Appels': 'calls' }[cfg.tab] || 'sum';
    let tab = localStorageGet(fbxTabKey(w)) || def;
    if (tab === 'system') tab = 'sum';
    const tabs = FBX_TABS;
    if (!tabs.some(([k]) => k === tab)) tab = 'sum';
    const body = tab === 'sum' ? FBX.sum(d, w) + FBX.system(d, w, { sub: true })
      : FBX[tab](d, w, { filter: fbxFilter[w.id], hideInactive: cfg.showInactive === false, showMac: cfg.showMac });
    return `<div class="fbx"><div class="fbx-tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-fbx-tab="${k}">${l}</button>`).join('')}</div>${body}</div>`;
  }
});
Object.assign(RENDER, {
  freebox: fbxRender('all'), fbxdevices: fbxRender('devices'), fbxconn: fbxRender('conn'), fbxwifi: fbxRender('wifi'),
  fbxnet: fbxRender('net'), fbxports: fbxRender('ports'), fbxsystem: fbxRender('system')
});

// ---------- favoris : déplacer un lien par appui long (mode modification) ----------
const bmAlpha = w => /^Alphab/.test(w.config?.order || '');
function bmBindDrag(w, el) {
  let timer = null, start = null, drag = null, suppressClick = false;
  const cancelWait = () => { clearTimeout(timer); timer = null; };
  const tileAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-tile]');
  const zoneAt = (x, y) => document.elementFromPoint(x, y)?.closest?.('[data-bmcat]');

  const begin = (tile, e) => {
    if (bmAlpha(w)) { toast('Liens classés par ordre alphabétique : choisis « Personnalisé » dans les réglages du widget pour les déplacer'); return; }
    const r = tile.getBoundingClientRect();
    const ghost = tile.cloneNode(true);
    ghost.classList.add('bm-ghost');
    Object.assign(ghost.style, { width: r.width + 'px', height: r.height + 'px', left: r.left + 'px', top: r.top + 'px' });
    document.body.appendChild(ghost);
    tile.classList.add('bm-placeholder');
    el.classList.add('bm-dragging');
    drag = { tile, ghost, dx: e.clientX - r.left, dy: e.clientY - r.top, before: tile.parentNode.children };
    navigator.vibrate?.(25);
  };
  const move = e => {
    const { tile, ghost } = drag;
    ghost.style.left = e.clientX - drag.dx + 'px';
    ghost.style.top = e.clientY - drag.dy + 'px';
    const over = tileAt(e.clientX, e.clientY);
    if (over && over !== tile && el.contains(over)) {
      const r = over.getBoundingClientRect();
      const list = over.classList.contains('bm-link');
      const after = list ? e.clientY > r.top + r.height / 2 : (e.clientY > r.bottom - r.height * 0.25 ? true : e.clientY < r.top + r.height * 0.25 ? false : e.clientX > r.left + r.width / 2);
      over.parentNode.insertBefore(tile, after ? over.nextSibling : over);
    } else if (!over) {
      const zone = zoneAt(e.clientX, e.clientY);
      if (zone && el.contains(zone) && !zone.contains(tile)) zone.appendChild(tile);
    }
    // défilement automatique près des bords de l'écran
    const edge = 60;
    if (e.clientY < edge) window.scrollBy(0, -12); else if (e.clientY > innerHeight - edge) window.scrollBy(0, 12);
  };
  const finish = () => {
    const { tile, ghost } = drag;
    ghost.remove();
    tile.classList.remove('bm-placeholder');
    el.classList.remove('bm-dragging');
    drag = null;
    suppressClick = true; setTimeout(() => { suppressClick = false; }, 400);
    // nouvel ordre lu dans la page
    const all = new Map((w.config.categories || []).flatMap(c => c.links).map(l => [l.id, l]));
    const before = JSON.stringify(w.config.categories.map(c => c.links.map(l => l.id)));
    for (const cat of w.config.categories) {
      const zone = $(`[data-bmcat="${cat.id}"]`, el);
      if (zone) cat.links = $$('[data-tile]', zone).map(t => all.get(t.dataset.tile)).filter(Boolean);
    }
    if (JSON.stringify(w.config.categories.map(c => c.links.map(l => l.id))) !== before) {
      savePages(false);
      fitWidget(w.id);
    }
  };

  el.addEventListener('pointerdown', e => {
    if (!S.edit || e.button > 0) return;
    const tile = e.target.closest('[data-tile]');
    if (!tile || !el.contains(tile)) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    cancelWait();
    timer = setTimeout(() => { timer = null; begin(tile, e); if (drag) try { el.setPointerCapture(start.id); } catch { /* pointeur déjà relâché */ } }, 380);
  });
  el.addEventListener('pointermove', e => {
    if (drag) { e.preventDefault(); move(e); return; }
    if (timer && start && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8) cancelWait(); // l'utilisateur fait défiler
  });
  const up = () => { cancelWait(); if (drag) finish(); };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  // empêche le défilement tactile pendant le déplacement
  el.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  // en mode modification : pas de menu contextuel sur appui long, et pas d'ouverture du lien juste après un déplacement
  el.addEventListener('contextmenu', e => { if (S.edit && e.target.closest('[data-tile]')) e.preventDefault(); });
  el.addEventListener('click', e => {
    if ((suppressClick || drag || S.edit) && e.target.closest('[data-tile]')) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

function symHtml(v) {
  const m = /^lucide:([a-z0-9-]{1,60})$/.exec(v || '');
  if (m) return `<span class="lic" style="--i:url('/icons/lucide/${m[1]}.svg')" role="img" aria-label="${m[1]}"></span>`;
  return `<span class="emo">${esc(v || '')}</span>`;
}
const ICON_SETS = [
  ['Serveurs & réseau', 'server:serveur|server-nas:nas serveur stockage|folder-network:partage réseau nas|server-cog:serveur réglages|hard-drive:disque nas stockage|hard-drive-download:disque téléchargement|hard-drive-upload:disque envoi|database:base de données nas|database-backup:sauvegarde|archive:archive sauvegarde|network:réseau|router:routeur box|wifi:wifi réseau|ethernet-port:réseau câble|cable:câble|cloud:cloud nuage|cloud-download:cloud téléchargement|container:docker conteneur|box:conteneur paquet|boxes:conteneurs docker|cpu:processeur|memory-stick:mémoire ram|monitor:écran ordinateur|monitor-cog:écran réglages|laptop:ordinateur portable|computer:ordinateur pc|pc-case:pc tour|terminal:terminal console|square-terminal:terminal ssh|code:code développement|git-branch:git|globe:web internet site|webhook:webhook automatisation|shield:sécurité|shield-check:sécurité|lock:verrou sécurité|key-round:clé mot de passe|activity:activité supervision|gauge:jauge performance|chart-line:graphique statistiques|chart-bar:statistiques|layout-dashboard:tableau de bord|radar:radar supervision|satellite-dish:satellite antenne|antenna:antenne|plug:prise énergie|power:alimentation|battery:batterie|thermometer:température|fan:ventilateur|magnet:aimant torrent'],
  ['Médias', 'film:film cinéma|clapperboard:cinéma vidéo|tv:télévision|tv-minimal:tv|popcorn:cinéma|video:vidéo|music:musique|headphones:casque musique|disc-3:disque musique|radio:radio|podcast:podcast|mic:micro|camera:photo appareil|image:image photo|images:photos galerie|gamepad-2:jeu jeux|book-open:lecture livre|library:bibliothèque livres|newspaper:actualités journal|rss:rss flux'],
  ['Maison', 'house:maison accueil|lamp:lampe|lightbulb:ampoule lumière|sofa:salon|bed:chambre|bath:salle de bain|cooking-pot:cuisine|utensils:cuisine repas recettes|coffee:café|thermometer-sun:chaleur température|sun:soleil météo|cloud-sun:météo|umbrella:pluie météo|trees:jardin arbres|flower-2:fleur jardin|dog:chien|cat:chat|baby:bébé|car:voiture|bike:vélo|plane:avion voyage|train-front:train voyage|map:carte|map-pin:lieu|calendar:calendrier agenda|clock:horloge|alarm-clock:réveil|bell:notification'],
  ['Fichiers & docs', 'folder:dossier|folder-open:dossier|file:fichier|file-text:document|files:fichiers|notebook-pen:notes|sticky-note:note|clipboard-list:liste|list-todo:tâches|book:livre|bookmark:favori marque-page|download:téléchargement|upload:envoi|share-2:partage|link:lien|mail:mail courriel|message-circle:message|inbox:boîte de réception|printer:imprimante|scan:scanner'],
  ['Divers', 'star:étoile favori|heart:cœur|flag:drapeau|tag:étiquette|sparkles:nouveau|rocket:fusée|zap:éclair|flame:feu|wrench:outil|settings:réglages|hammer:bricolage|briefcase:travail|graduation-cap:études école|shopping-cart:courses achats|wallet:portefeuille|euro:argent budget|piggy-bank:épargne|gift:cadeau|trophy:trophée|smile:sourire|user:utilisateur|users:famille utilisateurs|ghost:fantôme|bot:robot ia|brain:cerveau ia|puzzle:puzzle']
].map(([cat, list]) => [cat, list.split('|').map(x => { const [n, fr] = x.split(':'); return { n, fr }; })]);
const EMOJIS = '🏠 🖥️ 💻 🗄️ 💾 📡 🌐 🛡️ 🔒 🐳 📦 ⚙️ 🔧 🛠️ 🎬 📺 🎵 🎧 🎮 📷 📖 📰 📚 🗂️ 📁 📝 📅 ⏰ 🔔 ☁️ 🌤️ 🌡️ 💡 🔌 🔋 📊 📈 🚀 ⭐ ❤️ 🏡 🚗 ✈️ 🍳 🛒 💰 🤖 🧪 🎨 🧩 🐱 🐶 🌿'.split(' ');
let LUCIDE_INDEX = null;
// fenêtre de choix : renvoie « lucide:nom », un emoji, '' (aucune) ou null (annulé)
function pickIcon(current) {
  return new Promise(resolve => {
    let done = false;
    const m = modal({
      title: 'Choisir une icône',
      body: `<div class="ip">
        <input class="input" type="search" placeholder="Rechercher (serveur, nas, rss, film, maison…)" data-ipq>
        <div class="ip-tabs">${ICON_SETS.map(([c], i) => `<button type="button" class="btn sm ${i ? '' : 'on'}" data-ipc="${i}">${esc(c)}</button>`).join('')}<button type="button" class="btn sm" data-ipc="emoji">Emojis</button></div>
        <div class="ip-grid" data-ipg></div>
        <div class="muted small ip-foot">Icônes <a href="https://lucide.dev" target="_blank" rel="noopener">Lucide</a> (licence ISC) · la recherche couvre aussi les ${'2 400'} icônes de la bibliothèque, en anglais</div>
      </div>`,
      footer: `<button class="btn" data-ipnone style="margin-right:auto">Aucune icône</button><button class="btn" data-ipx>Annuler</button>`
    });
    const finish = v => { if (done) return; done = true; m.close(); resolve(v); };
    const grid = $('[data-ipg]', m.el);
    const cell = v => `<button type="button" class="ip-i ${v === current ? 'on' : ''}" data-ipv="${esc(v)}" title="${esc(v.replace(/^lucide:/, ''))}">${symHtml(v)}</button>`;
    const show = i => {
      $$('[data-ipc]', m.el).forEach(b => b.classList.toggle('on', b.dataset.ipc === String(i)));
      grid.innerHTML = i === 'emoji' ? EMOJIS.map(cell).join('') : ICON_SETS[i][1].map(x => cell('lucide:' + x.n)).join('');
    };
    show(0);
    $('[data-ipq]', m.el).addEventListener('input', async e => {
      const q = e.target.value.trim().toLowerCase();
      if (!q) return show(0);
      $$('[data-ipc]', m.el).forEach(b => b.classList.remove('on'));
      const seen = new Set(), out = [];
      for (const [, list] of ICON_SETS) for (const x of list) if ((x.n + ' ' + x.fr).toLowerCase().includes(q) && !seen.has(x.n)) { seen.add(x.n); out.push(x.n); }
      if (!LUCIDE_INDEX) { try { LUCIDE_INDEX = await (await fetch('/icons/lucide-index.json')).json(); } catch { LUCIDE_INDEX = {}; } }
      if (e.target.value.trim().toLowerCase() !== q) return; // une autre frappe a eu lieu entre-temps
      for (const [n, tags] of Object.entries(LUCIDE_INDEX)) {
        if (out.length >= 160) break;
        if (!seen.has(n) && (n.includes(q) || tags.includes(q))) { seen.add(n); out.push(n); }
      }
      grid.innerHTML = out.length ? out.map(n => cell('lucide:' + n)).join('') : '<div class="muted small" style="grid-column:1/-1;padding:12px">Aucune icône trouvée. Essaie en anglais (ex. « server », « film »).</div>';
    });
    m.el.addEventListener('click', e => {
      const c = e.target.closest('[data-ipc]'); if (c) { $('[data-ipq]', m.el).value = ''; show(c.dataset.ipc === 'emoji' ? 'emoji' : Number(c.dataset.ipc)); return; }
      const v = e.target.closest('[data-ipv]'); if (v) return finish(v.dataset.ipv);
      if (e.target.closest('[data-ipnone]')) return finish('');
      if (e.target.closest('[data-ipx]')) return finish(null);
    });
    const obs = new MutationObserver(() => { if (!m.el.isConnected) { obs.disconnect(); finish(null); } });
    obs.observe(document.body, { childList: true, subtree: true });
    setTimeout(() => $('[data-ipq]', m.el)?.focus(), 50);
  });
}
// relie les boutons « Choisir… » d'un formulaire à la fenêtre de choix
function bindIconPick(root) {
  root.addEventListener('click', async e => {
    const b = e.target.closest('[data-iconpick]');
    if (!b) return;
    e.preventDefault();
    const inp = b.parentElement.querySelector('input[type=hidden]');
    const v = await pickIcon(inp.value);
    if (v === null) return;
    inp.value = v;
    b.innerHTML = (v ? symHtml(v) : '<span class="muted">Aucune</span>') + '<span class="small muted">Choisir…</span>';
  });
}

function optionField(o, val) {
  const v = val ?? o.default ?? '';
  switch (o.type) {
    case 'checkbox': return `<label class="chk"><input type="checkbox" name="opt_${o.key}" ${v ? 'checked' : ''}> ${esc(o.label)}</label>`;
    case 'number': return `<label>${esc(o.label)}<input type="number" step="any" name="opt_${o.key}" value="${esc(v)}"></label>`;
    case 'select': return `<label>${esc(o.label)}<select name="opt_${o.key}">${o.options.map(x => `<option ${x === v ? 'selected' : ''}>${esc(x)}</option>`).join('')}</select></label>`;
    case 'textarea': return `<label>${esc(o.label)}<textarea name="opt_${o.key}">${esc(v)}</textarea></label>`;
    case 'targets': return `<div class="up-field"><div class="small muted" style="margin-bottom:6px">${esc(o.label)}</div>
      <input type="hidden" name="opt_${o.key}" value="${esc(JSON.stringify(Array.isArray(v) ? v : []))}">
      <div class="upf-list" data-uplist></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="btn sm" data-upadd>＋ Ajouter un service</button><button type="button" class="btn sm" data-upimp>Importer depuis les favoris</button></div>
      <div class="help">Adresse web (<span class="mono">https://cloud.exemple.fr</span>, <span class="mono">http://192.168.1.10:8096</span>) ou hôte:port pour tester un port TCP (<span class="mono">192.168.1.10:22</span>, <span class="mono">nas.local:445</span>). Une page qui demande une connexion (401, 403) compte comme en ligne ; une erreur 5xx ou une absence de réponse, comme en panne.</div></div>`;
    case 'haentities': return `<div class="hae-field"><div class="small muted" style="margin-bottom:6px">${esc(o.label)}</div>
      <input type="hidden" name="opt_${o.key}" value="${esc(JSON.stringify(Array.isArray(v) ? v : []))}">
      <div class="hae-list" data-haelist></div>
      <button type="button" class="btn sm" data-haeadd>＋ Ajouter des entités…</button></div>`;
    case 'ticker': return `<label>${esc(o.label)}<div style="display:flex;gap:8px"><input name="opt_${o.key}" value="${esc(v)}" style="flex:1" placeholder="Nom ou symbole : apple, lvmh, or, bitcoin…" autocapitalize="characters"><button class="btn" type="button" data-tick>Rechercher</button></div></label>
      <div class="geo-res" data-tickres></div>
      <div class="help">Symboles Yahoo Finance. Exemples : <span class="mono">AAPL</span> (Apple), <span class="mono">MC.PA</span> (LVMH, Paris), <span class="mono">^FCHI</span> (CAC 40), <span class="mono">GC=F</span> (or, $/once), <span class="mono">BTC-EUR</span>, <span class="mono">ETH-EUR</span>, <span class="mono">EURUSD=X</span>.</div>`;
    case 'city': return `<label>${esc(o.label)}<div style="display:flex;gap:8px"><input name="opt_${o.key}" value="${esc(v)}" style="flex:1"><button class="btn" type="button" data-geo>Rechercher</button></div></label><div class="geo-res" data-geores></div>`;
    case 'icon': return `<label>${esc(o.label)}<span class="icon-field"><input type="hidden" name="opt_${o.key}" value="${esc(v)}">
      <button type="button" class="btn icon-pick" data-iconpick>${v ? symHtml(v) : '<span class="muted">Aucune</span>'}<span class="small muted">Choisir…</span></button></span></label>`;
    default: return `<label>${esc(o.label)}<input name="opt_${o.key}" value="${esc(v)}"></label>`;
  }
}

function widgetForm(orig) {
  const w = clone(orig);
  const d = S.meta.widgets[w.type];
  const compatible = S.integrations.filter(i => S.meta.integrations[i.type]?.provides.includes(d.kind));
  const intField = !d.integrations ? '' : `
    <div><div class="small muted" style="margin-bottom:6px">${d.integrations === 'one' ? 'Source' : 'Sources'}${d.integrations === 'optional' ? ' (optionnel)' : ''}</div>
    ${compatible.length ? `<div class="int-pick">${compatible.map(i => `
      <label class="chk"><input type="${d.integrations === 'one' ? 'radio' : 'checkbox'}" name="int" value="${i.id}" ${w.integrations.includes(i.id) ? 'checked' : ''}>
      ${esc(i.name)} <span class="muted small">(${esc(S.meta.integrations[i.type].label)})</span></label>`).join('')}</div>`
      : '<div class="help">Aucune intégration compatible. Ajoute-en une dans ⚙ Paramètres → Intégrations.</div>'}</div>`;
  const m = modal({
    title: `${orig.id ? 'Configurer' : 'Nouveau'} : ${d.label}`, wide: w.type === 'bookmarks',
    body: `<form class="form" id="wForm">
      <div class="row2">
        <label>Titre<input name="title" value="${esc(w.title)}" maxlength="60"></label>
        <div class="row2">
          <label>Largeur<select name="w">${WIDTHS.map(n => `<option value="${n}" ${n === w.w ? 'selected' : ''}>${n}/12</option>`).join('')}</select></label>
          <label>Rafraîchir (s)<input type="number" name="refresh" min="3" value="${w.refresh}"></label>
        </div>
      </div>
      <div class="row2">
        <label>Hauteur en px (0 = automatique, -1 = aligner)<input type="number" name="h" min="-1" step="10" value="${Number(w.h) || 0}"></label>
        ${orig.id ? `<label>Onglet<select name="tab">${S.dash.pages.map(pg => `<option value="${pg.id}" ${pg.id === page().id ? 'selected' : ''}>${/^lucide:/.test(pg.icon || '') ? '' : esc(pg.icon || '')} ${esc(pg.name)}</option>`).join('')}</select></label>` : '<div></div>'}
      </div>
      <label class="chk"><input type="checkbox" name="hideMobile" ${w.hideMobile ? 'checked' : ''}> Masquer sur téléphone (écran de moins de ${MOBILE_W} px)</label>
      ${['title', 'search', 'reader', 'files'].includes(w.type) ? '' : `<label class="chk"><input type="checkbox" name="hideTitle" ${w.hideTitle ? 'checked' : ''}> Masquer le titre du widget (plus de place ; il reste visible en mode Modifier)</label>`}
      ${orig.id ? `<label>Aligner le haut sur
        <select name="anchor">
          <option value="">— position libre —</option>
          ${page().widgets.filter(x => x.id !== w.id).map(x => `
            <option value="${x.id}:top" ${w.anchor?.id === x.id && w.anchor.edge === 'top' ? 'selected' : ''}>le haut de « ${esc(x.title)} »</option>
            <option value="${x.id}:bottom" ${w.anchor?.id === x.id && w.anchor.edge === 'bottom' ? 'selected' : ''}>le bas de « ${esc(x.title)} »</option>`).join('')}
        </select></label>
      <div class="help">Le widget suit l'autre quand il bouge ou change de taille. Active le placement « Libre » de l'onglet (il s'active tout seul si besoin).</div>` : ''}
      ${intField}
      ${(d.options || []).map(o => optionField(o, w.config?.[o.key])).join('')}
      ${w.type === 'bookmarks' ? '<div class="section-lbl">Catégories et liens</div><div id="bmEditor"></div><div class="help">Icône : nom du catalogue <a href="https://dashboardicons.com" target="_blank" rel="noopener" style="color:var(--accent)">dashboardicons.com</a> (ex. <span class="mono">plex</span>, <span class="mono">uptime-kuma</span>), une URL d\'image ou un emoji. Laisse vide pour essayer le nom du service puis l\'icône du site. « URL de test » permet de vérifier une adresse interne différente du lien.</div>' : ''}
    </form>`,
    footer: '<button class="btn" data-cancel>Annuler</button><button class="btn primary" data-save>Enregistrer</button>'
  });
  const form = $('#wForm', m.el);
  bindIconPick(form);

  // --- éditeur de favoris ---
  let cats = clone(w.config?.categories || []);
  const bmEl = $('#bmEditor', m.el);
  const collect = () => {
    if (!bmEl) return;
    cats = $$('.cat-box', bmEl).map(box => ({
      id: box.dataset.id, name: $('[data-cname]', box).value,
      links: $$('.link-row', box).map(r => ({
        id: r.dataset.id, name: $('[data-k=name]', r).value, url: $('[data-k=url]', r).value.trim(),
        icon: $('[data-k=icon]', r).value.trim(), desc: $('[data-k=desc]', r).value,
        pingUrl: r.dataset.ping || '', noPing: r.dataset.noping === '1'
      }))
    }));
  };
  const drawBm = () => {
    if (!bmEl) return;
    bmEl.innerHTML = cats.map((c, ci) => `
      <div class="cat-box" data-id="${c.id}">
        <div class="cat-h"><input class="input" data-cname value="${esc(c.name)}" placeholder="Nom de la catégorie">
          <button type="button" class="iconbtn" data-cup="${ci}" title="Monter">↑</button>
          <button type="button" class="iconbtn" data-cdel="${ci}" title="Supprimer la catégorie">✕</button></div>
        ${c.links.map((l, li) => `
          <div class="link-row" data-id="${l.id}" data-ping="${esc(l.pingUrl || '')}" data-noping="${l.noPing ? 1 : 0}">
            <span class="ico-prev" title="Aperçu de l'icône">${iconHtml(l.icon, l.name, l.url)}</span>
            <input class="input" data-k="name" value="${esc(l.name)}" placeholder="Nom">
            <input class="input" data-k="url" value="${esc(l.url)}" placeholder="https://…">
            <input class="input" data-k="icon" value="${esc(l.icon)}" placeholder="nom ou URL d’image" title="Nom du catalogue dashboardicons.com (ex. plex), URL d’une image (https://…/logo.png) ou emoji">
            <input class="input" data-k="desc" value="${esc(l.desc)}" placeholder="description">
            <span style="white-space:nowrap">
              <button type="button" class="iconbtn" data-lping="${ci}.${li}" title="Test de statut : ${l.noPing ? 'désactivé' : (l.pingUrl ? 'URL ' + esc(l.pingUrl) : 'sur le lien')}">${l.noPing ? '○' : '●'}</button>
              <button type="button" class="iconbtn" data-lup="${ci}.${li}" title="Monter">↑</button>
              <button type="button" class="iconbtn" data-ldel="${ci}.${li}" title="Supprimer">✕</button></span>
          </div>`).join('')}
        <button type="button" class="btn sm" data-ladd="${ci}">＋ Lien</button>
      </div>`).join('') + '<button type="button" class="btn sm" data-cadd>＋ Catégorie</button>';
  };
  drawBm();
  // aperçu de l'icône mis à jour pendant la saisie
  let prevT = null;
  bmEl?.addEventListener('input', e => {
    const row = e.target.closest('.link-row');
    if (!row || !['icon', 'name', 'url'].includes(e.target.dataset.k)) return;
    clearTimeout(prevT);
    prevT = setTimeout(() => {
      $('.ico-prev', row).innerHTML = iconHtml($('[data-k=icon]', row).value, $('[data-k=name]', row).value, $('[data-k=url]', row).value);
    }, 400);
  });
  bmEl?.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    collect();
    const ds = b.dataset;
    const [ci, li] = String(ds.lup ?? ds.ldel ?? ds.lping ?? '').split('.').map(Number);
    if ('cadd' in ds) cats.push({ id: uid(), name: 'Nouvelle catégorie', links: [] });
    else if (ds.cdel !== undefined) { if (confirm('Supprimer cette catégorie ?')) cats.splice(+ds.cdel, 1); }
    else if (ds.cup !== undefined && +ds.cup > 0) cats.splice(+ds.cup - 1, 0, cats.splice(+ds.cup, 1)[0]);
    else if (ds.ladd !== undefined) cats[+ds.ladd].links.push({ id: uid(), name: '', url: '', icon: '', desc: '' });
    else if (ds.ldel !== undefined) cats[ci].links.splice(li, 1);
    else if (ds.lup !== undefined && li > 0) cats[ci].links.splice(li - 1, 0, cats[ci].links.splice(li, 1)[0]);
    else if (ds.lping !== undefined) {
      const l = cats[ci].links[li];
      const v = prompt('URL à tester pour le statut (vide = le lien lui-même, « non » = pas de test) :', l.noPing ? 'non' : (l.pingUrl || ''));
      if (v !== null) { l.noPing = v.trim().toLowerCase() === 'non'; l.pingUrl = l.noPing ? '' : v.trim(); }
    }
    drawBm();
  });

  // --- services surveillés (disponibilité) ---
  const upIn = form.opt_targets, upList = $('[data-uplist]', m.el);
  let ups = [];
  try { ups = JSON.parse(upIn?.value || '[]'); } catch { ups = []; }
  const upSync = () => { if (!upList) return; $$('.upf-row', upList).forEach((r, i) => { if (ups[i]) { ups[i].name = $('[data-upn]', r).value.trim(); ups[i].url = $('[data-upu]', r).value.trim(); } }); };
  const upCollect = () => { upSync(); return ups.filter(x => x.url); };
  const upDraw = () => {
    if (!upList) return;
    upList.innerHTML = ups.length ? ups.map((x, i) => `
      <div class="upf-row"><input class="input" data-upn value="${esc(x.name || '')}" placeholder="Nom">
        <input class="input mono" data-upu value="${esc(x.url || '')}" placeholder="https://… ou hôte:port">
        <button type="button" class="iconbtn" data-upup="${i}" title="Monter">↑</button><button type="button" class="iconbtn" data-updel="${i}" title="Retirer">✕</button></div>`).join('')
      : '<div class="help">Aucun service : ajoute-en un ou importe tes favoris.</div>';
  };
  upDraw();
  upList && m.el.addEventListener('click', e => {
    const up = e.target.closest('[data-upup]'), del = e.target.closest('[data-updel]');
    if (up || del) {
      upSync();
      const i = Number((up || del).dataset[up ? 'upup' : 'updel']);
      if (del) ups.splice(i, 1); else if (i > 0) [ups[i - 1], ups[i]] = [ups[i], ups[i - 1]];
      return upDraw();
    }
    if (e.target.closest('[data-upadd]')) { upSync(); ups.push({ id: uid(), name: '', url: '' }); upDraw(); $$('[data-upn]', upList).at(-1)?.focus(); return; }
    if (e.target.closest('[data-upimp]')) {
      upSync();
      const have = new Set(ups.map(x => x.url.replace(/\/+$/, '').toLowerCase()));
      const links = S.dash.pages.flatMap(p => p.widgets).filter(x => x.type === 'bookmarks').flatMap(x => (x.config?.categories || []).flatMap(c => c.links)).filter(l => !l.noPing);
      let n = 0;
      for (const l of links) {
        const u = (l.pingUrl || l.url || '').trim();
        if (!/^https?:\/\//i.test(u) || have.has(u.replace(/\/+$/, '').toLowerCase())) continue;
        have.add(u.replace(/\/+$/, '').toLowerCase()); ups.push({ id: uid(), name: l.name, url: u }); n++;
      }
      upDraw();
      toast(n ? `${n} service(s) importé(s) depuis les favoris` : 'Rien de nouveau à importer');
    }
  });

  // --- entités Home Assistant ---
  const haIn = form.opt_entities, haList = $('[data-haelist]', m.el);
  let haEnts = [];
  try { haEnts = JSON.parse(haIn?.value || '[]'); } catch { haEnts = []; }
  // relit noms et icônes saisis avant de redessiner ou d'enregistrer
  const haSync = () => { if (!haList) return; $$('.hae-row', haList).forEach((r, i) => { if (!haEnts[i]) return; haEnts[i].name = $('[data-haename]', r).value.trim(); haEnts[i].icon = $('input[type=hidden]', r).value; }); };
  const haCollect = () => { haSync(); return haEnts.map(({ id, name, icon, label, dc }) => ({ id, name, icon, label, dc })); };
  const haDraw = () => {
    if (!haList) return;
    haList.innerHTML = haEnts.length ? haEnts.map((e, i) => `
      <div class="hae-row">
        <span class="icon-field"><input type="hidden" value="${esc(e.icon || '')}"><button type="button" class="btn sm icon-pick" data-iconpick title="Icône (vide = automatique)">${e.icon ? symHtml(e.icon) : symHtml(haIcon({ id: e.id, domain: e.id.split('.')[0], state: 'on', deviceClass: e.dc }))}</button></span>
        <input class="input" data-haename value="${esc(e.name || '')}" placeholder="${esc(e.label || e.id)}" title="Nom affiché (vide = nom Home Assistant)">
        <span class="mono small muted hae-id" title="${esc(e.id)}">${esc(e.id)}</span>
        <button type="button" class="iconbtn" data-haeup="${i}" title="Monter">↑</button>
        <button type="button" class="iconbtn" data-haedel="${i}" title="Retirer">✕</button>
      </div>`).join('') : '<div class="help">Aucune entité : clique sur « Ajouter des entités ».</div>';
  };
  haDraw();
  haList && m.el.addEventListener('click', async e => {
    const up = e.target.closest('[data-haeup]'), del = e.target.closest('[data-haedel]');
    if (up || del) {
      haSync();
      const i = Number((up || del).dataset[up ? 'haeup' : 'haedel']);
      if (del) haEnts.splice(i, 1); else if (i > 0) [haEnts[i - 1], haEnts[i]] = [haEnts[i], haEnts[i - 1]];
      return haDraw();
    }
    if (!e.target.closest('[data-haeadd]')) return;
    const intId = form.querySelector('input[name=int]:checked')?.value;
    if (!intId) return toast('Choisis d\'abord la source Home Assistant ci-dessus', true);
    haSync();
    const picked = await pickHaEntities(intId, haEnts.map(x => x.id));
    if (!picked) return;
    const keep = new Map(haEnts.map(x => [x.id, x]));
    haEnts = picked.map(p => keep.get(p.id) || { id: p.id, name: '', icon: '', label: p.name, dc: p.dc });
    haDraw();
  });

  // --- recherche de symbole (cours) ---
  $('[data-tick]', m.el)?.addEventListener('click', async () => {
    const inp = form.opt_symbol, box = $('[data-tickres]', m.el);
    const q = inp.value.trim();
    if (!q) return;
    box.innerHTML = '<span class="muted small">Recherche…</span>';
    try {
      const res = await api('/finance/search?q=' + encodeURIComponent(q));
      box.innerHTML = res.map((r, i) => `<button type="button" class="btn sm" data-ti="${i}"><b class="mono">${esc(r.symbol)}</b> ${esc(r.name)} <span class="muted">${esc([r.type, r.exchange].filter(Boolean).join(' · '))}</span></button>`).join('') || '<span class="muted small">Aucun résultat. Essaie le nom en anglais ou le symbole.</span>';
      box.onclick = e => {
        const b = e.target.closest('[data-ti]');
        if (!b) return;
        const r = res[+b.dataset.ti];
        inp.value = r.symbol;
        box.innerHTML = `<span class="small" style="color:var(--ok)">✓ ${esc(r.symbol)} · ${esc(r.name)}${r.exchange ? ` (${esc(r.exchange)})` : ''}</span>`;
      };
    } catch (e) { box.innerHTML = `<span class="w-err">${esc(e.message)}</span>`; }
  });
  $('[data-tick]', m.el) && form.opt_symbol.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('[data-tick]', m.el).click(); } });

  // --- recherche de ville (météo) ---
  $('[data-geo]', m.el)?.addEventListener('click', async () => {
    const q = form.opt_city.value.trim();
    const box = $('[data-geores]', m.el);
    if (!q) return;
    box.innerHTML = '<span class="muted small">Recherche…</span>';
    try {
      const res = await api('/geocode?q=' + encodeURIComponent(q));
      box.innerHTML = res.map((r, i) => `<button type="button" class="btn sm" data-gi="${i}">${esc(r.name)} <span class="muted">${esc(r.admin)}</span></button>`).join('') || '<span class="muted small">Aucun résultat</span>';
      box.onclick = e => {
        const b = e.target.closest('[data-gi]');
        if (!b) return;
        const r = res[+b.dataset.gi];
        form.opt_city.value = r.name; form.opt_lat.value = r.lat; form.opt_lon.value = r.lon;
        box.innerHTML = `<span class="small" style="color:var(--ok)">✓ ${esc(r.name)} (${r.lat.toFixed(3)}, ${r.lon.toFixed(3)})</span>`;
      };
    } catch (e) { box.innerHTML = `<span class="w-err">${esc(e.message)}</span>`; }
  });

  $('[data-cancel]', m.el).onclick = m.close;
  $('[data-save]', m.el).onclick = () => {
    collect();
    const fd = new FormData(form);
    w.title = fd.get('title').trim() || d.label;
    w.w = Number(fd.get('w'));
    w.refresh = Math.max(3, Number(fd.get('refresh')) || d.refresh);
    w.h = Math.max(0, Number(fd.get('h')) || 0);
    w.hideMobile = fd.get('hideMobile') === 'on';
    w.hideTitle = fd.get('hideTitle') === 'on';
    const anc = String(fd.get('anchor') || '');
    if (anc) { const [id, edge] = anc.split(':'); w.anchor = { id, edge }; } else delete w.anchor;
    if (w.anchor && !page().free) { page().free = true; toast('Placement « Libre » activé pour cet onglet'); }
    w.integrations = d.integrations ? fd.getAll('int') : [];
    w.config = w.config || {};
    for (const o of d.options || []) {
      const el = form[`opt_${o.key}`];
      w.config[o.key] = o.type === 'checkbox' ? el.checked : o.type === 'number' ? Number(el.value) : o.type === 'haentities' ? haCollect() : o.type === 'targets' ? upCollect() : el.value;
    }
    if (w.type === 'bookmarks') w.config.categories = cats.map(c => ({ ...c, links: c.links.filter(l => l.url) }));
    const ws = page().widgets;
    const dest = fd.get('tab');
    if (orig.id && dest && dest !== page().id) {
      // déplacement vers un autre onglet : placé automatiquement dans la grille de destination
      ws.splice(ws.findIndex(x => x.id === orig.id), 1);
      delete w.x; delete w.y; delete w.anchor;
      S.dash.pages.find(pg => pg.id === dest).widgets.push(w);
      toast(`Widget déplacé vers « ${S.dash.pages.find(pg => pg.id === dest).name} »`);
    } else if (orig.id) ws[ws.findIndex(x => x.id === orig.id)] = w;
    else ws.push({ ...w, id: uid() });
    m.close();
    savePages();
  };
}

// ================= Paramètres (intégrations, apparence, général) =================
async function openAdmin(tab = 'int') {
  await ensureAdminData();
  const m = modal({ title: 'Paramètres', wide: true, body: `<div class="pills"><button class="btn" data-pill="int">${symHtml('lucide:plug')} Intégrations</button><button class="btn" data-pill="theme">${symHtml('lucide:palette')} Apparence</button><button class="btn" data-pill="set">${symHtml('lucide:sliders-horizontal')} Général</button></div><div id="admBody"></div>` });
  const show = t => {
    $$('[data-pill]', m.el).forEach(b => b.classList.toggle('on', b.dataset.pill === t));
    ({ int: adminIntegrations, theme: adminTheme, set: adminSettings })[t]($('#admBody', m.el), m);
  };
  m.el.addEventListener('click', e => { const p = e.target.closest('[data-pill]'); if (p) show(p.dataset.pill); });
  show(tab);
}

function adminTheme(box) {
  const th = { mode: 'auto', dark: 'Ardoise', light: 'Clair', accentDark: '', accentLight: '', css: '', ...(S.dash.settings.theme || {}) };
  const P = S.meta.themes;
  const sw = (kind, name, p) => `<button type="button" class="theme-sw ${th[kind] === name ? 'on' : ''}" data-sw="${kind}" data-name="${esc(name)}">
      <span class="pv" style="background:${p.bg}"><i style="background:${p.card}"></i><i style="background:${p.card}"></i><i style="background:${p.accent};flex:.35"></i></span>
      <span class="nm">${esc(name)}</span></button>`;
  const accent = (kind, def) => `<div class="accent-row">
      <label class="chk" style="margin:0"><input type="checkbox" data-acc-on="${kind}" ${th[kind] ? 'checked' : ''}> Couleur d'accent personnalisée</label>
      <input type="color" data-acc="${kind}" value="${esc(th[kind] || def)}" ${th[kind] ? '' : 'disabled'}></div>`;
  box.innerHTML = `
    <form class="form" id="themeForm">
      <label>Mode par défaut
        <select name="mode">${Object.entries(MODE_LABEL).map(([k, v]) => `<option value="${k}" ${th.mode === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
      <div class="help">Le bouton ${MODE_ICON.auto} de l'en-tête change le mode sur un seul appareil, sans toucher à ce réglage.</div>
      <div class="section-lbl">Thème sombre</div>
      <div class="theme-grid">${Object.entries(P.dark).map(([n, p]) => sw('dark', n, p)).join('')}</div>
      ${accent('accentDark', P.dark[th.dark]?.accent || '#6ee2ff')}
      <div class="section-lbl">Thème clair</div>
      <div class="theme-grid">${Object.entries(P.light).map(([n, p]) => sw('light', n, p)).join('')}</div>
      ${accent('accentLight', P.light[th.light]?.accent || '#0a84c6')}
      <div class="section-lbl">CSS personnalisé</div>
      <div class="help">Ce CSS est ajouté après le thème, sur toutes les pages. Variables disponibles :
        <code>--bg --bg2 --card --card-h --line --text --muted --accent --ok --warn --bad --radius --font</code>.
        Cible un mode avec <code>:root.th-dark</code> ou <code>:root.th-light</code>.</div>
      <textarea class="input css-edit" name="css" spellcheck="false" placeholder="/* Exemple */
:root.th-dark { --bg: #101418; --accent: #ff79c6; }
.widget { border-radius: 18px; }
.greet h1 { font-size: 40px; }">${esc(th.css)}</textarea>
      <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
        <button class="btn" type="button" data-theme-reset>Thème par défaut</button>
        <button class="btn primary">Enregistrer</button>
      </div>
    </form>`;
  const f = $('#themeForm', box);
  f.addEventListener('click', e => {
    const b = e.target.closest('[data-sw]');
    if (!b) return;
    th[b.dataset.sw] = b.dataset.name;
    $$(`[data-sw="${b.dataset.sw}"]`, f).forEach(x => x.classList.toggle('on', x === b));
    const kind = b.dataset.sw === 'dark' ? 'accentDark' : 'accentLight';
    const inp = $(`[data-acc="${kind}"]`, f);
    if (inp.disabled) inp.value = P[b.dataset.sw][b.dataset.name].accent;
  });
  $$('[data-acc-on]', f).forEach(c => c.addEventListener('change', () => { $(`[data-acc="${c.dataset.accOn}"]`, f).disabled = !c.checked; }));
  const save = async theme => {
    try {
      const r = await api('/settings', { method: 'PUT', body: { theme } });
      S.dash.settings = r.settings;
      S.session.themeMode = r.settings.theme.mode;
      localStorageSet('hd_mode_default', S.session.themeMode);
      reloadThemeCss();
      applyMode();
      toast('Apparence enregistrée ✓');
      renderApp();
      adminTheme(box);
    } catch (err) { toast(err.message, true); }
  };
  $('[data-theme-reset]', f).onclick = () => { if (confirm('Revenir au thème par défaut ? Le CSS personnalisé sera effacé.')) save({}); };
  f.onsubmit = e => {
    e.preventDefault();
    const acc = k => ($(`[data-acc-on="${k}"]`, f).checked ? $(`[data-acc="${k}"]`, f).value : '');
    save({ mode: f.mode.value, dark: th.dark, light: th.light, accentDark: acc('accentDark'), accentLight: acc('accentLight'), css: f.css.value });
  };
}

// ---------- intégrations : catégories et logos ----------
// logos des services : Simple Icons (CC0, voir public/icons/brands/LICENSE) ; sinon une icône Lucide
const INT_CATS = [['mach', 'Machines & conteneurs'], ['net', 'Réseau & sécurité'], ['backup', 'Sauvegardes'], ['media', 'Médias & téléchargements'], ['home', 'Maison connectée'], ['read', 'Lecture & agenda'], ['web', 'Sites web & statistiques'], ['social', 'Réseaux sociaux (publication)'], ['files', 'Fichiers'], ['other', 'Autres']];
const INT_LOOK = {
  agent: ['mach', 'lucide:server', ''], local: ['mach', 'lucide:cpu', ''], glances: ['mach', 'lucide:activity', '#3f9d58'], docker: ['mach', 'docker', '#2496ed'],
  plex: ['media', 'plex', '#ebaf00'], jellyfin: ['media', 'jellyfin', '#00a4dc'], qbittorrent: ['media', 'qbittorrent', '#2f67ba'],
  homeassistant: ['home', 'homeassistant', '#18bcf2'],
  freshrss: ['read', 'freshrss', '#0062be'], calendar: ['read', 'lucide:calendar-days', '#e0743a'],
  umami: ['web', 'umami', '#101010'], adguard: ['net', 'adguard', '#68bc71'], npm: ['net', 'nginxproxymanager', '#f15833'], uptimekuma: ['net', 'uptimekuma', '#5cdd8b'], backrest: ['backup', 'lucide:archive-restore', '#3f7fd8'], restserver: ['backup', 'lucide:database-backup', '#2b9a8f'], demo: ['other', 'lucide:flask-conical', '#6b7280'],
  mastodon: ['social', 'mastodon', '#6364ff'], bluesky: ['social', 'bluesky', '#1185fe'], threads: ['social', 'threads', '#101010'],
  xsocial: ['social', 'x', '#101010'], demosocial: ['social', 'lucide:share-2', '#6b7280'],
  karakeep: ['read', 'karakeep', '#7c5cff'], demoreadlater: ['read', 'lucide:bookmark-plus', '#6b7280'],
  webdav: ['files', 'lucide:folder-network', '#0ea5e9'], freebox: ['net', 'lucide:router', '#cd1e25']
};
function intIcon(type) {
  const [, ic, col] = INT_LOOK[type] || ['other', 'lucide:plug', '#6b7280'];
  const url = ic.startsWith('lucide:') ? `/icons/lucide/${ic.slice(7)}.svg` : `/icons/brands/${ic}.svg`;
  return `<span class="int-ic" style="${col ? `--c:${col}` : ''}"><span class="lic" style="--i:url('${url}')"></span></span>`;
}
// regroupe des éléments par catégorie d'intégration (titres de section)
function intGroups(items, typeOf, render) {
  if (!items.length) return '';
  return INT_CATS.map(([c, label]) => {
    const list = items.filter(x => (INT_LOOK[typeOf(x)]?.[0] || 'other') === c);
    return list.length ? `<div class="int-cat">${esc(label)}</div>${render(list)}` : '';
  }).join('');
}

function adminIntegrations(box, m) {
  const types = S.meta.integrations;
  box.innerHTML = `
    <div class="toolbar"><span class="muted small" style="flex:1">Les intégrations sont les connexions à tes serveurs. Les mots de passe et jetons sont chiffrés et ne quittent jamais le serveur.</span>
    <button class="btn primary" data-new>＋ Ajouter</button></div>
    ${intGroups(S.integrations, i => i.type, list => `<div class="int-list">${list.map(i => `
      <div class="int-row">${intIcon(i.type)}<div class="n"><b>${esc(i.name)}</b><span class="muted small">${esc(types[i.type]?.label || i.type)}${i.type === 'agent' ? ` · ${esc(i.config.mode)}` : ''}${i.config.url ? ' · ' + esc(i.config.url) : ''}${i.type === 'agent' && i.config.mode === 'push' ? ` · ${i.lastSeen ? `vu ${relTime(new Date(i.lastSeen).toISOString())}` : 'jamais vu'}` : ''}</span></div>
      ${i.type === 'agent' ? `<button class="btn sm" data-install="${i.id}">Installer l'agent</button>` : ''}
      <button class="btn sm" data-edit="${i.id}">Modifier</button><button class="btn sm danger" data-del="${i.id}">Supprimer</button></div>`).join('')}</div>`)
      || '<div class="empty">Aucune intégration pour l\'instant.</div>'}`;
  box.onclick = async e => {
    if (e.target.closest('[data-new]')) {
      box.innerHTML = intGroups(Object.keys(types), k => k, keys => `<div class="type-grid">${keys.map(k => { const t = types[k]; return `
        <button class="type-card" data-t="${k}">${intIcon(k)}<div><b>${esc(t.label)}</b><div class="muted small">Pour : ${t.provides.map(p => esc(p === 'social' ? 'Partage depuis le Lecteur RSS' : p === 'readlater' ? 'Lire plus tard depuis le Lecteur RSS' : (S.meta.widgets[p] || Object.values(S.meta.widgets).find(w => w.kind === p))?.label || p)).join(', ')}</div></div></button>`; }).join('')}</div>`) + `
        <div style="margin-top:12px"><button class="btn" data-back>← Retour</button></div>`;
      return;
    }
    if (e.target.closest('[data-back]')) return adminIntegrations(box, m);
    const t = e.target.closest('[data-t]');
    if (t) return integrationForm(box, m, { type: t.dataset.t, name: types[t.dataset.t].label, config: {}, secretsSet: {} });
    const ins = e.target.closest('[data-install]');
    if (ins) return agentSetup(box, m, S.integrations.find(i => i.id === ins.dataset.install));
    const ed = e.target.closest('[data-edit]');
    if (ed) return integrationForm(box, m, S.integrations.find(i => i.id === ed.dataset.edit));
    const del = e.target.closest('[data-del]');
    if (del) {
      const it = S.integrations.find(i => i.id === del.dataset.del);
      if (!confirm(`Supprimer « ${it.name} » ? Les widgets qui l'utilisent perdront cette source.`)) return;
      await api('/integrations/' + it.id, { method: 'DELETE' });
      await ensureAdminData();
      S.dash = await api('/dashboard');
      adminIntegrations(box, m);
      renderApp();
    }
  };
}

function integrationForm(box, m, it) {
  const def = S.meta.integrations[it.type];
  const field = f => {
    const v = it.config?.[f.key] ?? f.default ?? '';
    if (f.type === 'checkbox') return `<label class="chk"><input type="checkbox" name="${f.key}" ${v ? 'checked' : ''}> ${esc(f.label)}</label>`;
    if (f.type === 'select') return `<label>${esc(f.label)}<select name="${f.key}">${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select></label>`;
    if (f.freeboxPair) return `<div class="fbx-pair"><input type="hidden" name="${f.key}">
      <div class="fbx-pair-st" id="fbxPairSt">${it.secretsSet?.[f.key] ? `<span class="fbx-ok">${symHtml('lucide:link')} Freebox associée</span>` : `<span class="muted">${symHtml('lucide:unlink')} Pas encore associée</span>`}</div>
      <button class="btn ${it.secretsSet?.[f.key] ? '' : 'primary'}" type="button" data-fbx-pair>${it.secretsSet?.[f.key] ? 'Associer à nouveau' : 'Associer la Freebox'}</button></div>`;
    if (f.type === 'password') return `<label>${esc(f.label)}${f.required && !it.secretsSet?.[f.key] ? ' *' : ''}<input type="password" name="${f.key}" autocomplete="new-password" placeholder="${it.secretsSet?.[f.key] ? '•••••••• (inchangé si vide)' : ''}"></label>`;
    if (f.type === 'color') return `<label>${esc(f.label)}<input type="color" name="${f.key}" value="${esc(v || '#6ee2ff')}"></label>`;
    return `<label>${esc(f.label)}${f.required ? ' *' : ''}<input name="${f.key}" value="${esc(v)}" placeholder="${esc(f.placeholder || '')}"></label>`;
  };
  box.innerHTML = `
    <form class="form" id="intForm">
      <div class="help">${esc(def.help || '')}</div>
      <label>Nom affiché *<input name="__name" value="${esc(it.name)}" required></label>
      ${def.fields.filter(f => !f.auto).map(field).join('')}
      <div class="test-msg" id="testMsg"></div>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn" type="button" data-back>← Retour</button>
        <button class="btn" type="button" data-test>Tester la connexion</button>
        <button class="btn primary" type="submit">Enregistrer</button>
      </div>
    </form>`;
  const form = $('#intForm', box);
  const values = () => Object.fromEntries(def.fields.filter(f => !f.auto).map(f => [f.key, f.type === 'checkbox' ? form[f.key].checked : form[f.key].value]));
  box.onclick = async e => {
    if (e.target.closest('[data-back]')) return adminIntegrations(box, m);
    const pb = e.target.closest('[data-fbx-pair]');
    if (pb) return fbxPair(form, pb);
    if (e.target.closest('[data-test]')) {
      const msg = $('#testMsg', box);
      msg.className = 'test-msg'; msg.textContent = 'Test en cours…';
      try {
        const r = await api('/integrations/test', { method: 'POST', body: { id: it.id, type: it.type, config: values() } });
        msg.className = 'test-msg ok'; msg.textContent = '✓ ' + r.message;
      } catch (err) { msg.className = 'test-msg ko'; msg.textContent = '✗ ' + err.message; }
    }
  };
  form.onsubmit = async e => {
    e.preventDefault();
    try {
      const body = { type: it.type, name: form.__name.value, config: values() };
      const saved = await api(it.id ? '/integrations/' + it.id : '/integrations', { method: it.id ? 'PUT' : 'POST', body });
      toast('Intégration enregistrée ✓');
      await ensureAdminData();
      renderApp();
      if (it.type === 'agent' && !it.id) return agentSetup(box, m, S.integrations.find(i => i.id === saved.id));
      adminIntegrations(box, m);
    } catch (err) { const msg = $('#testMsg', box); msg.className = 'test-msg ko'; msg.textContent = '✗ ' + err.message; }
  };
}

// association Freebox : la demande s'affiche sur la Freebox, on attend la validation (2 min max)
async function fbxPair(form, btn) {
  const st = $('#fbxPairSt', form);
  btn.disabled = true;
  try {
    const { pairId, model } = await api('/freebox/pair', { method: 'POST', body: { url: form.url.value } });
    st.innerHTML = `<b>${symHtml('lucide:hand')} Accepte la demande « Mon dashboard » sur la ${esc(model)}</b>
      <span class="small">Sur la façade de la Freebox, appuie sur la flèche droite ▶ pour autoriser. Tu as 2 minutes.</span><span class="fbx-wait"><i></i></span>`;
    const t0 = Date.now();
    for (;;) {
      await new Promise(r => setTimeout(r, 2000));
      const r = await api('/freebox/pair/' + pairId);
      if (r.status === 'granted') {
        form.appToken.value = r.appToken;
        st.innerHTML = `<span class="fbx-ok">${symHtml('lucide:link')} Freebox associée ✓ Enregistrement…</span>`;
        form.requestSubmit();
        return;
      }
      if (r.status !== 'pending' || Date.now() - t0 > 125e3) {
        st.innerHTML = `<span class="fbx-ko">✗ ${r.status === 'denied' ? 'Demande refusée sur la Freebox' : 'Pas de réponse de la Freebox à temps'}.</span> <span class="small muted">Réessaie ; vérifie que « Permettre les nouvelles demandes d'associations » est coché dans Freebox OS › Paramètres › Gestion des accès.</span>`;
        break;
      }
    }
  } catch (err) { st.innerHTML = `<span class="fbx-ko">✗ ${esc(err.message)}</span>`; }
  btn.disabled = false;
}

function copyBlock(label, text) {
  return `<div class="cmd-box"><div class="cmd-h"><span class="small muted">${esc(label)}</span><button type="button" class="btn sm" data-copy>Copier</button></div><pre class="mono">${esc(text)}</pre></div>`;
}

function agentSetup(box, m, it) {
  const pull = it.config.mode === 'pull';
  box.innerHTML = `
    <div class="form">
      <div class="help">
        <b>Installer l'agent sur « ${esc(it.name)} »</b> (mode ${esc(it.config.mode)})<br>
        ${pull
          ? `Mon dashboard interrogera l'agent à l'adresse <span class="mono">${esc(it.config.url || '(URL manquante !)')}</span> : le port doit être joignable depuis la machine qui héberge Mon dashboard.`
          : 'L\'agent enverra ses données à Mon dashboard toutes les 10 s. Aucun port à ouvrir sur la machine, mais elle doit pouvoir joindre Mon dashboard (en HTTPS via NPM si elle est hors de ton réseau).'}
      </div>
      <label>Adresse de Mon dashboard vue depuis la machine
        <input name="serverUrl" value="${esc(localStorageGet('hd_server_url') || location.origin)}" placeholder="http://192.168.1.10:3080"></label>
      <div class="w-warn hidden" id="lhWarn">⚠ « localhost » désigne la machine elle-même : remplace-le par l'adresse IP de l'ordinateur qui fait tourner Mon dashboard (ex. http://192.168.1.20:3080), sinon l'installation échouera.</div>
      <label class="chk"><input type="checkbox" name="gpu"> Carte graphique Nvidia à superviser (nécessite le pilote Nvidia + NVIDIA Container Toolkit ; sur Unraid, le plugin « Nvidia Driver »)</label>
      <div style="display:flex;gap:8px;justify-content:flex-end">
        <button class="btn" type="button" data-back>← Retour</button>
        <button class="btn primary" type="button" data-gen>Générer la commande d'installation</button>
      </div>
      <div id="setupOut"></div>
    </div>`;
  const urlIn = $('[name=serverUrl]', box);
  const checkLh = () => $('#lhWarn', box).classList.toggle('hidden', !/\/\/(localhost|127\.|\[::1\])/.test(urlIn.value));
  urlIn.addEventListener('input', checkLh); checkLh();
  box.onclick = async e => {
    if (e.target.closest('[data-back]')) return adminIntegrations(box, m);
    const cp = e.target.closest('[data-copy]');
    if (cp) {
      const txt = cp.closest('.cmd-box').querySelector('pre').textContent;
      try { await navigator.clipboard.writeText(txt); toast('Copié ✓'); }
      catch {
        const r = document.createRange(); r.selectNodeContents(cp.closest('.cmd-box').querySelector('pre'));
        getSelection().removeAllRanges(); getSelection().addRange(r); toast('Texte sélectionné : Ctrl+C pour copier');
      }
      return;
    }
    if (!e.target.closest('[data-gen]')) return;
    const serverUrl = $('[name=serverUrl]', box).value.trim();
    localStorageSet('hd_server_url', serverUrl);
    try {
      const r = await api(`/integrations/${it.id}/agent-setup`, { method: 'POST', body: { serverUrl, gpu: $('[name=gpu]', box).checked } });
      $('#setupOut', box).innerHTML = `
        <div class="section-lbl">1. Sur la machine, en SSH, lance UNE de ces commandes</div>
        ${copyBlock('Unraid (tu es déjà root)', r.curlRoot)}
        ${copyBlock('Debian (avec sudo)', r.curl)}
        ${copyBlock('Si curl est absent', r.wget)}
        <div class="muted small">Commande valable 1 h (jusqu'à ${new Date(r.expires).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}). Elle télécharge l'image <span class="mono">${esc(r.image)}</span>, démarre le conteneur <span class="mono">mondashboard-agent</span> (en remplaçant une installation précédente) et enregistre le compose sur la machine.</div>
        <div class="section-lbl">2. Vérifie</div>
        <div class="muted small">Reviens à la liste, clique « Modifier » puis « Tester la connexion », puis ajoute un widget « Machine » et/ou « Conteneurs Docker » avec cette source.</div>
        <details style="margin-top:12px"><summary class="small muted" style="cursor:pointer">Installation manuelle (Dockhand, Compose Manager, docker run)</summary>
          ${copyBlock('docker-compose.yml (stack complète, rien d\'autre à fournir)', r.compose)}
          ${copyBlock('docker run', r.run)}
        </details>
        <div class="w-warn">Ces commandes contiennent le jeton secret de l'agent : ne les partage pas.</div>`;
    } catch (err) { toast(err.message, true); }
  };
}
function localStorageGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function localStorageSet(k, v) { try { localStorage.setItem(k, v); } catch { /* stockage indisponible */ } }

// favicon : met à jour l'icône de l'onglet sans recharger la page
function setFavicon(v) {
  const old = document.getElementById('favLink');
  const l = document.createElement('link');
  l.rel = 'icon'; l.id = 'favLink'; l.href = `/favicon?v=${v || Date.now()}`;
  old ? old.replaceWith(l) : document.head.appendChild(l);
}
const fmtKo = n => n < 1024 ? `${n} o` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0).replace('.', ',')} Ko`;
// lit l'image choisie, donne sa taille et la réduit à 256 × 256 px (PNG, centrée) si elle est plus grande ou pas carrée
function prepareFavicon(file) {
  return new Promise((resolve, reject) => {
    if (file.size > 8 * 1024 * 1024) return reject(new Error('Image trop lourde (8 Mo maximum avant réduction).'));
    const rd = new FileReader();
    rd.onerror = () => reject(new Error('Lecture du fichier impossible.'));
    rd.onload = () => {
      const data = rd.result;
      const isIco = /icon$/.test(file.type) || /\.ico$/i.test(file.name);
      if (isIco) return file.size > 1024 * 1024 ? reject(new Error('Fichier ICO trop lourd (1 Mo maximum).')) : resolve({ data: data.replace(/^data:[^;]*;/, 'data:image/x-icon;'), w: 0, h: 0 });
      const img = new Image();
      img.onerror = () => reject(new Error('Ce fichier n\'est pas une image lisible.'));
      img.onload = () => {
        const w = img.naturalWidth, h = img.naturalHeight;
        if (file.type === 'image/svg+xml') return file.size > 1024 * 1024 ? reject(new Error('SVG trop lourd (1 Mo maximum).')) : resolve({ data, w, h });
        if (w <= 256 && w === h && file.size <= 1024 * 1024) return resolve({ data, w, h });
        const out = Math.min(256, Math.max(w, h));
        const c = document.createElement('canvas'); c.width = c.height = out;
        const k = out / Math.max(w, h);
        c.getContext('2d').drawImage(img, (out - w * k) / 2, (out - h * k) / 2, w * k, h * k);
        const png = c.toDataURL('image/png');
        resolve({ data: png, w, h, out, bytes: Math.round((png.length - 22) * 3 / 4) });
      };
      img.src = data;
    };
    rd.readAsDataURL(file);
  });
}

function adminSettings(box) {
  const st = S.dash.settings;
  const fav = { mode: 'icon', icon: '🏠', color: '#3b82f6', bg: false, ...(st.favicon || {}) };
  let favImage; // undefined : inchangée · '' : à supprimer · data URL : nouvelle image
  box.innerHTML = `
    <form class="form" id="setForm">
      <label>Nom de la page<input name="title" value="${esc(st.title)}" placeholder="Mon dashboard" maxlength="40"></label>
      <div class="help">Affiché dans l'onglet du navigateur, sur la page de connexion et en en-tête si le message d'accueil est désactivé. Laisser vide pour revenir à « Mon dashboard ».</div>
      <label class="chk"><input type="checkbox" name="greeting" ${st.greeting !== false ? 'checked' : ''}> Afficher le message d'accueil (sinon le titre)</label>
      <label>Ouverture des liens (favoris, applications, articles…)
        <select name="linkTarget">
          <option value="new" ${st.linkTarget !== 'same' ? 'selected' : ''}>Dans un nouvel onglet</option>
          <option value="same" ${st.linkTarget === 'same' ? 'selected' : ''}>Dans le même onglet (à la place du dashboard)</option>
        </select></label>
      <div class="help">Ctrl+clic ou clic molette ouvre toujours un nouvel onglet.</div>
      <div class="section-lbl" style="margin-top:6px">Icône de l'onglet du navigateur (favicon)</div>
      <div class="fav-box">
        <div class="fav-prev"><img data-favprev alt=""><img data-favprev class="sm" alt=""><span class="muted small">Aperçu</span></div>
        <div class="fav-opts">
          <div class="fav-seg"><label><input type="radio" name="favMode" value="icon" ${fav.mode !== 'image' ? 'checked' : ''}> Icône</label><label><input type="radio" name="favMode" value="image" ${fav.mode === 'image' ? 'checked' : ''}> Image</label></div>
          <div data-favicon-icon>
            <span class="icon-field"><input type="hidden" name="favIcon" value="${esc(fav.icon)}">
              <button type="button" class="btn icon-pick" data-iconpick>${symHtml(fav.icon)}<span class="small muted">Choisir…</span></button></span>
            <label class="inline">Couleur <input type="color" name="favColor" value="${esc(fav.color)}"></label>
            <label class="chk"><input type="checkbox" name="favBg" ${fav.bg ? 'checked' : ''}> Sur un fond coloré</label>
          </div>
          <div data-favicon-image>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><label class="btn sm" style="cursor:pointer">Choisir une image…<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/x-icon,.ico" data-favfile hidden></label>
              ${st.faviconType ? '<button type="button" class="btn sm" data-favdel>Supprimer l\'image</button>' : ''}</div>
            <div class="help">Image carrée, idéalement <b>512 × 512 px</b> (32 × 32 px minimum). PNG, JPG, WebP, GIF, SVG ou ICO, 1 Mo maximum. Les grandes images sont réduites à 256 × 256 px.</div>
            <div class="small" data-favinfo>${st.faviconType ? 'Image actuelle enregistrée.' : '<span class="muted">Aucune image envoyée.</span>'}</div>
          </div>
        </div>
      </div>
      <div class="section-lbl" style="margin-top:6px">Téléphone</div>
      <div class="row2">
        <label>Un écran est un téléphone en dessous de (px)<input type="number" name="mobileWidth" min="320" max="2000" step="1" value="${st.mobileWidth || 760}"></label>
        <label class="chk" style="align-self:end"><input type="checkbox" name="mobileTabLabels" ${st.mobileTabLabels ? 'checked' : ''}> Afficher le nom des onglets sur téléphone</label>
      </div>
      <div class="help">Sous cette largeur : une colonne de widgets, présentations compactes, widgets et onglets « masqués sur téléphone » cachés. Par défaut 760 px. Sans la case, les onglets qui ont une icône n'affichent que l'icône.</div>
      <label class="chk"><input type="checkbox" name="publicView" ${st.publicView ? 'checked' : ''}> Consultation sans connexion (lecture seule ; les actions restent réservées à l'admin)</label>
      <div class="row2">
        <label>Session sans « Rester connecté » (heures)<input type="number" name="sessionHours" min="1" value="${st.sessionHours || 168}"></label>
        <label>Durée de « Rester connecté » (jours)<input type="number" name="rememberDays" min="1" max="365" value="${st.rememberDays || 30}"></label>
      </div>
      <div style="display:flex;justify-content:flex-end"><button class="btn primary">Enregistrer</button></div>
    </form>
    <div class="muted small" style="margin-top:14px">Version : <b class="mono">${esc(S.session.version || '?')}</b></div>
    <div class="section-lbl" style="margin-top:22px">Icônes des favoris</div>
    <div class="help">Mon dashboard cherche une seule fois l'icône de chaque favori et la garde : elle s'affiche ensuite tout de suite. Si un service a changé de logo, ou si une icône a été ajoutée depuis au catalogue, recharge-les.</div>
    <div style="display:flex;justify-content:flex-end;margin-top:8px"><button class="btn" type="button" data-iconsclear>Recharger les icônes</button></div>
    <div class="section-lbl" style="margin-top:22px">Double authentification (TOTP)</div>
    <div data-2fa><div class="muted small">Chargement…</div></div>
    <div class="section-lbl" style="margin-top:22px">Mot de passe</div>
    <form class="form" id="pwForm"><div class="row2">
      <label>Actuel<span class="pw-wrap"><input type="password" name="current" autocomplete="current-password">${PW_EYE}</span></label>
      <label>Nouveau (8 caractères min.)<span class="pw-wrap"><input type="password" name="next" autocomplete="new-password" minlength="8">${PW_EYE}</span></label></div>
      <div class="help">Changer le mot de passe déconnecte tous tes autres appareils.</div>
      <div style="display:flex;justify-content:space-between"><button class="btn danger" type="button" data-logout>Se déconnecter</button><button class="btn">Changer le mot de passe</button></div>
    </form>`;
  const sf = $('#setForm', box);
  bindIconPick(sf);
  $('[data-iconsclear]', box).onclick = async e => {
    e.target.disabled = true;
    try {
      const r = await api('/icons/clear', { method: 'POST' });
      S.session.iconsV = r.iconsV;
      toast(`Icônes rechargées (${r.cleared} en cache supprimées)`);
    } catch (err) { toast(err.message, true); } finally { e.target.disabled = false; }
  };
  const favRefresh = () => {
    const mode = sf.favMode.value;
    $('[data-favicon-icon]', sf).hidden = mode !== 'icon';
    $('[data-favicon-image]', sf).hidden = mode !== 'image';
    let src;
    if (mode === 'image') src = favImage || (favImage === undefined && st.faviconType ? `/favicon?v=${st.favicon?.v || 0}` : '');
    else src = `/favicon?preview=1&icon=${encodeURIComponent(sf.favIcon.value)}&color=${encodeURIComponent(sf.favColor.value)}&bg=${sf.favBg.checked ? 1 : 0}`;
    $$('[data-favprev]', sf).forEach(i => { i.hidden = !src; if (src) i.src = src; });
  };
  sf.addEventListener('input', e => { if (/^fav/.test(e.target.name || '')) favRefresh(); });
  sf.addEventListener('click', e => {
    if (e.target.closest('[data-iconpick]')) { // la fenêtre de choix change la valeur : rafraîchir l'aperçu à sa fermeture
      const iv = sf.favIcon.value; const t = setInterval(() => { if (!document.querySelector('.ip')) { clearInterval(t); if (sf.favIcon.value !== iv) favRefresh(); } }, 200); }
    if (e.target.closest('[data-favdel]')) { favImage = ''; $('[data-favinfo]', sf).innerHTML = '<span class="muted">L\'image sera supprimée à l\'enregistrement.</span>'; favRefresh(); }
  });
  $('[data-favfile]', sf).onchange = async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    const info = $('[data-favinfo]', sf);
    try {
      const r = await prepareFavicon(file);
      favImage = r.data;
      const warn = [];
      if (r.w && r.w !== r.h) warn.push('elle n\'est pas carrée : elle sera centrée');
      if (r.w && Math.min(r.w, r.h) < 32) warn.push('elle est petite, elle risque d\'être floue');
      info.innerHTML = `<b>${esc(file.name)}</b> : ${r.w ? `${r.w} × ${r.h} px` : 'taille vectorielle'} · ${fmtKo(file.size)}${r.out ? ` → enregistrée en ${r.out} × ${r.out} px PNG (${fmtKo(r.bytes)})` : ''}${warn.length ? `<div class="w-warn" style="margin-top:6px">Attention : ${warn.join(', ')}.</div>` : ''}`;
      favRefresh();
    } catch (err) { info.innerHTML = `<span class="err">${esc(err.message)}</span>`; }
  };
  favRefresh();
  sf.onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    try {
      if (f.favMode.value === 'image' && !favImage && !st.faviconType) throw new Error('Choisis une image pour le favicon, ou repasse sur « Icône ».');
      const body = { title: f.title.value, greeting: f.greeting.checked, publicView: f.publicView.checked, sessionHours: f.sessionHours.value, rememberDays: f.rememberDays.value, linkTarget: f.linkTarget.value, mobileWidth: f.mobileWidth.value, mobileTabLabels: f.mobileTabLabels.checked,
        favicon: { mode: f.favMode.value === 'image' && favImage !== '' ? 'image' : 'icon', icon: f.favIcon.value || '🏠', color: f.favColor.value, bg: f.favBg.checked } };
      if (favImage !== undefined) body.faviconImage = favImage;
      const r = await api('/settings', { method: 'PUT', body });
      S.dash.settings = r.settings; S.session.title = r.settings.title; document.title = r.settings.title;
      setFavicon(r.settings.favicon?.v);
      toast('Paramètres enregistrés ✓');
      renderApp();
    } catch (err) { toast(err.message, true); }
  };
  bindPwEyes(box);
  $('#pwForm', box).onsubmit = async e => {
    e.preventDefault();
    try {
      await api('/password', { method: 'POST', body: { current: e.target.current.value, next: e.target.next.value } });
      toast('Mot de passe changé ✓'); e.target.reset();
    } catch (err) { toast(err.message, true); }
  };
  $('[data-logout]', box).onclick = async () => { await api('/logout', { method: 'POST' }); location.hash = ''; location.reload(); };
  render2fa(box);
}

window.addEventListener('hashchange', () => {
  const id = location.hash.slice(2);
  if (S.dash && id && id !== S.pageId && S.dash.pages.find(p => p.id === id)) { S.pageId = id; renderApp(); }
});
boot().catch(e => { $('#root').innerHTML = `<div class="auth-wrap"><div class="auth"><h1>Erreur</h1><p class="err">${esc(e.message)}</p></div></div>`; });
