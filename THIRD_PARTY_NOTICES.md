# Source notices

## Amaterasu

The three files `ui/src/styles/{tokens,app,components}.css` were copied verbatim from `its-niloy/Amaterasu` `main` on 2026-11-26. The shell's styling was ported from its Svelte component, with selectors scoped to this application's shell. Earlier versions used the upstream Blackflare artwork. The current app and generator use the Rin Index gemstone artwork.

Source: https://github.com/its-niloy/Amaterasu

The shared Select component and floating-menu helper are adapted from Amaterasu's WebUI, retaining its menu material and keyboard model with Index-specific viewport, focus and cleanup fixes. The small motion helper also derives from its WebUI transition utilities.

License: GNU Affero General Public License v3.0. The unmodified license is included in `LICENSE` and `ui/public/licenses/amaterasu.txt`. Existing upstream comments are retained. This repository supplies the corresponding rewritten application source; deployers should provide it to network users as required by that license.

## Bundled packages

Mona Sans Variable is supplied through `@fontsource-variable/mona-sans`. Its SIL Open Font License and the package licenses for Hono, Svelte, Lucide and markdown-it are bundled under `ui/public/licenses/` and shipped with the static assets. Lockfile-pinned versions are listed in `package-lock.json`.
