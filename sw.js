// Service worker: permite instalar la app y abrirla sin conexión (con los últimos datos guardados).
// La página y data/*.json se piden primero a la red; si no hay red, se usa la copia en caché.
// Se pide con cache "no-cache": el navegador revalida con GitHub Pages (que deja guardar 10 min),
// así una versión nueva se ve al recargar una vez.
const CACHE = "superscrap-v42";
// Fotos de productos (servidores de imágenes de los súper): se guardan 7 días en cada dispositivo, para que
// cada usuario pida cada foto como mucho una vez por semana (no depende de la caché de 1 h / 6 h de los súper).
const IMG_CACHE = "superscrap-img", IMG_DIAS = 7, IMG_MAX = 1500;
const IMG_HOSTS = ["ardiaprod.vteximg.com.br", "carrefourar.vteximg.com.br", "static.cotodigital3.com.ar"];
const SHELL = ["./", "index.html", "historico.html", "categorias.js", "comun.js", "listas.js", "manifest.webmanifest", "icon-192.png", "icon-512.png"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: "reload" })))).then(() => self.skipWaiting()));
});
self.addEventListener("activate", e => {
  // Se borran solo las versiones viejas de la app (el catálogo, "superscrap-catalogo", se conserva).
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => /^superscrap-v\d+$/.test(k) && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
async function imagen(req) {
  const c = await caches.open(IMG_CACHE);
  const hit = await c.match(req.url);
  if (hit && Date.now() - +(hit.headers.get("x-guardado") || 0) < IMG_DIAS * 864e5) return hit;
  try {
    // Los tres servidores permiten CORS: así la respuesta no es "opaca" y se le puede anotar la fecha.
    const r = await fetch(req.url, { mode: "cors", credentials: "omit" });
    if (!r.ok) return hit || r;
    const h = new Headers(r.headers); h.set("x-guardado", String(Date.now()));
    const copia = new Response(await r.blob(), { status: r.status, statusText: r.statusText, headers: h });
    await c.put(req.url, copia.clone());
    c.keys().then(ks => { if (ks.length > IMG_MAX) ks.slice(0, ks.length - IMG_MAX).forEach(k => c.delete(k)); });
    return copia;
  } catch {
    return hit || fetch(req); // sin red: la copia vieja; si CORS fallara, la imagen como la pide la página
  }
}
self.addEventListener("fetch", e => {
  const url = new URL(e.request.url);
  if (e.request.method === "GET" && IMG_HOSTS.includes(url.hostname)) { e.respondWith(imagen(e.request)); return; }
  if (e.request.method !== "GET" || url.origin !== location.origin || url.pathname.endsWith("/proxy")) return;
  e.respondWith(
    fetch(new Request(e.request, { cache: "no-cache" })).then(r => {
      if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return r;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }))
  );
});
