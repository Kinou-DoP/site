# CLAUDE.md — kinou.fr (branche `main`)

**Ce fichier n'est qu'un renvoi : les consignes à jour sont dans le CLAUDE.md de la branche `beta`.**
Lire `git fetch origin beta && git show origin/beta:CLAUDE.md` avant toute chose.

- **On travaille sur `beta`** (`git checkout beta`). Beta en ligne ~1 min après un push :
  https://kinou-dop.github.io/site/ et https://kinou-4tv.pages.dev/ (fonctions Cloudflare, dossier `functions/`).
- `main` = production kinou.fr (projet Cloudflare Pages ; fusion validée le 28/12).
  **Jamais de fusion `beta` → `main` sans validation explicite de Gus.**
- **Netlify n'est plus utilisé** (bloqué depuis octobre 2026) : `netlify.toml` et toute mention de crédits Netlify sont périmés.
- Données et robots : repo `admin` (code de l'admin sur `beta`, données `data/` et robots `.github/workflows/` sur `main`).
