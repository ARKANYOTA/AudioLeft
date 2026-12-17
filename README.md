# AudioLeft

Application web progressive (PWA) mobile-first dédiée à la rééducation auditive monaurale (oreille gauche par défaut, avec option de test comparatif à droite).

## Versions & Routage

- `/` et `/v2` (**v2 — Actuelle**) : discrimination **Pareil / Différent**, mode **Plus grave / Plus aigu**, choix du **timbre** (`Pur / sine`, `Riche / triangle`, `Piano synthétique` avec harmoniques), et comparaison **Oreille gauche / Oreille droite** avec historiques séparés.
- `/v1` (**v1 — Archive**) : version originale intacte (Calibrage + Scanner fréquentiel + Aigu/Grave 1-up/2-down sur sinusoïde pure à gauche uniquement).
- Roadmap dans le sélecteur de version : `v3` (Contour mélodique / Rythme) et `v4` (Timbres / Syllabes).

## Fonctionnalités clés

- **Stéréo stricte** : Web Audio API native avec `StereoPannerNode` (`pan = -1` à gauche, `pan = 1` à droite), rampes de gain anti-clic (12–18 ms) et support `navigator.audioSession.type = 'playback'` sur iOS Safari.
- **Calibrage & Timbres** : test 500 Hz pulsé, réglage du gain logiciel de sécurité (`5 %` à `100 %`) et écoute en direct des 3 timbres.
- **Scanner fréquentiel** : cartographie logarithmique de `125 Hz` à `4 000 Hz` avec audiogramme simplifié interactif. Le profil gauche est partagé entre `v1` et `v2` via `localStorage`, avec un profil indépendant optionnel pour l'oreille droite.
- **Entraînement adaptatif (1-up / 2-down)** :
  - *Pareil / Différent* : 50/50 équilibré, écart adaptatif de `12` à `0,5` demi-ton, feedback explicite et bouton *Rejouer pour comparer*.
  - *Plus grave / Plus aigu* : écart adaptatif de `24` à `0,25` demi-ton borné à la zone utile, avec feedback visuel comparatif.
- **100 % local & hors-ligne** : aucun backend, aucune dépendance réseau externe au runtime, persistance dans `localStorage` et Service Worker PWA.

## Développement

```bash
npm install
npm run dev
```

## Build statique

```bash
npm run build
```

Le dossier `dist/` généré contient les fichiers statiques prêts à être servis par un serveur web HTTPS avec fallback SPA (`try_files $uri $uri/ /index.html;`).
