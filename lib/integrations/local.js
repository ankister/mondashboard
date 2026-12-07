// « Cette machine » : CPU, mémoire, températures et volumes de la machine qui fait tourner Mon dashboard,
// lus directement dans le système (/proc, /sys), sans agent ni Glances.
// Dans un conteneur Docker classique, /proc/stat et /proc/meminfo donnent les chiffres de toute la machine.
// Les volumes à suivre doivent être montés dans le conteneur (par ex. /mnt/user:/hote/array:ro).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return null; } };
const pause = ms => new Promise(r => setTimeout(r, ms));

// ---------- processeur : écart entre deux relevés de /proc/stat
function cpuSample() {
  const line = (read('/proc/stat') || '').split('\n').find(l => l.startsWith('cpu '));
  if (!line) return null;
  const v = line.trim().split(/\s+/).slice(1).map(Number);
  const idle = v[3] + (v[4] || 0); // idle + iowait
  return { idle, total: v.reduce((a, b) => a + b, 0) };
}
let lastCpu = null;
async function cpuPercent() {
  let a = lastCpu;
  if (!a || Date.now() - a.at > 60e3) { a = { ...cpuSample(), at: Date.now() }; await pause(400); }
  const b = { ...cpuSample(), at: Date.now() };
  lastCpu = b;
  if (a.total == null || b.total == null || b.total === a.total) return null;
  return Math.max(0, Math.min(100, (1 - (b.idle - a.idle) / (b.total - a.total)) * 100));
}

// ---------- mémoire
function memory() {
  const txt = read('/proc/meminfo');
  if (!txt) return null;
  const kb = k => Number((txt.match(new RegExp(`^${k}:\\s+(\\d+)`, 'm')) || [])[1]) * 1024;
  const total = kb('MemTotal'), avail = kb('MemAvailable') || kb('MemFree');
  if (!total) return null;
  return { total, used: total - avail, percent: ((total - avail) / total) * 100 };
}

// ---------- températures : capteurs hwmon, sinon zones thermiques
function temperatures() {
  const out = [];
  const hw = '/sys/class/hwmon';
  for (const d of (() => { try { return fs.readdirSync(hw); } catch { return []; } })()) {
    const dir = path.join(hw, d);
    const name = (read(path.join(dir, 'name')) || d).trim();
    let files = [];
    try { files = fs.readdirSync(dir).filter(f => /^temp\d+_input$/.test(f)); } catch { /* capteur illisible */ }
    for (const f of files) {
      const v = Number(read(path.join(dir, f))) / 1000;
      if (!(v > 0 && v < 150)) continue;
      const lbl = (read(path.join(dir, f.replace('_input', '_label'))) || '').trim();
      out.push({ label: lbl ? `${name} ${lbl}` : name, value: v });
    }
  }
  if (!out.length) {
    const th = '/sys/class/thermal';
    for (const z of (() => { try { return fs.readdirSync(th).filter(x => x.startsWith('thermal_zone')); } catch { return []; } })()) {
      const v = Number(read(path.join(th, z, 'temp'))) / 1000;
      if (v > 0 && v < 150) out.push({ label: (read(path.join(th, z, 'type')) || z).trim(), value: v });
    }
  }
  // processeur en premier (k10temp Tctl, coretemp Package…)
  const rank = t => (/tctl|tdie|package|k10temp|coretemp|cpu/i.test(t.label) ? 0 : 1);
  return out.sort((a, b) => rank(a) - rank(b) || b.value - a.value).slice(0, 8);
}

// ---------- volumes : « chemin » ou « chemin = nom », un par ligne
function parseVolumes(text) {
  return String(text || '/data').split(/\n/).map(l => l.trim()).filter(Boolean).map(l => {
    const [p, ...rest] = l.split('=');
    return { path: p.trim(), label: rest.join('=').trim() || null };
  });
}
function volumes(cfg) {
  const out = [], errors = [];
  for (const v of parseVolumes(cfg.volumes)) {
    try {
      const s = fs.statfsSync(v.path);
      const total = s.blocks * s.bsize, free = s.bfree * s.bsize, avail = s.bavail * s.bsize;
      if (!total) continue;
      const used = total - free;
      // même calcul que df : utilisé / (utilisé + disponible)
      out.push({ mount: v.label || v.path, path: v.path, type: null, total: used + avail, used, percent: (used / (used + avail)) * 100 });
    } catch (e) { errors.push(`${v.path} : ${e.code === 'ENOENT' ? 'introuvable (volume non monté dans le conteneur ?)' : e.message}`); }
  }
  return { out, errors };
}

// ---------- réseau (n'a de sens qu'avec network_mode: host)
let lastNet = null;
function network() {
  const txt = read('/proc/net/dev');
  if (!txt) return null;
  let rx = 0, tx = 0;
  for (const l of txt.split('\n').slice(2)) {
    const m = l.trim().match(/^([^:]+):\s*(.*)$/);
    if (!m || /^(lo|docker|veth|br-|virbr|tun|wg|tailscale|shim|vnet|dummy)/.test(m[1])) continue;
    const f = m[2].split(/\s+/).map(Number);
    rx += f[0]; tx += f[8];
  }
  const now = Date.now(), prev = lastNet;
  lastNet = { rx, tx, at: now };
  if (!prev || now - prev.at > 120e3 || rx < prev.rx) return { rx: 0, tx: 0 };
  const s = (now - prev.at) / 1000;
  return { rx: (rx - prev.rx) / s, tx: (tx - prev.tx) / s };
}

function uptimeText() {
  const sec = Number((read('/proc/uptime') || '').split(' ')[0]) || os.uptime();
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), m = Math.floor((sec % 3600) / 60);
  return d ? `${d} jour${d > 1 ? 's' : ''}, ${h}:${String(m).padStart(2, '0')}` : `${h}:${String(m).padStart(2, '0')}`;
}

export default {
  label: 'Cette machine (sans agent)',
  help: 'Processeur, mémoire, températures et volumes de la machine qui fait tourner Mon dashboard, lus directement, sans agent ni Glances. Pour un volume, monte-le dans le conteneur Mon dashboard (par ex. « /mnt/user:/hote/array:ro ») puis indique-le ci-dessous. Pas de SMART, de GPU, de conteneurs ni de mises à jour : pour ça, installe l\'agent.',
  provides: ['machine'],
  fields: [
    { key: 'volumes', label: 'Volumes à suivre (un par ligne : chemin dans le conteneur, ou « chemin = nom »)', type: 'textarea', placeholder: '/data = Mon dashboard\n/hote/array = Array\n/hote/cache = Cache', default: '/data' },
    { key: 'network', label: 'Débit réseau (seulement si le conteneur est en network_mode: host)', type: 'checkbox' }
  ],

  async test(c) {
    const m = memory(), { out, errors } = volumes(c);
    if (!m) throw new Error('/proc/meminfo illisible : cette intégration ne fonctionne que sous Linux');
    const t = temperatures();
    return `${os.cpus().length} cœurs · ${(m.total / 2 ** 30).toFixed(1)} Go de RAM · ${t.length ? `${t.length} capteur(s) de température` : 'pas de capteur de température visible'} · ${out.length} volume(s)${errors.length ? ` · ⚠ ${errors.join(' ; ')}` : ''}`;
  },

  async fetch(kind, c) {
    if (kind !== 'machine') throw new Error('Non pris en charge');
    const [cpu] = await Promise.all([cpuPercent()]);
    const { out, errors } = volumes(c);
    const model = (os.cpus()[0]?.model || '').replace(/\s+/g, ' ').trim();
    const osName = ((read('/hote/etc/os-release') || '').match(/^PRETTY_NAME="?([^"\n]+)/m) || [])[1] || `Linux ${os.release()}`;
    return {
      name: 'Cette machine',
      os: osName,
      uptime: uptimeText(),
      cpu: { percent: cpu, cores: os.cpus().length, model },
      mem: memory(),
      load: os.loadavg(),
      temps: temperatures(),
      fs: out,
      net: c.network ? network() : null,
      gpus: [],
      disks: [],
      warnings: errors
    };
  }
};
