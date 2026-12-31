<div align="center">

<img src="docs/assets/banner.png" alt="Rin Index, a Google Drive file index" width="100%">

Browse · Stream · Share: one Cloudflare Worker, no server to babysit.

<p align="center">
  <a href="#"><img src="https://img.shields.io/badge/Version-0.1.0-F05A28?style=for-the-badge&logo=rocket&logoColor=white" alt="Version 0.1.0"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-FF8C00?style=for-the-badge" alt="AGPL-3.0 license"></a>
  <a href="#"><img src="https://img.shields.io/badge/Runs_On-Cloudflare_Workers-F38020?style=for-the-badge&logo=cloudflare&logoColor=white" alt="Runs on Cloudflare Workers"></a>
  <br>
  <a href="#"><img src="https://img.shields.io/badge/UI-Svelte_5-FF3E00?style=for-the-badge&logo=svelte&logoColor=white" alt="Svelte 5"></a>
  <a href="#"><img src="https://img.shields.io/badge/API-Hono-E36002?style=for-the-badge&logo=hono&logoColor=white" alt="Hono"></a>
  <a href="#"><img src="https://img.shields.io/badge/Written_In-TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript"></a>
  <a href="#"><img src="https://img.shields.io/badge/Storage-Google_Drive-1FA463?style=for-the-badge&logo=googledrive&logoColor=white" alt="Google Drive"></a>
</p>

<p align="center">
  <a href="#method-a-the-generator--recommended"><img src="docs/assets/button-generator.png" alt="Rin Index Worker Generator" width="380"></a>
  <br>
  <sub>👆 <b>Start here.</b> Build your <code>worker.js</code> in the browser, paste it into Cloudflare, done.</sub>
</p>

**[🪄 Generator](#method-a-the-generator--recommended)** • **[🚀 Deploy](#deployment)** • **[🔧 Configuration](#configuration-reference)** • **[❓ FAQ](#faq--troubleshooting)**

</div>

---

<a id="table-of-contents"></a>
## 📑 Table of Contents

- [🔮 Overview](#overview)
- [💎 Features](#features)
- [🧬 Architecture](#architecture)
- [⚙ Prerequisites](#prerequisites)
- [🚀 Deployment](#deployment)
  - [Step 1: Connect Google](#step-1-connect-google)
  - [Step 2: Build your Worker](#step-2-build-your-worker)
  - [Step 3: Go live](#step-3-go-live)
- [🔧 Configuration Reference](#configuration-reference)
- [🧭 Using Your Index](#using-your-index)
- [🛡 Security & Privacy](#security--privacy)
- [📐 Limits & Behaviour](#limits--behaviour)
- [🧪 Local Development](#local-development)
- [❓ FAQ & Troubleshooting](#faq--troubleshooting)
- [📜 License](#license)

---

<a id="overview"></a>
## 🔮 Overview

**Rin Index** turns a Google Drive (or several) into a fast, beautiful website that anyone can browse, without giving anyone access to your Google account.

It runs as a single **Cloudflare Worker**. There's no VPS, no database and no container. Your files stay in Google Drive; the Worker fetches them on demand, streams downloads, and keeps your Google credentials on the server side where visitors can never see them.

Use it to:

- 📚 **Share a library**: course material, datasets, wallpapers, a band's recordings.
- 🏢 **Publish team files**: point it at a shared drive and give colleagues a clean read-only window.
- 🔒 **Run a private archive**: visitor accounts or "Continue with Google" for exactly the people you choose.
- 🗂 **Manage Drive from anywhere**: sign in as admin to upload, rename, move and trash files.

> [!IMPORTANT]
> You don't need to install anything to deploy it. The **[generator](#method-a-the-generator--recommended)** builds a ready-to-paste `worker.js` in your browser. Paste it into the Cloudflare dashboard, press Deploy, and you're live.

The interface uses the **Amaterasu** design system: Mona Sans type and a dark theme with a light option. The Rin Index mark pairs a red gemstone with black ribbons inspired by Rin Tohsaka.

---

<a id="features"></a>
## 💎 Features

<table align="center">
<tr>
<td width="50%" valign="top">

<h3>🗂 An explorer that feels native</h3>
<p>List and grid views, sorting, folder sizes, instant search suggestions, <b>Ctrl+F</b> to search, multi-select, and previews for video, audio, images, PDFs, text and Markdown.</p>

</td>
<td width="50%" valign="top">

<h3>🌐 Many drives, one index</h3>
<p>Show My Drive, shared drives and folders side by side, then search them all at once. Connect with your Google account or a <b>service account</b>.</p>

</td>
</tr>
<tr>
<td width="50%" valign="top">

<h3>🔐 Private when you want it</h3>
<p>Public by default. Flip one switch for a sign-in page with visitor accounts, <b>Continue with Google</b> for chosen emails or whole domains, and protected file links.</p>

</td>
<td width="50%" valign="top">

<h3>🛠 An admin workshop</h3>
<p>Resumable uploads (two at a time, up to 95 MiB per chunk), new folders, rename, move and trash, all inside your chosen folder and nowhere else.</p>

</td>
</tr>
</table>

### Full Feature List

| Category | Features |
|---|---|
| **🧭 Browsing** | List and grid views · sort by name, size or date · folder sizes · breadcrumbs · per-row action menu on phones · "Download links" export for a whole folder |
| **🔍 Search** | Live suggestions as you type · filters like `type:video` and `size:>100MB` · subfolder search · optional search across every drive at once |
| **👀 Previews** | Video and audio players · images · PDFs · text and Markdown (active HTML disabled) · Google Docs, Sheets and Slides as Office or PDF downloads |
| **📥 Downloads** | Streamed through the Worker · resumable (range requests) · multi-select download · optional separate download domain with expiring signed links · video or audio downloads can be turned off |
| **📤 Admin tools** | Resumable chunked uploads · create folders · rename · move · trash (restorable from Google Drive for 30 days) · works only with full Drive access |
| **👥 Access** | Public or private · any number of visitor accounts · Google sign-in for emails or `@domains` · Google accounts as admins · session length from 8 hours to 90 days |
| **🎨 Look** | Dark, light or match-device default · seven accent tints · hide sizes, dates or storage · show a folder's `README.md` · custom footer and "Request access" link |
| **☁ Deployment** | One paste-in `worker.js` from the generator · or Wrangler · or GitHub Actions on every push · no database, no server |
| **🧾 Operations** | Debug logs to the Cloudflare dashboard · request budgets that keep Workers Free plans happy · settings overridable from Cloudflare Variables without regenerating |

---

<a id="architecture"></a>
## 🧬 Architecture

```mermaid
graph TD
    V[👤 Visitor's browser] -->|pages & assets| W[⚡ Rin Index Worker]
    V -->|/api · /raw · /thumb| W
    W -->|OAuth or service-account token| G[🔑 Google OAuth]
    W -->|list · search · stream · upload| D[🗂 Google Drive API]
    V -.->|optional signed download links| W2[⚡ Second Worker<br/>download domain]
    W2 --> D
    GEN[🪄 Generator<br/>static site] -.->|builds worker.js in the browser| V

    style W fill:#F05A28,color:#fff,stroke:#F05A28
    style W2 fill:#FF8C00,color:#fff,stroke:#FF8C00
    style D fill:#1FA463,color:#fff,stroke:#1FA463
    style G fill:#2496ED,color:#fff,stroke:#2496ED
    style GEN fill:#9370DB,color:#fff,stroke:#9370DB
```

Everything that touches Google happens inside the Worker. The browser only ever talks to your own site.

### Technology Stack

| Layer | Built with |
|---|---|
| Runtime | Cloudflare Workers + Workers Static Assets |
| API | [Hono](https://hono.dev), strictly typed TypeScript |
| Interface | [Svelte 5](https://svelte.dev) + Vite, [Lucide](https://lucide.dev) icons, Mona Sans |
| Design system | [Amaterasu](https://github.com/its-niloy/Amaterasu) tokens and components |
| Generator | Static Svelte site (deployable on Vercel) that bundles the whole app into one file |
| Tooling | Node 24+, Wrangler, svelte-check, Node's test runner |

---

<a id="prerequisites"></a>
## ⚙ Prerequisites

| You need | Where to get it | Notes |
|---|---|---|
| A Cloudflare account | [dash.cloudflare.com](https://dash.cloudflare.com/sign-up) | The free plan works. |
| A Google account | You probably have one | Personal Gmail or Google Workspace. |
| A Google Cloud project | [console.cloud.google.com](https://console.cloud.google.com/projectcreate) | Free. Used only to create your own OAuth client or service account. |
| Node 24+ *(CLI method only)* | [nodejs.org](https://nodejs.org) | Not needed if you use the generator. |

---

<a id="deployment"></a>
## 🚀 Deployment

<a id="step-1-connect-google"></a>
### Step 1: Connect Google

Pick **one** way for the index to reach your files.

#### 🙋 Option 1: Your Google account (most people)

1. In [Google Cloud Console](https://console.cloud.google.com/projectcreate), create a project and enable the **[Google Drive API](https://console.cloud.google.com/apis/library/drive.googleapis.com)**.
2. In **[Google Auth Platform](https://console.cloud.google.com/auth/overview)**, set up the consent screen for **External** users, then choose **Publish app** under *Audience*.
3. Under **Clients**, create a **Web application** client. Add a redirect URI:
   - `https://<your-generator>/oauth/callback.html` for one-click sign-in in the generator, **or**
   - `http://localhost` for copy-and-paste sign-in.
4. Keep the **client ID** and **client secret** handy.

> [!WARNING]
> If the app stays in **Testing**, Google expires its refresh tokens after **7 days** and your index stops loading. Publishing the app (step 2) avoids this. You don't need Google's verification for your own use.

#### 🤖 Option 2: A service account (shared drives and teams)

1. In the same project, open **[IAM & Admin → Service Accounts](https://console.cloud.google.com/iam-admin/serviceaccounts)** and create one. It needs no roles.
2. **Keys → Add key → Create new key → JSON** downloads the key file.
3. In Google Drive, **share** each folder or shared drive with the service account's email address: *Viewer* for read-only, *Content manager* or *Editor* for uploads.

> [!TIP]
> Want admins to upload, rename and delete? Choose **Full access** in the generator (or authorize the `https://www.googleapis.com/auth/drive` scope and set `DRIVE_SCOPE=drive`). Read-only is the default and the safest choice.

<a id="step-2-build-your-worker"></a>
### Step 2: Build your Worker

<a id="method-a-the-generator--recommended"></a>
#### Method A: The Generator ⭐ (Recommended)

The generator is a one-page site that asks friendly questions and hands you a finished `worker.js`. It runs **entirely in your browser**: your keys go only to Google, its security policy blocks every other connection, and closing the tab forgets everything.

<p align="center">
  <a href="generator/README.md"><img src="docs/assets/button-generator.png" alt="Rin Index Worker Generator setup" width="320"></a>
</p>

1. Run the [bundled Rin Index generator](generator/README.md) locally or deploy it to Vercel. You can also open the [upstream generator](https://amaterasu-index-generator.vercel.app) and set **Appearance → Site name** to **Rin Index**.
2. Work through the six sections: **Connect Google Drive → Drives → Appearance → Access → Downloads & advanced → Generate & deploy**.
3. Click **Download worker.js**.

<details>
<summary><b>🪄 Host the generator yourself on Vercel</b></summary>
<br>

1. Import this repository in Vercel.
2. Set **Root Directory** to `generator`.
3. *(Recommended for public sites)* Add the environment variable `GENERATOR_SOURCE_URL` with your repository's `https://` address, so the footer links to the source as AGPL-3.0 asks.
4. Deploy. [`generator/vercel.json`](generator/vercel.json) handles the build and security headers.

To try it locally:

```bash
cd generator
npm run setup   # installs the main project's dependencies
npm run dev     # opens on http://127.0.0.1:5174
```

Full details: [generator/README.md](generator/README.md).

</details>

#### Method B: Wrangler CLI

```bash
# Install dependencies (Node 24+)
npm ci

# Choose your Worker name, DRIVE_ID, ROOT_LABEL and SITE_NAME
#   → edit wrangler.jsonc

# Store secrets (each command prompts for the value)
npx wrangler secret put GOOGLE_CLIENT_ID
npx wrangler secret put GOOGLE_CLIENT_SECRET
npx wrangler secret put GOOGLE_REFRESH_TOKEN
npx wrangler secret put ADMIN_PASSWORD        # optional: turns on admin sign-in
npx wrangler secret put API_TOKEN             # optional: automation uploads/listing (see below)

# Check everything, then deploy
npm run check
npm test
npx wrangler deploy --dry-run
npm run deploy
```

- **`npm run deploy`**: builds the interface, then runs `wrangler deploy`.
- **`DRIVE_ID`**: a folder ID, a shared drive ID, or `root`. Older setups using `DRIVE_ROOT_ID` should rename it.
- Add any [optional settings](#configuration-reference) as Variables or Secrets.

#### Method C: GitHub Actions

Push to `main` to verify the project and deploy the Worker. You can also go to **Actions → Verify and deploy → Run workflow** and select `main`. Pull requests run verification only.

##### Repository secrets

In GitHub, open **Settings → Secrets and variables → Actions → Repository secrets → New repository secret**. Add each value under the exact name below. The workflow sends your Worker settings to Cloudflare alongside the first deployment and every update.

| Secret | Value |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Required. Use Cloudflare's **Edit Cloudflare Workers** token template and select the account that will own the Worker. |
| `CLOUDFLARE_ACCOUNT_ID` | Required. The Cloudflare account ID for that account. |
| `CLOUDFLARE_WORKER_NAME` | Optional. Defaults to `rin-index`. Use your existing Worker name here to update it. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | All three are required for the Google OAuth method. |
| `GOOGLE_SERVICE_ACCOUNT` | For the service account method, paste the full JSON key. The Worker uses the service account when both methods are configured. |

The settings below are optional. Each name is a separate repository secret. See the [configuration reference](#configuration-reference) for accepted values and defaults.

| Settings | Repository secret names |
|---|---|
| Drive and uploads | `DRIVE_ID`, `DRIVES`, `DRIVE_SCOPE`, `ROOT_LABEL`, `SEARCH_ALL_DRIVES`, `API_TOKEN` |
| Admin and visitor access | `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `INDEX_PUBLIC`, `INDEX_USERNAME`, `INDEX_PASSWORD`, `INDEX_USERS`, `PROTECT_FILE_LINK`, `SESSION_DAYS`, `GOOGLE_LOGIN`, `GOOGLE_LOGIN_USERS`, `ADMIN_EMAILS`, `LOGIN_CLIENT_ID`, `LOGIN_CLIENT_SECRET` |
| Appearance | `SITE_NAME`, `DEFAULT_THEME`, `THEME_ACCENT`, `SHOW_FILE_SIZE`, `SHOW_MODIFIED`, `SHOW_QUOTA`, `RENDER_README`, `RENDER_HEAD_MD`, `FOOTER_TEXT`, `FOOTER_LINK`, `CONTACT_LINK`, `SHOW_CREDIT`, `HIDE_FOOTER` |
| Downloads and diagnostics | `DISABLE_VIDEO_DOWNLOAD`, `DISABLE_AUDIO_DOWNLOAD`, `DOWNLOAD_ORIGIN`, `DEBUG`, `LINK_EXPIRY_DAYS`, `LINK_IP_LOCK`, `DISABLE_ANONYMOUS_DOWNLOAD`, `CORS_DOWNLOADS`, `DIRECT_LINK_PROTECTION` |
| Index and restrictions | `FILES_PAGE_SIZE`, `SEARCH_PAGE_SIZE`, `FOLDER_PASSWORDS`, `BLOCKED_REGIONS`, `BLOCKED_ASNS` |

Set `DRIVE_ID` to the folder you intend to publish. The index defaults to public access and `root` (all of My Drive). For a private index, set `INDEX_PUBLIC=false`, configure a login such as `ADMIN_PASSWORD` or `INDEX_USERS`, and set `PROTECT_FILE_LINK=true` and `DISABLE_ANONYMOUS_DOWNLOAD=true` to require sign-in for file links. For uploads and file management, set `DRIVE_SCOPE=drive` and grant write access in Google Drive.

On an existing Worker, copy any Cloudflare dashboard variables you still use into GitHub before switching to this workflow. Wrangler preserves previously deployed secrets when you omit them. To remove a setting, delete it from both GitHub and the Worker. This also applies to `GOOGLE_SERVICE_ACCOUNT` when switching to OAuth.

If your repository already has a different display name in the `SITE_NAME` secret, set its value to `Rin Index`. Use the existing `CLOUDFLARE_WORKER_NAME` value to deploy to the same Worker and retain its URL.

Open the deployment run and look for the `workers.dev` URL in the **Deploy Worker and assets** step.

<a id="step-3-go-live"></a>
### Step 3: Go live

For **Method A**:

1. In the **[Cloudflare dashboard](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create)**, go to **Workers & Pages → Create → Start with Hello World**. Name it and click **Deploy**.
2. Click **Edit code**, replace everything in `worker.js` with your generated file, and click **Deploy**.
3. Open the `*.workers.dev` address. 🎉

> [!NOTE]
> - **Changing settings later:** generate again and paste over the old code. Anything you set under **Settings → Variables and Secrets** overrides the values inside the file, so you can rotate a password without regenerating.
> - **Using Google sign-in for visitors:** add `https://<your-worker>/api/auth/google/callback` as a redirect URI on the OAuth client.
> - **Using a download domain:** deploy the same `worker.js` to a second Worker and attach the domain under **Settings → Domains & Routes**.

---

## Automation uploads

Muse, Colab and other trusted scripts can use the existing resumable upload API without signing in through a browser. This is available with the GitHub Actions or Wrangler project deployment. The UI, existing cookies and upload protocol stay unchanged.

### Enable the token

1. Generate a high-entropy token (for example, `openssl rand -hex 32`). Save it privately.
2. In GitHub **Settings → Secrets and variables → Actions → Repository secrets**, add `API_TOKEN` with that value and ensure `DRIVE_SCOPE` is `drive`. The Google account must actually have full Drive scope and write permission on the destination.
3. Keep `CLOUDFLARE_WORKER_NAME` set to the existing Worker and push to `main` (or run **Verify and deploy**). The other Google/Cloudflare secrets remain unchanged.

If using Wrangler directly, select your existing Worker (for the default config, `rin-index`; substitute your actual name). Deploy the updated project with your existing configuration and then install the optional token:

```bash
npm ci
npm run check
npm test
npm run build
# First ensure wrangler.jsonc uses your existing name, drive ID, scope and settings.
# If all settings are existing Worker secrets (as with GitHub Actions), remove the
# local default "vars" block to avoid replacing those settings on a manual deploy.
WORKER_NAME=rin-index
npx wrangler deploy --name "$WORKER_NAME" --keep-vars
npx wrangler secret put API_TOKEN --name "$WORKER_NAME"
```

These credentials are different: `API_TOKEN` is for Rin Index automation, while `CLOUDFLARE_API_TOKEN` authorizes deployment. Never put either in the frontend, URLs, scripts committed to Git, or public Colab notebooks. To revoke automation, remove the repository secret and run `npx wrangler secret delete API_TOKEN --name "$WORKER_NAME"`. Rotating the API token immediately rejects the old token; the existing sealed upload sessions may still be resumed with the new token until they expire.

### Existing API contract

Send `Authorization: Bearer <API_TOKEN>` with each request. Only the upload namespace and GET `/api/files` grant request-local admin access. This includes listing password-protected folders, just as a signed-in admin can. It does not create cookies or grant rename, trash/delete-file, move, search, settings, raw media or other admin permissions. Region/IP restrictions and existing Drive scope checks remain in force. No CORS permissions are added; use a trusted server-side script without browser Origin headers.

| Method and endpoint | Request | Response |
|---|---|---|
| POST `/api/uploads/session?drive=0` | JSON `{"name":"file.bin","size":1073741824,"path":"/","type":"application/octet-stream"}` | `{token,total,chunkSize,maxChunk}` |
| PUT `/api/uploads/chunk?drive=0` | Raw bytes, exact Content-Length and Content-Range; include `X-Upload-Token` from the session | HTTP 308 with `{done:false,committed}` or HTTP 200/201 with `{done:true,committed,file}` |
| GET `/api/uploads/status?drive=0` | Same Bearer and X-Upload-Token headers | Same progress/completion JSON; always check after interrupted writes |
| DELETE `/api/uploads/session?drive=0` | Same Bearer and X-Upload-Token headers | `{cancelled:true}` (cancels the upload session, not a Drive file) |
| GET `/api/files?path=/&drive=0` | Bearer header | Existing folder listing JSON, including `files` and pagination |

The destination folder must exist. Use the same drive index throughout; path is an absolute index folder path (e.g. `/Projects/`). Existing filename collision rules still return 409; there is no overwrite option. Non-final chunks must be multiples of 256 KiB, and the existing maximum chunk is 95 MiB. A 64 MiB chunk is suitable for large files including 15 GB: only one chunk is sent per request, not the whole file. The current engine's existing file-size ceiling is unchanged. A session expires after seven days; the Worker returns 410 for expired/invalid sessions.

When configured, an incorrect or malformed Bearer token on these routes returns 401. When unset, normal access rules remain exactly as before: public file listings are still public; private listings and uploads still require their original authentication (upload routes return the existing 503 if admin sign-in is not configured at all).

### Upload a 1 GiB file with resumable 64 MiB chunks

The included Python and curl scripts query Drive's committed offset before resuming, retry transient failures, and persist a private resume token locally. Re-run the same command after an interruption rather than starting a new session. They do not automatically restart an expired session, overwrite existing files, or follow HTTP redirects. Keep the same source bytes, destination, state file and drive index; use only one uploader per session.

```bash
# Bash / Linux / Colab. Substitute your own URL.
export RIN_INDEX_URL=https://YOUR-WORKER.YOUR-SUBDOMAIN.workers.dev
read -rsp 'Rin Index API token: ' API_TOKEN; echo
export API_TOKEN
truncate -s 1G sample-1GiB.bin  # creates a 1 GiB test file
python3 -m pip install requests
python3 examples/upload.py "$RIN_INDEX_URL" sample-1GiB.bin --path /
# Alternatively, on Linux with curl, jq and GNU coreutils:
bash examples/upload-curl.sh "$RIN_INDEX_URL" sample-1GiB.bin /
```

Use Python OR curl for a given test file (use a new name for a second upload). An ordinary 1 GiB upload consists of sixteen 64 MiB chunk requests. The scripts save their state alongside the input, or use `--state /private/location/upload.json` (Python) or the fifth positional argument (curl, after drive number). On Colab, use a persistent private directory to resume across runtime restarts; obtain the token from Colab Secrets (e.g. `os.environ["API_TOKEN"] = userdata.get("API_TOKEN")` after `from google.colab import userdata`). Never share the resume-state file.

Check the listing manually:

```bash
curl -sS --get "$RIN_INDEX_URL/api/files" \
  -H "Authorization: Bearer $API_TOKEN" --data-urlencode 'path=/' --data 'drive=0'
```

See [Python example](examples/upload.py) and [curl example](examples/upload-curl.sh) for the complete status/retry loops. A 308 response is upload progress, not an HTTP redirect to follow. Only delete the local state once a final completion response arrives. If status returns 410, check the destination before intentionally starting again to avoid duplicates.

---

<a id="configuration-reference"></a>
## 🔧 Configuration Reference

Every setting is a Worker Variable (or Secret). The generator fills them in for you. Everything except the Google credentials is optional; unset values keep their defaults. Store anything marked 🔒 as a **Secret**.

### 1. Google connection (one of these is required)

| Variable | Type | Default | Description |
|---|---|---|---|
| `GOOGLE_CLIENT_ID` 🔒 | text | n/a | OAuth client ID. |
| `GOOGLE_CLIENT_SECRET` 🔒 | text | n/a | OAuth client secret. |
| `GOOGLE_REFRESH_TOKEN` 🔒 | text | n/a | Refresh token from signing in with that client. |
| `GOOGLE_SERVICE_ACCOUNT` 🔒 | JSON | n/a | A service account key, used **instead of** the three above. |
| `DRIVE_SCOPE` | `readonly` \| `drive` | `readonly` | `drive` enables uploads and management, but only if Google actually granted full access. |

### 2. Drives

| Variable | Type | Default | Description |
|---|---|---|---|
| `DRIVE_ID` | ID | `root` | The folder or shared drive to show. `root` is your whole My Drive. |
| `ROOT_LABEL` | text | `My Drive` | Name of the top folder. With several drives, the name of the top level (`All drives`). |
| `DRIVES` | JSON | n/a | `[{"id":"root","name":"Main"},{"id":"0A…","name":"Team"}]` shows several drives side by side. Names must be unique. |
| `SEARCH_ALL_DRIVES` | `true` | off | The search box covers every drive and subfolder at once. |

### 3. Access

| Variable | Type | Default | Description |
|---|---|---|---|
| `ADMIN_USERNAME` | text | `admin` | Admin username. |
| `ADMIN_PASSWORD` 🔒 | text | n/a | Turns on admin password sign-in. |
| `API_TOKEN` 🔒 | random secret | off | Optional Bearer authentication for the existing resumable upload routes and GET /api/files only. See [automation uploads](#automation-uploads). |
| `INDEX_PUBLIC` | `true` \| `false` | public | `false` makes the index private. |
| `INDEX_USERS` 🔒 | JSON | n/a | `[{"username":"ana","password":"…"}]` visitor accounts. Any account makes the index private. |
| `INDEX_USERNAME` / `INDEX_PASSWORD` 🔒 | text | `viewer` / n/a | A single visitor account (older setups). Still supported. |
| `PROTECT_FILE_LINK` | `true` | off | Direct file and thumbnail links also need a sign-in (download managers can use HTTP Basic auth). |
| `SESSION_DAYS` | number | 8 hours | How long visitors and admins stay signed in. Maximum 90. |
| `GOOGLE_LOGIN` | `true` | off | Adds **Continue with Google**. |
| `GOOGLE_LOGIN_USERS` | list | n/a | Who may browse: emails, `@domain.com`, or `*` for any verified Google account. Comma or newline separated. |
| `ADMIN_EMAILS` | list | n/a | Google accounts that sign in as administrators. |
| `LOGIN_CLIENT_ID` / `LOGIN_CLIENT_SECRET` 🔒 | text | the Drive client | A separate OAuth client for sign-in. Required when using a service account. |

### 4. Appearance

| Variable | Type | Default | Description |
|---|---|---|---|
| `SITE_NAME` | text | `Rin Index` | Shown in the tab and on the sign-in page. |
| `DEFAULT_THEME` | `dark` \| `light` \| `system` | `dark` | Visitors can still switch. |
| `THEME_ACCENT` | `neutral` `blue` `violet` `rose` `amber` `green` `teal` | `neutral` | A subtle tint on panels and the sidebar. |
| `SHOW_FILE_SIZE` | `false` | shown | Hides sizes and skips folder totals (saves Drive requests). |
| `SHOW_MODIFIED` | `false` | shown | Hides modified dates. |
| `SHOW_QUOTA` | `false` | shown | Hides storage usage from visitors. Admins still see it. |
| `RENDER_README` | `false` | on | Set to `false` to hide a folder's `README.md`. |
| `FOOTER_TEXT` / `FOOTER_LINK` | text / URL | n/a | Your name or company in the footer, optionally linked. |
| `CONTACT_LINK` | URL or email | n/a | Footer "Contact" and the sign-in page's **Request access** link. |
| `SHOW_CREDIT` | `false` | shown | Hides "Powered by Rin Index". |
| `HIDE_FOOTER` | `true` | off | No footer at all. |

### 5. Downloads & advanced

| Variable | Type | Default | Description |
|---|---|---|---|
| `DISABLE_VIDEO_DOWNLOAD` | `true` | off | No download buttons for video; playback still works. Admins can always download. |
| `DISABLE_AUDIO_DOWNLOAD` | `true` | off | The same for audio. |
| `DOWNLOAD_ORIGIN` | `https://` URL | n/a | A second Worker running the same code. Download buttons use it, with signed links valid for `LINK_EXPIRY_DAYS` (7 days by default). |
| `DEBUG` | `true` | off | Writes error details to **Workers → your Worker → Logs**. Visitors never see them. |

### 6. Google Drive Index options

The same switches the original [Google Drive Index](https://gitlab.com/GoogleDriveIndex/Google-Drive-Index) offers, under their Amaterasu names.

| Variable | GDI name | Default | Description |
|---|---|---|---|
| `FILES_PAGE_SIZE` | `files_list_page_size` | `100` | Items per page in a folder (10–1000). More pages load as you scroll. |
| `SEARCH_PAGE_SIZE` | `search_result_list_page_size` | `100` | Results per page when searching a drive. |
| `FOLDER_PASSWORDS` | `enable_password_file_verify` | off | A `.password` file in a folder protects it. Its first line is the password, and it covers subfolders and files inside too. |
| `LINK_EXPIRY_DAYS` | `file_link_expiry` | `7` | How long `/download.aspx` links last. |
| `LINK_IP_LOCK` | `enable_ip_lock` | off | A `/download.aspx` link only works from the IP address it was made for. |
| `DISABLE_ANONYMOUS_DOWNLOAD` | `disable_anonymous_download` | off | On a private index, `/download.aspx` links also need a sign-in. |
| `CORS_DOWNLOADS` | `enable_cors_file_down` | off | Lets other websites fetch files (`Access-Control-Allow-Origin: *`). |
| `DIRECT_LINK_PROTECTION` | `direct_link_protection` | off | File links only work when opened from this site; others see a "Continue" page. |
| `BLOCKED_REGIONS` | `blocked_region` | n/a | Country codes to refuse, e.g. `CN,RU`. |
| `BLOCKED_ASNS` | `blocked_asn` | n/a | Network (ASN) numbers to refuse. |
| `RENDER_HEAD_MD` | `render_head_md` | on | Shows a folder's `HEAD.md` above its files (`false` hides it). |

`RENDER_README` (`render_readme_md`) is on by default too. `DRIVES` plays the role of GDI's `roots`.

<a id="gdi-compatibility"></a>
### Google Drive Index compatibility

Rin Index answers at the same addresses as Google Drive Index, so folder and file links, bookmarks and the original front end's API calls keep working. Signed links handed out by an old deployment do not (see **Moving from Google Drive Index** below).

| Address | What you get |
|---|---|
| `/` | The first drive (`/0:/`), or a list of drives when there are several |
| `/0:/Folder/` · `/1:/Folder/` | A folder in drive 0, 1, … |
| `/0:/Folder/file.mkv` | **The file itself** (streams, supports resume). Add `?inline=true` to open it in the browser |
| `/0:/Folder/file.mkv?a=view` | The preview page |
| `/0:search?q=word` | Search a drive |
| `/download.aspx?file=…&expiry=…&mac=…` | Signed, expiring download links |
| `/findpath?id=…` · `/0:findpath?id=…` · `/?driveid=…` | Open any file or folder by its Google Drive ID |
| `POST /0:/Folder/` | Folder listing JSON: `{ nextPageToken, curPageIndex, data: { files } }`, with `page_token`, `page_index` and `password` |
| `POST /0:search` · `POST /0:id2path` · `POST /0:fallback` · `GET /0:quota` | GDI's search, ID-to-path, by-ID listing and storage APIs |
| `/logout` | Signs out |

Google Docs, Sheets and Slides download as Office files by default; add `?fmt=pdf`, `docx`, `txt`, `xlsx`, `csv` or `pptx` for another format.

> [!NOTE]
> A few GDI behaviours are deliberately **safer** here: links are signed with keys derived from your own credentials (not a shared sample key), sessions never store your password, `.password` files can't be downloaded, search results never include files outside your drives, and GDI's open `/copy` endpoint isn't offered.

#### Moving from Google Drive Index

- ✅ **Keep working:** folder and file addresses (`/0:/Folder/`, `/0:/Folder/file.ext`, `?a=view`, `?inline=true`, `?fmt=`), `/findpath`, `/?driveid=` and `.password` folders.
- ❌ **Stop working:** `/download.aspx` and `/fallback?id=` links made by the old deployment. GDI encrypts the file ID and expiry inside them with its own key, so no other index can read them. They expire within `file_link_expiry` (7 days by default) anyway; share folder or file addresses instead.
- 🔁 **Google sign-in:** the callback moves from `/google_callback` to `/api/auth/google/callback`. Add the new address to your OAuth client before switching, or sign-in fails with a redirect mismatch.
- 🆔 **File IDs:** API responses carry the real Drive file ID, where GDI encrypts it. Files still only open inside your configured drives.
- 🚫 **Not supported:** sign-up, users stored in KV, D1 or PostgreSQL (`login_database`), one session per user (`single_session`), sign-out on IP change (`ip_changed_action`), the form-based `POST /login`, `/copy`, opening files outside your drives through `/fallback`, Bootswatch themes, player choice and logo/poster settings. Move users into `INDEX_USERS` or Google sign-in.
- 🙈 **Hidden like in GDI:** Drive shortcuts, Google Forms and Google Sites never appear in listings or search.

---

<a id="using-your-index"></a>
## 🧭 Using Your Index

### 🔍 Search like a pro

Type in the top bar for instant suggestions, or press **Enter** for the full results page with filters. **Ctrl+F** (or **⌘F**) jumps straight to the search box.

| You type | You get |
|---|---|
| `holiday` | Names containing "holiday" |
| `"summer 2024"` | That exact phrase |
| `type:video` | Only videos. Also `folder`, `image`, `audio`, `pdf`, `document` |
| `size:>100MB` | Files over 100 MiB. Also `<`, `>=`, `<=`, `=` with `B` `KB` `MB` `GB` `TB` |
| `report type:pdf size:<5MB` | Combine them freely |

Search covers the open folder by default. Tick **Include subfolders** to go deeper, or turn on [search across every drive](#2-drives).

### ✅ Select many, act once

Tick files in list or grid view and a toolbar appears: download them all, copy share links, or save a text file of download links. Admins with full access can also **move** or **trash** the selection. Your browser may ask to allow multiple downloads.

### 📤 Upload (admins)

Sign in, open a folder, then **Upload files**. Uploads run two at a time, survive network hiccups, and can be paused or cancelled. Keep the tab open until they finish. If it closes or reloads, add the same files to the same folder within six days and they continue from where Drive left off.

---

<a id="security--privacy"></a>
## 🛡 Security & Privacy

- 🔑 **Your Google credentials never reach the browser.** Every listing, preview, thumbnail and download goes through the Worker.
- 🧱 **Locked to your folders.** Requests for files outside the configured drives are refused, even if someone guesses an ID. Moves can't escape either.
- 🍪 **Signed sessions.** Admin and visitor cookies are HMAC-SHA256 signed, `Secure`, `HttpOnly` and `SameSite=Lax`. Changing a password or removing an account signs that person out immediately.
- 🛂 **Cross-site requests refused.** Every change must come from your own site.
- 🐢 **Password guessing is slowed.** Admin, visitor and folder-password sign-ins allow 10 tries a minute per IP (the `LOGIN_LIMITER` binding in `wrangler.jsonc`). HTTP Basic sign-in on file links isn't limited, because download managers send many requests at once.
- 🔒 **Folder passwords cover search.** Search never shows files from a locked folder unless you're already inside it.
- 🔗 **Signed `/download.aspx` links** work for one file and expire after `LINK_EXPIRY_DAYS` (7 days by default). Changing a folder password doesn't cancel links already handed out.
- 🪄 **The generator keeps nothing.** It's a static page: keys stay in your tab, go only to Google, and disappear when you close it.
- 🙈 **Debug output stays private.** Error details go to your Cloudflare logs, never to visitors.

> [!CAUTION]
> A generated `worker.js` with credentials inside is effectively a key to your Drive. Don't share it or commit it to a public repository. Prefer secrets? Untick **Include credentials in the code**, and the generator lists what to add under **Variables and Secrets** instead.

---

<a id="limits--behaviour"></a>
## 📐 Limits & Behaviour

<details>
<summary><b>Open the fine print</b></summary>
<br>

- **Routing:** with Wrangler, only `/api/*`, `/raw/*` and `/thumb/*` run the Worker first; pages and assets come straight from Workers Static Assets. The generated single-file Worker serves its built-in interface itself.
- **Caching:** listings and path lookups are cached in memory for 30 seconds. Any change you make clears them at once. Other Worker instances may keep their own copy until it expires.
- **Request budget:** each request makes at most 48 calls to Google, including token refreshes and retries. That keeps the Workers Free plan's limits comfortable.
- **Folder sizes:** totals read up to 40 pages of results (50 folders per query). Very large folders show a dash instead of a guess.
- **Search scope:** subfolder search is bounded; an overly large scope asks you to open a narrower folder. Drive can't filter by size itself, so size filters apply page by page. Use **Load more results** if a page comes back empty.
- **Bulk actions:** the server accepts 12 items per request; the browser sends bigger selections in batches and reports each item's result.
- **Uploads:** chunks grow 16 → 32 → 64 → 95 MiB (95 MiB = 99,614,720 bytes, under a 100 MB request cap). Each chunk streams straight through with one outbound request. A file stops retrying after five failed attempts.
- **Downloads:** range and conditional headers are forwarded, so players can seek and downloads can resume. Google Docs, Sheets and Slides export to Office formats (PDF also available). **Download links** lists direct URLs for a folder instead of building a ZIP.
- **Previews:** text previews stop at 5 MiB; Markdown never runs embedded HTML.

</details>

---

<a id="local-development"></a>
## 🧪 Local Development

```bash
npm ci
cp .dev.vars.example .dev.vars     # add your own Google credentials
npm run types
npm run build
npm run dev:worker                 # app + API on http://localhost:8787

# In a second terminal, for live UI editing:
npm run dev                        # http://127.0.0.1:5173 (proxies the API)
```

**No Google account handy?** `npx tsx test/serve-fixture.ts` serves synthetic data (a **Fixture Drive**) in place of Wrangler; sign in as `admin` / `test-password`. With Vite and the fixture running, `npx tsx test/dev-proxy-smoke.ts` checks sign-in on both `localhost` and `127.0.0.1`. Never deploy the fixture.

| Command | What it checks |
|---|---|
| `npm run check` | Svelte and TypeScript |
| `npm test` | API, auth, caching, uploads, drives, sign-in and option tests |
| `npx wrangler deploy --dry-run` | That the Worker bundles and its bindings are valid |
| `cd generator && npm test` | The single-file Worker the generator produces |

Project records: [QA.md](QA.md) separates what was tested against mocks, the local Workers runtime and a browser from what still needs live Google and Cloudflare. [AUDIT.md](AUDIT.md) lists the audit findings and fixes.

---

<a id="faq--troubleshooting"></a>
## ❓ FAQ & Troubleshooting

<details>
<summary><b>My index worked for a week, then stopped loading files.</b></summary>
<br>

Your Google app is still in **Testing**, so Google expired the refresh token after 7 days. In Google Auth Platform → **Audience**, choose **Publish app**, then sign in again in the generator (or replace `GOOGLE_REFRESH_TOKEN`).

</details>

<details>
<summary><b>Google says "This app isn't verified". Is that safe?</b></summary>
<br>

Yes, when it's your own client. Google shows this for any unverified app. Click **Advanced → Go to (your app)**. You're granting access to an app you created yourself.

</details>

<details>
<summary><b>The upload and manage buttons are missing.</b></summary>
<br>

Three things must line up: you're signed in as admin, the index uses **Full access** (`DRIVE_SCOPE=drive`), and Google actually granted the full Drive scope when you signed in. If you picked read-only on Google's consent screen, sign in again and allow full access. With several drives, open one first: the drive list itself can't hold files.

</details>

<details>
<summary><b>"Two folders share this name."</b></summary>
<br>

Paths are built from folder names, so two sibling folders with the same name are ambiguous. Rename one of them in Google Drive.

</details>

<details>
<summary><b>The service account can't see my folder.</b></summary>
<br>

Share the folder or shared drive with the service account's email address (the generator shows it with a Copy button). For a shared drive, add the service account as a member of the drive.

</details>

<details>
<summary><b>"Continue with Google" says redirect_uri_mismatch.</b></summary>
<br>

Add `https://<your-worker>/api/auth/google/callback` as an authorized redirect URI on the client used for sign-in, and wait a few minutes for Google to apply it. With a service account, that's the separate sign-in client.

</details>

<details>
<summary><b>Can download managers (wget, aria2, IDM) use a private index?</b></summary>
<br>

Yes. File links accept HTTP Basic auth with a visitor username and password, e.g. `wget --user=ana --password=… "https://…/api/raw/<id>?download=1"`.

</details>

<details>
<summary><b>Folder sizes show a dash.</b></summary>
<br>

The folder is too big to total within the request budget, so the index shows nothing rather than a wrong number. Open a subfolder, or hide sizes with `SHOW_FILE_SIZE=false` to skip the work entirely.

</details>

<details>
<summary><b>I redeployed and an upload stopped.</b></summary>
<br>

Upload sessions are tied to your credentials and drive settings, so a deploy that changes them ends sessions that were in progress. Start those uploads again.

</details>

<details>
<summary><b>How do I update to a new version?</b></summary>
<br>

**Generator users:** open the generator, fill it in again, and paste the new `worker.js` over the old one. **CLI users:** pull the latest code and run `npm run deploy`. **GitHub Actions:** push to `main`.

</details>

---

<a id="license"></a>
## 📜 License

Rin Index is free software under the **[GNU Affero General Public License v3.0](LICENSE)**.

If you run a modified version as a public service, the AGPL asks you to offer your users its source code. A link in your footer or generator (`GENERATOR_SOURCE_URL`) is the easy way.

---

<div align="center">

<img src="ui/public/brand/rin-index.png" alt="Rin Index logo" width="44">

### Light up your Drive.

**Deploy Rin Index today.**

<sub>Based on <a href="https://github.com/its-niloy/Amaterasu-Index">Amaterasu Index</a> · Not affiliated with Google or Cloudflare</sub>

</div>


### Custom user accounts (optional)

The existing administrator login remains the main administrator. In the sidebar, open **User management** to create individual accounts, set passwords (minimum 12 characters), enable or disable accounts, and independently allow uploads, renaming, moving, trashing and creating folders. Custom users sign in through **User sign in**. They cannot manage other accounts or grant themselves permissions. Existing public/private viewing and download policy remains unchanged.

1. Create a D1 database: npx wrangler d1 create rin-index-users (or create it in the Cloudflare dashboard).
2. Copy the database ID into GitHub **Settings → Secrets and variables → Actions → Repository secrets** as CLOUDFLARE_USERS_DB_ID.
3. Ensure the Cloudflare deployment token includes Account D1 Edit permission as well as the existing Worker deployment permissions.
4. Run the GitHub Actions deployment. The deploy script creates the schema and binds the database as USERS_DB automatically. Keep the same database ID across deployments to preserve accounts.

For local/manual deployment, add a D1 binding named USERS_DB to your Wrangler configuration and use npx wrangler d1 execute USERS_DB --remote --file migrations/0001_managed_users.sql before deploying. Without D1 the existing primary admin and viewer accounts still work; custom account management is unavailable.
