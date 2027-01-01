// Supaya aplikasi tetap terbuka tanpa internet. Data dan foto (/api) tidak pernah disimpan di sini.
const C='cashlog-2027-28',INTI=['/','/app.js','/struk.js','/manifest.webmanifest','/icon-180.png','/hapus-akun.html'];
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
addEventListener('push',e=>{
  let d=null;try{d=e.data?.json()}catch(err){}
  const isi=typeof d?.isi==='string'&&d.isi.trim()?d.isi.trim():'Ada tagihan yang perlu dicek';
  e.waitUntil(registration.showNotification('Cashlog',{body:isi,icon:'/icon-180.png',tag:'cashlog-ingat',data:{url:'/?buka=hut'}}));
});
addEventListener('notificationclick',e=>{
  e.notification?.close?.();
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(async list=>{
    const w=list.filter(c=>{try{const u=new URL(c.url);return u.origin===location.origin&&(u.pathname==='/'||u.pathname==='/index.html')}catch(err){return false}});
    const ada=w.find(c=>c.focused)||w[0];
    if(ada)try{await ada.focus();ada.postMessage({buka:'hut'});return}catch(err){} // gagal difokuskan: buka jendela baru
    return clients.openWindow('/?buka=hut');
  }));
});
