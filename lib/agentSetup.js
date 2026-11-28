// Routes de l'agent : réception en mode push + génération de la commande d'installation.
import crypto from 'node:crypto';
import { getIntegration } from './store.js';
import { verifySignature, receivePush } from './integrations/agent.js';

const installCodes = new Map(); // code -> { id, serverUrl, gpu, exp }

// image publiée sur GitHub (modifiable avec HD_AGENT_IMAGE, par exemple pour épingler une version)
const IMAGE = process.env.HD_AGENT_IMAGE || 'ghcr.io/ankister/mondashboard-agent:latest';
const NAME = 'mondashboard-agent';
const TZ = process.env.TZ || Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Paris';

// variables d'environnement de l'agent, avec un commentaire pour le compose
function agentEnv(it, serverUrl, gpu) {
  const c = it.config;
  const mode = c.mode || 'pull';
  const env = [['TZ', TZ], ['HD_TOKEN', c.token], ['HD_MODE', mode]];
  if (mode === 'pull') {
    let port = 9123;
    try { port = Number(new URL(c.url).port) || 9123; } catch { /* URL absente */ }
    env.push(['HD_PORT', String(port)]);
  } else {
    env.push(['HD_SERVER', serverUrl.replace(/\/+$/, ''), 'adresse de Mon dashboard vue depuis la machine'], ['HD_ID', it.id]);
  }
  env.push(['HD_ALLOW_DOCKER_ACTIONS', c.allowActions === false ? '0' : '1', 'start / stop / restart / mise à jour des conteneurs']);
  env.push(['HD_ALLOW_SYSTEM_UPDATES', c.allowSystem ? '1' : '0', 'mises à jour du système (apt) depuis le widget']);
  if (gpu) env.push(['NVIDIA_VISIBLE_DEVICES', 'all'], ['NVIDIA_DRIVER_CAPABILITIES', 'utility']);
  return env;
}

function runCommand(env, gpu) {
  return [
    `docker run -d --name ${NAME} --restart unless-stopped`,
    '  --network host --pid host --privileged',
    '  -v /:/host:ro -v /var/run/docker.sock:/var/run/docker.sock',
    ...(gpu ? ['  --runtime=nvidia'] : []),
    ...env.map(([k, v]) => `  -e ${k}=${v}`),
    `  ${IMAGE}`
  ].join(' \\\n');
}

function composeFile(it, env, gpu) {
  const c = it.config;
  const pull = (c.mode || 'pull') === 'pull';
  // commentaires alignés à la colonne 43, ou deux espaces après une valeur plus longue
  const lines = env.map(([k, v, note]) => { const l = `      - ${k}=${v}`; return note ? l.padEnd(Math.max(43, l.length + 2)) + `# ${note}` : l; });
  return `services:

  # ---------- Agent Mon dashboard (${String(it.name || 'machine').replace(/[\r\n]/g, ' ')}) ----------
  ${NAME}:
    image: ${IMAGE}
    container_name: ${NAME}
    restart: unless-stopped
    network_mode: host        # ${pull ? `le dashboard le joint sur ${c.url || 'http://IP-de-la-machine:9123'}` : 'l\'agent envoie ses données au dashboard (mode push)'}
    pid: host                 # CPU, RAM et processus de la machine
    privileged: true          # accès aux disques pour les données SMART${gpu ? '\n    runtime: nvidia           # supervision de la carte Nvidia (pilote + NVIDIA Container Toolkit requis)' : ''}
    environment:
${lines.join('\n')}
    volumes:
      - /:/host:ro                       # plugins Unraid, versions et capteurs, en lecture seule
      - /var/run/docker.sock:/var/run/docker.sock
`;
}

function installScript(it, env, gpu) {
  const pull = (it.config.mode || 'pull') === 'pull';
  const port = (env.find(([k]) => k === 'HD_PORT') || [])[1];
  const server = (env.find(([k]) => k === 'HD_SERVER') || [])[1];
  return `#!/bin/sh
# Installation de l'agent Mon dashboard (script généré automatiquement)
set -e
if [ "$(id -u)" != "0" ]; then echo "Lance ce script en root (sudo)."; exit 1; fi
command -v docker >/dev/null 2>&1 || { echo "Docker est introuvable sur cette machine."; exit 1; }
DIR=/opt/${NAME}
[ -f /etc/unraid-version ] && DIR=/mnt/user/appdata/${NAME}
mkdir -p "$DIR"
umask 077
# copie du compose (contient le jeton) pour une gestion ultérieure avec Dockhand, Compose Manager…
cat > "$DIR/docker-compose.yml" <<'COMPOSE'
${composeFile(it, env, gpu)}COMPOSE
echo "==> Téléchargement de l'image ${IMAGE}…"
docker pull -q ${IMAGE} >/dev/null
# remplace une installation précédente (y compris l'ancienne image homedash-agent construite localement)
docker rm -f ${NAME} homedash-agent >/dev/null 2>&1 || true
echo "==> Démarrage du conteneur…"
${runCommand(env, gpu)} >/dev/null
sleep 3
if docker ps --filter name=${NAME} --filter status=running -q | grep -q .; then
  echo "==> Agent Mon dashboard démarré (mode ${pull ? 'pull' : 'push'}), compose enregistré dans $DIR."
  ${pull ? `echo "    Il écoute sur le port ${port}."` : `echo "    Il envoie ses données à ${server}."`}
  docker image rm homedash-agent:local >/dev/null 2>&1 && echo "    Ancienne image homedash-agent:local supprimée." || true
  for OLD in /opt/homedash-agent /mnt/user/appdata/homedash-agent; do [ -d "$OLD" ] && echo "    L'ancien dossier $OLD n'est plus utilisé : tu peux le supprimer." || true; done
else
  echo "!! Le conteneur ne tourne pas. Journal :"; docker logs ${NAME} 2>&1 | tail -20; exit 1
fi
`;
}

export function agentRoutes(app, { requireAdmin, wrap, bad }) {
  // Réception des rapports en mode push (authentifiée par signature HMAC, pas par session)
  app.post('/api/agent/push', (req, res) => {
    const id = String(req.headers['x-hd-agent'] || '');
    const it = getIntegration(id);
    if (!it || it.type !== 'agent' || it.config.mode !== 'push') return res.status(404).json({ error: 'Agent inconnu ou pas en mode push' });
    const ok = verifySignature(it.config.token, 'POST', '/api/agent/push', req.rawBody || '',
      req.headers['x-hd-time'], req.headers['x-hd-sig']);
    if (!ok) return res.status(401).json({ error: 'Signature invalide (jeton ou horloge)' });
    res.json(receivePush(id, req.body || {}));
  });

  // Génère un code d'installation valable 1 h
  app.post('/api/integrations/:id/agent-setup', requireAdmin, wrap(req => {
    const it = getIntegration(req.params.id);
    if (!it || it.type !== 'agent') throw bad('Intégration agent introuvable', 404);
    const serverUrl = String(req.body?.serverUrl || '').trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(serverUrl)) throw bad('Adresse de Mon dashboard invalide');
    if (it.config.mode === 'pull' && !it.config.url) throw bad('Renseigne d\'abord l\'URL de l\'agent (mode pull) et enregistre.');
    const gpu = !!req.body?.gpu;
    const code = crypto.randomBytes(18).toString('base64url');
    installCodes.set(code, { id: it.id, serverUrl, gpu, exp: Date.now() + 3600e3 });
    const url = `${serverUrl}/api/agent/install/${code}`;
    const env = agentEnv(it, serverUrl, gpu);
    return {
      curl: `curl -fsSL "${url}" | sudo sh`,
      curlRoot: `curl -fsSL "${url}" | sh`,
      wget: `wget -qO- "${url}" | sudo sh`,
      run: runCommand(env, gpu),
      compose: composeFile(it, env, gpu),
      image: IMAGE,
      expires: new Date(Date.now() + 3600e3).toISOString()
    };
  }));

  // Script d'installation (contient le jeton : protégé par le code à usage limité dans le temps)
  app.get('/api/agent/install/:code', (req, res) => {
    const c = installCodes.get(req.params.code);
    if (!c || c.exp < Date.now()) {
      res.status(404).type('text/plain').send('echo "Code d\'installation expiré : régénère la commande dans Mon dashboard."; exit 1\n');
      return;
    }
    const it = getIntegration(c.id);
    if (!it) { res.status(404).type('text/plain').send('echo "Intégration supprimée"; exit 1\n'); return; }
    res.type('text/x-shellscript').send(installScript(it, agentEnv(it, c.serverUrl, c.gpu), c.gpu));
  });

  setInterval(() => { for (const [k, v] of installCodes) if (v.exp < Date.now()) installCodes.delete(k); }, 600e3).unref();
}
