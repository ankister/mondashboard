// Registre des intégrations et des types de widgets.
// Pour ajouter une intégration : créer un module exportant
// { label, help, provides, fields, test(config), fetch(kind, config, widgetConfig, integration), action? }
// puis l'enregistrer ici.
import agent from './agent.js';
import glances from './glances.js';
import local from './local.js';
import homeassistant from './homeassistant.js';
import docker from './docker.js';
import { plex, jellyfin } from './media.js';
import qbittorrent from './qbittorrent.js';
import { freshrss } from './feeds.js';
import calendar from './calendar.js';
import umami from './umami.js';
import adguard from './adguard.js';
import npm from './npm.js';
import backrest from './backrest.js';
import restserver from './restserver.js';
import uptimekuma from './uptimekuma.js';
import demo from './demo.js';
import { mastodon, bluesky, threads, xsocial, demosocial } from './social.js';
import karakeep, { demoreadlater } from './karakeep.js';
import webdav from './webdav.js';
import freebox from './freebox.js';

export const INTEGRATIONS = { agent, local, glances, homeassistant, docker, plex, jellyfin, qbittorrent, freshrss, calendar, umami, adguard, npm, backrest, restserver, uptimekuma, demo, mastodon, bluesky, threads, xsocial, demosocial, karakeep, demoreadlater, webdav, freebox };

// Types de widgets. `integrations: 'one' | 'many' | null` = combien d'intégrations le widget utilise.
// `options` décrit les réglages propres au widget (formulaire généré côté interface).
export const WIDGETS = {
  bookmarks: {
    label: 'Favoris', icon: '🔖', integrations: null, w: 12, refresh: 60,
    options: [
      { key: 'showStatus', label: 'Afficher le statut en ligne / hors ligne', type: 'checkbox', default: true },
      { key: 'showCats', label: 'Afficher le nom des groupes', type: 'checkbox', default: true },
      { key: 'style', label: 'Style', type: 'select', options: ['tuiles', 'liste'], default: 'tuiles' },
      { key: 'order', label: 'Ordre des liens dans chaque groupe', type: 'select', options: ['Personnalisé (appui long pour déplacer en mode modification)', 'Alphabétique (A → Z)'], default: 'Personnalisé (appui long pour déplacer en mode modification)' }
    ]
  },
  machine: {
    label: 'Machine', icon: '🖥️', integrations: 'one', kind: 'machine', w: 4, refresh: 10,
    options: [{ key: 'showDisks', label: 'Afficher les disques (SMART)', type: 'checkbox', default: true }]
  },
  sysbar: {
    label: 'Ressources (bandeau)', icon: '📊', integrations: 'many', kind: 'machine', w: 12, refresh: 10,
    options: [
      { key: 'items', label: 'Éléments affichés', type: 'select', options: ['CPU · RAM · Disque · Température', 'CPU · RAM · Disque · Température · Réseau', 'CPU · RAM · GPU · Disque · Température', 'Tout (CPU, RAM, GPU, disque, température, réseau, charge)', 'CPU · RAM', 'CPU · RAM · Disque'], default: 'CPU · RAM · Disque · Température' },
      { key: 'memMode', label: 'Mémoire et disque', type: 'select', options: ['Espace libre', 'Espace utilisé'], default: 'Espace libre' },
      { key: 'disk', label: 'Volume du disque (vide = automatique : array Unraid, sinon /)', placeholder: '/mnt/user' },
      { key: 'tempMax', label: 'Température : 100 % de la barre à (°C)', type: 'number', default: 100 },
      { key: 'warn', label: 'Orange à partir de (%)', type: 'number', default: 75 },
      { key: 'crit', label: 'Rouge à partir de (%)', type: 'number', default: 90 },
      { key: 'showName', label: 'Nom de la machine devant (automatique si plusieurs machines)', type: 'checkbox' },
      { key: 'card', label: 'Fond de carte et titre', type: 'checkbox', default: false }
    ]
  },
  storage: {
    label: 'Stockage (camemberts)', icon: '🥧', integrations: 'many', kind: 'machine', w: 6, refresh: 300,
    options: [
      { key: 'style', label: 'Graphique', type: 'select', options: ['Camembert', 'Anneau'], default: 'Camembert' },
      { key: 'size', label: 'Taille', type: 'select', options: ['Normale', 'Petite', 'Grande'], default: 'Normale' },
      { key: 'warn', label: 'Orange à partir de (%)', type: 'number', default: 80 },
      { key: 'crit', label: 'Rouge à partir de (%)', type: 'number', default: 90 },
      { key: 'showArrayDisks', label: 'Unraid : afficher aussi chaque disque de l\'array (en plus de l\'array)', type: 'checkbox' },
      { key: 'showBoot', label: 'Afficher la partition de démarrage (/boot)', type: 'checkbox' },
      { key: 'minGB', label: 'Ignorer les volumes de moins de (Go)', type: 'number', default: 1 },
      { key: 'hide', label: 'Volumes à masquer (points de montage, un par ligne)', type: 'textarea' },
      { key: 'only', label: 'Uniquement ces volumes, dans cet ordre (un par ligne ; vide = choix automatique)', type: 'textarea' },
      { key: 'labels', label: 'Noms des volumes (une ligne par volume, ex. /mnt/user = Données)', type: 'textarea' }
    ]
  },
  freebox: {
    label: 'Freebox (complet, à onglets)', icon: '📡', integrations: 'one', kind: 'freebox', section: 'all', w: 8, refresh: 30,
    options: [
      { key: 'tab', label: 'Onglet ouvert par défaut', type: 'select', options: ['Résumé', 'Appareils', 'Connexion', 'Wi-Fi', 'Réseau local', 'Redirections', 'Appels'], default: 'Résumé' },
      { key: 'showInactive', label: 'Appareils : afficher aussi les déconnectés', type: 'checkbox', default: true },
      { key: 'showMac', label: 'Appareils : afficher l\'adresse MAC', type: 'checkbox', default: false }
    ]
  },
  fbxdevices: {
    label: 'Freebox : appareils (IP locales)', icon: '💻', integrations: 'one', kind: 'freebox', section: 'devices', w: 6, refresh: 30,
    options: [
      { key: 'filter', label: 'Appareils affichés', type: 'select', options: ['Tous', 'Connectés', 'Wi-Fi', 'Ethernet'], default: 'Tous' },
      { key: 'sort', label: 'Tri', type: 'select', options: ['Connectés puis nom', 'Adresse IP', 'Nom'], default: 'Connectés puis nom' },
      { key: 'showMac', label: 'Afficher l\'adresse MAC', type: 'checkbox', default: false },
      { key: 'showV6', label: 'Afficher l\'adresse IPv6', type: 'checkbox', default: false }
    ]
  },
  fbxconn: { label: 'Freebox : connexion Internet', icon: '🌐', integrations: 'one', kind: 'freebox', section: 'conn', w: 4, refresh: 10, options: [] },
  fbxwifi: { label: 'Freebox : Wi-Fi', icon: '📶', integrations: 'one', kind: 'freebox', section: 'wifi', w: 4, refresh: 60, options: [] },
  fbxnet: { label: 'Freebox : réseau local (DHCP, DNS)', icon: '🧭', integrations: 'one', kind: 'freebox', section: 'net', w: 6, refresh: 300, options: [] },
  fbxports: { label: 'Freebox : redirections de ports', icon: '🔀', integrations: 'one', kind: 'freebox', section: 'ports', w: 6, refresh: 300, options: [] },
  fbxsystem: { label: 'Freebox : boîtier (températures, firmware)', icon: '📦', integrations: 'one', kind: 'freebox', section: 'system', w: 4, refresh: 60, options: [] },
  docker: {
    label: 'Conteneurs Docker', icon: '🐳', integrations: 'many', kind: 'docker', w: 12, refresh: 30,
    options: [{ key: 'onlyStopped', label: 'N\'afficher que les conteneurs arrêtés', type: 'checkbox' }]
  },
  media: { label: 'Activité Plex / Jellyfin', icon: '🎬', integrations: 'many', kind: 'media', w: 6, refresh: 10, options: [] },
  torrents: {
    label: 'Torrents', icon: '🧲', integrations: 'one', kind: 'torrents', w: 6, refresh: 5,
    options: [{ key: 'limit', label: 'Nombre de torrents', type: 'number', default: 30 }]
  },
  rss: {
    label: 'Flux RSS', icon: '📰', integrations: 'optional', kind: 'rss', w: 6, refresh: 600,
    options: [
      { key: 'feeds', label: 'Flux RSS supplémentaires (une URL par ligne)', type: 'textarea' },
      { key: 'limit', label: 'Articles chargés à la fois', type: 'number', default: 40 },
      { key: 'unreadOnly', label: 'FreshRSS : non lus uniquement', type: 'checkbox' },
      { key: 'markOnScroll', label: 'FreshRSS : marquer comme lu en défilant', type: 'checkbox', default: true },
      { key: 'openInPage', label: 'Ouvrir les articles dans la page (sinon dans un nouvel onglet)', type: 'checkbox', default: true }
    ]
  },
  karakeep: {
    label: 'Karakeep (à lire)', icon: '🔖', integrations: 'one', kind: 'readlater', w: 6, refresh: 600,
    options: [
      { key: 'view', label: 'Affichage par défaut', type: 'select', options: ['À lire', 'Favoris', 'Archivés', 'Tous', 'Liste de l\'intégration'], default: 'À lire' },
      { key: 'order', label: 'Ordre', type: 'select', options: ['Plus récents d\'abord', 'Plus anciens d\'abord'], default: 'Plus récents d\'abord' },
      { key: 'limit', label: 'Articles chargés à la fois', type: 'number', default: 30 },
      { key: 'showImages', label: 'Afficher les vignettes', type: 'checkbox', default: true },
      { key: 'listMode', label: 'Affichage de la liste par défaut', type: 'select', options: ['Détaillée', 'Compacte'], default: 'Détaillée' },
      { key: 'showTags', label: 'Afficher les tags', type: 'checkbox', default: true },
      { key: 'archiveOnRead', label: 'Archiver l\'article quand je le referme (lu)', type: 'checkbox', default: false },
      { key: 'openInPage', label: 'Ouvrir les articles dans la page (sinon dans Karakeep)', type: 'checkbox', default: true }
    ]
  },
  reader: {
    label: 'Lecteur RSS (FreshRSS)', icon: '📖', integrations: 'one', kind: 'reader', w: 12, refresh: 300,
    options: [
      { key: 'fill', label: 'Occuper toute la hauteur de la fenêtre (idéal dans un onglet dédié)', type: 'checkbox', default: true },
      { key: 'unreadOnly', label: 'Afficher les non lus par défaut', type: 'checkbox', default: true },
      { key: 'order', label: 'Ordre des articles', type: 'select', options: ['Plus récents d\'abord', 'Plus anciens d\'abord'], default: 'Plus récents d\'abord' },
      { key: 'limit', label: 'Articles chargés à la fois', type: 'number', default: 30 },
      { key: 'listMode', label: 'Affichage de la liste par défaut', type: 'select', options: ['Détaillée', 'Compacte'], default: 'Détaillée' },
      { key: 'showImages', label: 'Afficher les vignettes dans la liste', type: 'checkbox', default: true },
      { key: 'markOnScroll', label: 'Marquer comme lu en faisant défiler la liste', type: 'checkbox', default: false },
      { key: 'readLaterRead', label: 'Lire plus tard : marquer l\'article comme lu après l\'ajout', type: 'checkbox', default: true },
      { key: 'shareTemplate', label: 'Partage : format du texte ({titre}, {lien}, {source} ; \\n pour un retour à la ligne)', type: 'text', default: '{titre} - {lien}' },
      { key: 'shareX', label: 'Partage : X', type: 'checkbox', default: true },
      { key: 'shareMastodon', label: 'Partage : Mastodon', type: 'checkbox', default: true },
      { key: 'mastodonInstance', label: 'Partage sans compte connecté : instance Mastodon (ex. mastodon.social)', type: 'text', default: '' },
      { key: 'shareThreads', label: 'Partage : Threads', type: 'checkbox', default: true },
      { key: 'shareBluesky', label: 'Partage : Bluesky', type: 'checkbox', default: true }
    ]
  },
  files: {
    label: 'Explorateur de fichiers (WebDAV)', icon: '🗂️', integrations: 'many', kind: 'files', w: 12, refresh: 3600,
    options: [
      { key: 'fill', label: 'Occuper toute la hauteur de la fenêtre (idéal dans un onglet dédié)', type: 'checkbox', default: true },
      { key: 'dual', label: 'Deux colonnes (sinon une seule)', type: 'checkbox', default: true },
      { key: 'showHidden', label: 'Afficher les fichiers cachés (commençant par un point)', type: 'checkbox', default: false },
      { key: 'foldersFirst', label: 'Dossiers en premier', type: 'checkbox', default: true },
      { key: 'confirmDelete', label: 'Demander confirmation avant de supprimer', type: 'checkbox', default: true }
    ]
  },
  umami: {
    label: 'Umami (statistiques des sites)', icon: '📈', integrations: 'many', kind: 'analytics', w: 6, refresh: 300,
    options: [
      { key: 'period', label: 'Période', type: 'select', options: ["Aujourd'hui", '24 heures', '7 jours', '30 jours'], default: '24 heures' },
      { key: 'sort', label: 'Trier par', type: 'select', options: ['Visiteurs', 'Vues', 'Nom'], default: 'Visiteurs' },
      { key: 'showActive', label: 'Afficher les visiteurs en ligne', type: 'checkbox', default: true },
      { key: 'showChart', label: 'Afficher la courbe des vues', type: 'checkbox', default: true },
      { key: 'hideEmpty', label: 'Masquer les sites sans visite sur la période', type: 'checkbox', default: false }
    ]
  },
  calendar: {
    label: 'Calendrier', icon: '📅', integrations: 'many', kind: 'calendar', w: 4, refresh: 900,
    options: [
      { key: 'view', label: 'Vue par défaut', type: 'select', options: ['liste', 'mois'], default: 'liste' },
      { key: 'days', label: 'Nombre de jours affichés (vue liste)', type: 'number', default: 14 }
    ]
  },
  title: {
    label: 'Barre de titre', icon: '🔠', integrations: null, w: 12, refresh: 3600, noData: true,
    options: [
      { key: 'subtitle', label: 'Sous-titre (optionnel)', type: 'text', default: '' },
      { key: 'icon', label: 'Icône (optionnel)', type: 'icon', default: '' },
      { key: 'size', label: 'Taille', type: 'select', options: ['Petite', 'Moyenne', 'Grande'], default: 'Moyenne' },
      { key: 'align', label: 'Alignement', type: 'select', options: ['Gauche', 'Centre', 'Droite'], default: 'Gauche' },
      { key: 'line', label: 'Trait sous le titre', type: 'checkbox', default: true },
      { key: 'card', label: 'Fond de carte', type: 'checkbox', default: false }
    ]
  },
  notes: {
    label: 'Notes (Markdown)', icon: '📝', integrations: null, w: 4, refresh: 3600, noData: true,
    options: []
  },
  ha: {
    label: 'Home Assistant (entités)', icon: '💡', integrations: 'one', kind: 'ha', w: 4, refresh: 10,
    options: [
      { key: 'entities', label: 'Entités', type: 'haentities' },
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Tuiles', 'Liste'], default: 'Tuiles' }
    ]
  },
  search: {
    label: 'Recherche', icon: '🔎', integrations: null, w: 12, refresh: 3600, noData: true,
    options: [
      { key: 'engine', label: 'Moteur de recherche', type: 'select', options: ['DuckDuckGo', 'Google', 'Bing', 'Qwant', 'Ecosia', 'Brave', 'Startpage', 'SearXNG', 'Personnalisé'], default: 'DuckDuckGo' },
      { key: 'searxUrl', label: 'Adresse de ton SearXNG (si SearXNG)', placeholder: 'https://search.exemple.fr' },
      { key: 'customUrl', label: 'Adresse personnalisée (si Personnalisé) : {q} = texte recherché', placeholder: 'https://exemple.fr/search?q={q}' },
      { key: 'switcher', label: 'Pouvoir changer de moteur depuis la barre', type: 'checkbox', default: true },
      { key: 'suggest', label: 'Suggestions pendant la saisie', type: 'checkbox', default: true },
      { key: 'bookmarks', label: 'Proposer aussi mes favoris et applications correspondants', type: 'checkbox', default: true },
      { key: 'slash', label: 'Touche « / » pour placer le curseur dans la recherche', type: 'checkbox', default: true },
      { key: 'placeholder', label: 'Texte d\'invite', placeholder: 'Rechercher sur le web…' },
      { key: 'card', label: 'Fond de carte et titre', type: 'checkbox', default: false }
    ]
  },
  backups: {
    label: 'Sauvegardes', icon: '💾', integrations: 'many', kind: 'backup', w: 6, refresh: 120,
    options: [
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte'], default: 'Complète' },
      { key: 'maxAge', label: 'Signaler un retard si aucune sauvegarde depuis (heures)', type: 'number', default: 26 }
    ]
  },
  proxy: {
    label: 'Nginx Proxy Manager', icon: '🔀', integrations: 'many', kind: 'proxy', w: 6, refresh: 60,
    options: [
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte'], default: 'Complète' },
      { key: 'show', label: 'Hôtes affichés (présentation Complète)', type: 'select', options: ['Tous', 'Problèmes uniquement'], default: 'Tous' },
      { key: 'rows', label: 'Nombre de lignes visibles (au-delà, la liste défile ; 0 = tout afficher)', type: 'number', default: 8 },
      { key: 'certDays', label: 'Signaler les certificats qui expirent dans moins de (jours)', type: 'number', default: 21 }
    ]
  },
  kuma: {
    label: 'Uptime Kuma', icon: '🟢', integrations: 'many', kind: 'kuma', w: 6, refresh: 60,
    options: [
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte'], default: 'Complète' },
      { key: 'groups', label: 'Afficher les groupes de la page de statut', type: 'checkbox', default: true },
      { key: 'downFirst', label: 'Afficher les sondes en panne en premier', type: 'checkbox', default: true },
      { key: 'beats', label: 'Nombre de vérifications dans la barre (10 à 60)', type: 'number', default: 40 },
      { key: 'rows', label: 'Nombre de lignes visibles (au-delà, la liste défile ; 0 = tout afficher)', type: 'number', default: 0 }
    ]
  },
  uptime: {
    label: 'Disponibilité des services', icon: '📶', integrations: null, w: 6, refresh: 30,
    options: [
      { key: 'targets', label: 'Services surveillés', type: 'targets' },
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte'], default: 'Complète' },
      { key: 'interval', label: 'Vérifier toutes les (secondes, 20 minimum)', type: 'number', default: 60 },
      { key: 'slowMs', label: 'Réponse lente au-delà de (ms)', type: 'number', default: 1000 },
      { key: 'downFirst', label: 'Afficher les services en panne en premier', type: 'checkbox', default: true }
    ]
  },
  dns: {
    label: 'AdGuard Home (DNS)', icon: '🛡️', integrations: 'many', kind: 'dns', w: 4, refresh: 30,
    options: [
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte', 'Mini'], default: 'Complète' },
      { key: 'showChart', label: 'Graphique des requêtes', type: 'checkbox', default: true },
      { key: 'top', label: 'Classement affiché (présentation Complète)', type: 'select', options: ['Domaines bloqués', 'Clients', 'Domaines demandés', 'Aucun'], default: 'Domaines bloqués' },
      { key: 'topCount', label: 'Nombre de lignes du classement', type: 'number', default: 5 }
    ]
  },
  stock: {
    label: 'Cours (bourse, or, crypto)', icon: '💹', integrations: null, w: 4, refresh: 300,
    options: [
      { key: 'symbol', label: 'Valeur (symbole)', type: 'ticker', default: 'BTC-EUR' },
      { key: 'label', label: 'Nom affiché (vide = nom officiel)' },
      { key: 'range', label: 'Période du graphique', type: 'select', options: ['1 jour', '5 jours', '1 mois', '3 mois', '6 mois', '1 an', '5 ans', 'Max'], default: '1 mois' },
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Normale', 'Compacte', 'Bandeau', 'Mini'], default: 'Normale' },
      { key: 'chartHeight', label: 'Hauteur du graphique en présentation Normale (px)', type: 'number', default: 110 }
    ]
  },
  weather: {
    label: 'Météo', icon: '⛅', integrations: null, w: 4, refresh: 900,
    options: [
      { key: 'city', label: 'Ville', type: 'city', default: 'Paris' },
      { key: 'lat', label: 'Latitude', type: 'number', default: 48.8566 },
      { key: 'lon', label: 'Longitude', type: 'number', default: 2.3522 },
      { key: 'layout', label: 'Présentation', type: 'select', options: ['Complète', 'Compacte', 'Bandeau', 'Mini'], default: 'Complète' },
      { key: 'showClock', label: 'Afficher l\'heure et la date', type: 'checkbox', default: true },
      { key: 'showHourly', label: 'Prévisions par heure', type: 'checkbox', default: true },
      { key: 'hours', label: 'Nombre d\'heures', type: 'number', default: 24 },
      { key: 'showDaily', label: 'Prévisions par jour', type: 'checkbox', default: true },
      { key: 'days', label: 'Nombre de jours', type: 'number', default: 5 }
    ]
  }
};

export function publicMeta() {
  return {
    integrations: Object.fromEntries(Object.entries(INTEGRATIONS)
      .filter(([k]) => !['demosocial', 'demoreadlater'].includes(k) || process.env.DEMO === '1')
      .map(([k, v]) => [k, { label: v.label, help: v.help, provides: v.provides, fields: v.fields, network: v.network }])),
    widgets: WIDGETS
  };
}
