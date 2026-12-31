# Rin Index audit and fixes

Verified on 2026-11-26. All findings below were fixed in this workspace; no deployment or push was performed.

What this repo does: It exposes a configured Google Drive tree through a TypeScript/Hono Worker and a Svelte file browser. Visitors browse/download; administrators upload and manage files. Assumed load: public browsing, a few administrators, two uploads per browser, and Workers Free request/CPU limits.

## Must fix — fixed

1. **Upload sessions survived a connected-account change** (`worker/routes/uploads.ts:10`).
   - **What this is:** Upload URLs are encrypted into browser-held session tokens.
   - **Problem:** The encryption key depended on client secret and root, but not the OAuth client ID or refresh token. Changing the connected Google account left old upload sessions usable; the regression received 201 instead of 410.
   - **Fix:** Bind the key to all Google credentials and the configured root. Credential rotation now rejects the old token before any upstream request.
   - **If we skip it:** An old session can still address the previous account's upload URL after the index switches accounts.

2. **Read-only mode did not stop existing uploads** (`worker/routes/uploads.ts:59`).
   - **What this is:** Session creation checks write permission; chunks stream directly to Drive.
   - **Problem:** Switching `DRIVE_SCOPE` to `readonly` blocked new sessions but allowed an existing session's final chunk. The regression completed a file with 201.
   - **Fix:** Reject chunks unless the current scope is `drive`. The request now returns 403 with zero upstream calls, preserving the one-subrequest streaming contract for permitted chunks.
   - **If we skip it:** Files can still be written after the operator disables writes.

3. **Private file data stayed visible after sign-out** (`ui/src/lib/stores.svelte.ts:21`, `ui/src/pages/UploadPage.svelte`).
   - **What this is:** The SPA retains listings, breadcrumbs, quota and search suggestions in memory.
   - **Problem:** Logout removed the cookie but did not unmount the private listing or clear its cached suggestions. A browser check emulating private API 401 responses still showed the previous six rows. The upload queue was also rendered outside the admin gate.
   - **Fix:** Report the server's privacy policy in public config; clear private browser data, navigate private sessions to sign-in, and hide the administrator queue from signed-out visitors.
   - **If we skip it:** Someone using the same open browser can still see previously loaded private file information after logout.

4. **Later batch failures discarded earlier successful writes** (`ui/src/lib/api.ts:22`).
   - **What this is:** Large selections are sent in groups of 12.
   - **Problem:** If group one succeeded and group two failed, the client threw away group one's results. A retry could include already-completed moves or trash operations.
   - **Fix:** Preserve confirmed outcomes, stop sending further groups, and mark the rest unconfirmed with a refresh/retry message. A 26-item test confirms 12 successes, 14 unconfirmed items and only two requests.
   - **If we skip it:** The UI misreports what changed and retries items that have already moved or been trashed.

5. **Late status replies undid Pause and Cancel** (`ui/src/lib/upload-engine.ts:82`).
   - **What this is:** After an interrupted chunk, the engine asks Drive how many bytes were saved.
   - **Problem:** Pausing or cancelling while that request was pending did not prevent its reply from publishing the old `uploading` state. The regression changed a paused job back to uploading.
   - **Fix:** Pass cancellation signals to status requests and reject replies after cancellation. Both Pause and Cancel retain their state and committed byte count.
   - **If we skip it:** A transfer can appear to run after the user stops it, with no active request left to advance it.

6. **Old folder walks repopulated an invalidated cache** (`worker/services/drive-client.ts:122`).
   - **What this is:** Recursive folder totals are cached for 30 seconds.
   - **Problem:** A walk could start before a mutation, finish afterwards, and store its old total in the new cache generation. The regression kept reporting 8 bytes after a 4-byte file was added.
   - **Fix:** Capture the cache revision before the walk and store totals only if that revision still matches. The next calculation now returns 12 bytes.
   - **If we skip it:** A completed mutation can leave fresh requests showing an old folder total for another cache interval.

7. **The Vite proxy broke legitimate local authentication** (`vite.config.ts:3`, `test/serve-fixture.ts:21`).
   - **What this is:** Vite forwards frontend API requests to the local Worker.
   - **Problem:** Vite's string proxy shorthand rewrote Host to the backend, while Origin still named the frontend. Same-origin protection therefore returned 403. A hardcoded fixture origin masked part of this issue on one hostname.
   - **Fix:** Preserve Host in all dev proxies and construct fixture requests from the incoming Host. A live smoke check passes login/logout on both localhost and 127.0.0.1; cross-site writes still return 403.
   - **If we skip it:** The documented split frontend/Worker development workflow cannot reliably sign in or perform writes.

## Should fix — fixed

8. **Search could not find a just-uploaded file** (`ui/src/lib/uploads.svelte.ts:4`).
   - **What this is:** The topbar caches search results and reuses the loaded directory snapshot.
   - **Problem:** Upload completion invalidated the Worker cache but left an empty client search result cached. In the browser, a fresh server query found the uploaded file while suggestions still showed zero matches.
   - **Fix:** Clear the directory snapshot on upload completion, which invalidates the suggestion cache. The same query now makes a fresh request and finds the uploaded file.
   - **If we skip it:** Users must wait for cache expiry or reload to find files they just uploaded.

9. **Custom exports got the wrong extension** (`worker/routes/media.ts:14`).
   - **What this is:** Workspace files support several export MIME types.
   - **Problem:** A spreadsheet exported as CSV was downloaded as `Budget.xlsx`.
   - **Fix:** Derive the extension from the requested export type, using [Google's documented formats](https://developers.google.com/workspace/drive/api/guides/ref-export-formats). The CSV regression now receives `Budget.csv`.
   - **If we skip it:** Downloaded files open in the wrong application or appear corrupt.

10. **The Workspace filter included folders** (`worker/routes/drive.ts:20`).
    - **What this is:** Search builds a Drive MIME-type query.
    - **Problem:** The Google Workspace MIME prefix also matches Drive folders.
    - **Fix:** Exclude the folder MIME type explicitly. The mock now evaluates MIME predicates, and an integration test returns the document without the folder or regular text file.
    - **If we skip it:** Selecting Google Workspace produces unrelated folder results.

11. **The fake Drive mixed simultaneous upload sessions** (`test/fake-drive.ts:17`).
    - **What this is:** Local development and route tests use synthetic Drive responses.
    - **Problem:** Every upload shared one URL and one name/size/offset record. Starting a 3-byte file and a 5-byte file made the first upload return 308 instead of completing under its own name.
    - **Fix:** Give each mock upload an independent ID and state, including completed-file metadata. A regression checks both files complete with the correct names.
    - **If we skip it:** Parallel-upload tests and local UI checks can report failures caused by the mock, or give misleading confidence about the real flow.

## Verification

- All original 23 tests passed before changes; seven initial regression tests failed against the original implementation. Additional browser, proxy and mock-session failures were reproduced separately.
- Final `npm test`: **32 passed, zero failed**.
- `npm run check`: strict Worker TypeScript passes; Svelte reports **0 errors / 0 warnings**.
- `npm run build`: passes; client JavaScript **97.35 kB gzip**.
- `wrangler types --check`: generated types are current.
- `wrangler deploy --dry-run`: passes, **115.23 KiB Worker / 30.21 KiB gzip**. No deployment occurred.
- Actual local workerd passes `test/runtime-smoke.ts`: SPA/assets, API precedence, signed HttpOnly cookies, CSRF and raw-route handling.
- `test/dev-proxy-smoke.ts` passes against Vite and the synthetic API for both loopback hostnames.
- `test/browser-state-smoke.js` passes in the T3 browser: upload search invalidation, private sign-out data/cache clearing, denied private listings and hidden signed-out upload queue. Its private 401 responses are deliberately emulated; server-side private authorization is covered by route tests.
- Full `npm audit --json`: **0 known vulnerabilities reported**, including development dependencies. No dependencies were added.

## Limits and handoff

**Deployment impact:** This changes upload-token encryption-key derivation. Existing in-progress upload sessions issued by the previous code will be rejected after deployment and must be restarted. Ordinary admin cookies are unchanged.

The review covered active Worker services/routes/middleware, client state/API/upload logic, pages and shared controls, build/deployment configuration, security headers and test fixtures. The generator is absent from the current tree and was not recreated. Generated dependency implementations were not audited line by line.

No live Google credentials or Cloudflare production credentials were used. Live account/scope changes, multi-gigabyte transfers, real media/Workspace export content, physical-device/assistive-technology behavior, distributed concurrent writers and production Free-plan CPU/network behavior remain unverified. Existing isolate-local cache and best-effort name-collision limitations still apply; these fixes do not provide a cross-isolate transaction lock.

**Verdict:** Eleven confirmed issues fixed; local automated and native-runtime checks pass. Complete the remaining live checks before treating production behavior as verified.
