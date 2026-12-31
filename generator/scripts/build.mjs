// Builds the generator site into generator/dist:
//   1. the Rin Index UI (from ../ui, read-only) into .cache/client
//   2. a single-file Worker template with that UI inlined -> dist/worker.template.js
//   3. the generator app itself (generator/app) -> dist/
// The main project is only read. Nothing outside generator/ is written.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const project = resolve(here, '..');
const cache = join(here, '.cache');
const dist = join(here, 'dist');
export const CONFIG_MARKER = '/*@@AMATERASU_CONFIG@@*/';

if (!existsSync(join(project, 'node_modules', 'vite'))) {
  console.log('Installing Rin Index dependencies (read-only use of the main project)…');
  execSync('npm ci --no-audit --no-fund', { cwd: project, stdio: 'inherit' });
}
const { build: viteBuild } = await import('vite');
const { svelte } = await import('@sveltejs/vite-plugin-svelte');
const { vitePreprocess } = await import('@sveltejs/vite-plugin-svelte');
const { build: esbuild } = await import('esbuild');

// 1. Main UI, built with the main project's own Vite config but into our cache.
const client = join(cache, 'client');
rmSync(cache, { recursive: true, force: true });
await viteBuild({
  configFile: join(project, 'vite.config.ts'),
  root: join(project, 'ui'),
  logLevel: 'warn',
  build: { outDir: client, emptyOutDir: true }
});

// 2. Worker template.
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.png': 'image/png', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json'
};
const textual = new Set(['.html', '.js', '.css', '.svg', '.txt', '.json', '.webmanifest']);
const walk = dir => readdirSync(dir).flatMap(name => { const full = join(dir, name); return statSync(full).isDirectory() ? walk(full) : [full]; });
function parseHeaders(source) {
  const rules = [];
  for (const line of source.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith('#')) continue;
    if (!/^\s/.test(line)) { rules.push({ pattern: line.trim(), headers: [] }); continue; }
    const index = line.indexOf(':');
    if (index > 0 && rules.length) rules.at(-1).headers.push([line.slice(0, index).trim(), line.slice(index + 1).trim()]);
  }
  return rules;
}
const assets = {};
let headerRules = [];
for (const file of walk(client)) {
  const path = '/' + relative(client, file).split(sep).join('/');
  const bytes = readFileSync(file);
  if (path === '/_headers') { headerRules = parseHeaders(bytes.toString('utf8')); continue; }
  if (path === '/_redirects') throw new Error('_redirects is not supported by the single-file Worker.');
  const ext = extname(file).toLowerCase();
  const type = types[ext];
  if (!type) throw new Error(`No content type for ${path}; add it to generator/scripts/build.mjs.`);
  const etag = '"' + createHash('sha256').update(bytes).digest('hex').slice(0, 20) + '"';
  assets[path] = textual.has(ext) ? { type, etag, text: bytes.toString('utf8') } : { type, etag, base64: bytes.toString('base64') };
}
if (!assets['/index.html']) throw new Error('The Rin Index UI build produced no index.html.');

const result = await esbuild({
  entryPoints: [join(here, 'src/worker/standalone.ts')],
  bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', mainFields: ['module', 'main'], conditions: ['workerd', 'worker', 'browser'],
  minify: false, legalComments: 'none', write: false, nodePaths: [join(project, 'node_modules')],
  banner: { js: `// RIN INDEX — SINGLE-FILE WORKER
//
// HOW TO EDIT
// 1. Change your settings in AMATERASU_CONFIG below.
// 2. Text goes in quotes. true, false and numbers don't. Keep the commas.
// 3. Lists such as DRIVES and INDEX_USERS take one { ... } per entry. Leave "" or [] for unused settings.
// 4. Paste this whole file into Cloudflare's Worker editor and choose Deploy.
//
// Non-empty Cloudflare Variables and Secrets override the settings in this file.
// If credentials were excluded, add them as Secrets in the Cloudflare dashboard.
// If this file contains credentials or passwords, keep it private.
//
// ============================================================================
// SETTINGS — edit this section to customize your index
// ============================================================================
const AMATERASU_CONFIG = ${CONFIG_MARKER}{};

// ============================================================================
// WORKER CODE — readable source, grouped by the original module paths
// Settings above are enough for normal setup. Changes below need JavaScript knowledge.
// ============================================================================` },
  footer: { js: `
// ============================================================================
// PACKAGED WEBSITE FILES — HTML, scripts, styles, fonts and license notices
// These files are generated by the build. Use the source project to change the UI.
// ============================================================================
function amaterasuEmbeddedFiles() {
  return ${JSON.stringify({ assets, headerRules }, null, 2)};
}` },
  plugins: [{
    name: 'inline-assets',
    setup(b) {
      b.onResolve({ filter: /^amaterasu:assets$/ }, () => ({ path: 'assets', namespace: 'amaterasu' }));
      b.onLoad({ filter: /.*/, namespace: 'amaterasu' }, () => ({ loader: 'js', contents: 'export const { assets, headerRules } = amaterasuEmbeddedFiles();' }));
    }
  }]
});
const worker = result.outputFiles[0].text;
if (worker.split(CONFIG_MARKER + '{}').length !== 2) throw new Error('Config marker must appear exactly once in the Worker template.');
const version = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8')).version;
// A public generator should link to its source (AGPL). Set GENERATOR_SOURCE_URL in Vercel's environment variables.
const sourceUrl = /^https:\/\//.test(process.env.GENERATOR_SOURCE_URL || '') ? process.env.GENERATOR_SOURCE_URL : '';
// Link previews need an absolute og:image URL; Vite fills %VITE_SITE_URL% in index.html. Vercel sets the production host.
process.env.VITE_SITE_URL ||= process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '';

// 3. Generator app. Static extras live in .cache/public so dev and build serve the same files.
const publicDir = join(cache, 'public');
mkdirSync(join(publicDir, 'brand'), { recursive: true });
writeFileSync(join(publicDir, 'worker.template.js'), worker);
cpSync(join(project, 'ui/public/brand'), join(publicDir, 'brand'), { recursive: true });
cpSync(join(project, 'ui/public/licenses'), join(publicDir, 'licenses'), { recursive: true });
cpSync(join(here, 'app/static'), publicDir, { recursive: true });
const appConfig = {
  configFile: false,
  root: join(here, 'app'),
  publicDir,
  plugins: [svelte({ configFile: false, preprocess: vitePreprocess() })],
  define: { __AMATERASU_VERSION__: JSON.stringify(version), __SOURCE_URL__: JSON.stringify(sourceUrl) },
  server: { host: '127.0.0.1', port: 5174, strictPort: true, fs: { allow: [project] } },
  build: { outDir: dist, emptyOutDir: true }
};
if (process.argv.includes('--dev')) {
  const { createServer } = await import('vite');
  const server = await createServer(appConfig);
  await server.listen();
  server.printUrls();
} else {
  await viteBuild({ ...appConfig, logLevel: 'warn' });
  console.log(`Generator built: dist/ (Worker template ${(worker.length / 1024).toFixed(0)} KiB, Rin Index ${version}).`);
}
