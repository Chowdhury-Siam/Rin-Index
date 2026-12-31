# Rin Index generator

A one-page site where people enter their Google credentials and settings, then download a single `worker.js` to paste into the Cloudflare dashboard. No command line or Wrangler needed.

Everything here is separate from the main project. It reads `../ui` and `../worker` to build the Worker and reuse Amaterasu's design system, but never changes them. Its build output goes to `generator/.cache` and `generator/dist` only.

## Deploy on Vercel

1. Import the repository in Vercel.
2. Set **Root Directory** to `generator`. Keep "Include files outside the root directory" on (the default).
3. Deploy. [`vercel.json`](vercel.json) sets the install command, build command, output directory (`dist`) and security headers.

It is built to be hosted publicly, for anyone to use:

- **No server side.** The site is static. Visitors' keys and passwords stay in their browser tab and go only to Google. The Content-Security-Policy in `vercel.json` blocks connections to anything else, and nothing is saved: closing the tab or **Start over** clears it.
- **Two sign-in methods.** *One click* uses a pop-up and needs `https://<your-generator-domain>/oauth/callback.html` on the visitor's OAuth client. *Copy and paste* uses `http://localhost`, so visitors don't have to register or trust your domain.
- **Source link.** Rin Index is AGPL-licensed, so a public site should link to its source. Set `GENERATOR_SOURCE_URL` (an `https://` repository address) in Vercel's environment variables and the footer shows a **Source code** link. It's the only optional variable.

## How people use it

1. Create a Google OAuth **Web application** client and add a redirect URI: the generator's `/oauth/callback.html` address (one-click sign-in) or `http://localhost` (copy-and-paste sign-in).
2. Enter the client ID and secret, then **Sign in with Google**. The page gets and verifies a refresh token. A refresh token they already have can be pasted instead.
3. Work through the sections:
   - **Drives:** one or several drives or folders, and searching all of them at once.
   - **Appearance:** theme, visible columns, README rendering and footer.
   - **Access:** admin password, visitor accounts, session length and Google sign-in.
   - **Downloads & advanced:** video and audio downloads, a separate download domain, and debug mode.

   A service account key can replace step 2: drop the JSON file, then share drives with the email address the page shows.
4. **Download worker.js**, then in Cloudflare open **Workers & Pages → Create → Start with Hello World → Edit code**, paste and deploy.

The generated file has the whole Rin Index UI built in. Credentials are embedded unless *Include credentials in the code* is off. In that case the page lists the secrets to add under **Settings → Variables and Secrets**. Values set there override the embedded ones.

To edit the downloaded file later, change `AMATERASU_CONFIG` at the top of `worker.js`. It follows Google Drive Index's `authConfig` style: every setting is listed, grouped by purpose, with a short note at the end of the line. Text goes in quotes; `true`, `false` and numbers don't. `DRIVES` and `INDEX_USERS` are plain lists with one `{ ... }` per entry. An empty `""` or `[]` means the setting isn't used. The readable Worker code follows, grouped by source module, and packaged website files are at the end. Paste the complete edited file into Cloudflare and deploy again.

## Local development

```sh
cd generator
npm run setup   # installs the main project's dependencies (npm ci in ..)
npm run dev     # http://127.0.0.1:5174
npm run build   # writes dist/
npm run check   # Svelte and TypeScript checks
npm test        # runs the built Worker template against a synthetic Drive
```

For Google sign-in during local development, add `http://127.0.0.1:5174/oauth/callback.html` as a redirect URI on your test client.

## Layout

- `app/`: the generator page (Svelte). It imports Rin Index's stylesheets and components from `../ui/src`.
- `app/static/`: theme bootstrap and the OAuth callback page.
- `src/worker/standalone.ts`: wraps the main Worker and serves the inlined UI, so no Assets binding is needed.
- `scripts/build.mjs`: builds the main UI into `.cache`, bundles the Worker template, then builds the page.
- `test/`: checks for the built Worker template.
