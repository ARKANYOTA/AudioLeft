# Project: AudioLeft — Rééducation Auditive Monaurale (PWA)

## Objectif
Application web (PWA mobile-first pour iPhone/Safari) d'entraînement auditif destinée à l'oreille gauche uniquement. L'utilisateur retire son appareil auditif droit pendant les sessions et n'a pas de contrôle de volume direct sur son appareil gauche (seul le volume source de l'iPhone est réglable).

## Stack recommandée
- **SvelteKit (adapter-static)** ou **Vite + React/Svelte + TypeScript** (100 % client-side, build statique dans `dist/` ou `build/`).
- **Tailwind CSS** (UI sobre, gros boutons tactiles adaptés à l'iPhone, dark mode par défaut).
- **Web Audio API** native (aucune librairie audio externe lourde).
- **Persistance** : `localStorage` (profil fréquentiel, historique des sessions, progression adaptative).
- **PWA** : `manifest.json` + icône + Service Worker minimal pour installation sur l'écran d'accueil iOS (`Add to Home Screen`).

## Contraintes critiques iOS Safari & Audio
1. **Stéréo stricte à gauche** : Tout signal audio DOIT passer par un `StereoPannerNode` configuré à `pan.value = -1` avant d'atteindre `audioCtx.destination`.
2. **Déblocage AudioContext** : L'`AudioContext` doit être créé/repris (`resume()`) lors d'un clic explicite de l'utilisateur sur un écran d'accueil/calibration.
3. **Gestion du mode silencieux iOS** :
   - Sur iPhone, le mode silencieux coupe souvent la Web Audio API (catégorie `ambient`).
   - Utiliser `if ('audioSession' in navigator) { (navigator as any).audioSession.type = 'playback'; }` (supporté sur les versions récentes d'iOS Safari).
   - Afficher également un rappel discret sur l'écran de démarrage : *"Retirez l'appareil droit · Désactivez le mode silencieux si aucun son ne sort"*.
4. **Enveloppe douce (Anti-clic / Anti-larsen)** : Toujours appliquer une rampe de gain (`linearRampToValueAtTime` de 10–20 ms) à l'attaque et à la relâche de chaque oscillateur pour éviter les clics secs et les saturés désagréables dans l'appareil auditif.
5. **Gain de sécurité** : Limiter le gain max par défaut (ex. `0.5`) pour éviter toute saturation si le volume de l'iPhone est monté.

## Architecture fonctionnelle (3 modules)

### Module 1 : Calibration rapide (Avant chaque session)
- Bouton **"Tester le son (gauche)"** qui joue une boucle douce (ex. sinusoïde 500 Hz pulsée) à gauche (`pan = -1`).
- Slider de volume interne (gain logiciel de `0.05` à `1.0`) + consigne d'ajuster le volume physique de l'iPhone pour un niveau *perceptible mais confortable*.

### Module 2 : Cartographie fréquentielle ("Scanner")
- Grille de fréquences logarithmique couvrant **125 Hz à 4 000 Hz** (ex. `125, 175, 250, 350, 500, 700, 1000, 1400, 2000, 2800, 4000 Hz`).
- Pour chaque fréquence : méthode ascendante simple (ou test direct avec boutons **"Entendu"** / **"Pas entendu"** / **"Rejouer"**).
- Sauvegarde du profil en `localStorage` sous forme d'un tableau de statuts par fréquence (`audible`, `faible`, `inaudible`).
- Affichage d'un petit graphique clair (audiogramme simplifié) montrant la **zone utile** qui sera utilisée par le Module 3.

### Module 3 : Entraînement adaptatif Aigu / Grave (Algorithme en escalier)
- **Source des fréquences** : Pige *uniquement* dans les fréquences marquées `audible` (ou `faible` en option) dans le Module 2.
- **Déroulement d'un essai** :
  1. L'app joue une note 1 (`f1`), pause de `400 ms`, puis une note 2 (`f2`).
  2. L'utilisateur choisit entre deux gros boutons : **Plus grave (↓)** ou **Plus aigu (↑)** (+ bouton **Rejouer**).
- **Algorithme adaptatif (1-up / 2-down)** :
  - Écart de départ exprimé en **demi-tons** (ex. `24` demi-tons / 2 octaves, borné pour rester dans la zone utile).
  - **2 bonnes réponses consécutives** → l'écart diminue (ex. `-2` demi-tons, puis `-1` demi-ton, puis paliers de `0.5` ou `0.25` demi-ton sous les 2 demi-tons).
  - **1 erreur** → l'écart augmente d'un cran.
- **Feedback comparatif obligatoire en cas d'erreur** :
  - Afficher visuellement si la note 2 était plus haute ou plus basse (deux barres ou points simples).
  - Bouton **"Rejouer pour comparer"** qui relance `f1 -> f2` en animant la bonne direction.
- **Tracking** : Enregistrer le meilleur écart atteint (en demi-tons et en %), le taux de réussite de la session et la date dans `localStorage`.

## Critères de qualité
- Zéro appel réseau, zéro backend, zéro dépendance externe au runtime.
- Design épuré, lisible, sans surcharge visuelle.
- Inclure les scripts `npm run dev` et `npm run build` produisant un dossier statique prêt à être servi par Nginx.

