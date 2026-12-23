const CACHE='kasperl-v23';
const FILES=['./','index.html','styles.css?v=23','stapel.css?v=23','app.js?v=23','stapel.js?v=23','manifest.json','icons/icon-180.png','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))));self.clients.claim()});
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET')return;
  const u=new URL(e.request.url);
  if(u.pathname.includes('/data/')&&!u.pathname.endsWith('config.json'))return;
  if(u.pathname.endsWith('version.json'))return; // verschlüsselte Daten: App speichert selbst
  // erst Netz (für Updates), sonst Cache (offline)
  e.respondWith(fetch(e.request).then(res=>{
    if(res.ok&&(u.origin===location.origin||u.host.includes('fonts.g'))){const cp=res.clone();caches.open(CACHE).then(c=>c.put(e.request,cp))}
    return res;}).catch(()=>caches.match(e.request)));
});
