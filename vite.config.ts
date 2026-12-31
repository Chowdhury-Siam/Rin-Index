import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
const workerProxy = { target: 'http://127.0.0.1:8787', changeOrigin: false };
export default defineConfig({
  root: 'ui',
  plugins: [svelte({ configFile: '../svelte.config.js' })],
  build: { outDir: '../dist/client', emptyOutDir: true },
  server: {
    proxy: {
      '/api': workerProxy, '/raw': workerProxy, '/thumb': workerProxy, '/download.aspx': workerProxy, '/findpath': workerProxy, '/logout': workerProxy,
      // Google Drive Index addresses: pages come from Vite, files and API calls from the Worker.
      '^/\\d+:': {
        ...workerProxy,
        bypass(req) {
          const [path, query = ''] = (req.url || '').split('?');
          const page = req.method === 'GET' && (req.headers.accept || '').includes('text/html') && (path.endsWith('/') || /(^|&)a=/.test(query) || /^\/\d+:search$/.test(path));
          return page ? '/index.html' : undefined;
        }
      }
    }
  }
});
