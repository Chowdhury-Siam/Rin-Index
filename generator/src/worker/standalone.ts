// Single-file build for pasting into the Cloudflare dashboard editor.
// The built UI is inlined (see generator/scripts/build.mjs), so no Assets binding is needed.
import app from '../../../worker/index';
import { assets, headerRules, type InlineAsset } from 'amaterasu:assets';
import { toEnv } from '../config-source';

// Replaced by the generator. Dashboard Variables and Secrets with a non-empty value override it.
declare const AMATERASU_CONFIG: Record<string, unknown>;

const decoded = new Map<string, Uint8Array>();
function body(path: string, asset: InlineAsset) {
  if (!asset.base64) return asset.text!;
  let bytes = decoded.get(path);
  if (!bytes) { bytes = Uint8Array.from(atob(asset.base64), ch => ch.charCodeAt(0)); decoded.set(path, bytes); }
  return bytes;
}

function matches(pattern: string, path: string) {
  return pattern.endsWith('*') ? path.startsWith(pattern.slice(0, -1)) : path === pattern;
}

export function serveAsset(request: Request): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
  let path = new URL(request.url).pathname;
  if (path.endsWith('/index.html')) path = path.slice(0, -'index.html'.length);
  let asset = assets[path === '/' ? '/index.html' : path];
  // Single-page-application fallback, except for missing hashed build files.
  if (!asset) {
    if (path.startsWith('/assets/')) return new Response('Not found', { status: 404 });
    asset = assets['/index.html'];
    path = '/';
  }
  const headers = new Headers({ 'Content-Type': asset.type, ETag: asset.etag, 'Cache-Control': 'public, max-age=0, must-revalidate' });
  for (const rule of headerRules) if (matches(rule.pattern, path)) for (const [name, value] of rule.headers) headers.set(name, value);
  if (request.headers.get('If-None-Match') === asset.etag) return new Response(null, { status: 304, headers });
  return new Response(request.method === 'HEAD' ? null : body(path === '/' ? '/index.html' : path, asset), { headers });
}

const ASSETS = { fetch: (input: Request | string) => serveAsset(typeof input === 'string' ? new Request(input) : input) };

function merged(env: Record<string, unknown>) {
  const result: Record<string, unknown> = toEnv(AMATERASU_CONFIG);
  for (const [key, value] of Object.entries(env ?? {})) if (value !== '' && value !== undefined && value !== null) result[key] = value;
  result.ASSETS = ASSETS;
  return result;
}

export default {
  fetch(request: Request, env: Record<string, unknown>, ctx: unknown) {
    return app.fetch(request, merged(env) as never, ctx as never);
  }
};
