# Project: AudioLeft — Rééducation Auditive Monaurale (PWA Multi-Versions)

## Objectif
Application web (PWA mobile-first pour iPhone/Safari) d'entraînement auditif destinée principalement à l'oreille gauche (avec option de test comparatif à droite). L'utilisateur n'a pas de contrôle de volume direct sur ses appareils auditifs (seul le volume source de l'iPhone est réglable).

## Architecture Multi-Versions & Routage
L'application doit conserver les anciennes versions accessibles et intégrer un **sélecteur de version** discret (en haut de l'écran d'accueil / menu) :
- `/` (version par défaut / active) : pointe vers la dernière version stable (`v2` actuellement).
- `/v1` : **Version 1 (Archive)** — Exercice original intact (Calibration + Scanner fréquentiel + Aigu/Grave 1-up/2-down sur sinusoïde pure). Ne pas modifier son comportement.
- `/v2` : **Version 2 (Active)** — Ajoute la discrimination **Pareil / Différent**, le choix du **timbre** (sinusoïde / triangle / harmoniques type piano), et la sélection **Oreille gauche / Oreille droite** (pour comparer et calibrer ses repères).
- `/v3` (Roadmap / Stub « Bientôt » dans le sélecteur) : Contour mélodique (3 notes : Monte-Monte, Monte-Descend, etc.) + Durée/Rythme.
- `/v4` (Roadmap / Stub « Bientôt » dans le sélecteur) : Discrimination de timbres et paires minimales (syllabes simples).

> **Implémentation du routage** : Utiliser des sous-dossiers statiques ou un routeur SPA/Hash propre compatible avec `try_files $uri $uri/ /index.html;` sous Nginx, en partageant le même `localStorage` (profil fréquentiel du Scanner) entre `v1` et `v2`.

## Stack recommandée
- **SvelteKit (adapter-static)** ou **Vite + React/Svelte + TypeScript** (build statique).
- **Tailwind CSS** (UI dark mode OLED, gros boutons tactiles zone du pouce).
- **Web Audio API** native (zéro dépendance audio externe).
- **Persistance** : `localStorage` (profil fréquentiel partagé, historique séparé par version et par oreille).
- **PWA** : `manifest.json` + icônes + Service Worker minimal.

## Contraintes critiques iOS Safari & Audio
1. **Stéréo stricte** : Tout signal audio passe par un `StereoPannerNode` :
   - Mode *Oreille gauche* (défaut) : `pan.value = -1`
   - Mode *Oreille droite* (comparaison) : `pan.value = 1`
2. **Déblocage AudioContext** : Création / `resume()` uniquement sur clic utilisateur.
3. **Gestion du mode silencieux iOS** :
   - Utiliser `if ('audioSession' in navigator) { (navigator as any).audioSession.type = 'playback'; }`
   - Afficher un rappel discret selon le mode choisi (*"Retirez l'appareil droit"* en mode gauche).
4. **Enveloppe douce (Anti-clic)** : `linearRampToValueAtTime` (10–20 ms) à l'attaque et à la relâche de chaque note.
5. **Gain de sécurité** : Limiter le gain max par défaut (`0.5`).

## Modules fonctionnels — Détails `v2` (Version par défaut `/`)

### 1. Sélecteur de version & Oreille
- Barre/Sheet compacte permettant de basculer entre `v1 (Archive)`, `v2 (Actuelle)` et de voir la roadmap (`v3`, `v4` désactivées / badge *Bientôt*).
- Toggle **Gauche (`pan = -1`) / Droite (`pan = 1`)** pour pouvoir mesurer son plafond réel avec l'oreille droite et comparer les résultats.

### 2. Calibration & Choix du Timbre
- Bouton **"Tester le son"** + slider de gain logiciel (`0.05` à `1.0`).
- **Sélecteur de timbre** (crucial pour faciliter la perception de hauteur) :
  - **Pur (`sine`)** : identique à la v1.
  - **Riche (`triangle`)** : un peu plus présent dans les médiums.
  - **Piano synthétique** : fondamentale + 2 harmoniques atténuées (2× et 3× la fréquence) avec une enveloppe légèrement percussive.

### 3. Cartographie fréquentielle ("Scanner")
- Grille **125 Hz à 4 000 Hz** (11 fréquences).
- Sauvegarde partagée en `localStorage` (accessible depuis `v1` et `v2`).
- Possibilité de sauvegarder un profil distinct pour l'oreille gauche et l'oreille droite.

### 4. Exercices `v2` (Deux modes au choix)
- **Mode A : Pareil / Différent (Nouveau palier recommandé)**
  - L'app joue `f1`, pause `400 ms`, puis `f2`.
  - Dans 50 % des cas `f2 === f1` (**Pareil**), sinon `f2` est décalée vers le haut ou le bas d'un écart en demi-tons (**Différent**).
  - Gros boutons tactiles : **Pareil (=)** / **Différent (≠)** + **Rejouer**.
  - Algorithme adaptatif **1-up / 2-down** sur l'écart en demi-tons (départ `12 st`, réduction progressive jusqu'à `0.5 st`).
  - Feedback : affiche explicitement si les notes étaient identiques ou l'écart exact en demi-tons/%, avec bouton *Rejouer pour comparer*.
- **Mode B : Plus grave / Plus aigu (Hérité de v1, amélioré)**
  - Identique à `v1`, mais profite du **timbre Piano/Triangle** et du toggle **Gauche/Droite**.
  - Conserve le feedback visuel comparatif (`f1 -> f2`).

## Critères de qualité
- Zéro appel réseau, zéro backend au runtime.
- `v1` doit rester 100 % fonctionnelle sur `/v1`.
- Scripts `npm run dev` et `npm run build` propres.

