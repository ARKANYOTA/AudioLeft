# AudioLeft

Application web progressive (PWA) mobile-first dédiée à la rééducation auditive monaurale pour l'oreille gauche uniquement.

## Fonctionnalités

- **Sortie strictement monaurale gauche** : Web Audio API native avec `StereoPannerNode` (`pan = -1`), rampes de gain anti-clic (16 ms) et support `navigator.audioSession.type = 'playback'` sur iOS Safari.
- **Calibrage rapide** : test sinusoïdal 500 Hz pulsé à gauche + réglage du gain logiciel de sécurité (`5 %` à `100 %`).
- **Scanner fréquentiel** : cartographie logarithmique de `125 Hz` à `4 000 Hz` avec audiogramme simplifié interactif et détection de la zone utile.
- **Entraînement adaptatif Aigu / Grave** : algorithme en escalier 1-up / 2-down (de `24` à `0,25` demi-ton) borné à la zone utile, avec feedback visuel comparatif et réécoute ciblée en cas d'erreur.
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

Le dossier `dist/` généré contient les fichiers statiques prêts à être servis par n'importe quel serveur web HTTPS.
