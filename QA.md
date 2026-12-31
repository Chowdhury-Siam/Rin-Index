# Rewrite verification

Verified locally on 2026-11-26 using Node 26.13.0, npm 11.20.0, Wrangler 4.168.0 and headless Microsoft Edge. The project declares Node >=24 and CI selects Node 24; the GitHub Actions workflow itself has not run in this workspace.

## Automated checks

- `npm run check`: Svelte 5 checking reports **0 errors / 0 warnings**; strict Worker TypeScript passes.
- `npm test`: **32 passing tests** covering HMAC cookie tampering/expiry/credential rotation, auth-before-Drive and CSRF gates, private viewer access, 30-second cache expiry and in-flight invalidation, cached search invalidation, malformed UI metadata, path resolution/root alias, file-ID containment, scoped name/type/size filters, 40-page folder walk, thumbnail cache policy, range/ETag forwarding, 409 collisions, folder cycles, 12-item mutation batches, partial failures, upload scope/account rotation and late status responses.
- Upload tests assert that the exact input `request.body` reaches the upstream request unchanged, with `Content-Length`, one outbound chunk subrequest and a sealed opaque session. Separate state-machine tests cover 16 → 32 → 64 → 95 MiB chunk growth, partial-offset reconciliation, pause/resume without a new session, cancellation and empty files. These are mock transport checks, not evidence of a large live Google upload.
- Markdown tests reject active HTML/script URLs. Malformed path-label encoding does not crash the client.
- `npm run build`: passes. Client JavaScript is approximately **97 kB gzip**, with local Mona Sans fonts and no Tailwind/component library.
- `wrangler types --check`: generated bindings/runtime types are current.
- `wrangler deploy --dry-run`: passes; Worker approximately **115 KiB uncompressed / 30 KiB gzip**, without Node compatibility flags. Assets package separately. No deployment occurred.

## Native Worker runtime

`wrangler dev --port 8788 --var ADMIN_USERNAME:admin --var ADMIN_PASSWORD:local-fixture-only`, followed by `npx tsx test/runtime-smoke.ts`, passed against actual local workerd:

- `/`, `/search`, `/uploads` and `/preview/example` load the SPA through Workers Assets.
- `/api/missing` returns JSON 404 even with HTML Accept headers, rather than the SPA.
- Authenticated session cookies sign and verify in workerd, with Secure/HttpOnly/eight-hour attributes.
- Anonymous mutations return 401; cross-origin logout returns 403.
- Raw download paths reach the Worker rather than receiving the SPA.

This smoke check uses local dummy admin credentials and does not contact Google.

## Browser evidence

The synthetic API in `test/serve-fixture.ts` is served separately from Vite and never enters production bundles. Screens show **Fixture Drive**; its files/quota are demonstration data.

- Checked dark and light explorer at **1440 × 1000**, mobile at **390 × 844**, and overflow at 768 and 1024 widths. Dark is default, light re-resolves the canvas, and the sidebar remains dark.
- The original QA pass used the upstream Blackflare artwork. The current branding uses the Rin Index gemstone mark. SHA-256 comparisons confirm `tokens.css`, `app.css` and `components.css` are byte-for-byte copies of the retrieved upstream files.
- Computed typography is Mona Sans Variable with tabular figures. Core primary/secondary/muted text tokens against surface/raised/sunken colors have a measured minimum contrast of **7.62:1 dark / 5.99:1 light**. This samples core token pairs and does not claim a complete accessibility conformance audit of every blended or interactive state.
- Dense row actions measure **38 × 38px** on desktop and **44 × 44px** at mobile width. Per-file selection labels also provide 44px mobile hit areas.
- Native dialogs provide focus containment and Escape dismissal. The 390px dialog is full width and flush with the viewport bottom.
- Verified fixture administrator login, folder creation, a small file upload through the browser, recursive name search, text/Markdown preview, and sidebar sign-out/sign-in navigation.
- Latest user changes replace the old sidebar command card with authentication controls, and replace jump/command search with actual file search. **Ctrl+F** focuses `#file-search`; entering `notes` from `/Projects/` navigates to `/search?path=/Projects/&q=notes`, with both search inputs showing that query. Old command-launcher shortcuts were removed.
- The design detector reported eight advisory findings in the copied upstream sources (spring easing, source colors/radii). The explicit exact-port instruction takes precedence; these sources remain intact.

Local captures are under `.impeccable/review/` and `output/playwright/` (ignored runtime evidence). Impeccable's initial independent review found no visual-system drift; it requested enlarged checkbox targets and accessible command-result navigation. Checkbox targets were enlarged. The command-result concern was superseded by the user's removal of the entire launcher in favor of the native search form. Follow-up review caught a 32px search-submit target; this was enlarged and measured at 44×44px, including coarse pointers. The final independent verdict was **ship at the scored-fix/authentication/file-search scope**, with all listed issues resolved. The extra light-mobile viewport capture confirms the complete navigation band; clipped sticky navigation in the full-page headless capture is a capture artifact, not a runtime overlap.

## Responsive and selection follow-up

The latest phone layout uses compact divided rows, a combined summary strip, reduced heading spacing, always-visible selection controls and a per-file action menu. The original three Amaterasu source styles remain unchanged; Index overrides own these adaptations.

- All five pages passed **110 layout combinations**: dark/light at 320, 360, 390, 600, 768, 820, 960, 1024, 1280, 1440 and 1920px. No document/panel overflow or undersized measured phone button/selection targets were found. Touch-pointer explorer checks also passed at nine widths, including the 960/961px boundary.
- Public multi-selection passed at seven widths (320–1920px) in both themes, including individual selection, indeterminate/select-all, clear, search results and grid selection. The downloaded text file contained exactly the two selected folder/file links. This exports links, not a ZIP archive.
- Administrator bulk Move/Trash dialogs and mobile Rename menus passed. The per-file menu supports arrows, Home/End, Escape and focus return; mutation controls remain unavailable to public visitors.
- Recovery checks passed for a real fixture 409 name collision, temporary listing failure plus Retry, empty folder, no search results, invalid login, signed-out/read-only uploads, and a small completed upload with queue clearing. No client runtime exceptions were observed in these flows.
- Search checks passed for immediate loaded-folder matches while the network was held, repeated-query cache reuse, keyboard result opening, filter menus, and a delayed pagination response arriving after the query changed. Recursive search URLs initialize the subfolder checkbox correctly.
- Phone dialogs focus the first field, restore focus after Escape, sit flush with the bottom edge, and honor reduced motion. A 600×320 landscape dropdown stayed within the viewport. Text/Markdown preview content starts at the top, long upload names wrap, and phone text fields use 16px type.
- Selection refinement replaces the standard toolbar while items are selected, instead of adding another panel. Checkbox hit areas have their own column; the desktop check-to-file gap measured 12px. Selection/clear and master-checkbox keyboard focus return passed. The final 110-layout matrix and seven-width selection matrix passed after this change.
- A browser test selected two regular files plus a folder and observed exactly two actual fixture downloads with the expected filenames. Folder-only Download is disabled. Downloads stream through the existing per-file routes; there is no ZIP generation or client-side full-file buffering.
- User-requested focus refinement replaces hard white strokes with raised surfaces and diffused monochrome light on text fields, composite search, selects and keyboard-focused controls. Dark desktop and light phone captures were inspected; Ctrl+F and dropdown Escape still work. Forced-colors mode retains a system outline fallback. This visual check does not claim full WCAG focus-appearance conformance.

The final compact-list screenshots were inspected in dark and light mode, together with desktop selection and tablet layout. Captures and repeatable local browser scripts are under `output/playwright/`. The browser sessions use synthetic Drive data; viewport and touch emulation do not substitute for physical-device or assistive-technology testing.

## Remaining live verification

The full follow-up audit and reproduced/fixed cases are recorded in [AUDIT.md](AUDIT.md). Local workerd and both dev-proxy hostnames passed again after the fixes. The browser state regression in `test/browser-state-smoke.js` passed; the full npm advisory audit reported zero known vulnerabilities. Upload tokens issued before the key-binding fix require restarting those uploads after deployment.

No Google OAuth secrets or Cloudflare production credentials were supplied. Real Google authorization/scope behavior, Shared Drive permissions, seekable audio/video/PDF playback, Workspace exports, resumable multi-gigabyte uploads, and production Free-plan CPU/network behavior remain **unverified live**. The generated CI deployment is configured but has not been executed remotely. Native assistive-technology and physical touch-device behavior have not been tested.

Within-tab navigation preserves upload sessions and selected File objects; closing/reloading the tab cannot restore those File objects. Isolate-local cache invalidation is immediate, while other isolates can retain old reads until the 30-second TTL expires. Very large/deep operations return bounded-work errors or unknown folder sizes; they do not silently report partial totals as complete.
