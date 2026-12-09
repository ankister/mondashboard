# Mon dashboard

**Un tableau de bord auto-hébergé pour tout ton homelab, configurable entièrement depuis le navigateur.**

Machines, conteneurs Docker, médias, réseau, sauvegardes, domotique, actualités, agenda : tout est réuni sur une seule page, réparti en onglets et en widgets que tu places à la souris. Aucun fichier YAML à éditer : onglets, widgets, intégrations, favoris et thème se règlent dans l'interface.

![Accueil de Mon dashboard en thème sombre](docs/images/accueil-sombre.png)

<p align="center">
  <a href="#-installation">Installation</a> ·
  <a href="#-fonctionnalités">Fonctionnalités</a> ·
  <a href="#-les-widgets">Widgets</a> ·
  <a href="#-lagent-mon-dashboard">Agent</a> ·
  <a href="#-intégrations">Intégrations</a> ·
  <a href="#-sécurité">Sécurité</a>
</p>

---

## ✨ Fonctionnalités

- **31 widgets** : machines, bandeau de ressources, stockage en camemberts, Docker, Plex / Jellyfin, torrents, AdGuard Home, Nginx Proxy Manager, Uptime Kuma, sauvegardes, Home Assistant, lecteur RSS, explorateur de fichiers WebDAV, calendrier, météo, cours de bourse, Freebox (appareils et IP locales, DNS, Wi-Fi, redirections), recherche… ([liste complète](#-les-widgets))
- **Un agent léger** pour chaque machine Linux : CPU, RAM, GPU Nvidia, SMART réel, mises à jour apt / Unraid / images Docker, pilotage des conteneurs. Installation en une commande, depuis l'interface.
- **Ou rien à installer** pour la machine qui fait tourner Mon dashboard : l'intégration « Cette machine » lit directement processeur, mémoire, températures et volumes ([détails](#cette-machine-sans-agent)).
- **Pilotage** : démarrer / arrêter un conteneur, allumer une lumière, mettre AdGuard en pause, désactiver un hôte proxy, lancer une sauvegarde, ajouter un torrent, réveiller un PC (Wake-on-LAN), couper le Wi-Fi ou redémarrer la Freebox.
- **Mise en page à la souris** : onglets avec icônes, grille de 12 colonnes, glisser-déposer, redimensionnement, hauteur automatique, widgets ancrés.
- **Thèmes** : 10 thèmes sombres et clairs, mode automatique, couleur d'accent et CSS personnalisés, titre et favicon de la page au choix.
- **Pensé pour le téléphone** : affichage en une colonne avec des widgets à hauteur automatique, en-tête compact, onglets en icônes, onglets et widgets masquables, largeur de bascule réglable, raison d'un service hors ligne en touchant sa pastille.
- **Sécurisé** : compte administrateur avec double authentification TOTP en option, secrets chiffrés (AES-256-GCM), les jetons ne quittent jamais le serveur, consultation publique en lecture seule si tu le souhaites.
- **Mode démo** (`DEMO=1`) : sept onglets remplis de données fictives pour tout essayer sans rien brancher.

---

## 🖼️ Aperçu

### Serveurs

L'état de chaque machine : processeur, mémoire, GPU, réseau, charge, températures, disques SMART (avec alertes et acquittement), mises à jour système et images Docker à mettre à jour. À droite, une page de statut Uptime Kuma.

![Onglet Serveurs](docs/images/serveurs.png)

En haut de page, le **bandeau de ressources** résume chaque machine sur une ligne, sans cadre : CPU, mémoire et disque libres, température (GPU, réseau et charge en option).

![Bandeau de ressources](docs/images/bandeau.png)

### Docker

Tous les conteneurs de toutes les machines dans un seul tableau : filtre, tri, état, images à mettre à jour (avec « Tout mettre à jour »), démarrage, arrêt et redémarrage.

![Onglet Docker](docs/images/docker.png)

### Réseau

AdGuard Home (requêtes, blocages, domaines bloqués, pause de la protection), Nginx Proxy Manager (hôtes, certificats qui expirent, erreurs nginx, activation en un clic), sauvegardes Backrest et rest-server, Uptime Kuma en version compacte.

![Onglet Réseau](docs/images/reseau.png)

### Freebox

Un widget complet à onglets (résumé, appareils, connexion, Wi-Fi, réseau local, redirections, appels) ou des widgets séparés : appareils du réseau avec leur IP locale, connexion Internet, Wi-Fi, DHCP et DNS, redirections de ports, boîtier (températures, firmware). Toutes les Freebox récentes : Ultra, Pop, Delta, Revolution, Mini 4K.

![Widgets Freebox](docs/images/freebox.png)

Les onglets du widget complet (chacun existe aussi en widget séparé) :

| Appareils et IP locales | Wi-Fi |
|---|---|
| ![Appareils du réseau](docs/images/freebox-appareils.png) | ![Wi-Fi](docs/images/freebox-wifi.png)<br>![Connexion Internet](docs/images/freebox-connexion.png) |

| Réseau local (DHCP, DNS) | Redirections de ports et appels |
|---|---|
| ![Réseau local](docs/images/freebox-reseau-local.png) | ![Redirections de ports](docs/images/freebox-redirections.png)<br>![Journal d'appels](docs/images/freebox-appels.png) |

| Association en un clic | Sur téléphone |
|---|---|
| ![Association de la Freebox](docs/images/freebox-association.png) | <img src="docs/images/freebox-mobile.png" alt="Freebox sur téléphone" width="300"> |

### Maison

Les entités Home Assistant en tuiles ou en liste : lumières avec variateur, prises, thermostat, volets, serrures, scènes, capteurs et personnes.

![Onglet Maison](docs/images/maison.png)

### Lecture

Un vrai lecteur FreshRSS intégré : catégories, flux, non lus, favoris, recherche, raccourcis clavier, lecture de l'article dans la page et partage vers Mastodon, Bluesky, Threads ou X.

![Onglet Lecture](docs/images/lecture.png)

### Fichiers

Un explorateur de fichiers WebDAV en deux colonnes, avec une machine au choix dans chaque colonne (Nextcloud, rclone, SFTPGo, Synology…). On peut créer des dossiers, envoyer des fichiers depuis l'ordinateur, renommer, télécharger et supprimer. La copie et le déplacement fonctionnent d'une colonne à l'autre, y compris entre deux machines, avec une barre d'avancement. Les images, vidéos, sons, PDF et fichiers texte s'ouvrent dans la page. Le glisser-déposer et les raccourcis clavier (F5 copier, F6 déplacer, F2 renommer, F7 nouveau dossier) sont pris en charge. Pour activer l'onglet : ✎ → « ＋ Onglet » → « Explorateur de fichiers (WebDAV) en pleine page » ; pour le désactiver, supprime l'onglet.

![Onglet Fichiers](docs/images/fichiers.png)

### Médias

Ce qui est en cours de lecture sur Plex et Jellyfin, et les torrents qBittorrent : ajout par lien magnet ou fichier `.torrent` (aussi en les glissant sur le widget), sélection multiple pour mettre en pause, reprendre ou supprimer, y compris tous les torrents d'un coup.

![Onglet Médias](docs/images/medias.png)

### Recherche

Barre de recherche avec DuckDuckGo, Google, Bing, Qwant, Ecosia, Brave, Startpage, SearXNG ou un moteur personnalisé. Elle propose aussi tes favoris correspondants ; la touche `/` place le curseur dedans.

![Barre de recherche](docs/images/recherche.png)

### Sur téléphone

![Mon dashboard sur téléphone](docs/images/mobile.png)

### Thème clair

![Accueil en thème clair](docs/images/accueil-clair.png)

---

## 🧩 Les widgets

| Widget | Ce qu'il affiche | Source |
|---|---|---|
| **Favoris** | Liens classés par groupes, en tuiles ou en liste, avec icône et statut en ligne / hors ligne | — |
| **Recherche** | Barre de recherche multi-moteurs avec suggestions | — |
| **Barre de titre** | Titre de section avec icône, sous-titre, trait | — |
| **Notes (Markdown)** | Bloc-notes avec aperçu et cases à cocher | — |
| **Météo** | Conditions actuelles, heure par heure, prévisions sur plusieurs jours ; présentations normale, compacte, bandeau, mini | Open-Meteo, sans clé |
| **Cours (bourse, or, crypto)** | Graphique d'une action, d'un indice, de l'or ou d'une crypto ; présentations complète, compacte, bandeau, mini | Yahoo Finance, sans clé |
| **Calendrier** | Vue liste ou mois, plusieurs calendriers avec leurs couleurs | CalDAV (Nextcloud, Infomaniak…), `.ics`, Home Assistant |
| **Machine** | CPU, RAM, GPU, réseau, charge, températures, disques SMART, mises à jour | Agent Mon dashboard, Glances, Home Assistant |
| **Ressources (bandeau)** | CPU, mémoire et disque libres, température (et en option GPU, réseau, charge) de une ou plusieurs machines sur une seule ligne, sans cadre | Agent Mon dashboard, Glances, Home Assistant |
| **Stockage (camemberts)** | Remplissage des volumes de chaque machine en camembert ou en anneau (array et pools Unraid, système, disques), seuils orange / rouge | Agent Mon dashboard, Glances |
| **Conteneurs Docker** | Conteneurs de plusieurs machines, mises à jour d'images, actions | Agent Mon dashboard, Docker socket-proxy |
| **Disponibilité des services** | Sondes HTTP ou `hôte:port`, historique 24 h / 90 jours, certificats HTTPS | — |
| **Uptime Kuma** | Une page de statut Uptime Kuma, en version complète ou compacte | Uptime Kuma |
| **AdGuard Home (DNS)** | Requêtes, blocages, graphique, classements, pause / désactivation ; version compacte | AdGuard Home |
| **Nginx Proxy Manager** | Hôtes proxy, redirections, flux, certificats, erreurs, activation ; liste défilante | Nginx Proxy Manager |
| **Sauvegardes** | État, historique, volume protégé, retards, lancement manuel | Backrest, rest-server (restic) |
| **Freebox (complet)** | Un seul widget à onglets : résumé, appareils, connexion, Wi-Fi, réseau local, redirections, appels | Freebox |
| **Freebox : appareils** | Appareils connus avec IP locale, Wi-Fi ou Ethernet, signal, IP fixe ; filtres ; réveil (Wake-on-LAN) | Freebox |
| **Freebox : connexion · Wi-Fi · réseau local · redirections · boîtier** | Débits et IP publique ; bandes, canaux et réseaux Wi-Fi (on/off) ; DHCP, DNS distribués, baux fixes ; redirections de ports (on/off) ; températures, ventilateur, firmware, redémarrage | Freebox |
| **Home Assistant (entités)** | Entités pilotables en tuiles ou en liste | Home Assistant |
| **Activité Plex / Jellyfin** | Lectures en cours, progression, transcodage | Plex, Jellyfin |
| **Torrents** | Téléchargements, débits, pause / reprise ; sélection multiple (ou tous les torrents) pour mettre en pause, reprendre ou supprimer avec ou sans les fichiers ; ajout par lien magnet, fichier(s) .torrent ou glisser-déposer sur le widget | qBittorrent |
| **Flux RSS** | Derniers articles, non lus | FreshRSS, flux RSS / Atom |
| **Lecteur RSS (FreshRSS)** | Lecteur complet avec partage sur les réseaux sociaux | FreshRSS |
| **Karakeep (à lire)** | Articles enregistrés pour plus tard, lecture dans la page, archivage et favoris | Karakeep |
| **Explorateur de fichiers (WebDAV)** | Une ou deux colonnes, copie et déplacement entre machines, envoi, aperçu | WebDAV (Nextcloud, rclone, SFTPGo…) |
| **Umami** | Visiteurs, vues et visiteurs en ligne de tes sites | Umami |

Ajoute un widget en mode **✎ Modifier** → « ＋ Ajouter un widget » :

![Ajouter un widget](docs/images/ajout-widget.png)

---

## 🚀 Installation

### Avec les images prêtes à l'emploi (recommandé)

Les images sont construites par GitHub Actions et publiées sur ghcr.io à chaque mise à jour :

- `ghcr.io/ankister/mondashboard:latest`
- `ghcr.io/ankister/mondashboard-agent:latest`

Chaque release (tag `v1.0.0`…) publie aussi une image à son numéro de version (`1.0.0`), pour amd64 et arm64.

`docker-compose.yml` :

```yaml
services:
  mondashboard:
    image: ghcr.io/ankister/mondashboard:latest
    container_name: mondashboard
    restart: unless-stopped
    ports:
      - "3080:3080"
    environment:
      - TZ=Europe/Paris
      - PUID=1000          # Unraid : 99
      - PGID=1000          # Unraid : 100
      # - DEMO=1           # crée des onglets de démonstration au premier lancement
    volumes:
      - ./data:/data       # Unraid : /mnt/user/appdata/mondashboard:/data
```

```bash
docker compose up -d
```

Ouvre **http://IP-DU-SERVEUR:3080** et crée le compte administrateur (mot de passe de 8 caractères minimum).

Les outils de mise à jour (Dockhand, Portainer, Watchtower, Compose Manager…) détectent les nouvelles versions de l'image. `docker-compose.example.yml` montre un déploiement complet avec l'agent de la même machine.

### Essayer en local

```bash
git clone https://github.com/ankister/mondashboard.git
cd mondashboard
docker compose up -d --build        # construit l'image, démarre en mode démo
```

ou, avec Node.js 20 ou plus :

```bash
npm install
DEMO=1 npm start
```

Puis **http://localhost:3080**.

### Le mode démo

Avec `DEMO=1`, le premier lancement crée sept onglets (Accueil, Serveurs, Docker, Réseau, Maison, Lecture, Médias) branchés sur une intégration « Démo » qui produit des données fictives. Les favoris pointent vers des adresses d'exemple (192.168.1.10…) à remplacer par les tiennes. Une fois tes vraies intégrations en place, supprime l'intégration « Démo » dans ⚙ Paramètres → Intégrations.

`DEMO=1` n'agit que sur une base vide. Pour repartir de zéro : `docker compose down -v` ou supprime le dossier `data/`.

### Variables d'environnement

| Variable | Rôle | Défaut |
|---|---|---|
| `PORT` | Port d'écoute | `3080` |
| `TZ` | Fuseau horaire | — |
| `PUID` / `PGID` | Propriétaire du dossier `/data` | `1000` / `1000` |
| `DEMO` | `1` = contenu de démonstration au premier lancement | — |
| `SECRET_KEY` | Clé de chiffrement des secrets (sinon générée dans `data/.secret_key`) | — |
| `TRUST_PROXY` | Proxys de confiance pour l'adresse IP des visiteurs | réseaux locaux |
| `HD_AGENT_IMAGE` | Image proposée par l'installateur de l'agent | `ghcr.io/ankister/mondashboard-agent:latest` |
| `DISABLE_2FA` | `1` = connexion par mot de passe seul, sans le code (dépannage si tu as perdu ton téléphone et tes codes de secours) | — |

### Droits sur le dossier de données

Le conteneur démarre en root uniquement le temps d'attribuer `/data` à `PUID:PGID`, puis lance l'application sans privilèges. N'utilise pas l'option `user:` du compose, sinon cette correction automatique ne peut pas se faire.

### Accès depuis l'extérieur

Publie Mon dashboard derrière un proxy inverse en HTTPS (Nginx Proxy Manager, Caddy, Traefik…). La session utilise un cookie `SameSite=Strict`.

---

## 🖱️ Utilisation

Passe en mode **✎ Modifier** (en haut à droite) pour réorganiser la page :

![Mode modification](docs/images/modifier.png)

| Action | Comment |
|---|---|
| Ajouter, renommer, supprimer un onglet | « ＋ Onglet », ou ✎ sur l'onglet actif (nom, icône, masquage sur téléphone) |
| Réordonner les onglets | Glisser un onglet sur un autre |
| Disposition de l'onglet | « Compact » (les widgets remontent) ou « Libre » (ils restent où tu les poses) |
| Déplacer un widget | Glisser la poignée ⠿ ; pour l'envoyer dans un autre onglet : ⚙ → Onglet |
| Taille d'un widget | Tirer un bord ou un coin, ou les sélecteurs de largeur (2/12 à 12/12) et de hauteur. « Auto » suit le contenu |
| Configurer un widget | ⚙ sur le widget : sources, options, présentation, favoris… |
| Gagner de la place | ⚙ du widget → « Masquer le titre du widget » (il reste visible en mode Modifier) ; pour les favoris, « Afficher le nom des groupes » se décoche |
| Connexions aux services | ⚙ Paramètres → Intégrations, avec « Tester la connexion » |

**Icônes** : pour les favoris, indique un nom du dépôt [dashboard-icons](https://github.com/homarr-labs/dashboard-icons) (`plex`, `jellyfin`, `home-assistant`…), une URL d'image ou un emoji. Les onglets et barres de titre utilisent les icônes [Lucide](https://lucide.dev). Le bouton ● d'un favori teste une autre adresse que celle du lien (par exemple l'IP interne d'un service publié via un proxy), ou désactive le test. Une adresse saisie sans `http://` (`192.168.1.10:8080`, `nas.local:5000`) est complétée automatiquement.

**Pastille de statut** : le test est fait par le serveur Mon dashboard, pas par ton navigateur ; un service est en ligne dès qu'il répond, même avec une erreur 401 ou 403. Survole la pastille (ou touche-la sur téléphone) pour voir la raison d'un rouge : connexion refusée, adresse injoignable depuis le serveur, délai dépassé, DNS, certificat. « Injoignable depuis le serveur » pour toutes tes IP locales alors que les domaines sont verts : le conteneur ne voit pas ton réseau local (réseau Docker en `192.168.x.x`, VPN, pare-feu du NAS…) ; `network_mode: host` règle la plupart des cas.

### Paramètres

![Paramètres : intégrations classées par catégorie](docs/images/integrations.png)

- **Intégrations** : classées par catégorie, avec le logo de chaque service.
- **Apparence** : mode clair / sombre / automatique, 6 thèmes sombres et 4 clairs, couleur d'accent, CSS personnalisé.
- **Général** : double authentification (TOTP), bouton « Recharger les icônes » des favoris, nom de la page (« Mon dashboard » par défaut), favicon (icône au choix ou image envoyée), largeur en dessous de laquelle l'écran est traité comme un téléphone (760 px par défaut), noms des onglets sur téléphone, consultation sans connexion.

![Paramètres : apparence](docs/images/apparence.png)

---

## 🛰️ L'agent Mon dashboard

Chaque machine Linux (Debian, Ubuntu, Unraid…) reçoit un petit conteneur **mondashboard-agent** (code dans `agent/`). Il remonte :

- CPU, RAM, réseau, charge, températures ;
- GPU Nvidia (utilisation, VRAM, encodeur / décodeur) ;
- **SMART réel** (`smartctl` : verdict, secteurs réalloués ou en attente, usure NVMe), sans réveiller les disques en veille ; un disque qui ne répond plus est signalé ;
- volumes de stockage (array Unraid, cache, disques) ;
- **mises à jour** : paquets apt (avec les correctifs de sécurité), Unraid OS et plugins, **images Docker obsolètes** ;
- **démarrer / arrêter / redémarrer** les conteneurs (si tu l'autorises).

### Installation

1. ⚙ Paramètres → Intégrations → ＋ → **Agent Mon dashboard**.
2. Choisis le mode :
   - **pull** (réseau local) : Mon dashboard interroge l'agent sur `http://IP-de-la-machine:9123` ;
   - **push** (machine distante) : l'agent envoie ses données toutes les 10 s. Rien à ouvrir côté machine, mais elle doit joindre Mon dashboard (en HTTPS).
3. Enregistre : l'assistant d'installation s'ouvre. Indique l'adresse de Mon dashboard **vue depuis la machine** (jamais `localhost`) et coche « GPU Nvidia » si besoin.
4. Lance la commande affichée en SSH sur la machine :
   ```bash
   curl -fsSL "http://IP-MONDASHBOARD:3080/api/agent/install/CODE" | sh        # Unraid (root)
   curl -fsSL "http://IP-MONDASHBOARD:3080/api/agent/install/CODE" | sudo sh   # Debian / Ubuntu
   ```
   Le script télécharge l'image, démarre le conteneur `mondashboard-agent` (en remplaçant une installation précédente) et enregistre son `docker-compose.yml` dans `/mnt/user/appdata/mondashboard-agent` (Unraid) ou `/opt/mondashboard-agent`. Le code expire au bout d'une heure.
5. « Tester la connexion », puis ajoute des widgets « Machine » et « Conteneurs Docker » avec cette source.

Tu préfères une stack (Dockhand, Compose Manager, Portainer…) ? Déplie « Installation manuelle » dans l'assistant : le `docker-compose.yml` affiché est complet (image, jeton, options, GPU) et se colle tel quel. L'agent se met ensuite à jour avec la stack.

### Sécurité de l'agent

- Il tourne en `--privileged`, avec la racine de l'hôte montée **en lecture seule** et le socket Docker (nécessaires pour SMART et le pilotage des conteneurs).
- Chaque requête est signée en HMAC-SHA256 avec un jeton propre à la machine et horodatée (±90 s : garde les horloges à l'heure). Sans le jeton, l'agent ne répond qu'à `/health`.
- Le pilotage des conteneurs (`HD_ALLOW_DOCKER_ACTIONS`) et les mises à jour système (`HD_ALLOW_SYSTEM_UPDATES`) se règlent dans l'intégration.
- En mode pull, n'ouvre le port 9123 que sur le réseau local.

**Home Assistant OS** n'accepte pas de conteneur libre : utilise l'intégration Home Assistant (CPU et RAM via « System Monitor », mises à jour `update.*`). **Glances** reste disponible si tu l'utilises déjà.

---

## 🔌 Intégrations

| Service | Ce qu'il faut |
|---|---|
| **Agent Mon dashboard** | Voir [ci-dessus](#-lagent-mon-dashboard) |
| **Plex** | X-Plex-Token : dans Plex Web, ⋯ → Infos → « Afficher le XML », le jeton est à la fin de l'URL |
| **Jellyfin** | Tableau de bord → Clés API → ＋ |
| **qBittorrent** | Identifiants de la WebUI |
| **FreshRSS** | Configuration → Authentification → autoriser l'API, puis Profil → « Mot de passe API » |
| **Calendrier CalDAV** | Adresse du serveur (Nextcloud, Infomaniak…) et un mot de passe d'application ; les calendriers sont trouvés automatiquement. Un lien `.ics` fonctionne aussi |
| **Home Assistant** | Profil → Sécurité → Jeton d'accès longue durée |
| **AdGuard Home** | URL de l'interface et identifiants |
| **Nginx Proxy Manager** | URL de l'administration (port 81) et un compte **sans double authentification** (crée un utilisateur dédié) |
| **Uptime Kuma** | URL et identifiant (slug) d'une page de statut publiée ; aucun mot de passe |
| **Backrest** | URL (port 9898) et un utilisateur si l'authentification est activée |
| **rest-server (restic)** | URL, un utilisateur du `.htpasswd` et les dépôts à suivre |
| **Umami** | URL et identifiants, ou une clé API |
| **Karakeep** | URL et une clé d'API (profil → Paramètres → Clés d'API) ; sert aussi au bouton « Lire plus tard » du lecteur RSS |
| **Mastodon, Bluesky, Threads, X** | Pour partager les articles du lecteur RSS : jeton ou mot de passe d'application de ton compte |
| **WebDAV (fichiers)** | Une intégration par machine : adresse WebDAV (racine affichée), utilisateur et mot de passe. Nextcloud : `https://cloud.exemple.fr/remote.php/dav/files/<utilisateur>` avec un mot de passe d'application. Ailleurs : un serveur WebDAV (rclone serve webdav, SFTPGo, nginx dav…) |
| **Freebox** | Ultra, Pop, Delta, Revolution, Mini 4K. Dans Freebox OS › Paramètres › Gestion des accès, coche « Permettre les nouvelles demandes d'associations », puis clique **Associer la Freebox** et accepte sur la façade de la Freebox (voir ci-dessous) |
| **Glances**, **Docker socket-proxy** | Alternatives à l'agent si tu les utilises déjà |
| **Cette machine (sans agent)** | Rien à installer : processeur, mémoire, températures et volumes de la machine qui fait tourner Mon dashboard, lus directement (voir ci-dessous) |

Météo (Open-Meteo), cours (Yahoo Finance), disponibilité et recherche ne demandent aucune intégration.

### Cette machine, sans agent

L'intégration **Cette machine (sans agent)** lit le processeur, la mémoire et les températures de la machine qui fait tourner Mon dashboard (dans un conteneur Docker classique, `/proc` donne les chiffres de toute la machine). Pour suivre un volume, monte-le en lecture seule dans le conteneur, puis indique son chemin dans l'intégration, un par ligne, avec un nom si tu veux :

```yaml
    volumes:
      - ./data:/data
      - /mnt/user:/hote/array:ro        # Unraid : l'array
      - /mnt/cache:/hote/cache:ro       # Unraid : le pool cache
      - /etc/os-release:/hote/etc/os-release:ro   # facultatif : nom du système de l'hôte
```

```
/hote/array = Array
/hote/cache = Cache
```

Pas de SMART, de GPU, de conteneurs ni de mises à jour : pour ça, il faut l'agent. Le débit réseau n'est juste que si le conteneur est en `network_mode: host`.

### Freebox

Mon dashboard utilise l'API officielle de Freebox OS. L'association se fait une seule fois, **depuis le réseau local de la Freebox** :

1. Dans Freebox OS (`http://mafreebox.freebox.fr`) › Paramètres › Gestion des accès, coche « Permettre les nouvelles demandes d'associations ».
2. Dans Mon dashboard, ajoute l'intégration **Freebox** en gardant l'adresse `http://mafreebox.freebox.fr`, puis clique **Associer la Freebox**.
3. Accepte la demande « Mon dashboard » sur la façade de la Freebox dans les 2 minutes. L'intégration s'enregistre toute seule.

Lire les appareils, la connexion, le Wi-Fi et le DHCP ne demande rien de plus. Pour **couper le Wi-Fi, activer une redirection ou redémarrer**, ajoute le droit « Modification des réglages de la Freebox » à l'application « Mon dashboard » dans Gestion des accès › Applications ; l'onglet Appels demande « Accès au journal d'appels ». S'il manque un droit, le widget l'indique à l'endroit concerné.

Plusieurs Freebox : une intégration par Freebox. Hors du réseau local, après l'association, tu peux utiliser l'adresse d'accès à distance de Freebox OS (`https://xxxx.fbxos.fr:port`).

---

## 🔒 Sécurité

- Mot de passe administrateur haché (scrypt), session par cookie HttpOnly / SameSite=Strict, blocage de 5 minutes après 5 échecs.
- **Double authentification (TOTP)** en option, dans ⚙ Paramètres → Général : QR code ou clé à copier (Vaultwarden, Bitwarden, Aegis, 2FAS…), 10 codes de secours à usage unique, « faire confiance à cet appareil » 30 jours. Le secret est chiffré comme les autres. Téléphone et codes perdus : redémarre le conteneur avec `DISABLE_2FA=1`, connecte-toi, désactive puis réactive la double authentification, et retire la variable.
- Jetons et mots de passe des intégrations chiffrés en AES-256-GCM. La clé est dans `data/.secret_key` (ou `SECRET_KEY`) : **sauvegarde-la avec `config.json`**, sans elle les secrets sont illisibles.
- Le navigateur ne voit jamais les jetons : c'est le serveur qui interroge les services.
- Toutes les actions (conteneurs, entités, torrents, proxy, sauvegardes…) exigent d'être connecté en administrateur, même quand la consultation publique est activée.

## ⚠️ Limites connues

- **Mises à jour apt** : calculées à partir des listes que Debian rafraîchit chaque jour (`apt-daily`). Les backports et les listes compressées en lz4 (Ubuntu) sont ignorés.
- **Mises à jour Unraid** : déduites des vérifications faites par Unraid lui-même ; indicatif.
- **Images Docker** : digest local comparé à celui du registre toutes les 6 h ; les images construites localement ne sont pas vérifiées.
- **Mode push** : une action sur un conteneur est exécutée au prochain contact de l'agent (jusqu'à 10 s).
- **Rafraîchissement** : interrogation périodique (intervalle réglable par widget), pas de WebSocket.
- **Icônes des favoris** : le serveur les cherche une fois (CDN jsDelivr, puis icône du site) et les garde 30 jours dans `data/icons` ; il lui faut un accès Internet pour le catalogue.
- **Explorateur de fichiers** : réservé à l'administrateur connecté. Les dossiers ne se téléchargent pas d'un bloc. Une suppression passe par WebDAV : selon le serveur, il n'y a pas de corbeille. Entre deux machines, les fichiers passent en flux par le serveur du dashboard (rien n'est stocké). Derrière un proxy inverse, augmente la taille maximale des envois (`client_max_body_size` sous nginx) pour les gros fichiers.
- **Cours** : l'API de graphiques de Yahoo Finance n'est pas officielle et peut changer.

## 🛠️ Ajouter une intégration

Crée `lib/integrations/monservice.js` qui exporte `{ label, help, provides, fields, test(), fetch(kind, config, widgetConfig, integration), action?() }`, puis enregistre-le dans `lib/integrations/index.js`. Le formulaire de configuration est généré à partir de `fields`.

Pile technique : Node.js 22, Express, JavaScript sans framework côté navigateur, [gridstack.js](https://gridstackjs.com) pour la grille, données dans `data/config.json`.

## 🙏 Crédits

- Icônes d'onglets et de barres de titre : [Lucide](https://lucide.dev) (licence ISC, voir `public/icons/lucide/LICENSE`).
- Logos des services : [Simple Icons](https://simpleicons.org) (CC0 ; logo Umami sous licence MIT), voir `public/icons/brands/LICENSE`. Ce sont des marques de leurs propriétaires, utilisées seulement pour identifier le service.
- Icônes des favoris : [dashboard-icons](https://github.com/homarr-labs/dashboard-icons).
- Grille des widgets : [gridstack.js](https://gridstackjs.com) (licence MIT).
