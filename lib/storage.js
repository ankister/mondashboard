// Widget « Stockage » : volumes des machines, prêts à dessiner en camembert.
// Choix automatique des volumes : on garde ce qui est utile et on évite de compter deux fois le même espace
// (sur Unraid, /mnt/user regroupe déjà les disques de l'array /mnt/diskN).

const ARRAY_DISK = /^\/mnt\/disk\d+$/;

// Nom lisible d'un point de montage
export function volumeLabel(mount, custom = {}) {
  if (custom[mount]) return custom[mount];
  if (mount === '/') return 'Système';
  if (mount === '/mnt/user') return 'Array';
  if (mount === '/boot') return 'Clé USB (boot)';
  const disk = mount.match(/^\/mnt\/disk(\d+)$/);
  if (disk) return `Disque ${disk[1]}`;
  const last = mount.split('/').filter(Boolean).pop() || mount;
  return last.charAt(0).toUpperCase() + last.slice(1);
}

// « /mnt/user = Données » (une correspondance par ligne, ou séparées par des virgules)
export function parseLabels(text) {
  const out = {};
  for (const line of String(text || '').split(/[\n,]/)) {
    const m = line.match(/^\s*(\/[^=]*?)\s*=\s*(.+?)\s*$/);
    if (m) out[m[1]] = m[2].slice(0, 40);
  }
  return out;
}

const parseList = text => String(text || '').split(/[\n,]/).map(s => s.trim()).filter(Boolean);

export function pickVolumes(fs, cfg = {}) {
  const hide = new Set(parseList(cfg.hide));
  const only = parseList(cfg.only);
  const labels = parseLabels(cfg.labels);
  const minBytes = Math.max(0, Number(cfg.minGB ?? 1)) * 1e9;
  let list = (fs || []).filter(f => f && f.mount && f.total > 0);
  if (only.length) list = only.map(m => list.find(f => f.mount === m)).filter(Boolean);
  else {
    const unraid = list.some(f => f.mount === '/mnt/user');
    list = list.filter(f => {
      if (hide.has(f.mount)) return false;
      if (f.mount === '/boot' || f.mount === '/boot/efi') return !!cfg.showBoot;
      if (unraid && f.mount === '/mnt/user0') return false;
      if (unraid && ARRAY_DISK.test(f.mount)) return !!cfg.showArrayDisks;
      return f.total >= minBytes;
    });
    // même système de fichiers monté à plusieurs endroits : on n'en garde qu'un (le chemin le plus court)
    list.sort((a, b) => a.mount.length - b.mount.length);
    const kept = [];
    for (const f of list) {
      const dup = kept.some(k => k.total === f.total && Math.abs(k.used - f.used) <= Math.max(1e6, k.total * 0.001));
      if (!dup) kept.push(f);
    }
    // ordre d'affichage : système, array, puis le reste par chemin (disque 2 avant disque 10)
    const rank = m => (m === '/' ? 0 : m === '/mnt/user' ? 1 : 2);
    list = kept.sort((a, b) => rank(a.mount) - rank(b.mount) || a.mount.localeCompare(b.mount, 'fr', { numeric: true }));
  }
  return list.map(f => ({
    mount: f.mount, label: volumeLabel(f.mount, labels), type: f.type || null,
    total: f.total, used: Math.min(f.used, f.total), free: Math.max(0, f.total - f.used),
    percent: Math.round((f.used / f.total) * 1000) / 10
  }));
}
