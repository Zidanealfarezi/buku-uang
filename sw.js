// Supaya aplikasi tetap terbuka tanpa internet. Data dan foto (/api) tidak pernah disimpan di sini.
const C='cashlog-2027-25',INTI=['/','/app.js','/struk.js','/manifest.webmanifest','/icon-180.png','/hapus-akun.html'];
addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(INTI)));skipWaiting()});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET')return;
  if(u.origin===location.origin){
    if(u.pathname.startsWith('/api/')||u.pathname.startsWith('/.well-known/'))return;
    const kunci=u.pathname==='/index.html'?'/':u.pathname;
    if(!INTI.includes(kunci)){e.respondWith(fetch(e.request));return}
    const cache=caches.open(C);
    const net=fetch(e.request).then(async r=>{if(r.ok&&!r.redirected)await cache.then(c=>c.put(kunci,r.clone())).catch(()=>{});return r});
    e.waitUntil(net.catch(()=>{}));
    e.respondWith((async()=>{const ada=await cache.then(c=>c.match(kunci)).catch(()=>null);
      if(!ada)return net;let timer;
      return Promise.race([net.catch(()=>ada),new Promise(r=>{timer=setTimeout(()=>r(ada),2500)})]).finally(()=>clearTimeout(timer))})());
  }else if(/(^|\.)(jsdelivr\.net|gstatic\.com|googleapis\.com)$/.test(u.hostname)){
    e.respondWith(caches.open(C).then(async c=>await c.match(e.request)||fetch(e.request).then(r=>{if(r.ok||r.type==='opaque')c.put(e.request,r.clone());return r})));
  }
});
