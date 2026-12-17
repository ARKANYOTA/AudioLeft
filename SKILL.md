---
name: apple-design
description: Appliquer les principes de design Apple (Human Interface Guidelines) à une PWA mobile-first pour iPhone/iOS Safari.
---

# Apple Design Skill (PWA / iOS)

## Principes directeurs
1. **Clarté avant tout** : Texte lisible, contraste élevé, espace négatif généreux. Aucun élément décoratif qui ne sert pas la compréhension.
2. **Déférence au contenu** : L'interface s'efface au profit de l'action en cours (l'écoute, la réponse, le feedback visuel).
3. **Profondeur subtile** : Utiliser les surfaces translucides (`backdrop-blur`), les bordures très fines (`border-white/10`) et une hiérarchie de fonds plutôt que des ombres lourdes.

## Système visuel (Dark Mode natif iOS)
- **Palette** :
  - Fond principal : `#000000` (true black OLED)
  - Surface / Carte : `#1C1C1E` (systemGray6 dark)
  - Surface surélevée / Bouton secondaire : `#2C2C2E`
  - Texte principal : `#FFFFFF`
  - Texte secondaire : `rgba(235, 235, 245, 0.6)`
  - Accent principal : `#0A84FF` (iOS System Blue)
  - Succès : `#30D158` (iOS System Green)
  - Erreur : `#FF453A` (iOS System Red)
  - Avertissement : `#FF9F0A` (iOS System Orange)
- **Typographie** :
  - Pile native : `-apple-system, BlinkMacSystemFont, "SF Pro Display", "SF Pro Text", system-ui, sans-serif`
  - Chiffres tabulaires (`font-variant-numeric: tabular-nums`) pour les fréquences (Hz), pourcentages et scores afin d'éviter que le texte ne « saute ».
- **Rayons de bordure** : Arrondis continus (`rounded-2xl` pour les cartes, `rounded-xl` ou `rounded-full` pour les boutons).

## Ergonomie tactile iPhone
- **Cibles tactiles** : Minimum `44px × 44px` (viser `56px–64px` de hauteur pour les boutons principaux *Plus grave / Plus aigu*).
- **Zone du pouce** : Placer les contrôles fréquents (répondre, rejouer) dans le tiers inférieur de l'écran.
- **Safe Areas** : Toujours respecter `env(safe-area-inset-top)` et `env(safe-area-inset-bottom)` avec `viewport-fit=cover`.
- **Feedback haptique/visuel** : Micro-scale au toucher (`active:scale-[0.97] transition-transform duration-100`).
- **Pas de bounce ni de zoom accidentel** : Désactiver la sélection de texte sur les boutons (`select-none`) et `touch-manipulation` pour supprimer le délai de tap.

## Navigation & Composants
- Header minimaliste ou absent sur les écrans d'exercice pour garder le focus.
- Segmented Control style iOS pour basculer entre les modes si besoin.
- Modales / Sheets glissantes pour les réglages ou le calibrage rapide.
- Animations fluides et brèves (150–250 ms, `cubic-bezier(0.25, 0.1, 0.25, 1)`), jamais bloquantes.

