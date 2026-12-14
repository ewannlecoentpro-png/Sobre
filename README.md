# Sobre

Tes vidéos YouTube, sans le bruit : ni miniature, ni Short, ni fil infini.

Application React (Vite + TypeScript), 100 % statique, connectée à l'API YouTube Data en lecture seule (OAuth côté navigateur).

## Développement

```bash
npm install
npm run dev        # http://localhost:5173
```

## Backend et connexion Google

Sobre a un petit backend Node (`server/`), sans dépendance. Il fait la connexion Google côté serveur (flux « code » OAuth) : le jeton de renouvellement reste sur le serveur (`.data/sessions.json`, hors git), le navigateur ne garde qu'un cookie de session HttpOnly valable un an. Tu ne te reconnectes plus toutes les heures.

1. Google Cloud → Identifiants → ID client OAuth de type « Application Web ». Ajoute les URI de redirection `http://localhost:5173/api/auth/callback` (dev) et `http://localhost:4173/api/auth/callback` (`npm start`).
2. Écran de consentement OAuth : passe l'app « En production ». En mode « Test », Google fait expirer l'accès au bout de 7 jours.
3. Copie `.env.example` en `.env.local` et remplis `GOOGLE_CLIENT_ID` et `GOOGLE_CLIENT_SECRET`.

En dev, le backend tourne dans `npm run dev` (middleware Vite). En production : `npm run build && npm start`.

## Chaînes

L'onglet « Chaînes » liste tes abonnements (de A à Z, avec une recherche). Ouvrir une chaîne affiche toutes ses vidéos longues, de la plus récente à la plus ancienne : le flux « Abonnements » ne montre que la période réglée, ici on remonte dans les archives. Les vidéos arrivent par lots de 50 à mesure qu'on avance dans les pages (2 unités de quota par lot) et restent en mémoire le temps de la visite.

## Lecteur

Lecteur YouTube intégré (`youtube.com/embed`, avec ta session Google du navigateur). Sobre lui parle par `postMessage` (`src/lib/embed.ts`, même protocole que l'API IFrame officielle) pour connaître l'heure de lecture et envoyer des commandes.

- **Ouverture instantanée** : le lecteur démarre une seule fois, en tâche de fond après l'affichage, puis reste en place (masqué et en pause quand il est fermé). Une vidéo y est chargée par commande, et préparée dès le survol ou l'appui sur sa ligne.
- **SponsorBlock** : les passages sponsorisés sont sautés (seuls 4 caractères de l'empreinte de l'ID partent vers le service).

## Vitesse

- **Page** : en production (`npm run build && npm start`), l'app est servie compressée (brotli) puis par le service worker, sans réseau aux visites suivantes. `npm run dev` charge ~50 modules non regroupés : plus lent, réservé au développement.
- **Changement de page** : la nouvelle page s'affiche à l'image suivante, sans attendre la sortie de l'ancienne.
- **Lecteur** : la première vidéo de la page est préparée d'avance, les autres au survol. La console du navigateur affiche `[sobre] ouverture → lecture : N ms` à chaque lecture.

## Production

```bash
npm run build      # génère dist/
npm start          # sert dist/ et l'API sur http://localhost:4173
```

L'app est une PWA : installable (Chrome, Edge, Android, « Sur l'écran d'accueil » sur iPhone), utilisable hors ligne pour l'interface. Le thème jour/nuit suit l'appareil par défaut et se règle dans Réglages → Apparence.

Icônes : `public/icon.svg`, puis `npx pwa-assets-generator` pour régénérer les PNG.

Le backend est nécessaire : `dist/` seul sur un hébergeur statique ne permet plus de se connecter. Derrière un proxy ou un domaine, définis `PUBLIC_URL` et déclare `<PUBLIC_URL>/api/auth/callback` dans Google Cloud ; l'app affiche l'adresse exacte au premier lancement.

## Structure

- `server/api.ts` : connexion Google côté serveur (login, callback, jeton, déconnexion)
- `server/index.ts` : serveur de production (dist/ + API)
- `src/App.tsx` : état, chargement, mise en page
- `src/components/` : en-tête, filtres, liste, pied, lecteur, réglages
- `src/lib/youtube.ts` : session (via le backend), appels API, cache (abonnements 3 h, suggestions 1 jour), archives d'une chaîne (`loadChannelVideos`). Chargement du flux : chaînes interrogées en parallèle, chaînes sans vidéo depuis 45 jours revérifiées toutes les 12 h seulement, détails des vidéos déjà connues réutilisés
- `src/lib/categories.ts` : classement automatique des vidéos
- `src/lib/gradient.ts` : fond animé WebGL2 (repli CSS sans WebGL)
- `src/styles.css` : jetons (couleurs, espacements, rayons, thèmes) et styles
