// Supaya aplikasi tetap terbuka tanpa internet. Data dan foto (/api) tidak pernah disimpan di sini.
const C='buku-uang-2027-1',INTI=['/','/app.js','/struk.js','/manifest.webmanifest','/icon-180.png'];
addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(INTI)));skipWaiting()});
addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>clients.claim())));
addEventListener('fetch',e=>{
  const u=new URL(e.request.url);if(e.request.method!=='GET')return;
  if(u.origin===location.origin){
    if(u.pathname.startsWith('/api/'))return;
    const kunci=e.request.mode==='navigate'?'/':u.pathname;
    e.respondWith((async()=>{const c=await caches.open(C),ada=await c.match(kunci);
      const net=fetch(e.request).then(r=>{if(r.ok&&!r.redirected&&INTI.includes(kunci))c.put(kunci,r.clone());return r});
      if(!ada)return net;net.catch(()=>{});
      return Promise.race([net.catch(()=>ada),new Promise(r=>setTimeout(()=>r(ada),2500))])})());
  }else if(/(^|\.)(jsdelivr\.net|gstatic\.com|googleapis\.com)$/.test(u.hostname)){
    e.respondWith(caches.open(C).then(async c=>await c.match(e.request)||fetch(e.request).then(r=>{if(r.ok||r.type==='opaque')c.put(e.request,r.clone());return r})));
  }
});
