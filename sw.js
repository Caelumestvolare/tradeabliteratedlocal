// Saves the app for offline use. Models are cached separately by wllama.
const FILES = ['./', 'index.html', 'app.js', 'plugins.js', 'pyworker.js', 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/index.js', 'https://cdn.jsdelivr.net/npm/@wllama/wllama@4.0.0/esm/wasm/wllama.wasm', 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js', 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.asm.js', 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.asm.wasm', 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/python_stdlib.zip', 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide-lock.json'];
self.addEventListener('install', e => e.waitUntil(caches.open('localdesk-v2').then(c => c.addAll(FILES))));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin === location.origin) e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
  else if (url.hostname === 'cdn.jsdelivr.net') e.respondWith(caches.match(e.request).then(r => r || fetch(e.request)));
});
