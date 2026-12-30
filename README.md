# Ciné-Salon 2.0 🇸🇳

MVP web : salons privés, invitations par code/lien, chat en temps réel et navigateur distant Hyperbeam.

## Inclus
- Interface responsive aux couleurs du Sénégal.
- Création de salons avec code unique.
- Accès par code ou lien `/?room=CODE`.
- Chat temps réel et liste des participants via Socket.IO.
- Création et suppression de sessions navigateur via l'API REST officielle Hyperbeam.
- La clé API et le jeton administrateur restent côté serveur.

## Prérequis
- Node.js 20 ou plus récent.
- Clé API Hyperbeam valide.
- Hébergement Node.js compatible WebSocket (par exemple Render).

## Lancer en local
```bash
npm install
cp .env.example .env
```
Ajoute ta clé dans `.env`, puis :
```bash
npm start
```
Ouvre `http://localhost:3000`.

## Déployer sur Render
1. Envoie le dossier dans un dépôt GitHub.
2. Crée un Web Service connecté au dépôt.
3. Build command : `npm install`
4. Start command : `npm start`
5. Ajoute `HYPERBEAM_API_KEY` comme variable secrète.
6. Ajoute `PUBLIC_URL` avec l'URL publique du service.
7. Déploie, puis teste avec deux appareils et deux réseaux différents.

## À savoir avant une ouverture publique
- Le serveur utilise actuellement une mémoire locale pour les salons. Un redémarrage efface les codes et messages. Pour un service durable, ajouter Redis ou PostgreSQL.
- Le code actuel affiche le même `embed_url` de session à tous les participants. La synchronisation audio/vidéo et le navigateur partagé sont fournis par Hyperbeam.
- Le bouton de demande de contrôle est une première interface de demande/approbation. L'application doit encore être reliée à l'API de contrôle multi-utilisateur Hyperbeam pour appliquer réellement les permissions. Ce bouton ne change pas, à lui seul, les droits dans le navigateur distant.
- Ajouter avant production : limitation de débit, validation renforcée, protection anti-abus, stockage persistant, règles d'accès et tests de charge.
- La qualité dépend du réseau, de la région du service distant, de l'appareil et du site utilisé. Zéro latence ou compatibilité universelle ne peut pas être garanti.
- Ciné-Salon ne contourne pas les abonnements, DRM ou restrictions des plateformes vidéo.

## Structure
```text
cine-salon-2/
├── public/
│   ├── app.js
│   ├── index.html
│   └── style.css
├── .env.example
├── .gitignore
├── package.json
├── README.md
└── server.js
```

## Documentation
- Hyperbeam : https://docs.hyperbeam.com/home/introduction
- Démarrage REST API : https://next.hyperbeam.com/docs/rest-api/dispatch/starting-a-session/
