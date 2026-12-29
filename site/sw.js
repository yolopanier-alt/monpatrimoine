const C='mp-v4';
const FICHIERS=['./','index.html','style.css','app.js','analyse.js','manifest.webmanifest','icon-192.png','icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FICHIERS))));
/* Réseau d'abord (pour les mises à jour), copie locale si hors ligne */
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copie=r.clone();caches.open(C).then(c=>c.put(e.request,copie))}return r}).catch(()=>caches.match(e.request)));
});
