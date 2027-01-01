{
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ang=n=>Math.round(Number(n)||0).toLocaleString('id-ID');
const rp=n=>{n=Math.round(Number(n)||0);return(n<0?'−':'')+'Rp'+Math.abs(n).toLocaleString('id-ID')};
const digit=s=>+String(s).replace(/\D/g,'').slice(0,12)||0;
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,6);
const ymd=d=>d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
const today=()=>ymd(new Date());
const dt=s=>new Date(s+'T00:00');
const BLN=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
const BULAN=['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const HR=['Min','Sen','Sel','Rab','Kam','Jum','Sab'],HARI=['Minggu','Senin','Selasa','Rabu','Kamis','Jumat','Sabtu'];
const tglS=s=>{const d=dt(s);return d.getDate()+' '+BLN[d.getMonth()]+(d.getFullYear()===new Date().getFullYear()?'':' '+d.getFullYear())};
const BASE={out:['Makan','Jajan','Transport','Pulsa & data','Belanja','Cicilan','Lainnya'],in:['Gaji','Uang mingguan','Kiriman','Lainnya'],mv:[]};
const QUICK=[10000,20000,50000,100000];
const COLS=['akun','tx','hutang','rutin','atur','paket'];
const LK='bukuUang.v1';
const TERHAPUS='bukuUang.terhapus',PESAN_HAPUS='Akun dan seluruh data sudah dihapus permanen';
const ls={get(k,d){try{const v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v));return true}catch(e){return false}},del(k){try{localStorage.removeItem(k);return true}catch(e){return false}}};
const IC={out:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M7 17 17 7M9 7h8v8"/></svg>',in:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M17 7 7 17M15 17H7V9"/></svg>'};
const IMG='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><rect x="3" y="5" width="18" height="15" rx="3"/><circle cx="9" cy="11" r="2"/><path d="m21 16-5-5-9 9"/></svg>';

const full=d=>{const o={...(d||{})};for(const c of COLS)o[c]={...(o[c]||{})};return o};
let S=full(),type='out',cat='Makan',showN=30,undo=null,amount=0,editId=null,foto=null,hariF='',album=[],baruUp=[];
let per='bulan',cur=today().slice(0,7),filt='semua',hutV='aku';

// index.html lama dari cache bisa bertemu app.js baru: elemen yang belum ada diganti elemen tersembunyi.
for(const id of['gMasuk','gInfo','passBox','gKartu','gStatus','gBtn','kKartu','kStatus','gantiPw','buatKode','kodeBox','lKode','lupaBtn','hapusAkun','aman','cadB','tgtList','tgtHome','addTgt','cepat','cepatBox','bagiB','pKartu','pStatus','pinB','bioB','pinX','iKartu','iStatus','ingatB','ingatUji','pasangK','pasangH'])if(!$(id)){const w=document.createElement('div'),e=document.createElement('button');w.hidden=true;e.type='button';e.id=id;w.appendChild(e);w.isi=[e];document.body.appendChild(w)}

/* ---------- simpan: antrean di HP, lalu server ---------- */
let TOKEN='',ME=null;try{TOKEN=localStorage.getItem('bukuUang.token')||''}catch(e){}ME=ls.get('bukuUang.me',null);
const sesiBaru=u=>({u,chain:Promise.resolve(),retry:0,bersih:0,sedangHapus:false,mati:new Set()});
let sesi=sesiBaru(ME?.username),urutan=0;
const mem=new Map(),sudah=new Set(),MAX_OP=200;
const pref=s=>'bukuUang.op.'+s.u+':',prefFoto=s=>'bukuUang.foto.'+s.u+':',lama=s=>'bukuUang.antre.'+s.u;
const cache=s=>LK+'.'+s.u;
const pilihanDompet=['out','in','mv','paket'],kunciDompet=j=>'bukuUang.akun.'+j;
const prefDompet=(j,u=sesi.u)=>kunciDompet(j)+'.'+u;
function pindahDompet(u){if(!u)return;for(const j of pilihanDompet){const k=kunciDompet(j),v=ls.get(k);
  if(v!==undefined&&(ls.get(prefDompet(j,u))!==undefined||ls.set(prefDompet(j,u),v)))ls.del(k)}}
const pesanMem='Penyimpanan HP gagal. Perubahan hanya ada di tab ini sampai terkirim. Jangan tutup tab ini.';
function aktif(s){if(s!==sesi)throw{code:'sesi'}}
function simpanKunci(k,v){if(ls.set(k,v))mem.delete(k);else mem.set(k,v)}
function hapusKunci(k){mem.delete(k);if(!ls.del(k))sudah.add(k);else sudah.delete(k)}
function bacaKunci(p){const hasil=new Map();
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(k?.startsWith(p)&&!sudah.has(k)){const v=ls.get(k);if(v)hasil.set(k,v)}}}catch(e){}
  for(const[k,v]of mem)if(k.startsWith(p))hasil.set(k,v);return hasil}
function antre(s,pindah=false){const p=pref(s),q=bacaKunci(p),L=ls.get(lama(s),[]);
  let aman=true;
  for(let i=0;i<L.length;i+=MAX_OP){const k=p+'0-'+String(i).padStart(12,'0');
    if(sudah.has(k)||q.has(k))continue;
    const v={ops:L.slice(i,i+MAX_OP)};
    if(pindah&&!ls.set(k,v))aman=false;
    q.set(k,v)}
  if(pindah&&L.length&&aman)ls.del(lama(s));
  return [...q].sort(([a],[b])=>a<b?-1:a>b?1:0)}
const hanyaMem=()=>[...mem.keys()].some(k=>k.startsWith(pref(sesi)));
function setSync(t,ok){if(hanyaMem()){t=pesanMem;ok=false}$('sync').textContent=t;$('sync').hidden=!!ok;$('dot').classList.toggle('off',!ok)}
function simpanToken(s,t){if(TOKEN&&TOKEN!==t)s.mati.add(TOKEN);TOKEN=t;
  const me=ls.get('bukuUang.me');if(!me)ls.set('bukuUang.me',ME);if(!me||me.username===s.u){try{localStorage.setItem('bukuUang.token',t)}catch(e){}ls.set('bukuUang.baru',Date.now())}}
function tokenBaru(s,tok){let t='';try{t=localStorage.getItem('bukuUang.token')||''}catch(e){}
  if(t&&t!==tok&&!s.mati.has(t)&&ls.get('bukuUang.me')?.username===s.u)return t;
  return TOKEN&&TOKEN!==tok&&!s.mati.has(TOKEN)?TOKEN:''}
async function api(path,{hapus=false,...opt}={},ms=25000,s=sesi,biner=false){
  aktif(s);const tok=TOKEN;
  const r=await fetch(path,{...opt,signal:AbortSignal.timeout(ms),headers:{'content-type':'application/json',authorization:'Bearer '+tok,...(opt.headers||{})}});
  aktif(s);
  if(r.status===401){if(s.sedangHapus&&!hapus)throw{code:'jeda'};
    if(tok)s.mati.add(tok);
    const baru=tokenBaru(s,tok);if(baru){TOKEN=baru;throw{code:'ulang'}}
    signOut('Sesi berakhir, silakan masuk lagi. '+(hanyaMem()?'Jangan tutup tab ini: ada catatan yang belum terkirim.':'Catatan yang belum terkirim tetap aman.'));throw{code:'login'}}
  if(!r.ok){const d=await r.json().catch(()=>({}));aktif(s);throw{code:r.status,pesan:d?.error}}
  const d=await (biner?r.blob():r.json());aktif(s);return d}
const terapkan=(d,o)=>{if(o.obj===null)delete d[o.col][o.id];else d[o.col][o.id]=o.obj};
// Data server ditambah perubahan yang belum terkirim, supaya catatan offline tidak pernah tertimpa.
function merge(s,d){aktif(s);ls.set(cache(s),d);tampilAntre(s,d)}
function tampilAntre(s,d){S=full(d);for(const[,g]of antre(s))for(const o of g.ops)terapkan(S,o);render()}
function fail(s,e){if(s!==sesi||s.sedangHapus)return;clearTimeout(s.retry);
  if(e?.code==='ulang'){s.retry=setTimeout(pull,50);return} // Token sudah diganti tab ini atau tab lain.
  s.retry=setTimeout(flush,15000);
  const n=antre(s).length;setSync(e?.code===413?'Penyimpanan penuh':n?'Offline. '+n+' perubahan dikirim nanti':'Offline',0)}
// Kelompok yang mendahului perubahan pada entri yang sama ikut dalam POST, dalam urutan semula.
function ruang(q,d){const kunci=o=>o.col+'/'+o.id,terakhir=new Map(),jalur=[],calon=[];
  for(let i=0;i<q.length;i++){
    const g=q[i][1],ikut=new Set([i]);
    for(const o of g.ops){for(const j of jalur[terakhir.get(kunci(o))]||[])ikut.add(j);terakhir.set(kunci(o),i)}
    jalur.push(ikut);
    if(!i||!g.ops.some(o=>o.obj===null||d[o.col]?.[o.id]&&JSON.stringify(o.obj).length<JSON.stringify(d[o.col][o.id]).length))continue;
    const b=[...ikut].sort((a,b)=>a-b).map(j=>q[j]);
    if(b.reduce((n,[,x])=>n+x.ops.length,0)<=MAX_OP)calon.push(b)
  }
  return calon}
const rujukan=o=>o?[o.foto,...(o.album||[])].filter(Boolean):[];
function fotoAda(d,id){return COLS.some(c=>Object.values(d[c]||{}).some(o=>rujukan(o).includes(id)))}
async function bersihkan(s,d){const daftar=bacaKunci(prefFoto(s));if(!daftar.size)return;
  clearTimeout(s.bersih);let besok=Infinity;
  for(const[k,waktu]of daftar){const id=k.slice(prefFoto(s).length);
    if(s.sedangHapus)return;
    if(waktu>Date.now()){besok=Math.min(besok,waktu);continue}
    if(fotoAda(d,id)){hapusKunci(k);continue}
    if(antre(s).some(([,g])=>g.ops.some(o=>rujukan(o.obj).includes(id))))continue;
    await api('/api/media?id='+encodeURIComponent(id),{method:'DELETE'},25000,s);aktif(s);hapusKunci(k)}
  if(besok<Infinity)s.bersih=setTimeout(pull,Math.max(0,besok-Date.now()))}
async function kirim(s,muat){let d;
  const post=async b=>{
    const hasil=await api('/api/data',{method:'POST',body:JSON.stringify({ops:b.flatMap(([,g])=>g.ops)})},25000,s);
    aktif(s);
    for(const[k,g]of b){for(const id of g.foto||[])simpanKunci(prefFoto(s)+id,g.hapusSetelah);hapusKunci(k)}
    // Jika migrasi belum bisa ditulis, catat konfirmasinya tanpa membuang bagian lama yang tersisa.
    const L=ls.get(lama(s),[]);
    for(const[k]of b)if(L.length&&k.startsWith(pref(s)+'0-'))sudah.add(k);
    if(L.length&&!antre(s).some(([k])=>k.startsWith(pref(s)+'0-')))ls.del(lama(s));
    merge(s,hasil);return hasil};
  let satu=false;
  for(let q;!s.sedangHapus&&(q=antre(s,true)).length;){
    setSync('Menyimpan…',1);
    let n=1;if(!satu)for(let k=q[0][1].ops.length;n<q.length&&(k+=q[n][1].ops.length)<=MAX_OP;)n++;
    try{d=await post(q.slice(0,n))}catch(e){if(e?.code!==413)throw e;
      if(n>1){satu=true;continue} // Gabungannya tidak muat: kirim satu per satu.
      d=await api('/api/data',{},25000,s);
      let lega=false;
      for(const b of ruang(q,d)){try{d=await post(b);lega=true;break}catch(err){if(err?.code!==413)throw err}}
      if(!lega){await bersihkan(s,d);throw e}}
    aktif(s)}
  if(s.sedangHapus)return;
  if(muat||!d&&bacaKunci(prefFoto(s)).size){d=await api('/api/data',{},25000,s);merge(s,d)}
  if(d)await bersihkan(s,d);
  aktif(s);clearTimeout(s.retry);setSync('Tersimpan',1)}
const kunciSinkron=(s,kerja)=>navigator.locks?navigator.locks.request(pref(s),kerja):kerja();
function sinkron(muat){const s=sesi;if(!TOKEN||!s.u||s.sedangHapus)return Promise.resolve();
  return s.chain=s.chain.then(()=>{if(s!==sesi||s.sedangHapus)return;
    return kunciSinkron(s,()=>{aktif(s);if(!s.sedangHapus)return kirim(s,muat)})}).catch(e=>fail(s,e))}
const flush=()=>sinkron(false),pull=()=>sinkron(true);
function ops(list){if(!list.length)return true;
  if(list.length>MAX_OP){toast('Maksimal '+MAX_OP+' perubahan dalam satu tindakan.');return false}
  const s=sesi;if(!s.u||!TOKEN||s.sedangHapus)return false;
  const lepas=new Set();
  for(const o of list){const tetap=rujukan(o.obj);for(const id of rujukan(S[o.col][o.id]))if(!tetap.includes(id))lepas.add(id);terapkan(S,o)}
  urutan=Math.max(Date.now()*1000,urutan+1);
  const id=globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2);
  simpanKunci(pref(s)+'1-'+String(urutan).padStart(16,'0')+'-'+id,{ops:list,foto:[...lepas],hapusSetelah:Date.now()+9000});
  setSync('Menyimpan…',1);render();flush();return true}
const put=(col,id,obj)=>ops([{col,id,obj}]),del=(col,id)=>put(col,id,null);
addEventListener('online',()=>{if(!TOKEN)return;flush();if(akunSandi===null)muatGoogle()});
// Tab lain mencatat sesuatu atau menerima data terbaru dari server.
addEventListener('storage',e=>{if(!e.newValue||!e.key)return;
  if(e.key===TERHAPUS){let u;try{u=JSON.parse(e.newValue)?.u}catch(err){}
    if(u){bersihkanLokalAkun(u,false);if(sesi.u===u)akhiriHapus(sesi,false)}return}
  if(!TOKEN||!sesi.u)return;
  if(e.key==='bukuUang.token'){const t=tokenBaru(sesi,TOKEN);if(t){sesi.mati.add(TOKEN);TOKEN=t}return} // Kabar bisa terlambat, jadi baca isi terakhir.
  if(e.key===cache(sesi))tampilAntre(sesi,ls.get(e.key));
  else if(e.key.startsWith(pref(sesi))){for(const o of ls.get(e.key)?.ops||[])terapkan(S,o);render();flush()}});

/* ---------- hitungan ---------- */
const n0=x=>Number(x)||0;
function balances(){const b={};for(const[id,a]of Object.entries(S.akun))b[id]=n0(a.awal);
  for(const t of Object.values(S.tx)){const n=n0(t.jml);
    if(t.jenis==='in'&&t.ke in b)b[t.ke]+=n;if(t.jenis==='out'&&t.dari in b)b[t.dari]-=n;
    if(t.jenis==='mv'){if(t.dari in b)b[t.dari]-=n;if(t.ke in b)b[t.ke]+=n}}return b}
const akunSorted=()=>Object.entries(S.akun).sort((x,y)=>(x[1].urut||99)-(y[1].urut||99));
const nm=id=>S.akun[id]?.nama||'dompet terhapus';
const txList=()=>Object.entries(S.tx).sort((a,b)=>(b[1].tgl||'').localeCompare(a[1].tgl||'')||(b[1].ts||0)-(a[1].ts||0));
function kats(j){const x=(S.atur.kategori||{})[j]||[];const b=BASE[j];return b.length?[...b.slice(0,-1),...x.filter(k=>!b.includes(k)),'Lainnya']:[]}
// Uang pokok pinjaman (netral) mengubah saldo, tapi bukan pemasukan atau pengeluaran.
function rekap(pre,akhir='9'){let i=0,o=0;const c={},ci={};for(const t of Object.values(S.tx)){if(t.netral||!(t.tgl||'').startsWith(pre)||t.tgl>akhir)continue;const n=n0(t.jml),k=t.kat||'Lainnya';
  if(t.jenis==='in'){i+=n;ci[k]=(ci[k]||0)+n}if(t.jenis==='out'){o+=n;c[k]=(c[k]||0)+n}}return{i,o,c,ci}}
// Batas belanja bulan ini yang sudah terpakai 80% atau lebih, dari yang paling parah.
const batasTipis=()=>{const c=rekap(today().slice(0,7)).c;
  return Object.entries(S.atur.batas||{}).map(([k,x])=>({k,b:n0(x),v:c[k]||0})).filter(x=>x.b&&x.v>=x.b*.8).sort((x,y)=>y.v/y.b-x.v/x.b)};
const ketBatas=({b,v})=>v>b?'lewat '+rp(v-b):v===b?'sudah habis':'tinggal '+rp(b-v);
let PAY={};
function hitungBayar(){PAY={};for(const t of Object.values(S.tx))if(t.hut)PAY[t.hut]=(PAY[t.hut]||0)+n0(t.jml)}
const terbayar=(id,d)=>d.lunas?n0(d.jml):n0(d.luar)+(PAY[id]||0);
const dibayar=(id,d)=>Math.min(n0(d.jml),terbayar(id,d));
const sisa=(id,d)=>n0(d.jml)-dibayar(id,d);
const hutangArah=a=>Object.entries(S.hutang).filter(([,d])=>(d.arah||'aku')===a);

/* transaksi rutin yang sudah waktunya */
// Hanya yang belum dicatat atau dilewati. Dibatasi 10 tahun ke belakang supaya tahun yang salah ketik tidak membuat aplikasi macet.
function jadwal(r,end=today()){const out=[],log=r.log||{};if(!r.mulai)return out;
  const batas=+end.slice(0,4)-10+end.slice(4,7)+'-01',mulai=r.mulai>batas?r.mulai:batas,catat=x=>{if(!log[x])out.push(x)};
  if(r.tiap==='minggu'){const d=dt(mulai);d.setDate(d.getDate()+((n0(r.hari)-d.getDay()+7)%7));while(ymd(d)<=end){catat(ymd(d));d.setDate(d.getDate()+7)}}
  else{let[y,m]=mulai.split('-').map(Number);for(;;){const x=ymd(new Date(y,m-1,Math.min(n0(r.hari)||1,new Date(y,m,0).getDate())));if(!(x<=end))break;if(x>=mulai)catat(x);if(++m>12){m=1;y++}}}
  return out}
const jatuh=()=>Object.entries(S.rutin).flatMap(([id,r])=>jadwal(r).map(x=>({id,r,x}))).sort((a,b)=>a.x.localeCompare(b.x));

/* ---------- tampilan ---------- */
const fotoCache=Object.create(null),fotoAmbil=new Map();
function kosongkanFoto(){for(const[id,url]of Object.entries(fotoCache)){if(url.startsWith('blob:'))URL.revokeObjectURL(url);delete fotoCache[id]}
  fotoAmbil.clear();album=[];baruUp=[];foto=null;naik=0;$('alb').innerHTML=$('scanPrev').innerHTML='';$('viewImg').removeAttribute('src');$('viewer').classList.remove('show')}
/* foto profil */
const isiProfil=()=>{const f=(S.atur.profil||{}).foto;return f?`<img data-m="${esc(f)}" alt=""${fotoCache[f]?` src="${fotoCache[f]}"`:''}>`:esc(ME?(ME.name||ME.username).trim().charAt(0).toUpperCase():'Rp')};
function renderProfil(){const h=isiProfil(),a=$('meAv');if(a.dataset.h!==h){a.dataset.h=h;a.innerHTML=h}}
function formProfil(){const f=(S.atur.profil||{}).foto;
  dlg(ME?ME.name:'Profil',`<div class="pf"><div class="av">${isiProfil()}</div><label class="fb g" id="pfL"><input type="file" class="sr" id="pfF" accept="image/*">${IMG}<span>${f?'Ganti foto':'Pilih foto'}</span></label></div>${f?hapusB('Hapus foto'):''}`,()=>{});
  dHapus=()=>{put('atur','profil',{});toast('Foto dihapus')};
  $('pfF').addEventListener('change',async e=>{const x=e.target.files[0];if(!x)return;const s=sesi,sub=dSub,L=$('pfL');L.style.pointerEvents='none';L.querySelector('span').textContent='Mengunggah…';
    try{const im=await buka(x),n=Math.min(im.naturalWidth,im.naturalHeight),c=document.createElement('canvas');c.width=c.height=400;c.getContext('2d').drawImage(im,(im.naturalWidth-n)/2,(im.naturalHeight-n)/2,n,n,0,0,400,400);
      const image=c.toDataURL('image/jpeg',.85),{id}=await api('/api/media',{method:'POST',body:JSON.stringify({image})},60000,s);
      if(s.sedangHapus){buangFoto([id]);return}
      fotoCache[id]=image;put('atur','profil',{foto:id});if(sub===dSub)tutup();toast('Foto profil terpasang')}
    catch(err){if(s===sesi){L.style.pointerEvents='';L.querySelector('span').textContent='Pilih foto';toast('Gagal. Cek internet, lalu coba lagi')}}})}
$('meAv').addEventListener('click',()=>{if(ME)formProfil()});
function render(){renderProfil();hitungBayar();renderHome();renderStat();renderHut();renderPaket();renderAkun();renderTarget();renderSelects();check()}
const thumb=f=>`<button type="button" class="tb" data-foto="${esc(f)}" aria-label="Lihat foto"><img data-m="${esc(f)}" alt=""${fotoCache[f]?` src="${fotoCache[f]}"`:''}></button>`;
function txRow(id,t){
  const cls=t.jenis,sign=t.jenis==='in'?'+':t.jenis==='out'?'−':'';
  const dompet=t.jenis==='mv'?nm(t.dari)+' → '+nm(t.ke):t.talang?'Dibayar '+t.talang:nm(t.jenis==='in'?t.ke:t.dari);
  const kat=t.jenis==='mv'?'Pindah uang':(t.kat||'Lainnya'),judul=t.ket||kat,kode=t.kode||t.resi;
  return `<div class="it"><div class="ic ${cls}">${t.jenis==='mv'?'⇄':IC[t.jenis]}</div><button class="t" data-edit="${esc(id)}"><div>${esc(judul)}</div><small>${esc((t.cek&&t.tgl!==today()?tglS(t.tgl)+' · ':'')+(judul===kat?dompet:kat+' · '+dompet))}</small></button>${t.foto?`<button class="x ph" data-foto="${esc(t.foto)}" aria-label="Lihat foto">${IMG}</button>`:''}<span class="n ${t.jml?cls:'mv'}">${t.jml?sign+rp(t.jml):'Rp ?'}</span>
  ${(t.album||[]).length?`<div class="pics" style="--n:${t.album.length}">${t.album.map(f=>thumb(f)).join('')}</div>`:''}
  ${kode?`<button class="kd" data-salin="${esc(kode)}" aria-label="Salin kode ${esc(kode)}"><b>${esc(kode)}</b><i>Salin</i></button>`:''}
  ${t.cek?`<div class="cekb"><button class="mini" data-edit="${esc(id)}">${t.jml?'Ubah':'Isi jumlah'}</button>${t.jml?`<button class="mini g" data-ok="${esc(id)}">Sudah benar</button>`:''}</div>`:''}</div>`}
const daftar=L=>{let h='',c='';for(const[id,t]of L){if(t.tgl!==c){c=t.tgl;h+=`<div class="tgl">${c===today()?'Hari ini':HARI[dt(c).getDay()]+', '+tglS(c)}</div>`}h+=txRow(id,t)}return h};
/* target tabungan: kemajuannya saldo satu dompet, jadi tidak perlu dicatat terpisah */
const targetL=()=>Object.entries(S.atur).filter(([id,g])=>id.startsWith('target-')&&g).sort((a,b)=>(a[1].ts||0)-(b[1].ts||0));
// Rata-rata tambahan bersih per hari selama 90 hari terakhir. null kalau catatannya belum sampai 14 hari.
function laju(ak){const t=today(),a=dt(t);a.setDate(a.getDate()-90);const dari=ymd(a);let n=0,awal=t;
  for(const x of Object.values(S.tx)){if(x.dari!==ak&&x.ke!==ak||!x.tgl||x.tgl>t)continue;
    if(x.tgl<awal)awal=x.tgl;if(x.tgl>dari)n+=(x.ke===ak?1:-1)*n0(x.jml)}
  const h=Math.round((dt(t)-dt(awal<dari?dari:awal))/864e5);return h<14?null:n/h}
function ketTarget(g,ada){const k=n0(g.jml)-ada,o=[];if(k<=0)return['Tercapai'];
  if(g.tgl){const h=Math.round((dt(g.tgl)-dt(today()))/864e5);
    o.push(h<0?`Lewat ${-h} hari dari tenggat ${tglS(g.tgl)}`:h<=31?`Kurang ${rp(k)}, tenggat ${h?h+' hari lagi':'hari ini'}`:`Sisihkan ${rp(Math.ceil(k/(h/30.4375)/1000)*1000)} per bulan sampai ${tglS(g.tgl)}`)}
  const v=laju(g.akun),h=v>0?Math.ceil(k/v):0;
  if(v===null)o.push('Perkiraan tercapai muncul setelah 2 minggu mencatat');
  else if(v<=0)o.push('Saldonya belum bertambah belakangan ini');
  else if(h>3652)o.push('Dengan laju sekarang, lebih dari 10 tahun lagi');
  else{const x=dt(today());x.setDate(x.getDate()+h);o.push(`Perkiraan tercapai ${BULAN[x.getMonth()]} ${x.getFullYear()}`)}
  return o}
function renderTarget(){const b=balances(),L=targetL(),h=L.map(([id,g])=>{const a=S.akun[g.akun],ada=Math.max(0,b[g.akun]||0),p=Math.min(100,Math.floor(ada/Math.max(1,n0(g.jml))*100));
    return`<div class="due tgt"><button type="button" class="t" data-tgt="${esc(id)}"><b>${esc(g.nama)}</b><small>${a?`${rp(ada)} dari ${rp(g.jml)}`:'Dompetnya sudah dihapus. Ketuk untuk memilih lagi'}</small></button>${a&&ada<n0(g.jml)&&akunSorted().length>1?`<button type="button" class="mini g" data-tabung="${esc(g.akun)}">Tabung</button>`:''}
      <div class="tr"><i style="width:${p}%"></i></div>${a?[`${p}% · disimpan di ${esc(a.nama)}`,...ketTarget(g,ada)].map(x=>`<small class="kt">${x}</small>`).join(''):''}</div>`}).join('');
  $('tgtList').innerHTML=h||'<p class="hint">Misalnya HP baru atau dana darurat. Kemajuannya mengikuti saldo dompet yang kamu pilih.</p>';
  $('tgtHome').innerHTML=h?`<div class="card"><b>Target tabungan</b>${h}</div>`:''}
// Uang siap pakai dikurangi tagihan rutin dan hutang yang jatuh sebelum pemasukan rutin berikutnya, dibagi jumlah harinya.
function sisaAman(tot){const t=today(),dt1=s=>{const d=dt(s);d.setDate(d.getDate()-1);return ymd(d)},
    // Dompet tabungan tidak ikut dipakai sehari-hari, kecuali tidak ada dompet lain.
    siap=Object.keys(S.akun).filter(k=>S.akun[k].jenis!=='titip'),tab=siap.filter(k=>targetL().some(([,g])=>g.akun===k)),simpanan=tab.length<siap.length?tab:[],
    b=balances(),sisih=simpanan.reduce((s,k)=>s+Math.max(0,b[k]),0),
    R=Object.values(S.rutin).filter(r=>S.akun[r.akun]?.jenis!=='titip'&&!simpanan.includes(r.akun)),
    masuk=R.filter(r=>r.jenis==='in').flatMap(r=>jadwal(r,tambahBulan(t,2)).filter(x=>x>t).map(x=>({x,nama:r.nama}))).sort((a,b)=>a.x.localeCompare(b.x))[0],
    batas=masuk?.x||tambahBulan(t.slice(0,7)+'-01',1),akhir=dt1(batas);
  const wajib=R.filter(r=>r.jenis==='out').reduce((s,r)=>s+jadwal(r,akhir).length*n0(r.jml),0)
    +hutangArah('aku').reduce((s,[id,d])=>s+(d.tgl&&d.tgl<=akhir?sisa(id,d):0),0);
  return{wajib,sisih,sisa:tot-sisih-wajib,hari:Math.round((dt(batas)-dt(t))/864e5),sampai:masuk?masuk.nama+', '+tglS(batas):'akhir bulan'}}
function renderAman(tot){const a=sisaAman(tot),e=$('aman');e.hidden=!akunSorted().length||tot<=0&&!a.wajib;if(e.hidden)return;
  e.innerHTML=(a.sisa<0?`<b>Kurang ${rp(-a.sisa)}</b>`:`Aman dipakai <b>${rp(Math.floor(a.sisa/a.hari/100)*100)}</b> per hari`)
    +`<small>Sampai ${esc(a.sampai)}${a.wajib?` · sudah dikurangi tagihan dan hutang ${rp(a.wajib)}`:''}${a.sisih?` · tabungan ${rp(a.sisih)} tidak dihitung`:''}</small>`}
function renderHome(){
  const b=balances();let tot=0,tit=0;for(const[id,a]of akunSorted())(a.jenis==='titip'?(tit+=b[id]):(tot+=b[id]));
  $('total').textContent=rp(tot);renderAman(tot);
  const piu=hutangArah('mereka').reduce((s,[id,d])=>s+sisa(id,d),0);
  $('titip').textContent=tit+piu?rp(tit+piu)+' lagi di orang lain':'';
  const m=today().slice(0,7),r=rekap(m),mn=BULAN[+m.slice(5)-1];
  $('tiles').innerHTML=`<div>Masuk ${mn}<b>${rp(r.i)}</b></div><div>Keluar ${mn}<b>${rp(r.o)}</b></div>`;
  $('chips').innerHTML=akunSorted().map(([id,a])=>`<button class="chip" data-ak="${esc(id)}">${esc(a.nama)}<b>${rp(b[id])}</b></button>`).join('');
  // yang menunggu tindakan
  const J=jatuh(),cek=Object.values(S.tx).filter(t=>t.cek).length,lim=new Date();lim.setDate(lim.getDate()+3);
  const H=hutangArah('aku').filter(([id,d])=>sisa(id,d)>0&&d.tgl&&d.tgl<=ymd(lim)).sort((a,b)=>a[1].tgl.localeCompare(b[1].tgl));
  let h='';const baris=(j,k,t)=>`<div class="due"><div class="t"><b>${j}</b><small>${k}</small></div>${t}</div>`;
  if(!akunSorted().length)h+=baris('Uangmu ada di mana?','Cash, ShopeePay, DANA, bank','<button class="mini g" data-mulai>Isi saldo</button>');
  else if(akunSorted().every(([,a])=>!n0(a.awal))&&!Object.values(S.tx).some(t=>t.jenis==='in'))h+=baris('Saldo belum diisi','Ketik uang yang kamu punya sekarang',`<button class="mini g" ${akunSorted().length>1?'data-go="akun"':`data-ak="${esc(akunSorted()[0][0])}"`}>Isi saldo</button>`);
  for(const{id,r,x}of J.slice(0,4))h+=baris(esc(r.nama),`${tglS(x)} · ${r.jenis==='in'?'+':'−'}${rp(r.jml)}`,`<button class="mini" data-lewat="${esc(id)}" data-x="${x}">Lewati</button><button class="mini g" data-rutin="${esc(id)}" data-x="${x}">Catat</button>`);
  for(const[id,d]of H.slice(0,3))h+=baris(esc(d.app),`${tempo(d)} · ${rp(sisa(id,d))}`,`<button class="mini g" data-pay="${esc(id)}">Bayar</button>`);
  if(H.length>3)h+=`<button class="pill more" data-go="hut">${H.length-3} tagihan lagi</button>`;
  for(const x of batasTipis().slice(0,3))h+=baris(`Batas ${esc(x.k)} ${ketBatas(x)}`,`Terpakai ${rp(x.v)} dari ${rp(x.b)} bulan ini`,'<button class="mini" data-lapor>Lihat</button>');
  $('todo').innerHTML=h?`<div class="card">${h}</div>`:'';
  // yang perlu dicek selalu di atas, supaya hasil foto bertanggal lama tidak tersembunyi
  const L=txList(),C=L.filter(([,t])=>t.cek).slice(0,5),R=L.filter(([,t])=>!t.cek).slice(0,Math.max(4,10-C.length));
  $('dayList').innerHTML=L.length?(C.length?`<div class="tgl">Cek hasil foto${cek>5?` (${cek})`:''}</div>`+C.map(([id,t])=>txRow(id,t)).join(''):'')+daftar(R):'<p class="empty">Belum ada catatan</p>';
}
function geser(p,n){if(p.length===4)return String(+p+n);const d=new Date(+p.slice(0,4),+p.slice(5)-1+n,1);return ymd(d).slice(0,7)}
function renderStat(){
  const th=per==='tahun',r=rekap(cur),lama=geser(cur,-1),y=cur.slice(0,4),
    // Periode yang masih berjalan dibandingkan sampai tanggal yang sama, bukan dengan satu periode penuh.
    T=today(),besok=dt(T);besok.setDate(besok.getDate()+1);
  const jalan=T.startsWith(cur)&&ymd(besok).startsWith(cur),k1=jalan?rekap(cur,T):r,r0=rekap(lama,jalan?lama+T.slice(cur.length):undefined);
  $('pT').textContent=th?y:BULAN[+cur.slice(5)-1]+' '+y;
  let bars='',xs='',leg='';
  if(th){const M=[...Array(12)].map((_,k)=>rekap(y+'-'+String(k+1).padStart(2,'0'))),mx=Math.max(1,...M.flatMap(m=>[m.i,m.o]));
    bars=M.map((m,k)=>`<button data-bln="${y}-${String(k+1).padStart(2,'0')}" aria-label="${BULAN[k]}: masuk ${rp(m.i)}, keluar ${rp(m.o)}"><i class="m" style="height:${m.i/mx*100}%"></i><i class="o" style="height:${m.o/mx*100}%"></i></button>`).join('');
    xs=BLN.map(b=>`<span>${b}</span>`).join('');leg='<div class="leg"><span><i style="background:#7cc244"></i>Masuk</span><span><i style="background:light-dark(#ef8a75,#d9664e)"></i>Keluar</span></div>'}
  else{const N=new Date(+y,+cur.slice(5),0).getDate(),V=Array(N+1).fill(0);for(const t of Object.values(S.tx))if(t.jenis==='out'&&!t.netral&&(t.tgl||'').startsWith(cur))V[+t.tgl.slice(8)]+=n0(t.jml);const mx=Math.max(1,...V);
    for(let k=1;k<=N;k++){const x=cur+'-'+String(k).padStart(2,'0');bars+=`<button data-hari="${x}" class="${x===today()?'hi':''}" aria-label="${k}: keluar ${rp(V[k])}"><i style="height:${V[k]/mx*100}%"></i></button>`;xs+=`<span>${k===1||k%5===0?k:''}</span>`}
}
  const lalu=th?'tahun lalu':'bulan lalu',df=k1.o-r0.o;
  $('sum').innerHTML=`<div class="tri"><div><small>Masuk</small><b style="color:var(--in)">${rp(r.i)}</b></div><div><small>Keluar</small><b style="color:var(--out)">${rp(r.o)}</b></div><div><small>Selisih</small><b>${rp(r.i-r.o)}</b></div></div>
  ${r0.o?`<p class="cmp">${jalan?'Sampai '+(th?tglS(T):'tanggal '+ +T.slice(8))+', keluar ':'Keluar '}${df===0?'sama dengan ':rp(Math.abs(df))+(df>0?' lebih banyak dari ':' lebih sedikit dari ')}${lalu}</p>`:''}<div class="ch">${bars}</div><div class="chx">${xs}</div>${leg}`;
  const B=th?{}:(S.atur.batas||{}),ks=[...new Set([...Object.keys(r.c),...Object.keys(B).filter(k=>B[k])])].sort((a,b)=>(r.c[b]||0)-(r.c[a]||0)),cm=Math.max(1,...Object.values(r.c));
  const banding=k=>{const d=(k1.c[k]||0)-(r0.c[k]||0);return r0.o&&d?`<small class="bd">${d>0?'Naik':'Turun'} ${rp(Math.abs(d))} dari ${lalu}</small>`:''};
  $('catT').textContent='Pengeluaran per kategori';
  $('cats2').innerHTML=(ks.length?ks.map(k=>{const v=r.c[k]||0,b=n0(B[k]),q=b?v/b:v/cm;return`<button class="catr${b&&v>b?' over':b&&q>=.8?' near':''}" data-batas="${esc(k)}"${th?' disabled':''}><div class="h"><span>${esc(k)}</span><span>${rp(v)}</span></div><div class="tr"><i style="width:${Math.min(100,q*100)}%"></i></div>${b?`<small>${v>b?'Lewat '+rp(v-b)+' dari batas ':'Sisa '+rp(b-v)+' dari batas '}${rp(b)}</small>`:''}${banding(k)}</button>`}).join(''):'<p class="hint">Belum ada pengeluaran</p>')+(th?'':'<button type="button" class="pill more" data-batas="">+ Batas belanja</button>');
  renderRiw();
}
const FIL={semua:['Semua',()=>1],cek:['Perlu dicek',t=>t.cek],kode:['Ada kode',t=>t.kode||t.resi],foto:['Ada foto',t=>rujukan(t).length]};
function renderRiw(){
  $('fil').innerHTML=Object.entries(FIL).map(([k,[n]])=>`<button class="pill${k===filt?' on':''}" data-fil="${k}">${n}</button>`).join('')+(hariF?`<button class="pill on" data-hari="">${tglS(hariF)} ×</button>`:'');
  const q=$('q').value.trim().toLowerCase(),qd=/^(rp)?[\d.\s]+$/i.test(q)?q.replace(/\D/g,''):'',luas=q||filt!=='semua';
  const L=txList().filter(([,t])=>FIL[filt][1](t)&&(!hariF||t.tgl===hariF)&&(luas||(t.tgl||'').startsWith(cur))&&(!q||[t.kode,t.resi,t.ket,t.kat,t.sumber,t.talang||nm(t.dari||t.ke)].some(x=>String(x||'').toLowerCase().includes(q))||(qd&&String(t.jml).startsWith(qd))));
  $('riwT').textContent=luas?'Hasil':'Riwayat';
  const o=L.reduce((s,[,t])=>s+(t.jenis==='out'?n0(t.jml):0),0);$('allN').textContent=L.length+' catatan'+(luas&&o?' · keluar '+rp(o):'');
  let h=L.length?daftar(L.slice(0,showN)):`<p class="empty">${luas||hariF?'Tidak ada yang cocok':'Belum ada catatan'}</p>`;
  if(L.length>showN)h+='<button class="pill more" id="moreB">Tampilkan lebih banyak</button>';
  $('riw').innerHTML=h;
}
function tempo(d){if(!d.tgl)return'Tanpa jatuh tempo';const k=Math.round((dt(d.tgl)-dt(today()))/864e5);return k<0?`Lewat ${-k} hari`:k===0?'Jatuh tempo hari ini':`${k} hari lagi`}
function renderHut(){
  const aku=hutV==='aku',list=hutangArah(hutV).sort((a,b)=>(sisa(...a)?0:1)-(sisa(...b)?0:1)||(a[1].tgl||'9').localeCompare(b[1].tgl||'9'));
  for(const b of $('hutSeg').children)b.classList.toggle('on',b.dataset.h===hutV);
  $('addHut').textContent=aku?'+ Tambah hutang':'+ Tambah pinjaman';
  if(!list.length){$('hutBox').innerHTML=`<p class="empty">${aku?'Tidak ada hutang':'Tidak ada yang meminjam'}</p>`;return}
  const all=list.reduce((s,[,d])=>s+n0(d.jml),0),ss=list.reduce((s,[id,d])=>s+sisa(id,d),0),perA={};
  for(const[id,d]of list)if(sisa(id,d))perA[d.app]=(perA[d.app]||0)+sisa(id,d);
  let h=`<div class="card dhero"><div class="lab">${aku?'Sisa hutang':'Belum dikembalikan'}</div><b>${rp(ss)}</b><small>${Object.entries(perA).map(([a,n])=>esc(a)+' '+rp(n)).join(' · ')||'Semua lunas'}</small><div class="prog"><i style="width:${all?(all-ss)/all*100:0}%"></i></div><small>${rp(all-ss)} dari ${rp(all)} sudah dibayar</small></div>`;
  if(aku)for(const a of new Set(list.filter(([,d])=>d.paket).map(([,d])=>d.app))){const L=hutKe(a);if(L.length>1)h+=`<button type="button" class="save" data-psemua="${esc(a)}">Bayar semua ke ${esc(a)} ${rp(L.reduce((s,x)=>s+sisa(...x),0))}</button>`}
  for(const[id,d]of list){const s=sisa(id,d),x=d.tgl?dt(d.tgl):null,soon=s&&d.tgl&&(dt(d.tgl)-dt(today()))/864e5<=7;
    h+=`<div class="debt${s?'':' paid'}${soon?' soon':''}"><div class="d">${x?x.getDate()+`<small>${BLN[x.getMonth()]}</small>`:'–'}</div>
    <button class="t" data-hut="${esc(id)}"><div>${esc(d.app)}</div><small>${esc(d.ket?d.ket+' · ':'')}${s?tempo(d):'Lunas'}${d.cek?' · cek tanggalnya':''}</small></button>
    <span class="n">${rp(s||d.jml)}</span>${s?`<button class="pay" data-pay="${esc(id)}">${aku?'Bayar':'Terima'}</button>`:''}
    ${d.kode?`<button class="kd" data-salin="${esc(d.kode)}"><b>${esc(d.kode)}</b><i>Salin</i></button>`:''}</div>`}
  $('hutBox').innerHTML=h;
}
function renderAkun(){
  const b=balances();
  $('akunList').innerHTML=akunSorted().map(([id,a])=>`<button type="button" class="ln lnb" data-ak="${esc(id)}"><span class="t"><b>${esc(a.nama)}</b>${a.jenis==='titip'?'<small>Dititip ke orang</small>':''}</span><b>${rp(b[id])}</b></button>`).join('');
  $('rutList').innerHTML=Object.entries(S.rutin).map(([id,r])=>`<button type="button" class="ln lnb" data-rut="${esc(id)}"><span class="t"><b>${esc(r.nama)}</b><small>${r.tiap==='minggu'?'Tiap '+HARI[n0(r.hari)]:'Tiap tanggal '+esc(r.hari)}</small></span><b>${r.jenis==='in'?'+':'−'}${rp(r.jml)}</b></button>`).join('');
  const k=S.atur.kategori||{};
  $('katList').innerHTML=['out','in'].map(j=>`<p class="jd">${j==='out'?'Keluar':'Masuk'}</p><div class="quick">${kats(j).map(c=>(k[j]||[]).includes(c)?`<button class="pill on" data-hk="${j}" data-k="${esc(c)}" aria-label="Hapus kategori ${esc(c)}">${esc(c)} ×</button>`:`<span class="pill" style="display:inline-flex;align-items:center;cursor:default">${esc(c)}</span>`).join('')}<button class="pill" data-tk="${j}">+ Baru</button></div>`).join('');
}
const optAkun=v=>akunSorted().map(([id,a])=>`<option value="${esc(id)}"${id===v?' selected':''}>${esc(a.nama)}</option>`).join('');
function renderSelects(){
  for(const s of['from','to']){const el=$(s),v=el.value;el.innerHTML=optAkun(v)}
  if(type==='mv'&&$('to').value===$('from').value)for(const x of $('to').options)if(x.value!==$('from').value){$('to').value=x.value;break}}

/* ---------- paket COD ---------- */
// Paket belum menyentuh saldo. Begitu sampai: jadi pengeluaran, dan kalau dibayar orang lain sekaligus jadi hutang.
const PKI='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 3 4 7v10l8 4 8-4V7zM4 7l8 4 8-4M12 11v10"/></svg>';
const rentang=(a,b)=>!a?'':!b||a===b?tglS(a):a.slice(0,7)===b.slice(0,7)?dt(a).getDate()+'–'+tglS(b):tglS(a)+' – '+tglS(b);
const pakJalan=()=>Object.entries(S.paket).filter(([,p])=>!p.sampai).sort((a,b)=>(a[1].est1||'9').localeCompare(b[1].est1||'9')||(a[1].ts||0)-(b[1].ts||0));
const pakSampai=()=>Object.entries(S.paket).filter(([,p])=>p.sampai).sort((a,b)=>b[1].sampai.localeCompare(a[1].sampai)||(b[1].ts||0)-(a[1].ts||0));
const telat=p=>!p.sampai&&p.est2?Math.round((dt(today())-dt(p.est2))/864e5):0;
const pakJml=p=>n0((S.tx[p.tx]||p).jml);
const pakBayar=p=>{const t=S.tx[p.tx];return p.talang||(t&&t.dari?nm(t.dari):'')};
function pakRow(id,p){const k=telat(p),s=p.sampai?`Sampai ${tglS(p.sampai)}${pakBayar(p)?' · dibayar '+pakBayar(p):''}`:k>0?`Telat ${k} hari dari perkiraan`:p.est1?'Tiba '+rentang(p.est1,p.est2):'Perkiraan tiba belum diisi';
  return `<div class="it"><div class="ic pk">${PKI}</div><button class="t" data-pak="${esc(id)}"><div>${esc(p.nama)}</div><small${k>0?' class="telat"':''}>${esc(s)}</small></button><span class="n mv">${pakJml(p)?rp(pakJml(p)):'Rp ?'}</span>${p.sampai?'':`<div class="cekb"><button class="mini g" data-psampai="${esc(id)}">Sudah sampai</button></div>`}</div>`}
function renderPaket(){const J=pakJalan(),D=pakSampai();
  $('pakHome').innerHTML=J.length||D.length?`<div class="sec"><b>Paket COD</b><button type="button" data-go="paket">Lihat semua</button></div>`+J.slice(0,3).map(x=>pakRow(...x)).join(''):'';
  $('pakBox').innerHTML=(J.length?'<div class="tgl">Di jalan</div>'+J.map(x=>pakRow(...x)).join(''):'')+(D.length?'<div class="tgl">Sudah sampai</div>'+D.map(x=>pakRow(...x)).join(''):'')||'<p class="empty">Belum ada paket</p>'}
const inTgl=(n,v,l)=>`<input type="date" name="${n}" value="${esc(v||'')}" aria-label="${l}">`;
function formPaket(id,isi){const p=id?S.paket[id]:null,q=p||isi||{};if(id&&!p)return;if(p&&p.sampai)return infoPaket(id);
  dlg(p?'Ubah paket':'Paket COD',(p?'':$('fotoForm').innerHTML.replace(/fotoIn/g,'paketIn').replace('Foto struk','Foto pesanan'))
    +F('Barang',inp('nama',q.nama,'Sepatu, casing HP','required maxlength="60"'))+F('Harga yang dibayar',inRp('jml',q.jml))+F('Dipesan',inTgl('pesan',q.pesan||today(),'Tanggal pesan'))
    +`<div class="row"><label class="f">Perkiraan tiba${inTgl('est1',q.est1,'Perkiraan tiba paling cepat')}</label><label class="f">Sampai tanggal${inTgl('est2',q.est2,'Perkiraan tiba paling lambat')}</label></div>`
    +F('Kode pesanan atau resi',inp('kode',q.kode||q.resi,'','maxlength="40" autocapitalize="characters"'))+(p?.foto?`<button type="button" class="pill more" data-foto="${esc(p.foto)}">Lihat foto</button>`:'')+simpan()+(p?hapusB():''),
    v=>{const nama=v.nama.trim(),kode=v.kode.trim().toUpperCase(),a=v.est1||v.est2,b=v.est2||v.est1;if(!nama)return'Isi nama barangnya';if(a&&a>b)return'Tanggal perkiraan terbalik';if(a&&v.pesan&&b<v.pesan)return'Perkiraan tiba lebih awal dari tanggal pesan';
      const lama=q.kode||q.resi||'';if(kode&&kode!==lama&&(Object.entries(S.paket).some(([k,x])=>k!==id&&(x.kode===kode||x.resi===kode))||kodeSama(kode,'out')))return'Kode ini sudah pernah dicatat';
      const x={...(p||{ts:Date.now()}),nama,jml:digit(v.jml),pesan:v.pesan||today(),est1:a,est2:b};
      if(kode!==lama){if(q.kode||!q.resi)x.kode=kode;else x.resi=kode}for(const k of['kode','resi'])if(!x[k])delete x[k];
      put('paket',id||'p'+uid(),x);if(!p)go('home');toast('Tersimpan')});
  dHapus=()=>{del('paket',id);toast('Paket dihapus',()=>put('paket',id,p))}}
function infoPaket(id){const p=S.paket[id],b=(k,v)=>v?`<div class="ln"><span class="t">${esc(k)}</span><b>${esc(v)}</b></div>`:'',d=S.hutang[p.hut];
  dlg(p.nama,b('Harga',rp(pakJml(p)))+b('Dipesan',p.pesan&&tglS(p.pesan))+b('Perkiraan tiba',rentang(p.est1,p.est2))+b('Sampai',tglS(p.sampai))+b('Dibayar',pakBayar(p))+(d?b('Hutang ke '+d.app,sisa(p.hut,d)?'Sisa '+rp(sisa(p.hut,d)):'Lunas'):'')
    +(p.kode||p.resi?`<button type="button" class="kd" data-salin="${esc(p.kode||p.resi)}"><b>${esc(p.kode||p.resi)}</b><i>Salin</i></button>`:'')+(p.foto?`<button type="button" class="pill more" data-foto="${esc(p.foto)}">Lihat foto</button>`:'')
    +(d&&sisa(p.hut,d)?`<button type="button" class="save" data-pay="${esc(p.hut)}">Bayar hutang</button>`:'')+hapusB('Batalkan, belum sampai'),()=>{});
  dHapus=()=>{if(d&&dibayar(p.hut,d))return toast('Hutangnya sudah dibayar. Batalkan pembayarannya dulu');
    const o=[{col:'paket',id,obj:belumSampai(p)}],u=[{col:'paket',id,obj:p}];if(S.tx[p.tx]){o.push({col:'tx',id:p.tx,obj:null});u.push({col:'tx',id:p.tx,obj:S.tx[p.tx]})}if(d){o.push({col:'hutang',id:p.hut,obj:null});u.push({col:'hutang',id:p.hut,obj:d})}
    ops(o);toast('Paket kembali di jalan',()=>ops(u))}}
function belumSampai(p){const x={...p};for(const k of['sampai','tx','hut','talang'])delete x[k];return x}
const orang=()=>{const L=['Kakak'];for(const p of Object.values(S.paket))if(p.talang&&!L.some(x=>x.toLowerCase()===p.talang.toLowerCase()))L.push(p.talang);return L};
function formSampai(id){const p=S.paket[id];if(!p||p.sampai)return;siapAkun();
  const v0=ls.get(prefDompet('paket'),''),o=[...akunSorted().map(([k,a])=>['a|'+k,a.nama]),...orang().map(n=>['o|'+n,n+' (jadi hutangku)']),['baru','Orang lain (jadi hutangku)']];
  dlg(p.nama+' sampai',F('Harga yang dibayar',inRp('jml',p.jml))+F('Dibayar pakai',pilih('b',o,o.some(([k])=>k===v0)?v0:'a|'+terakhir('out')))+`<div id="pNm" hidden>${F('Nama orangnya',inp('nm','','Ibu, Andi','maxlength="40"'))}</div>`+F('Tanggal sampai',inTgl('tgl',today(),'Tanggal sampai'))+simpan('Sudah sampai'),
    v=>{const n=digit(v.jml),tgl=v.tgl||today();if(!n)return'Isi harganya';let siapa='';
      if(v.b==='baru'){siapa=v.nm.trim();if(!siapa)return'Isi nama orangnya';siapa=orang().find(x=>x.toLowerCase()===siapa.toLowerCase())||siapa}else if(v.b[0]==='o')siapa=v.b.slice(2);
      const tx=uid(),t={jenis:'out',jml:n,tgl,kat:'Belanja',ket:p.nama,paket:id,ts:Date.now()},x={...p,jml:n,sampai:tgl,tx},L=[];for(const k of['kode','resi','sumber','foto'])if(p[k])t[k]=p[k];
      if(siapa){x.hut='h'+uid();x.talang=t.talang=siapa;
        // "pokok": belanjanya sudah dihitung sekarang, jadi saat hutang dibayar hanya saldo yang berkurang.
        const d={app:siapa,jml:n,tgl:'',ket:p.nama,pokok:true,paket:id,ts:Date.now()};L.push({col:'hutang',id:x.hut,obj:d})}
      else t.dari=v.b.slice(2);
      const batal=[{col:'paket',id,obj:p},{col:'tx',id:tx,obj:null},...(siapa?[{col:'hutang',id:x.hut,obj:null}]:[])];
      ls.set(prefDompet('paket'),siapa?'o|'+siapa:v.b);ops([{col:'tx',id:tx,obj:t},...L,{col:'paket',id,obj:x}]);toast(siapa?`Hutang ke ${siapa} ${rp(n)}`:'Tercatat '+rp(n),()=>ops(batal))})}
$('dF').addEventListener('change',e=>{if(e.target.name==='b'&&$('pNm')){$('pNm').hidden=e.target.value!=='baru'}else if(e.target.classList.contains('paketIn')){const fs=[...e.target.files];if(fs.length){tutup();prosesFoto(fs,true)}}});
// Lunasi beberapa hutang ke orang yang sama sekaligus, dari yang paling lama. Boleh sebagian.
const hutKe=app=>hutangArah('aku').filter(([id,d])=>d.app.toLowerCase()===app.toLowerCase()&&sisa(id,d)>0).sort((a,b)=>(a[1].tgl||'').localeCompare(b[1].tgl||'')||(a[1].ts||0)-(b[1].ts||0)||a[0].localeCompare(b[0]));
function formBayarSemua(app){const L=hutKe(app),tot=L.reduce((s,x)=>s+sisa(...x),0);if(!tot)return;
  dlg('Bayar '+app,F('Jumlah',inRp('n',tot))+F('Bayar pakai',`<select name="akun">${optAkun(terakhir('out'))}</select>`)+F('Tanggal',inTgl('tgl',today(),'Tanggal bayar'))+simpan('Bayar'),
    v=>{let n=digit(v.n);const bayar=n;if(!n)return'Isi jumlahnya';if(n>tot)return'Lebih besar dari sisa '+rp(tot);if(!v.akun)return'Pilih dompetnya';const o=[];
      for(const[id,d]of L){const k=Math.min(n,sisa(id,d));if(!k)break;n-=k;const t={jenis:'out',jml:k,tgl:v.tgl||today(),dari:v.akun,kat:'Cicilan',ket:d.app+(d.ket?' – '+d.ket:''),hut:id,ts:Date.now()+o.length};if(d.pokok)t.netral=true;o.push({col:'tx',id:uid()+o.length,obj:t})}
      ops(o);toast(bayar===tot?'Lunas':'Tercatat, sisa '+rp(tot-bayar),()=>ops(o.map(x=>({...x,obj:null}))))})}

/* ---------- navigasi ---------- */
function go(v){for(const k of['home','stat','hut','akun','paket'])$('v-'+k).hidden=k!==v;
  for(const b of document.querySelectorAll('nav [data-v]'))b.classList.toggle('on',b.dataset.v===(v==='paket'?'home':v));scrollTo(0,0)}
document.querySelector('nav').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(b)go(b.dataset.v)});
const setPer=(p,c)=>{per=p;cur=c;hariF='';showN=30;for(const b of $('perSeg').children)b.classList.toggle('on',b.dataset.p===p);renderStat()};
$('perSeg').addEventListener('click',e=>{const b=e.target.closest('button');if(b)setPer(b.dataset.p,b.dataset.p==='tahun'?cur.slice(0,4):cur.length===4?(cur===today().slice(0,4)?today().slice(0,7):cur+'-01'):cur)});
$('pPrev').addEventListener('click',()=>setPer(per,geser(cur,-1)));$('pNext').addEventListener('click',()=>setPer(per,geser(cur,1)));
$('q').addEventListener('input',()=>{showN=30;renderRiw()});

/* ---------- catat cepat lewat teks ---------- */
// iOS di bawah 16.4 tidak mengenal (?<!…). Sebagai literal, satu saja membuat seluruh app.js gagal dimuat.
let RX=null;try{RX={jml:new RegExp(String.raw`(?<![\p{L}\d.,])(rp\.?\s*)?(\d{1,3}(?:[.,]\d{3})+|\d+(?:[.,]\d+)?)(?:\s*(rb|ribu|k|jt|juta))?(?:\s*(\d{1,3})\s*(?:rb|ribu))?(?![\p{L}\d]|[.,]\d)`,'giu'),
  isi:new RegExp(String.raw`(?<!\p{L})(?:top\s?up|isi\s+saldo|isi|tarik)\s*$`,'iu'),
  pindah:new RegExp(String.raw`(?<!\p{L})(?:pindah(?:kan|in)?|transfer|tf|top\s?up|isi\s+saldo|tarik\s+tunai|setor|nabung|tabung)(?!\p{L})`,'iu')}}catch(e){}
const KATA=x=>new RegExp('(?<![\\p{L}\\d])(?:'+x+')(?![\\p{L}\\d])','iu'),ESC=x=>x.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
const SLANG={goceng:5e3,ceban:1e4,noban:2e4,gocap:5e4,cepek:1e5,sejuta:1e6},KALI={rb:1e3,ribu:1e3,k:1e3,jt:1e6,juta:1e6};
const BLNRE='jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|juni?|juli?|agu(?:stus)?|agt|sep(?:t|tember)?|okt(?:ober)?|nov(?:ember)?|des(?:ember)?';
// Mengembalikan [tanggal, teks tanpa tanggalnya]. Tanggal tanpa tahun selalu yang terakhir lewat.
function tglTeks(s){const t=today(),maju=n=>{const d=dt(t);d.setDate(d.getDate()+n);return ymd(d)},
    sah=(y,m,d)=>{const x=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;return ymd(dt(x))===x?x:''};
  const pola=[
    ['kemar[ie]n\\s+(?:lusa|dulu)',()=>maju(-2)],
    [`(?:hari\\s+)(${HARI.join('|')}|jum'at)(?:\\s+(?:lalu|kemar[ie]n))?|(${HARI.join('|')}|jum'at)\\s+(?:lalu|kemar[ie]n)`,m=>{const h=HARI.findIndex(x=>x.toLowerCase()===(m[1]||m[2]).toLowerCase().replace("'",''));return maju(-((dt(t).getDay()-h+7)%7||7))}],
    ['(\\d{1,3})\\s+hari\\s+(?:yang\\s+|yg\\s+)?lalu',m=>maju(-m[1])],
    ['kemar[ie]n|tadi\\s+malam|semalam',()=>maju(-1)],
    ['hari\\s+ini|tadi(?:\\s+(?:pagi|siang|sore))?|barusan',()=>t],
    [`(?:tgl\\.?|tanggal)?\\s*(\\d{1,2})\\s+(${BLNRE})(?:\\s+(20\\d\\d))?`,m=>{const b=BLN.findIndex(x=>x.toLowerCase()===m[2].slice(0,3).toLowerCase().replace('agt','agu'))+1,y=+t.slice(0,4);if(m[3])return sah(m[3],b,m[1]);const x=sah(y,b,m[1]);return x&&x<=t?x:sah(y-1,b,m[1])}],
    ['(?:tgl\\.?|tanggal)\\s*(\\d{1,2})[/-](\\d{1,2})',m=>{const y=+t.slice(0,4),x=sah(y,m[2],m[1]);return x&&x<=t?x:sah(y-1,m[2],m[1])}],
    ['(?:tgl\\.?|tanggal)\\s*(\\d{1,2})',m=>{const x=sah(...t.slice(0,7).split('-'),m[1]);return x&&x<=t?x:sah(...tambahBulan(t.slice(0,7)+'-01',-1).slice(0,7).split('-'),m[1])}]];
  for(const[p,f]of pola){const m=s.match(KATA(p)),x=m&&f(m);if(x)return[x,s.slice(0,m.index)+' '+s.slice(m.index+m[0].length)]}
  return['',s]}
// Jumlah bertanda (15rb, Rp, 15.000) menang atas angka polos; "2 ayam" atau "5kg" tidak dianggap uang.
function jmlTeks(s){const C=[],tambah=(m,n,kuat)=>{n=Math.round(n);if(n>0&&n<1e12)C.push({n,kuat,i:m.index,l:m[0].length})};
  for(const m of s.matchAll(RX.jml)){
    const u=m[3]?.toLowerCase(),titik=/^\d{1,3}([.,]\d{3})+$/.test(m[2]),bulat=+m[2].replace(/\D/g,''),desimal=+m[2].replace(',','.');
    if(m[4]&&KALI[u]!==1e6)continue;
    if(u)tambah(m,(KALI[u]===1e6&&!isNaN(desimal)||!titik?desimal:bulat)*KALI[u]+(m[4]?m[4]*1e3:0),1);
    else if(m[1]||titik)tambah(m,titik?bulat:Math.floor(desimal),1);
    else if(/^[1-9]\d{2,8}$/.test(m[2]))tambah(m,bulat,0)}
  for(const[k,n]of Object.entries(SLANG)){const m=s.match(KATA(k));if(m)tambah(m,n,1)}
  const x=C.sort((a,b)=>b.kuat-a.kuat||b.n-a.n)[0];
  return x?[x.n,s.slice(0,x.i).replace(/\+\s*$/,'')+' '+s.slice(x.i+x.l)]:[0,s]}
const UMUMK=new Set(['bank','dompet','uang','rekening','tabungan','saldo','kartu']),DEPAN='pakai|pake|pk|lewat|via|dari|di|ke';
// Dompet yang disebut, dengan kata depannya. Kata yang cocok dengan dua dompet diabaikan.
function dompetTeks(s){const L=akunSorted(),nama=new Map(),tambah=(k,id)=>nama.set(k,nama.has(k)&&nama.get(k)!==id?'':id);
  for(const[id,a]of L){const n=String(a.nama||'').toLowerCase().trim();if(!n)continue;tambah(n,id);
    for(const w of n.split(/\s+/))if(w!==n&&w.length>2&&!UMUMK.has(w))tambah(w,id);
    if(/^(cash|tunai|dompet)$/.test(n))for(const w of['cash','tunai'])if(w!==n)tambah(w,id);
    if(/^shopee\s?pay$/.test(n))tambah('spay',id)}
  const out=[],awal=s;
  for(const[k,id]of[...nama].sort((a,b)=>b[0].length-a[0].length)){if(!id||out.some(x=>x.id===id))continue;
    // Uang yang dititip ke orang sering memakai nama orang, jadi harus ada kata depannya.
    const titip=S.akun[id].jenis==='titip',m=s.match(KATA(`(?:(${DEPAN})\\s+)${titip?'':'?'}${k.split(/\s+/).map(ESC).join('\\s*')}`));
    if(m){out.push({id,depan:(m[1]||'').toLowerCase(),i:m.index});s=s.slice(0,m.index)+' '.repeat(m[0].length)+s.slice(m.index+m[0].length)}}
  return{L:out.sort((a,b)=>a.i-b.i),sisa:s,awal}}
const MASUK=/^\s*(?:\+|(?:gaji(?:an)?|terima|dapa?et?|dapat|(?:uang\s+)?masuk|uang\s+mingguan|bonus|thr|refund|cashback|komisi|kiriman|dikasih|dikirim|jual|(?:transfer|tf)\s+dari)(?!\p{L}))/iu;
const ABAI=new Set(['bayar','beli','buat','untuk','dan','yang','sama','dari','uang']);
// Kategori dari catatan sebelumnya, lalu nama kategori di teks, lalu kamus pembaca struk.
function katTeks(j,ket){const K=kats(j),q=ket.toLowerCase().trim(),kata=x=>new Set(String(x||'').toLowerCase().split(/[^\p{L}\d]+/u).filter(w=>w.length>2&&!ABAI.has(w))),W=kata(q);
  if(!q)return'';const nilai={};let top=0;
  for(const t of Object.values(S.tx)){if(t.jenis!==j||t.netral||t.hut||!K.includes(t.kat))continue;
    const k=String(t.ket||'').toLowerCase().trim();let n=k===q?99:0;if(!n)for(const w of kata(k))if(W.has(w))n++;
    if(!n||n<top)continue;if(n>top){top=n;for(const x in nilai)delete nilai[x]}
    nilai[t.kat]=(nilai[t.kat]||0)+1}
  const biasa=Object.entries(nilai).sort((a,b)=>b[1]-a[1])[0]?.[0];
  if(top>=99)return biasa;
  const sebut=K.find(k=>KATA(ESC(k)).test(q));if(sebut||biasa)return sebut||biasa;
  const kamus=j==='out'&&globalThis.parseStruk?.(q,today()).kategori;return K.includes(kamus)?kamus:'Lainnya'}
function bacaCepat(teks){let[tgl,s]=tglTeks(' '+teks.replace(/\s+/g,' ')+' ');const plus=/^\s*\+/.test(s);let jml;[jml,s]=jmlTeks(s);
  const d=dompetTeks(s),[a,b]=d.L,o={jenis:plus||MASUK.test(s)?'in':'out',jml,tgl,dari:'',ke:'',ket:''};
  if(a&&b&&(b.depan==='ke'||a.depan==='ke'||RX.pindah.test(s))){o.jenis='mv';const ke=d.L.find(x=>x.depan==='ke')||d.L.find(x=>RX.isi.test(s.slice(0,x.i)))||(a.depan==='dari'?b:b.depan==='dari'?a:b);o.ke=ke.id;o.dari=(ke===a?b:a).id}
  else if(a&&akunSorted().length>1&&(a.depan==='ke'&&RX.pindah.test(s)||RX.isi.test(s.slice(0,a.i)))){o.jenis='mv';o.ke=a.id}
  else if(a)o.dari=d.L.at(-1).id;
  if(o.jenis!=='mv')o.ket=d.sisa.replace(/\s+/g,' ').replace(/^[\s+,.;:-]+|[\s+,;:-]+$/g,'').slice(0,80);
  return o}
// Kolom yang sudah diubah sendiri oleh pengguna tidak ditimpa teks.
let otom={};
const isiForm=()=>({type,amount,ket:$('note').value,tgl:$('tgl').value,from:$('from').value,to:$('to').value,cat});
function terapCepat(){if(!RX)return;const r=bacaCepat($('cepat').value),kini=isiForm(),sama=k=>kini[k]===otom[k];
  const j=sama('type')?r.jenis:type,ket=sama('ket')?r.ket:kini.ket,bebasKat=sama('cat')||!sama('type')&&cat===kats(type)[0];
  setType(j,j==='mv'?'':bebasKat?katTeks(j,ket)||kats(j)[0]:kats(j).includes(cat)?cat:undefined);
  if(sama('amount'))setAmt(r.jml);$('note').value=ket;
  if(sama('tgl')){$('tgl').value=r.tgl||today();if(r.tgl&&r.tgl!==today())$('lain').open=true}
  const lain=x=>akunSorted().find(([k])=>k!==x)?.[0]||'';
  if(sama('from'))$('from').value=r.dari||terakhir(j);
  if(j==='mv'){if(sama('to')&&r.ke)$('to').value=r.ke;
    if($('from').value===$('to').value){if(r.dari&&!r.ke)$('to').value=lain($('from').value);else $('from').value=lain($('to').value)}}
  check();const baru=isiForm();for(const k in baru)if(sama(k)||k==='cat'&&bebasKat)otom[k]=baru[k]}
$('cepat').addEventListener('input',terapCepat);
$('cepat').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();$('cepat').blur?.()}});

/* ---------- form catat ---------- */
// Akun baru yang masih kosong langsung bisa dipakai: tiga akun umum dibuat dengan saldo 0.
function siapAkun(){if(akunSorted().length)return;
  ops([['cash','Cash'],['shopeepay','ShopeePay'],['dana','DANA']].map(([id,nama],k)=>({col:'akun',id,obj:{nama,awal:0,jenis:'uang',urut:k+1}})))}
const terakhir=j=>{const v=ls.get(prefDompet(j));return S.akun[v]?v:akunSorted()[0]?.[0]||''};
function setType(t,k){type=t;for(const b of $('seg').children)b.classList.toggle('on',b.dataset.t===t);
  const K=kats(t);if(k&&!K.includes(k))K.unshift(k);cat=k||K[0]||'';$('toBox').hidden=t!=='mv';$('fromL').textContent=t==='in'?'Masuk ke':t==='mv'?'Dari':'Bayar dari';$('noteBox').hidden=t==='mv';
  $('cats').innerHTML=K.map(c=>`<button type="button" class="pill${c===cat?' on':''}" data-c="${esc(c)}">${esc(c)}</button>`).join('')+(t==='mv'?'':`<button type="button" class="pill" data-tk="${t}">+ Baru</button>`);
  $('save').textContent=t==='mv'&&!editId?'Pindahkan':'Simpan';renderSelects();check()}
function check(){$('save').disabled=!(!naik&&amount>0&&$('from').value&&(type!=='mv'||($('to').value&&$('to').value!==$('from').value)))}
function setAmt(n){amount=Math.max(0,Math.round(n));$('amt').value=amount?ang(amount):'';check()}
function openAdd(id){
  const t=id?S.tx[id]:null;if(id&&!t)return;if(t?.bagiDari&&S.tx[t.bagiDari])return lihatBagi(t.bagiDari);if(t?.talang&&S.paket[t.paket])return infoPaket(t.paket);
  siapAkun();
  editId=id||null;foto=t?.foto||null;$('fotoForm').hidden=!!t;$('addT').textContent=t?'Ubah':'Catat';$('lain').open=!!(t&&(t.kode||t.resi||t.tgl!==today()));$('delB').hidden=!t;$('seg').hidden=!!(t&&(t.hut||t.netral||t.paket||bagian(id).pinjam));$('segP').hidden=!!t;$('seg').classList.toggle('tiga',!!t);
  setType(t?t.jenis:'out',t?.kat);setAmt(t?n0(t.jml):0);
  $('from').value=t?(t.jenis==='in'?t.ke:t.dari)||'':terakhir('out');if(t?.jenis==='mv')$('to').value=t.ke;
  $('tgl').value=t?t.tgl:today();$('note').value=t?.ket||'';$('kode').value=t?.kode||'';$('kodeC').hidden=!t?.kode;
  $('resiT').hidden=!t?.resi;$('resiT').textContent=t?.resi?'Resi '+t.resi:'';
  album=[...(t?.album||[])];baruUp=[];gambarAlbum();
  $('scanPrev').hidden=!foto;if(foto){$('scanPrev').innerHTML=`<button type="button" class="mini" data-foto="${esc(foto)}">Lihat foto</button>`}
  $('cepatBox').hidden=!!t||!RX;$('cepat').value='';$('bagiB').hidden=!(t&&bisaBagi(t));$('bagiB').textContent=t&&bagian(id).pinjam?'Lihat pembagian':'Bagi tagihan';check();otom=isiForm();$('addOv').classList.add('show');if(!t||!t.jml)setTimeout(()=>$('amt').focus(),50)}
function closeAdd(){$('addOv').classList.remove('show');editId=null;buangFoto(baruUp);baruUp=[]}
/* foto kenangan: tidak dibaca, hanya ditampilkan */
// Foto unggahan yang tidak jadi dipakai. Foto yang dilepas dari catatan diurus ops(); keduanya baru dihapus kalau server tidak lagi merujuknya.
const MAKS=3,buangFoto=l=>{if(!l.length||!sesi.u)return;for(const id of l)simpanKunci(prefFoto(sesi)+id,1);flush()};
let naik=0;
function gambarAlbum(){$('alb').innerHTML=album.map(f=>`<div class="w">${thumb(f)}<button type="button" class="x" data-bf="${esc(f)}" aria-label="Hapus foto">×</button></div>`).join('')
  +(naik?'<div class="plus'+(album.length?'':' full')+'">Mengunggah…</div>':album.length<MAKS?`<label class="plus${album.length?'':' full'}"><input type="file" class="sr" id="albF" accept="image/*" multiple>${IMG}${album.length?'Tambah':'Tambah foto tempat atau barang'}</label>`:'')}
$('alb').addEventListener('click',e=>{const b=e.target.closest('[data-bf]');if(b){album.splice(album.indexOf(b.dataset.bf),1);gambarAlbum()}});
$('alb').addEventListener('change',async e=>{const fs=[...e.target.files].slice(0,MAKS-album.length);if(!fs.length)return;const s=sesi,a=album;naik=fs.length;gambarAlbum();check();
  for(const f of fs){try{const im=await buka(f),image=kanvas(im,Math.min(1,1000/Math.max(im.naturalWidth,im.naturalHeight))).toDataURL('image/jpeg',.78);const{id}=await api('/api/media',{method:'POST',body:JSON.stringify({image})},60000,s);
      if(a===album&&$('addOv').classList.contains('show')){fotoCache[id]=image;album.push(id);baruUp.push(id)}else buangFoto([id])}
    catch(err){if(s!==sesi)return;toast('Foto gagal diunggah. Cek internet')}}
  naik=0;gambarAlbum();check()});
$('addB').addEventListener('click',()=>openAdd());$('addX').addEventListener('click',closeAdd);
$('addOv').addEventListener('click',e=>{if(e.target.id==='addOv')closeAdd()});
$('seg').addEventListener('click',e=>{const b=e.target.closest('button');if(b?.dataset.t==='paket'){const isi={jml:amount,nama:$('note').value.trim()};closeAdd();return formPaket(null,isi)}if(b){setType(b.dataset.t);if(!editId){$('from').value=terakhir(b.dataset.t);renderSelects();check()}}});
$('amt').addEventListener('input',e=>setAmt(digit(e.target.value)));
$('quick').innerHTML=QUICK.map(n=>`<button type="button" class="pill" data-q="${n}">+${n/1000}rb</button>`).join('');
$('quick').addEventListener('click',e=>{const b=e.target.closest('[data-q]');if(b){setAmt(amount+ +b.dataset.q)}});
$('cats').addEventListener('click',e=>{const b=e.target.closest('[data-c]');if(!b)return;cat=b.dataset.c;for(const x of $('cats').children)x.classList.toggle('on',x===b)});
$('from').addEventListener('change',()=>{renderSelects();check()});$('to').addEventListener('change',check);
$('kodeC').addEventListener('click',()=>salin($('kode').value));
// Refund memakai kode pesanan yang sama, jadi yang dianggap dobel hanya jenis yang sama.
const kodeSama=(k,j,kecuali)=>k&&Object.entries(S.tx).find(([id,t])=>id!==kecuali&&t.kode===k&&t.jenis===j);
$('form').addEventListener('submit',e=>{e.preventDefault();if($('save').disabled||sesi.sedangHapus)return;
  const old=editId?S.tx[editId]:{},id=editId||uid(),kode=$('kode').value.trim().toUpperCase().slice(0,40);
  if(kode!==(old?.kode||'')&&kodeSama(kode,type,editId)){toast('Kode ini sudah ada di catatan lain');return}
  const hut=old?.hut&&S.hutang[old.hut];
  if(hut&&amount!==n0(old.jml)){const maks=Math.max(0,n0(hut.jml)-n0(hut.luar)-(PAY[old.hut]||0)+n0(old.jml));
    if(amount>maks){toast('Pembayaran ini paling banyak '+rp(maks)+', sesuai sisa hutangnya');return}}
  const t={...old,jenis:type,jml:amount,tgl:$('tgl').value||today(),ket:$('note').value.trim().slice(0,80),ts:old?.ts||Date.now()};
  for(const k of['dari','ke','kat','cek','kode','album'])delete t[k];if(album.length)t.album=[...album];buangFoto(baruUp.filter(f=>!album.includes(f)));baruUp=[];if(kode)t.kode=kode;
  if(type==='out'){t.dari=$('from').value;t.kat=cat}else if(type==='in'){t.ke=$('from').value;t.kat=cat}else{t.dari=$('from').value;t.ke=$('to').value}
  ls.set(prefDompet(type),$('from').value);
  const baru=!editId,pj=!baru&&bagian(id).pinjam;closeAdd();
  // Bagian teman dibayar dari dompet dan di tanggal yang sama.
  ops([{col:'tx',id,obj:t},...(pj&&(pj[1].dari!==t.dari||pj[1].tgl!==t.tgl)?[{col:'tx',id:pj[0],obj:{...pj[1],dari:t.dari,tgl:t.tgl}}]:[])]);if(baru)go('home');
  const tipis=type==='out'&&!t.netral&&t.tgl.startsWith(today().slice(0,7))&&batasTipis().find(x=>x.k===t.kat);
  toast(tipis?`Tersimpan. Batas ${tipis.k} ${ketBatas(tipis)}`:'Tersimpan')});
$('delB').addEventListener('click',()=>{const id=editId;closeAdd();hapusTx(id)});
function hapusTx(id){const o=[{col:'tx',id,obj:null}],b=[{col:'tx',id,obj:S.tx[id]}],g=bagian(id);
  if(g.pinjam){if(g.terbayar)return toast(PESAN_BAGI);for(const[col,k,x]of g.isi){o.push({col,id:k,obj:null});b.push({col,id:k,obj:x})}}
  for(const[h,d]of Object.entries(S.hutang))if(d.txId===id){const x={...d,lunas:false};delete x.txId;o.push({col:'hutang',id:h,obj:x});b.push({col:'hutang',id:h,obj:d})}
  for(const[h,p]of Object.entries(S.paket))if(p.tx===id){o.push({col:'paket',id:h,obj:belumSampai(p)});b.push({col:'paket',id:h,obj:p})}
  ops(o);toast('Dihapus',()=>ops(b))}
async function salin(k,pesan='Kode disalin'){try{await navigator.clipboard.writeText(k);toast(pesan)}catch(e){toast(k)}}

/* ---------- lembar kecil ---------- */
let dSub=null,dBatal=null,dLatar=true,dInput=null;
function dlg(title,html,fn,batal=null,latar=true){$('dT').textContent=title;$('dF').innerHTML=html;dSub=fn;dBatal=batal;dLatar=latar;dInput=null;$('ov').classList.add('show')}
function tutup(){dSub=dBatal=null;dLatar=true;$('ov').classList.remove('show')}
function batalDlg(){if($('dX').disabled)return;const fn=dBatal;tutup();fn?.()}
$('dX').addEventListener('click',batalDlg);$('ov').addEventListener('click',e=>{if(e.target.id==='ov'&&dLatar)batalDlg()});
$('dF').addEventListener('click',e=>{if(e.target.id==='hapusBatal')batalDlg()});
$('dF').addEventListener('input',e=>{if(e.target.dataset.rp!==undefined){const n=digit(e.target.value);e.target.value=n?ang(n):e.target.value.trim()==='0'?'0':''}});
$('dF').addEventListener('input',e=>dInput?.(e.target));
$('dF').addEventListener('submit',e=>{e.preventDefault();if(!dSub||$('dX').disabled)return;
  const v=Object.fromEntries(new FormData(e.target)),m=dSub(v);
  if(typeof m==='string'){toast(m);return}if(m?.then)return m;tutup()});
const F=(l,x)=>`<div class="fg"><label class="f">${l}${x}</label></div>`;
const inp=(n,v,ph,x='')=>`<input type="text" name="${n}" value="${esc(v??'')}" placeholder="${esc(ph||'')}" ${x}>`;
const inRp=(n,v)=>inp(n,v?ang(v):'','0','inputmode="numeric" data-rp');
const pilih=(n,o,v)=>`<select name="${n}">${o.map(([k,t])=>`<option value="${esc(k)}"${String(k)===String(v)?' selected':''}>${esc(t)}</option>`).join('')}</select>`;
const simpan=(t='Simpan')=>`<button class="save">${t}</button>`;
const hapusB=(t='Hapus')=>`<button type="button" class="del" data-dhapus>${t}</button>`;
let dHapus=null;$('dF').addEventListener('click',e=>{if(e.target.closest('[data-dhapus]')){tutup();dHapus()}});

function formAkun(id){const a=id?S.akun[id]:null,s=a?balances()[id]:0;
  dlg(a?a.nama:'Dompet baru',F('Nama',inp('nama',a?.nama,'Cash, DANA, BCA','required maxlength="24"'))+F('Saldo sekarang',inp('saldo',a&&s?(s<0?'':ang(s)):'','0','inputmode="numeric" data-rp'))+F('Uangnya',pilih('jenis',[['uang','Kupegang sendiri'],['titip','Dititip ke orang']],a?.jenis))+simpan()+(a?hapusB():''),
    v=>{const nama=v.nama.trim();if(!nama)return'Isi namanya';const kosong=v.saldo.trim()==='',n=digit(v.saldo);
      if(!a){put('akun','a'+uid(),{urut:Math.max(0,...Object.values(S.akun).map(x=>x.urut||0))+1,nama,awal:n,jenis:v.jenis});toast('Tersimpan');return}
      const x={...a,nama,jenis:v.jenis},o=[{col:'akun',id,obj:x}],d=kosong?0:n-s;
      // Saldo pertama kali diisi: jadi saldo awal. Setelah itu selisihnya dicatat, supaya riwayat tetap jujur.
      if(d&&!n0(a.awal))x.awal=d;else if(d)o.push({col:'tx',id:uid(),obj:{jenis:d>0?'in':'out',jml:Math.abs(d),tgl:today(),[d>0?'ke':'dari']:id,kat:'Tidak tercatat',ket:'Selisih saldo',ts:Date.now()}});
      ops(o);toast(o.length>1?'Selisih '+rp(Math.abs(d))+' dicatat':'Tersimpan')});
  dHapus=()=>{if(Object.values(S.tx).some(t=>t.dari===id||t.ke===id))return toast('Masih dipakai di catatan');del('akun',id);toast('Dihapus',()=>put('akun',id,a))}}
const UMUM=[['cash','Cash'],['shopeepay','ShopeePay'],['dana','DANA'],['gopay','GoPay'],['bank','Bank']];
function formMulai(){dlg('Uangmu sekarang',UMUM.map(([id,n])=>F(n,inp(id,'','0','inputmode="numeric" data-rp'))).join('')+simpan(),
  v=>{const o=UMUM.filter(([id])=>v[id].trim()!=='').map(([id,nama],k)=>({col:'akun',id,obj:{nama,awal:digit(v[id]),jenis:'uang',urut:k+1}}));if(!o.length)return'Isi minimal satu';ops(o);toast('Tersimpan')})}
function formKat(j,cb){dlg('Kategori baru',F('Nama',inp('n','','Kos, Hiburan','required maxlength="24"'))+simpan('Tambah'),v=>{const n=v.n.trim();if(!n)return'Isi nama kategori';if(kats(j).some(k=>k.toLowerCase()===n.toLowerCase()))return'Kategori itu sudah ada';
  const k=S.atur.kategori||{};put('atur','kategori',{...k,[j]:[...(k[j]||[]),n]});if(cb)cb(n)})}
function formBatas(k){const B=S.atur.batas||{};
  dlg(k?'Batas '+k:'Batas belanja',(k?`<input type="hidden" name="k" value="${esc(k)}">`:F('Kategori',pilih('k',kats('out').map(x=>[x,x]))))+F('Batas per bulan',inRp('b',B[k]))+simpan(),v=>put('atur','batas',{...B,[v.k]:digit(v.b)}))}
function formTarget(id){const g=id?S.atur[id]:null,pakai=new Set(targetL().filter(([k])=>k!==id).map(([,x])=>x.akun)),L=akunSorted().filter(([k])=>!pakai.has(k));
  if(!akunSorted().length)return formAkun();
  if(!L.length)return toast('Semua dompet sudah punya target. Tambah dompet baru dulu');
  dlg(g?'Ubah target':'Target baru',F('Nama',inp('nama',g?.nama,'HP baru, dana darurat','required maxlength="40"'))+F('Jumlah yang ingin dikumpulkan',inRp('jml',g?.jml))
    +F('Uangnya disimpan di',pilih('akun',L.map(([k,a])=>[k,a.nama]),g?.akun))+'<p class="hint">Seluruh saldo dompet ini dihitung sebagai tabungan, dan tidak masuk hitungan "aman dipakai". Sebaiknya pakai dompet khusus.</p>'
    +F('Tenggat (boleh kosong)',`<input type="date" name="tgl" value="${esc(g?.tgl||'')}">`)+simpan()+(g?hapusB('Hapus target'):''),
    v=>{const nama=v.nama.trim(),jml=digit(v.jml);if(!nama||!jml)return'Isi nama dan jumlahnya';if(v.tgl&&v.tgl<today()&&v.tgl!==g?.tgl)return'Tenggatnya sudah lewat';
      if(!S.akun[v.akun])return'Pilih dompetnya';
      const x={...g,nama,jml,akun:v.akun,ts:g?.ts||Date.now()};if(v.tgl)x.tgl=v.tgl;else delete x.tgl;put('atur',id||'target-'+uid(),x);toast('Tersimpan')});
  dHapus=()=>{del('atur',id);toast('Target dihapus',()=>put('atur',id,g))}}
// Menabung = memindahkan uang ke dompet target.
function tabung(ak){openAdd();setType('mv');$('to').value=ak;if($('from').value===ak)$('from').value=akunSorted().find(([k])=>k!==ak)?.[0]||'';check()}
function formRutin(id){const r=id?S.rutin[id]:null,opt=j=>kats(j).map(k=>[j+'|'+k,(j==='in'?'Masuk: ':'Keluar: ')+k]);
  if(!Object.keys(S.akun).length)return (siapAkun(),formRutin(id));
  dlg(r?'Ubah rutin':'Rutin baru',F('Nama',inp('nama',r?.nama,'Gaji, Indihome','required maxlength="40"'))+F('Jumlah',inRp('jml',r?.jml))+F('Kategori',pilih('jk',[...opt('out'),...opt('in')],r?r.jenis+'|'+r.kat:''))+F('Dompet',`<select name="akun">${optAkun(r?.akun||terakhir('out'))}</select>`)
   +F('Waktunya',pilih('w',[...[...Array(31)].map((_,k)=>['bulan|'+(k+1),'Tiap bulan, tanggal '+(k+1)]),...[1,2,3,4,5,6,0].map(k=>['minggu|'+k,'Tiap minggu, hari '+HARI[k]])],r?r.tiap+'|'+r.hari:'bulan|1'))+F('Mulai',`<input type="date" name="mulai" required value="${esc(r?.mulai||today())}">`)+simpan()+(r?hapusB():''),
   v=>{const n=digit(v.jml);if(!v.nama.trim()||!n||!v.mulai)return'Lengkapi nama, jumlah, dan tanggal';const[jenis,kat]=v.jk.split('|'),[tiap,hari]=v.w.split('|');put('rutin',id||'r'+uid(),{...(r||{log:{}}),nama:v.nama.trim(),jml:n,jenis,kat,akun:v.akun,tiap,hari:+hari,mulai:v.mulai})});
  dHapus=()=>{del('rutin',id);toast('Rutin dihapus',()=>put('rutin',id,r))}}
function catatRutin(id,x,lewat){const r=S.rutin[id],tx=uid(),o=[];if(!r)return;
  if(!lewat)o.push({col:'tx',id:tx,obj:{jenis:r.jenis,jml:r.jml,tgl:x,[r.jenis==='in'?'ke':'dari']:r.akun,kat:r.kat,ket:r.nama,rutin:id,ts:Date.now()}});
  o.push({col:'rutin',id,obj:{...r,log:{...(r.log||{}),[x]:lewat?'lewat':tx}}});ops(o);
  toast(lewat?'Dilewati':'Tercatat '+rp(r.jml),()=>ops([...(lewat?[]:[{col:'tx',id:tx,obj:null}]),{col:'rutin',id,obj:r}]))}
function tambahBulan(s,k){const d=dt(s),h=d.getDate(),x=new Date(d.getFullYear(),d.getMonth()+k,1);x.setDate(Math.min(h,new Date(x.getFullYear(),x.getMonth()+1,0).getDate()));return ymd(x)}
function formHutang(id){const d=id?S.hutang[id]:null,aku=(d?d.arah||'aku':hutV)==='aku',b=d?dibayar(id,d):0;
  dlg(d?'Ubah':aku?'Hutang baru':'Pinjaman baru',F(aku?'Ke siapa?':'Siapa yang meminjam?',inp('app',d?.app,aku?'SPayLater, Kredivo, Budi':'Andi','required maxlength="40"'))+F(d?'Jumlah':aku?'Jumlah per cicilan':'Jumlah',inRp('jml',d?.jml))+F('Jatuh tempo',`<input type="date" name="tgl" value="${esc(d?.tgl||'')}">`)
   +(d?'':(aku?F('Cicilan',pilih('x',[...Array(24)].map((_,k)=>[k+1,k?`${k+1} kali, tiap bulan`:'Sekali bayar']))):'')+F(aku?'Uangnya masuk ke':'Uangnya dari',`<select name="akun"><option value="">Tidak mengubah saldo</option>${optAkun()}</select>`))
   +F('Catatan',inp('ket',d?.ket,'','maxlength="80"'))+(d?.foto?`<button type="button" class="pill more" data-foto="${esc(d.foto)}">Lihat foto</button>`:'')+simpan()
   +(b?`<button type="button" class="pill more" data-bbayar="${esc(id)}">Batalkan pembayaran ${rp(b)}</button>`:'')+(d?hapusB():''),
   v=>{const n=digit(v.jml);if(!v.app.trim()||!n)return'Isi nama dan jumlahnya';
     if(d&&n!==n0(d.jml)){const min=terbayar(id,S.hutang[id]||d);if(n<min)return'Sudah dibayar '+rp(min)+', jumlahnya tidak bisa kurang dari itu'}
     const base={...(d||{}),app:v.app.trim(),jml:n,tgl:v.tgl,ket:v.ket.trim()};delete base.cek;
     if(d){put('hutang',id,base);return}
     if(!aku)base.arah='mereka';const x=+v.x||1,o=[];if(x>1&&!v.tgl)return'Isi jatuh tempo cicilan pertama';if(v.akun)base.pokok=true;
     for(let k=0;k<x;k++)o.push({col:'hutang',id:'h'+uid()+k,obj:{...base,tgl:x>1?tambahBulan(v.tgl,k):v.tgl,ket:(base.ket+(x>1?` ${k+1}/${x}`:'')).trim()}});
     if(v.akun)o.push({col:'tx',id:uid(),obj:{jenis:aku?'in':'out',jml:n*x,tgl:today(),[aku?'ke':'dari']:v.akun,kat:aku?'Pinjaman masuk':'Dipinjamkan',ket:base.app,netral:true,ts:Date.now()}});ops(o);toast('Tersimpan')});
  dHapus=()=>{del('hutang',id);toast('Dihapus',()=>put('hutang',id,d))}}
/* ---------- bagi tagihan ---------- */
// Catatan asal tinggal bagian sendiri. Bagian teman menjadi satu pinjaman (netral) dari dompet yang sama, ditambah satu piutang per teman.
const PESAN_BAGI='Sudah ada teman yang membayar. Batalkan pembayarannya dulu di menu Hutang';
const bisaBagi=t=>t.jenis==='out'&&!t.netral&&!t.hut&&!t.paket&&!t.talang&&n0(t.jml)>0&&!!S.akun[t.dari];
function bagian(id){const pinjam=Object.entries(S.tx).find(([,t])=>t.bagiDari===id)||null,teman=pinjam?Object.entries(S.hutang).filter(([,d])=>d.bagi===id):[];
  return{pinjam,teman,terbayar:teman.some(([k,d])=>dibayar(k,d)>0),isi:pinjam?[['tx',...pinjam],...teman.map(([k,d])=>['hutang',k,d])]:[]}}
const namaTeman=s=>{const ada=new Set();return String(s||'').split(/[,;\n]|\s+(?:dan|&)\s+/i).map(x=>x.trim().slice(0,40)).filter(x=>x&&!ada.has(x.toLowerCase())&&ada.add(x.toLowerCase()))};
// Dibulatkan ke bawah ke ratusan; selisihnya ikut bagian sendiri.
const bagiRata=(tot,n)=>{const x=tot/(n+1);return x>=100?Math.floor(x/100)*100:Math.floor(x)};
function formBagi(id){const t=S.tx[id];if(!t||!bisaBagi(t))return;const tot=n0(t.jml),judul=t.ket||t.kat||'Tagihan',ubah={};
  const kenal=[...new Set(hutangArah('mereka').map(([,d])=>String(d.app||'').trim()).filter(Boolean))].slice(-6);
  const baca=v=>{const L=namaTeman(v.nama),rata=bagiRata(tot,L.length);return L.map((nama,i)=>({nama,jml:v['b'+i]===undefined?ubah[nama.toLowerCase()]??rata:digit(v['b'+i])}))};
  const sendiri=L=>tot-L.reduce((s,x)=>s+x.jml,0);
  dlg('Bagi tagihan',`<p class="hint">${esc(judul)} · ${rp(tot)}</p>`+F('Siapa saja, selain kamu?',inp('nama','','Andi, Budi','required id="bagiN" maxlength="400" autocapitalize="words"'))
    +(kenal.length?`<div class="quick">${kenal.map(n=>`<button type="button" class="pill" data-teman="${esc(n)}">+ ${esc(n)}</button>`).join('')}</div>`:'')
    +'<div id="bagiL"></div><p class="hint" id="bagiS"></p>'+simpan('Bagi'),v=>{
      const L=baca(v),s=sendiri(L);if(!L.length)return'Isi nama teman';if(L.length>30)return'Paling banyak 30 teman';if(L.some(x=>!x.jml))return'Isi bagian setiap teman';
      if(s<=0)return s<0?'Bagian teman melebihi tagihan':'Bagianmu kosong. Kalau semuanya ditanggung teman, catat sebagai pinjaman';
      if(S.tx[id]!==t&&JSON.stringify(S.tx[id])!==JSON.stringify(t)||bagian(id).pinjam)return'Catatan ini baru saja berubah. Buka lagi';
      const ket=(judul.slice(0,65)+' '+tglS(t.tgl)).trim();
      ops([{col:'tx',id,obj:{...t,jml:s}},{col:'tx',id:uid(),obj:{jenis:'out',jml:tot-s,tgl:t.tgl,dari:t.dari,kat:'Dipinjamkan',ket:('Bagian teman: '+judul).slice(0,80),netral:true,bagiDari:id,ts:n0(t.ts)||Date.now()}},
        ...L.map((x,i)=>({col:'hutang',id:'h'+uid()+i,obj:{app:x.nama,jml:x.jml,tgl:'',ket,arah:'mereka',pokok:true,bagi:id}}))]);
      lihatBagi(id);toast('Tagihan dibagi');return Promise.resolve()});
  const gambar=()=>{const L=baca({nama:$('bagiN').value});$('bagiL').innerHTML=L.map((x,i)=>`<label class="ln bg"><span class="t">${esc(x.nama)}</span><input type="text" name="b${i}" data-nama="${esc(x.nama.toLowerCase())}" value="${ang(x.jml)}" inputmode="numeric" data-rp></label>`).join('');jumlah(L)};
  const jumlah=L=>{const s=sendiri(L);$('bagiS').textContent=L.length?(s<0?'Kelebihan '+rp(-s):'Bagianmu '+rp(s)):''};
  dInput=e=>{if(e.id==='bagiN')gambar();else if(e.dataset?.nama!==undefined){ubah[e.dataset.nama]=digit(e.value);jumlah(baca({nama:$('bagiN').value}))}};
  tambahTeman=n=>{const e=$('bagiN'),L=namaTeman(e.value);if(!L.some(x=>x.toLowerCase()===n.toLowerCase()))L.push(n);e.value=L.join(', ');gambar()}}
let tambahTeman=()=>{};
function teksBagi(id){const t=S.tx[id],g=bagian(id),L=g.teman.filter(([k,d])=>sisa(k,d)>0);
  return`${t.ket||t.kat||'Tagihan'}, ${tglS(t.tgl)} (total ${rp(n0(t.jml)+n0(g.pinjam[1].jml))})\n`+L.map(([k,d])=>`${d.app}: ${rp(sisa(k,d))}`).join('\n')}
function lihatBagi(id){const t=S.tx[id],g=bagian(id);if(!t||!g.pinjam)return;
  dlg('Pembagian',`<p class="hint">${esc(t.ket||t.kat)} · ${esc(tglS(t.tgl))} · total ${rp(n0(t.jml)+n0(g.pinjam[1].jml))}</p><div class="ln"><span class="t"><b>Bagianmu</b></span><b>${rp(t.jml)}</b></div>`
    +g.teman.map(([k,d])=>{const s=sisa(k,d);return`<div class="ln"><span class="t"><b>${esc(d.app)}</b><small>${s>0?(s<n0(d.jml)?'Sisa '+rp(s)+' dari '+rp(d.jml):'Belum bayar '+rp(s)):'Lunas '+rp(d.jml)}</small></span>${s>0?`<button type="button" class="mini g" data-pay="${esc(k)}">Terima</button>`:''}</div>`}).join('')
    +(g.teman.some(([k,d])=>sisa(k,d)>0)?`<button type="button" class="pill more" data-bagisalin="${esc(id)}">Salin tagihan</button>`:'')+`<button type="button" class="del" data-bagibatal="${esc(id)}">Batalkan pembagian</button>`,()=>{})}
function batalBagi(id){const t=S.tx[id],g=bagian(id);if(!t||!g.pinjam)return;if(g.terbayar)return toast(PESAN_BAGI);
  const semula=[{col:'tx',id,obj:t},...g.isi.map(([col,k,obj])=>({col,id:k,obj}))];tutup();
  ops([{col:'tx',id,obj:{...t,jml:n0(t.jml)+n0(g.pinjam[1].jml)}},...g.isi.map(([col,k])=>({col,id:k,obj:null}))]);toast('Pembagian dibatalkan',()=>ops(semula))}
$('bagiB').addEventListener('click',()=>{const id=editId;if(!id)return;const f=isiForm();
  if(Object.keys(f).some(k=>f[k]!==otom[k])||JSON.stringify(album)!==JSON.stringify(S.tx[id]?.album||[]))return toast('Simpan perubahannya dulu');
  closeAdd();if(bagian(id).pinjam)lihatBagi(id);else formBagi(id)});
function formBayar(id){const d=S.hutang[id],aku=(d.arah||'aku')==='aku',s=sisa(id,d);
  dlg((aku?'Bayar ':'Terima dari ')+d.app,F('Jumlah',inRp('n',s))+F(aku?'Bayar pakai':'Masuk ke',`<select name="akun">${optAkun(terakhir(aku?'out':'in'))}<option value="">Sudah lama dibayar (saldo tetap)</option></select>`)+F('Tanggal',`<input type="date" name="tgl" value="${today()}" required>`)+simpan(aku?'Bayar':'Terima'),
   v=>{const n=digit(v.n);if(!n)return'Isi jumlahnya';if(n>s)return'Lebih besar dari sisa '+rp(s);
     if(!v.akun)put('hutang',id,{...d,luar:n0(d.luar)+n});
     else{const t={jenis:aku?'out':'in',jml:n,tgl:v.tgl||today(),[aku?'dari':'ke']:v.akun,kat:aku?'Cicilan':'Piutang kembali',ket:d.app+(d.ket?' – '+d.ket:''),hut:id,ts:Date.now()};if(!aku||d.pokok)t.netral=true;put('tx',uid(),t)}
     toast(n===s?'Lunas':'Tercatat, sisa '+rp(s-n))})}
function batalBayar(id){const d=S.hutang[id],b=[{col:'hutang',id,obj:d}],x={...d};delete x.lunas;delete x.luar;delete x.txId;const o=[{col:'hutang',id,obj:x}];
  for(const[k,t]of Object.entries(S.tx))if(t.hut===id||k===d.txId){o.push({col:'tx',id:k,obj:null});b.push({col:'tx',id:k,obj:t})}
  tutup();ops(o);toast('Pembayaran dibatalkan',()=>ops(b))}
$('addAk').addEventListener('click',()=>formAkun());$('addTgt').addEventListener('click',()=>formTarget());$('addRut').addEventListener('click',()=>formRutin());$('addHut').addEventListener('click',()=>formHutang());

/* satu pendengar untuk semua tombol di daftar */
document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const d=b.dataset;
  if(d.edit)openAdd(d.edit);else if(d.foto)openFoto(d.foto);else if(d.salin)salin(d.salin);
  else if(d.ok){const t={...S.tx[d.ok]};delete t.cek;put('tx',d.ok,t)}
  else if(d.rutin)catatRutin(d.rutin,d.x);else if(d.lewat)catatRutin(d.lewat,d.x,1);
  else if(d.pay)formBayar(d.pay);else if(d.pak)formPaket(d.pak);else if(d.psampai)formSampai(d.psampai);else if('pbaru'in d)formPaket();else if(d.psemua)formBayarSemua(d.psemua);else if(d.hut)formHutang(d.hut);else if(d.bbayar)batalBayar(d.bbayar);
  else if(d.go)go(d.go);else if('lapor'in d){setPer('bulan',today().slice(0,7));go('stat')}else if('mulai'in d)formMulai();else if('semua'in d){filt='semua';hariF='';renderRiw();go('stat');$('fil').scrollIntoView({block:'center'})}
  else if(d.fil){filt=d.fil;hariF='';showN=30;renderRiw()}else if(b.id==='moreB'){showN+=30;renderRiw()}
  else if('hari'in d){hariF=d.hari;filt='semua';renderRiw();if(hariF)$('fil').scrollIntoView({block:'start',behavior:'smooth'})}else if(d.bln)setPer('bulan',d.bln);
  else if('batas'in d)formBatas(d.batas);else if(d.h){hutV=d.h;renderHut()}
  else if(d.teman)tambahTeman(d.teman);else if(d.bagisalin)salin(teksBagi(d.bagisalin),'Tagihan disalin');else if(d.bagibatal)batalBagi(d.bagibatal);
  else if(d.pasang)pasangApp();else if(d.pasangnanti){ls.set(TUTUP_PASANG,true);renderPasang();toast('Bisa dipasang nanti dari menu Dompet')}
  else if(d.tgt)formTarget(d.tgt);else if(d.tabung)tabung(d.tabung);
  else if(d.ak)formAkun(d.ak);else if(d.rut)formRutin(d.rut);else if(d.cad)return formCadangan(d.cad);
  else if(d.tk){const isi=$('addOv').classList.contains('show');formKat(d.tk,n=>{if(isi)setType(type,n)})}
  else if(d.hk){const k=S.atur.kategori||{};put('atur','kategori',{...k,[d.hk]:k[d.hk].filter(x=>x!==d.k)});toast('Kategori dihapus',()=>put('atur','kategori',k))}});

/* ---------- pesan ---------- */
let tT;function toast(msg,fn,lab='Batalkan'){undo=fn||null;$('toastT').textContent=msg;$('toastB').textContent=lab;$('toastB').style.display=fn?'':'none';$('toast').classList.add('show');clearTimeout(tT);tT=setTimeout(()=>$('toast').classList.remove('show'),fn?6000:2400)}
$('toastB').addEventListener('click',()=>{const f=undo;undo=null;$('toast').classList.remove('show');if(f)f()});

/* ---------- foto, langsung tersimpan ---------- */
let sampler=false,tessP=null,worker=null;
const muat=src=>new Promise((ok,no)=>{const s=document.createElement('script');s.src=src;s.onload=ok;s.onerror=()=>{s.remove();no(new Error('muat'))};document.head.appendChild(s)});
function buka(f){return new Promise((ok,no)=>{const im=new Image(),u=URL.createObjectURL(f);im.onload=()=>{ok(im);setTimeout(()=>URL.revokeObjectURL(u),6e4)};im.onerror=()=>no(new Error('foto'));im.src=u})}
function kanvas(im,k){const c=document.createElement('canvas');c.width=Math.round(im.naturalWidth*k);c.height=Math.round(im.naturalHeight*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c}
function kecil(im){const k=Math.min(1,1100/im.naturalWidth,2600/im.naturalHeight);return kanvas(im,k).toDataURL('image/jpeg',.8)}
// Abu-abu lalu cahaya diratakan: tiap petak dibagi terang kertas di sekitarnya, jadi bayangan tangan tidak menghapus tulisan.
function siapOCR(im){const c=kanvas(im,Math.min(3,1800/im.naturalWidth,4200/im.naturalHeight)),W=c.width,H=c.height,x=c.getContext('2d',{willReadFrequently:true}),I=x.getImageData(0,0,W,H),p=I.data,h=new Uint32Array(256),N=W*H;
  const g=new Uint8Array(N);for(let i=0,j=0;j<N;i+=4,j++){g[j]=(p[i]*77+p[i+1]*150+p[i+2]*29)>>8;h[g[j]]++}
  const pct=q=>{let a=0,k=0;while((a+=h[k])<N*q&&k<255)k++;return k};
  if(pct(.85)<.4*pct(.99))for(let j=0;j<N;j++)g[j]=255-g[j]; // layar mode gelap
  const K=24,cw=Math.ceil(W/K),ch=Math.ceil(H/K);let B=new Float32Array(cw*ch);
  for(let y=0;y<H;y++)for(let X=0,o=y*W,r=((y/K)|0)*cw;X<W;X++){const k=r+((X/K)|0);if(g[o+X]>B[k])B[k]=g[o+X]}
  const tetangga=(A,f,mulai,akhir)=>{const O=new Float32Array(A.length);for(let y=0;y<ch;y++)for(let X=0;X<cw;X++){let v=mulai,n=0;for(let a=-1;a<2;a++)for(let b=-1;b<2;b++){const Y=y+a,Z=X+b;if(Y>=0&&Y<ch&&Z>=0&&Z<cw){v=f(v,A[Y*cw+Z]);n++}}O[y*cw+X]=akhir(v,n)}return O};
  B=tetangga(B,Math.max,0,v=>v);B=tetangga(B,(a,b)=>a+b,0,(v,n)=>v/n);
  for(let y=0,j=0,i=0;y<H;y++){const fy=Math.max(0,Math.min(ch-1,(y+.5)/K-.5)),y0=fy|0,y1=Math.min(ch-1,y0+1),ty=fy-y0;
    for(let X=0;X<W;X++,j++,i+=4){const fx=Math.max(0,Math.min(cw-1,(X+.5)/K-.5)),x0=fx|0,x1=Math.min(cw-1,x0+1),tx=fx-x0;
      const l=(B[y0*cw+x0]*(1-tx)+B[y0*cw+x1]*tx)*(1-ty)+(B[y1*cw+x0]*(1-tx)+B[y1*cw+x1]*tx)*ty;
      const v=Math.max(0,Math.min(255,(g[j]/Math.max(l,1)-.25)*340));p[i]=p[i+1]=p[i+2]=v}}
  x.putImageData(I,0,0);return c}
async function ocr(im,lapor){tessP=tessP||muat('https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js').catch(e=>{tessP=null;throw e});await tessP;
  ocr.log=m=>lapor(m.status==='recognizing text'?'Membaca foto… '+Math.round(m.progress*100)+'%':'Menyiapkan pembaca foto…');
  if(!worker)worker=await Tesseract.createWorker('eng',1,{logger:m=>ocr.log(m)});
  const c=siapOCR(im),lihat=async m=>{await worker.setParameters({tessedit_pageseg_mode:m});return parseStruk((await worker.recognize(c)).data.text,today())};
  // Dua cara baca saling melengkapi: yang yakin soal jumlah dipakai, isian yang kosong diambil dari satunya.
  const r=await lihat('6');if(r.yakin&&r.total&&r.akun&&r.kode)return r;
  const r2=await lihat('3'),[A,B]=(!r.yakin&&r2.yakin)||(!r.total&&r2.total)?[r2,r]:[r,r2];
  const h={...A};for(const k of['kode','resi','tanggal','akun','sumber'])if(!h[k]&&!(k==='akun'&&B.paylater))h[k]=B[k];
  h.paylater=A.paylater||B.paylater;h.cod=A.cod||B.cod;h.diterima=A.diterima||B.diterima;h.estimasi=A.estimasi||B.estimasi;if(h.paylater)h.akun=null;return h}
async function baca(im,image,lapor){
  if(sampler)try{lapor('Membaca foto…');
    const r=await api('/api/scan',{method:'POST',body:JSON.stringify({image,hariIni:today(),keluar:kats('out'),masuk:kats('in'),akun:akunSorted().map(([id,a])=>({id,nama:a.nama}))})},45000),s=x=>typeof x==='string'?x.trim():'';
    const total=Math.max(0,Math.round(Number(r.total)||0));if(!total&&!r.kode)throw 0;
    return{total,yakin:total>0,jenis:r.jenis==='in'?'in':'out',tanggal:/^\d{4}-\d\d-\d\d$/.test(r.tanggal)&&r.tanggal<=today()?r.tanggal:null,toko:s(r.toko),sumber:s(r.sumber).slice(0,20),kode:s(r.kode).toUpperCase().slice(0,40),resi:s(r.resi).slice(0,40),paylater:r.paylater===true,cod:r.cod===true,diterima:r.diterima===true,estimasi:Array.isArray(r.estimasi)&&r.estimasi.length===2&&r.estimasi.every(x=>/^\d{4}-\d\d-\d\d$/.test(x))?[...r.estimasi].sort():null,akun:s(r.akun),kategori:s(r.kategori),catatan:s(r.catatan)||s(r.toko)}
  }catch(e){if(e.code==='login'||e.code==='sesi')throw e}
  return ocr(im,lapor)}
// Akun buatan sendiri punya id acak, jadi dicocokkan juga lewat namanya.
function cariAkun(k){if(!k)return'';if(S.akun[k])return k;const f=x=>x.toLowerCase().replace(/[^a-z0-9]/g,''),n=f(k);
  const a=akunSorted().find(([,a])=>{const m=f(a.nama);return m===n||m.includes(n)||(n==='cash'&&/tunai|dompet/.test(m))});return a?a[0]:''}
async function satuFoto(f,lapor,paksa,s){
  lapor('Membuka foto…');const im=await buka(f),image=kecil(im);aktif(s);let r=null,id=null;
  const naik=api('/api/media',{method:'POST',body:JSON.stringify({image})},60000).then(x=>x.id,()=>null);
  try{r=await baca(im,image,lapor)}catch(e){r=null}
  lapor('Menyimpan…');id=await naik;aktif(s);
  if(!r&&!id)return{st:'gagal'};
  r=r||{total:0,yakin:false,jenis:'out',kategori:'Lainnya',catatan:''};
  const buang=()=>{if(id)buangFoto([id])};
  const ada=kodeSama(r.kode,r.jenis);
  if(ada){const[k,t]=ada;if(t.jml||!r.total||r.paylater){buang();return{st:'dobel',id:k}}
    // Kode sudah ada tapi jumlahnya kosong (misalnya dari label paket): lengkapi catatan itu.
    const y={...t,jml:r.total,tgl:r.tanggal||t.tgl,resi:t.resi||r.resi};if(!y.resi)delete y.resi;if(!t.foto&&id)y.foto=id;else buang();put('tx',k,y);return{st:r.yakin?'ok':'cek',id:k,t:y}}
  // Foto pesanan yang paketnya sudah dicatat: kalau sudah diterima, tinggal isi siapa yang bayar.
  const pk=Object.entries(S.paket).find(([,p])=>(r.kode&&p.kode===r.kode)||(r.resi&&p.resi===r.resi));
  if(pk){const[k,p]=pk;buang();if(p.sampai)return{st:'pdobel',id:k};
    const y={...p};if(!y.jml&&r.total)y.jml=r.total;if(r.estimasi)[y.est1,y.est2]=r.estimasi;for(const x of['kode','resi'])if(!y[x]&&r[x])y[x]=r[x];
    if(JSON.stringify(y)!==JSON.stringify(p))put('paket',k,y);return{st:r.diterima?'psampai':'pdobel',id:k}}
  if(paksa||(r.cod&&!r.diterima&&r.jenis==='out'&&!r.paylater)){const k='p'+uid(),[a,b]=r.estimasi||['',''],p={nama:(r.catatan||r.toko||'Paket').slice(0,60),jml:r.total,pesan:r.tanggal||today(),est1:a,est2:b,ts:Date.now()};
    for(const x of['kode','resi','sumber'])if(r[x])p[x]=r[x];if(id)p.foto=id;put('paket',k,p);return{st:'paket',id:k,lengkap:!!(r.total&&r.yakin&&a),p}}
  const hadaH=r.kode&&Object.keys(S.hutang).find(k=>S.hutang[k].kode===r.kode);if(hadaH){buang();return{st:'dobel'}}
  if(r.paylater&&r.total){const h='h'+uid(),o={app:/shopee/i.test(r.sumber||'')?'SPayLater':'Paylater',jml:r.total,tgl:'',ket:(r.catatan||'').slice(0,80),cek:true};if(r.kode)o.kode=r.kode;if(id)o.foto=id;put('hutang',h,o);return{st:'hutang',id:h}}
  const jenis=r.jenis,ak=cariAkun(r.akun)||terakhir(jenis),x=uid();
  const t={jenis,jml:r.total,tgl:r.tanggal||today(),[jenis==='in'?'ke':'dari']:ak,kat:kats(jenis).includes(r.kategori)?r.kategori:'Lainnya',ket:(r.catatan||'').slice(0,80),ts:Date.now(),cek:true};
  for(const k of['kode','resi','sumber'])if(r[k])t[k]=r[k];
  // Bukan struk (tidak ada jumlah maupun kode): perlakukan sebagai foto kenangan, tampil besar dan bisa ditambah.
  if(id){if(!r.total&&!r.kode&&!r.resi)t.album=[id];else t.foto=id}
  put('tx',x,t);return{st:r.yakin&&r.total?'ok':'cek',id:x,t,tanpaFoto:!id}}
for(const el of document.querySelectorAll('.fotoIn'))el.addEventListener('change',e=>{const fs=[...e.target.files];e.target.value='';if(fs.length)prosesFoto(fs)});
async function prosesFoto(fs,paksa){
  if(sesi.sedangHapus)return;
  closeAdd();go('home');siapAkun();
  const s=sesi,H=[];let ke='';$('shot').setAttribute('aria-busy','true');$('shotM').hidden=false;
  for(let i=0;i<fs.length&&s===sesi;i++){ke=fs.length>1?`Foto ${i+1} dari ${fs.length}: `:'';
    try{H.push(await satuFoto(fs[i],x=>{$('shotM').textContent=ke+x},paksa,s))}catch(err){H.push({st:'gagal'})}}
  $('shot').removeAttribute('aria-busy');$('shotM').hidden=true;if(s!==sesi||s.sedangHapus||dBatal)return;
  if(H.length===1){const h=H[0];
    if(h.st==='ok')toast(`Tersimpan ${rp(h.t.jml)}${h.tanpaFoto?' tanpa foto':''}`,()=>openAdd(h.id),'Ubah');
    else if(h.st==='cek'){openAdd(h.id);toast(h.t.jml?'Cek jumlahnya':'Isi jumlahnya')}
    else if(h.st==='hutang'){hutV='aku';renderHut();go('hut');formHutang(h.id);toast('Paylater dicatat sebagai hutang')}
    else if(h.st==='paket'){if(h.lengkap)toast('Paket tersimpan '+rp(h.p.jml),()=>formPaket(h.id),'Ubah');else{formPaket(h.id);toast('Lengkapi datanya')}}
    else if(h.st==='psampai')formSampai(h.id);
    else if(h.st==='pdobel')toast('Paket ini sudah dicatat',()=>formPaket(h.id),'Lihat');
    else if(h.st==='dobel')toast('Sudah pernah dicatat',h.id?()=>openAdd(h.id):null,'Lihat');
    else toast('Gagal. Cek internet, lalu coba lagi')}
  else{const c=k=>H.filter(h=>h.st===k).length;toast([`${c('ok')+c('cek')+c('hutang')+c('paket')} foto tersimpan`,c('cek')?c('cek')+' perlu diisi':'',c('dobel')+c('pdobel')+c('psampai')?c('dobel')+c('pdobel')+c('psampai')+' sudah ada':'',c('gagal')?c('gagal')+' gagal':''].filter(Boolean).join(', '))}
}
async function scanCheck(){try{sampler=!!(await api('/api/scan')).enabled}catch(e){}}
// Foto di daftar diambil hanya saat hampir terlihat, sekali per foto.
function ambilFoto(id){if(fotoCache[id])return Promise.resolve(fotoCache[id]);if(fotoAmbil.has(id))return fotoAmbil.get(id);
  const s=sesi,p=fetch('/api/media?id='+encodeURIComponent(id),{headers:{authorization:'Bearer '+TOKEN}})
    .then(r=>{if(!r.ok)throw 0;return r.blob()}).then(b=>{aktif(s);return fotoCache[id]=URL.createObjectURL(b)})
    .finally(()=>{if(fotoAmbil.get(id)===p)fotoAmbil.delete(id)});
  fotoAmbil.set(id,p);return p}
const lihat=new IntersectionObserver(es=>{for(const e of es)if(e.isIntersecting){lihat.unobserve(e.target);const i=e.target;ambilFoto(i.dataset.m).then(u=>{i.src=u}).catch(()=>{})}},{rootMargin:'300px'});
const pasangFoto=()=>{for(const i of document.querySelectorAll('img[data-m]:not([src])'))lihat.observe(i)};
new MutationObserver(pasangFoto).observe(document.body,{childList:true,subtree:true});pasangFoto();
async function openFoto(id){$('viewer').classList.add('show');$('viewImg').removeAttribute('src');$('viewMsg').textContent='Memuat foto…';
  try{await ambilFoto(id);
    $('viewImg').src=fotoCache[id];$('viewMsg').textContent=''}catch(e){$('viewMsg').textContent='Foto tidak bisa dimuat'}}
$('viewer').addEventListener('click',()=>$('viewer').classList.remove('show'));

/* ---------- unduh Excel ---------- */
$('xls').addEventListener('click',async()=>{const B=$('xls');B.disabled=true;B.textContent='Menyiapkan…';
  try{if(!window.XLSX)await muat('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js');
    const X=XLSX,w=X.utils.book_new(),tambah=(n,rows,lebar)=>{const s=X.utils.aoa_to_sheet(rows);s['!cols']=lebar.map(wch=>({wch}));
      for(const k in s)if(k[0]!=='!'&&s[k].t==='n'&&!s[k].z)s[k].z='#,##0';
      s['!autofilter']={ref:s['!ref']};X.utils.book_append_sheet(w,s,n)};
    const tg=s=>s?{t:'n',v:Date.UTC(+s.slice(0,4),+s.slice(5,7)-1,+s.slice(8,10))/864e5+25569,z:'dd/mm/yyyy'}:'',J={in:'Masuk',out:'Keluar',mv:'Pindah'};
    tambah('Transaksi',[['Tanggal','Jenis','Kategori','Catatan','Masuk','Keluar','Dipindah','Dari dompet','Ke dompet','Sumber','Kode transaksi','No. resi','Ada foto','Status'],...txList().reverse().map(([,t])=>[tg(t.tgl),J[t.jenis],t.kat||'',t.ket||'',t.jenis==='in'?n0(t.jml):'',t.jenis==='out'?n0(t.jml):'',t.jenis==='mv'?n0(t.jml):'',t.talang?'Dibayar '+t.talang:t.dari?nm(t.dari):'',t.ke?nm(t.ke):'',t.sumber||'',t.kode||'',t.resi||'',rujukan(t).length?'Ya':'',t.cek?'Perlu dicek':t.netral?'Pokok pinjaman':''])],[12,9,16,30,13,13,13,14,14,11,24,22,9,15]);
    const bl=[...new Set(Object.values(S.tx).map(t=>(t.tgl||'').slice(0,7)))].filter(Boolean).sort();
    tambah('Ringkasan bulanan',[['Bulan','Masuk','Keluar','Selisih'],...bl.map(m=>{const r=rekap(m);return[BULAN[+m.slice(5)-1]+' '+m.slice(0,4),r.i,r.o,r.i-r.o]})],[18,14,14,14]);
    const s=balances();tambah('Saldo dompet',[['Dompet','Jenis','Saldo awal','Saldo sekarang'],...akunSorted().map(([id,a])=>[a.nama,a.jenis==='titip'?'Titip':'Siap pakai',n0(a.awal),s[id]])],[18,12,14,16]);
    tambah('Hutang',[['Arah','Nama','Catatan','Jatuh tempo','Jumlah','Dibayar','Sisa','Kode transaksi'],...Object.entries(S.hutang).sort((a,b)=>(a[1].tgl||'').localeCompare(b[1].tgl||'')).map(([id,d])=>[d.arah==='mereka'?'Dipinjam orang':'Hutangku',d.app,d.ket||'',tg(d.tgl),n0(d.jml),dibayar(id,d),sisa(id,d),d.kode||''])],[14,18,26,13,13,13,13,22]);
    tambah('Paket COD',[['Barang','Harga','Dipesan','Perkiraan awal','Perkiraan akhir','Sampai','Dibayar','Kode pesanan','No. resi'],...[...pakJalan(),...pakSampai()].map(([,p])=>[p.nama,pakJml(p),tg(p.pesan),tg(p.est1),tg(p.est2),tg(p.sampai),pakBayar(p),p.kode||'',p.resi||''])],[28,13,12,14,14,12,16,22,22]);
    const nama='Cashlog '+today()+'.xlsx',blob=new Blob([X.write(w,{type:'array',bookType:'xlsx'})],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
    const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=nama;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);toast('Excel siap')
  }catch(e){toast('Gagal menyiapkan Excel, cek internet')}
  B.disabled=false;B.textContent='Unduh Excel'});

/* ---------- pulihkan cadangan ---------- */
let daftarCad=[];
const jamS=w=>{const d=new Date(w);return tglS(ymd(d))+' pukul '+String(d.getHours()).padStart(2,'0')+'.'+String(d.getMinutes()).padStart(2,'0')};
const namaCad=c=>c.id==='pulih'?'Sebelum pemulihan terakhir':'Keadaan sebelum '+jamS(c.waktu);
const gagalCad=e=>{if(e?.code!=='sesi'&&e?.code!=='login')toast(e?.pesan||'Butuh internet untuk memulihkan cadangan. Coba lagi')};
$('cadB').addEventListener('click',async()=>{const s=sesi,b=$('cadB');if(!TOKEN||b.disabled)return;b.disabled=true;
  try{daftarCad=(await api('/api/cadangan',{},25000,s)).daftar;
    if(!daftarCad.length)return toast('Belum ada cadangan. Cadangan dibuat otomatis setiap hari kamu mencatat');
    dlg('Pulihkan cadangan','<p class="hint">Pilih keadaan yang ingin dikembalikan. Kamu bisa membandingkan isinya dulu.</p>'
      +daftarCad.map(c=>`<button type="button" class="ln lnb" data-cad="${esc(c.id)}"><span class="t"><b>${esc(namaCad(c))}</b>${c.id==='pulih'?`<small>${esc(jamS(c.waktu))}</small>`:''}</span></button>`).join(''),()=>{})}
  catch(e){gagalCad(e)}finally{b.disabled=false}});
async function formCadangan(id){const s=sesi,c=daftarCad.find(x=>x.id===id);if(!c)return;let r;
  try{r=await api('/api/cadangan?id='+encodeURIComponent(id),{},25000,s)}catch(e){return gagalCad(e)}
  const kolom=[['tx','Catatan'],['akun','Dompet'],['hutang','Hutang dan pinjaman'],['rutin','Rutin'],['paket','Paket COD']];
  dlg(namaCad(c),`<div class="ln cad"><span class="t"><small>Isi</small></span><small>Cadangan</small><small>Sekarang</small></div>`
    +kolom.map(([k,n])=>`<div class="ln cad"><span class="t">${n}</span><b>${n0(r.jumlah[k])}</b><span>${Object.keys(S[k]).length}</span></div>`).join('')
    +`<p class="hint">${r.terakhir?'Catatan terakhir di cadangan: '+esc(tglS(r.terakhir))+'. ':''}Semua data sekarang akan diganti. Keadaan sekarang disimpan dulu sebagai "Sebelum pemulihan terakhir", jadi bisa dikembalikan. Foto yang sudah dihapus tidak ikut kembali.</p>`
    +'<button class="save" id="cadGo">Pulihkan</button>',async()=>{const b=$('cadGo'),x=$('dX');b.disabled=x.disabled=true;b.textContent='Memulihkan…';
      try{await s.chain;await kunciSinkron(s,async()=>{aktif(s);if(antre(s,true).length)await kirim(s,false);
          merge(s,await api('/api/cadangan',{method:'POST',body:JSON.stringify({id,waktu:r.waktu})},60000,s))});
        x.disabled=false;tutup();toast('Cadangan dipulihkan');flush()}
      catch(e){if(s===sesi)gagalCad(e)}
      finally{if(s===sesi){b.disabled=x.disabled=false;b.textContent='Pulihkan'}}})}

/* ---------- mulai ---------- */
{const h=new Date().getHours();$('greet').textContent=h<11?'Selamat pagi':h<15?'Selamat siang':h<18?'Selamat sore':'Selamat malam'}
let lmode='login',gAktif=false,gAksi='',gTunda=false,akunSandi=null,pulihAt=0;
const GINFO='Google ini belum terhubung ke akun Cashlog. Pilih username untuk akun baru. Sudah punya akun? Masuk dengan password, lalu hubungkan Google di menu Dompet.';
const GPESAN={gagal:'Login Google gagal. Coba lagi',batal:'Login Google dibatalkan',terhubung:'Google terhubung',dipakai:'Akun Google ini sudah dipakai akun Cashlog lain',sudah:'Akun ini sudah terhubung ke Google lain',beda:'Pilih akun Google yang terhubung ke akun Cashlog ini'};
const KINFO='Kode pemulihan diberikan saat kamu mendaftar atau dibuat di menu Dompet. Tidak punya kodenya? Kembali, lalu masuk dengan Google kalau akunmu sudah terhubung.';
const tanpaG=m=>m==='google'||m==='pulih';
function setMode(m){lmode=m;for(const b of $('lseg').children)b.classList.toggle('on',b.dataset.m===m);
  $('lseg').hidden=tanpaG(m);$('gInfo').hidden=!tanpaG(m);$('gInfo').textContent=m==='google'?GINFO:m==='pulih'?KINFO:'';
  $('nameBox').hidden=m!=='signup';$('kodeBox').hidden=m!=='pulih';
  $('passBox').hidden=m==='google';$('pass2Box').hidden=m!=='signup'&&m!=='pulih';$('lupaBtn').hidden=m!=='login';
  const pL=$('passBox').querySelector('label');if(pL)pL.textContent=m==='pulih'?'Password baru':'Password';
  $('lockGo').textContent=m==='login'?'Masuk':m==='pulih'?'Ganti password':'Buat akun';$('gMasuk').hidden=!gAktif||tanpaG(m);
  $('lPass').autocomplete=m==='login'?'current-password':'new-password';
  $('lswitch').innerHTML=m==='login'?'Belum punya akun? <button type="button" data-m="signup">Daftar</button>':m==='pulih'?'Ingat password? <button type="button" data-m="login">Masuk</button>':'Sudah punya akun? <button type="button" data-m="login">Masuk</button>';
  $('lockMsg').textContent=''}
function cekGoogle(){$('gMasuk').hidden=!gAktif||tanpaG(lmode);
  fetch('/api/google').then(r=>r.ok?r.json():{}).then(j=>{gAktif=!!j.enabled;$('gMasuk').hidden=!gAktif||tanpaG(lmode)}).catch(()=>{gAktif=false;$('gMasuk').hidden=true})}
function lock(msg){$('lock').hidden=false;$('lockMsg').textContent=msg||'';$('lPass').value=$('lPass2').value=$('lKode').value='';cekGoogle()}
function showMe(){if(!ME)return;$('greet').textContent=$('greet').textContent.split(',')[0]+', '+ME.name.split(' ')[0];renderProfil()}
function setKartuGoogle(r){$('gBtn').disabled=false;
  if(!r?.enabled){$('gKartu').hidden=true;$('gBtn').hidden=true;$('gStatus').textContent='';gAksi='';return}
  $('gKartu').hidden=false;
  if(!r.terhubung){$('gStatus').textContent='Belum terhubung';$('gBtn').textContent='Hubungkan Google';$('gBtn').hidden=false;gAksi='hubung'}
  else if(r.sandi){$('gStatus').textContent='Terhubung ke Google';$('gBtn').textContent='Putuskan Google';$('gBtn').hidden=false;gAksi='putus'}
  else{$('gStatus').textContent='Masuk lewat Google';$('gBtn').hidden=true;$('gBtn').textContent='';gAksi=''}}
function setKartuKeamanan(r){
  if(!r?.sandi){$('kKartu').hidden=true;$('kStatus').textContent='';pulihAt=0;return}
  pulihAt=Number(r.pulih)||0;$('kKartu').hidden=false;
  $('kStatus').textContent=pulihAt?'Kode pemulihan dibuat '+tglS(ymd(new Date(pulihAt))):'Belum ada kode pemulihan';
  $('buatKode').textContent=pulihAt?'Buat kode pemulihan baru':'Buat kode pemulihan'}
function tampilKode(kode,judul='Simpan kode pemulihan'){
  dlg(judul,'<p class="hint">Simpan kode ini di tempat aman. Kode hanya tampil sekali ini dan dipakai kalau kamu lupa password.</p>'
    +`<div class="kodep">${esc(kode)}</div><button type="button" class="pill more" data-salin="${esc(kode)}">Salin</button>${simpan('Sudah disimpan')}`,
    ()=>{},null,false)}
function formGantiPw(){const s=sesi;
  dlg('Ganti password',F('Password lama','<input type="password" name="pw" autocomplete="current-password" maxlength="128" required>')
    +F('Password baru','<input type="password" name="baru" autocomplete="new-password" placeholder="Minimal 8 karakter" maxlength="128" required>')
    +F('Ulangi password baru','<input type="password" name="ulang" autocomplete="new-password" placeholder="Ketik ulang password baru" maxlength="128" required>')
    +'<button class="save" id="gantiGo">Simpan password</button>',v=>{
    const pw=String(v.pw||''),baru=String(v.baru||''),ulang=String(v.ulang||'');
    if(!pw)return'Isi password lama';if(baru.length<8)return'Password baru minimal 8 karakter';if(baru.length>128)return'Password maksimal 128 karakter';
    if(baru!==ulang)return'Password baru tidak sama';
    return(async()=>{const b=$('gantiGo'),x=$('dX');b.disabled=x.disabled=true;b.textContent='Menyimpan…';
      try{const jalan=s.chain.then(()=>kunciSinkron(s,async()=>{aktif(s);if(s.sedangHapus)throw{code:'jeda'};
          const r=await api('/api/auth',{method:'POST',body:JSON.stringify({mode:'ganti',password:pw,baru})},25000,s);
          aktif(s);if(!r.token)throw{pesan:'Gagal mengganti password'};simpanToken(s,r.token)}));
        s.chain=jalan.catch(()=>{});await jalan;x.disabled=false;tutup();toast('Password diganti');flush();sinkronIngat()}
      catch(e){if(s===sesi&&e?.code!=='sesi'&&e?.code!=='login'&&e?.code!=='jeda')
        toast(e?.pesan||(e?.code==='ulang'?'Sesi baru saja diperbarui. Coba lagi':e?.code?'Gagal mengganti password. Coba lagi':'Butuh internet untuk mengganti password. Coba lagi'))}
      finally{if(s===sesi){b.disabled=x.disabled=false;b.textContent='Simpan password'}}})()})}
function formBuatKode(){const s=sesi;
  dlg(pulihAt?'Buat kode pemulihan baru':'Buat kode pemulihan',
    '<p class="hint">Kalau sudah pernah membuat kode, kode lama tidak berlaku lagi setelah kode baru dibuat.</p>'
    +F('Password Cashlog','<input type="password" name="pw" autocomplete="current-password" maxlength="128" required>')
    +'<button class="save" id="kodeGo">Buat kode</button>',v=>{
    const pw=String(v.pw||'');if(!pw)return'Isi password kamu';
    return(async()=>{const b=$('kodeGo'),x=$('dX');b.disabled=x.disabled=true;b.textContent='Membuat…';
      try{const r=await api('/api/auth',{method:'POST',body:JSON.stringify({mode:'kode',password:pw})},25000,s);
        aktif(s);if(!r.kode)throw{pesan:'Gagal membuat kode pemulihan'};
        setKartuKeamanan({sandi:true,pulih:r.at||Date.now()});x.disabled=false;tutup();tampilKode(r.kode,'Kode pemulihan baru')}
      catch(e){if(s===sesi&&e?.code!=='sesi'&&e?.code!=='login'&&e?.code!=='jeda')
        toast(e?.pesan||(e?.code==='ulang'?'Sesi baru saja diperbarui. Coba lagi':e?.code?'Gagal membuat kode. Coba lagi':'Butuh internet untuk membuat kode. Coba lagi'))}
      finally{if(s===sesi){b.disabled=x.disabled=false;b.textContent='Buat kode'}}})()})}
$('gantiPw').addEventListener('click',()=>{if(TOKEN&&!sesi.sedangHapus)formGantiPw()});
$('buatKode').addEventListener('click',()=>{if(TOKEN&&!sesi.sedangHapus)formBuatKode()});
async function muatGoogle(){const s=sesi;
  try{const r=await api('/api/google',{},25000,s);aktif(s);gAktif=!!r.enabled;akunSandi=typeof r.sandi==='boolean'?r.sandi:akunSandi;setKartuGoogle(r);setKartuKeamanan(r)}
  catch(e){if(s===sesi){setKartuGoogle(null);setKartuKeamanan(null)}}}
/* ---------- kunci aplikasi: PIN dan sidik jari ---------- */
// Menahan orang yang meminjam HP. Catatan di HP tidak dienkripsi, jadi ini bukan pengganti kunci layar HP.
// Layarnya dibuat di sini supaya index.html lama dari cache tidak membuat kuncinya hilang.
const TINGGAL=6e4,JEDA=[30,60,300,900,3600],kunciPin=u=>'bukuUang.kunci.'+u,bisaPin=!!globalThis.crypto?.subtle;
{const w=document.createElement('div');w.id='pinL';w.className='pinl';w.hidden=true;w.style.cssText='position:fixed;inset:0;z-index:40;background:var(--bg);overflow-y:auto';
  w.innerHTML='<form id="pinF" class="pinf" autocomplete="off" novalidate><div class="av">Rp</div><h2>Cashlog terkunci</h2><label class="f" for="pinI">Masukkan PIN</label><input type="text" id="pinI" class="pin" inputmode="numeric" maxlength="6" autocomplete="off"><p id="pinM" class="lmsg" role="alert"></p><button type="button" class="pill more" id="pinBio" hidden>Pakai sidik jari atau Face ID</button><button type="button" class="del" id="pinLupa">Lupa PIN?</button></form>';
  document.body.appendChild(w)}
let terkunci=false,nKunci=0,tinggal=0,bioJalan=null,cekJalan=false,pinT,bioAda=false,pinMem=null;
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join(''),dariHex=s=>Uint8Array.from(String(s).match(/../g)||[],x=>parseInt(x,16));
const acak=n=>crypto.getRandomValues(new Uint8Array(n));
// Salah PIN tetap terhitung di tab ini walau penyimpanan HP penuh.
const bacaPin=u=>{if(!u)return null;const c=ls.get(kunciPin(u),null);return c&&pinMem?.u===u&&pinMem.c.hash===c.hash?pinMem.c:c};
// Panjang isinya dibuat tetap (salah 1 angka, sampai 13 angka) supaya bisa ditimpa walau penyimpanan sudah penuh.
function simpanPin(u,c){c={...c,salah:Math.min(9,n0(c.salah)),sampai:n0(c.sampai)||1e12};const ok=ls.set(kunciPin(u),c);pinMem=ok?null:{u,c};return ok}
async function hashPin(pin,garam,putaran){const k=await crypto.subtle.importKey('raw',Uint8Array.from(pin,x=>x.charCodeAt(0)),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:dariHex(garam),iterations:putaran},k,256))}
const jedaPin=n=>n<5?0:JEDA[Math.min(n-5,JEDA.length-1)]*1000;
// Kalau jam HP dimundurkan, tenggatnya dihitung ulang supaya tunggunya tidak macet.
function sisaTunggu(u){const c=bacaPin(u),j=jedaPin(n0(c?.salah)),t=n0(c?.sampai)-Date.now();if(t<=0||!j)return 0;if(t>j){simpanPin(u,{...c,sampai:Date.now()+j});return j}return t}
const teksTunggu=ms=>{const d=Math.ceil(ms/1000);return'Terlalu banyak salah. Coba lagi dalam '+(d<60?d+' detik':Math.ceil(d/60)+' menit')};
// Hasil '' berarti benar.
async function cekPin(u,pin){const c=bacaPin(u);if(!c)return'';const t=sisaTunggu(u);if(t)return teksTunggu(t);
  // Dihitung salah dulu, supaya menutup aplikasi saat PIN diperiksa tidak memberi percobaan gratis.
  const salah=n0(c.salah)+1;simpanPin(u,{...c,salah,sampai:jedaPin(salah)?Date.now()+jedaPin(salah):0});
  if(await hashPin(pin,c.garam,c.putaran)!==c.hash)return salah>=5?teksTunggu(jedaPin(salah)):`PIN salah. Sisa ${5-salah} percobaan`;
  const k=bacaPin(u);if(k&&k.hash!==c.hash)return'PIN baru saja diganti. Coba lagi';if(k)simpanPin(u,{...k,salah:0,sampai:0});return''}
// visibility untuk browser lama yang belum mengenal inert.
function bekukan(ya){for(const e of document.body.children)if(e.id!=='pinL'){e.inert=ya;e.style.visibility=ya?'hidden':''}}
function kunciAplikasi(){if(!TOKEN||!bacaPin(sesi.u))return;
  if(!terkunci){terkunci=true;nKunci++;bekukan(true);document.activeElement?.blur?.();$('pinI').value='';$('pinM').textContent=''}
  $('pinL').hidden=$('pinF').hidden=false;$('pinBio').hidden=!bacaPin(sesi.u).bio||!navigator.credentials;tampilTunggu();
  if(document.visibilityState==='visible'){$('pinI').focus();bukaBio(true)}}
function lepasKunci(){terkunci=false;nKunci++;clearTimeout(pinT);bioJalan?.abort();bioJalan=null;bekukan(false);$('pinF').hidden=true;
  // PIN bisa selesai diperiksa setelah aplikasi ditinggal; penutupnya dilepas saat kembali.
  $('pinL').hidden=!TOKEN||document.visibilityState==='visible';$('pinI').disabled=false;$('pinI').value='';$('pinM').textContent=''}
function tampilTunggu(){clearTimeout(pinT);if(!terkunci)return;const t=sisaTunggu(sesi.u),i=$('pinI');
  if(t){i.disabled=true;$('pinM').textContent=teksTunggu(t);pinT=setTimeout(tampilTunggu,1000)}
  else if(i.disabled){i.disabled=false;$('pinM').textContent='';i.focus()}}
async function cobaPin(){const i=$('pinI'),pin=i.value,ke=nKunci;if(!terkunci||cekJalan||!/^\d{6}$/.test(pin))return;cekJalan=true;
  try{const m=await cekPin(sesi.u,pin);if(ke!==nKunci)return;if(!m)return lepasKunci();i.value='';$('pinM').textContent=m;tampilTunggu()}
  catch(e){if(ke===nKunci){i.value='';$('pinM').textContent='PIN gagal diperiksa. Coba lagi'}}
  finally{cekJalan=false}}
async function bukaBio(otomatis){const c=bacaPin(sesi.u);if(!terkunci||!c?.bio||!navigator.credentials)return;
  if(bioJalan){if(otomatis)return;bioJalan.abort()}
  const a=bioJalan=new AbortController(),ke=nKunci;
  try{const r=await navigator.credentials.get({signal:a.signal,publicKey:{challenge:acak(32),timeout:60000,userVerification:'required',allowCredentials:[{type:'public-key',id:dariHex(c.bio),transports:['internal']}]}});
    // Bit ke-3 menandakan HP benar-benar memeriksa pemiliknya, bukan sekadar sentuhan.
    if(ke!==nKunci)return;if(!r||hex(r.rawId)!==c.bio||!(new Uint8Array(r.response.authenticatorData)[32]&4))throw 0;
    const k=bacaPin(sesi.u);if(k?.bio!==c.bio)throw 0;simpanPin(sesi.u,{...k,salah:0,sampai:0});lepasKunci()}
  catch(e){if(!otomatis&&ke===nKunci&&bioJalan===a)$('pinM').textContent='Belum berhasil. Coba lagi atau pakai PIN'}
  finally{if(bioJalan===a)bioJalan=null}}
// Saat ditinggal, isi aplikasi langsung ditutup supaya tidak terlihat di daftar aplikasi atau sekilas saat kembali.
function saatTampil(){if(document.visibilityState!=='visible'){if(TOKEN)tinggal=tinggal||Date.now();if(TOKEN&&bacaPin(sesi.u)){if(!terkunci)$('pinF').hidden=true;$('pinL').hidden=false}return}
  const t=tinggal;tinggal=0;if(terkunci)return kunciAplikasi();if(!t)return;
  const lama=Date.now()-t;if(lama>TINGGAL||lama<0)kunciAplikasi();if(!terkunci)$('pinL').hidden=true}
document.addEventListener('visibilitychange',saatTampil);addEventListener('pageshow',saatTampil);
document.addEventListener('focusin',e=>{if(terkunci&&!e.target.closest?.('#pinL'))$('pinI').focus()});
$('pinI').addEventListener('input',()=>{const i=$('pinI');i.value=i.value.replace(/\D/g,'').slice(0,6);cobaPin()});
$('pinF').addEventListener('submit',e=>{e.preventDefault();cobaPin()});
$('pinBio').addEventListener('click',()=>bukaBio(false));
$('pinLupa').addEventListener('click',()=>{const u=sesi.u,c=bacaPin(u);if(!terkunci||!c)return;const n=antre(sesi).length,draf=$('addOv').classList.contains('show')||$('ov').classList.contains('show');
  // Login Google memuat ulang halaman, jadi catatan yang hanya ada di memori harus terkirim dulu.
  if(hanyaMem()){$('pinM').textContent='Ada catatan yang belum tersimpan di HP. Sambungkan internet, tunggu sebentar, lalu coba lagi';flush();return}
  if(!confirm('Kamu akan keluar, lalu masuk lagi dengan password atau Google. Perlu internet.'+(n?' '+n+' perubahan belum terkirim akan dikirim setelah kamu masuk lagi.':'')+(draf?' Isian yang belum disimpan akan hilang.':'')))return;
  // PIN baru dihapus setelah pemiliknya berhasil masuk lagi.
  const k={...c,lupa:true},ok=simpanPin(u,k);keluar();if(!ok)simpanPin(u,k)}); // Keluar membebaskan ruang penyimpanan.
function pinSetelahMasuk(){const u=ME.username;if(!bacaPin(u)?.lupa)return false;pinMem=null;return ls.del(kunciPin(u))}
function renderPin(){const c=TOKEN?bacaPin(sesi.u):null;$('pKartu').hidden=!TOKEN||!bisaPin;
  $('pStatus').textContent=c?'Aktif di perangkat ini. Terkunci saat dibuka dan setelah ditinggal lebih dari 1 menit.':'Minta PIN setiap kali Cashlog dibuka di perangkat ini.';
  $('pinB').textContent=c?'Ganti PIN':'Pasang PIN';$('pinX').hidden=!c;$('bioB').hidden=!c||!(c.bio||bioAda);$('bioB').textContent=c?.bio?'Matikan sidik jari atau Face ID':'Pakai sidik jari atau Face ID'}
const inPin=(n,l,x='')=>F(l,`<input type="text" class="pin" name="${n}" inputmode="numeric" maxlength="6" autocomplete="off" required ${x}>`);
const pinLemah=p=>/^(\d)\1+$/.test(p)||'01234567890'.includes(p)||'09876543210'.includes(p);
// Dialog PIN: pesan salah tetap di dialog, dan hasil yang datang setelah akun berganti diabaikan.
function dlgPin(judul,isi,tombol,kerja){const s=sesi;let sibuk=false;
  const kirimPin=v=>{if(sibuk)return Promise.resolve();sibuk=true;
    return(async()=>{try{const m=await kerja(v,s,buka);if(!buka())return;if(m)$('pinP').textContent=m;else{tutup();renderPin()}}
      catch(e){if(buka())$('pinP').textContent='Gagal. Coba lagi'}finally{sibuk=false}})()},buka=()=>s===sesi&&dSub===kirimPin;
  dlg(judul,isi+'<p class="lmsg" id="pinP" role="alert"></p>'+simpan(tombol),kirimPin)}
$('pinB').addEventListener('click',()=>{if(!TOKEN||!bisaPin)return;const ada=!!bacaPin(sesi.u);
  dlgPin(ada?'Ganti PIN':'Pasang PIN',(ada?inPin('lama','PIN sekarang'):'<p class="hint">Kalau lupa PIN, kamu perlu masuk lagi dengan password atau Google. PIN tidak menggantikan kunci layar HP.</p>')+inPin('baru','PIN baru, 6 angka')+inPin('ulang','Ulangi PIN baru'),'Simpan PIN',async(v,s,buka)=>{
    if(!/^\d{6}$/.test(v.baru||''))return'PIN harus 6 angka';if(pinLemah(v.baru))return'PIN terlalu mudah ditebak';if(v.baru!==v.ulang)return'PIN tidak sama';
    if(bacaPin(s.u)){const m=await cekPin(s.u,v.lama||'');if(m)return m}
    const garam=hex(acak(16)),putaran=200000,hash=await hashPin(v.baru,garam,putaran);if(!buka())return'';
    const c=bacaPin(s.u);if(!ls.set(kunciPin(s.u),{garam,putaran,hash,salah:0,sampai:1e12,...(c?.bio?{bio:c.bio}:{})}))return'Penyimpanan HP penuh. PIN belum tersimpan';
    pinMem=null;toast(ada?'PIN diganti':'PIN dipasang');return''})});
$('pinX').addEventListener('click',()=>{if(!TOKEN||!bacaPin(sesi.u))return;
  dlgPin('Matikan PIN',inPin('lama','PIN sekarang'),'Matikan',async(v,s,buka)=>{const m=await cekPin(s.u,v.lama||'');if(m||!buka())return m;
    if(!ls.del(kunciPin(s.u)))return'Gagal. Coba lagi';pinMem=null;toast('PIN dimatikan');return''})});
$('bioB').addEventListener('click',async()=>{const s=sesi,c=bacaPin(s.u),b=$('bioB');if(!TOKEN||!c||b.disabled)return;
  if(c.bio){const{bio,...k}=c;simpanPin(s.u,k);renderPin();return toast('Sidik jari atau Face ID dimatikan')}
  b.disabled=true;
  try{const r=await navigator.credentials.create({publicKey:{challenge:acak(32),rp:{name:'Cashlog'},user:{id:acak(16),name:s.u,displayName:ME.name},pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],timeout:60000,attestation:'none',
      authenticatorSelection:{authenticatorAttachment:'platform',userVerification:'required',residentKey:'discouraged'}}});
    const k=bacaPin(s.u);if(s!==sesi||!r||!k)return;if(ls.set(kunciPin(s.u),{...k,bio:hex(r.rawId)}))toast('Sidik jari atau Face ID aktif');else toast('Penyimpanan HP penuh. Belum tersimpan')}
  catch(e){if(s===sesi)toast('Sidik jari atau Face ID belum aktif. PIN tetap dipakai')}
  finally{b.disabled=false;renderPin()}});
globalThis.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.().then(x=>{bioAda=!!x&&!!navigator.credentials;renderPin()}).catch(()=>{});
/* ---------- pengingat jatuh tempo ---------- */
const kunciIngat=u=>'bukuUang.ingat.'+u,ingatAktif=u=>!!(u&&ls.get(kunciIngat(u),false));
const ios=()=>{const ua=navigator.userAgent||'';return/iPad|iPhone|iPod/.test(ua)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1};
const dipasang=()=>!!(navigator.standalone||globalThis.matchMedia?.('(display-mode: standalone)')?.matches);
const bisaPush=()=>!!(navigator.serviceWorker&&globalThis.PushManager&&globalThis.Notification);
const swAda=()=>navigator.serviceWorker.getRegistration?navigator.serviceWorker.getRegistration():navigator.serviceWorker.ready;
// ready tidak pernah selesai kalau service worker gagal terpasang, jadi diberi batas waktu.
const swSiap=()=>Promise.race([navigator.serviceWorker.ready,new Promise((_,x)=>setTimeout(()=>x({pesan:'Pengingat belum siap. Muat ulang aplikasi, lalu coba lagi'}),10000))]);
const B64U='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
function dariB64u(s){const t=String(s||'').replace(/=+$/,''),o=[];if(!t)throw new Error('kunci');
  let b=0,n=0;for(const c of t){const v=B64U.indexOf(c);if(v<0)throw new Error('kunci');b=(b<<6)|v;n+=6;if(n>=8){n-=8;o.push((b>>n)&255);b&=(1<<n)-1}}
  return new Uint8Array(o)}
function samaKunci(a,b){if(!a||!b)return false;
  const x=ArrayBuffer.isView(a)?new Uint8Array(a.buffer,a.byteOffset,a.byteLength):new Uint8Array(a);
  if(x.length!==b.length)return false;for(let i=0;i<x.length;i++)if(x[i]!==b[i])return false;return true}
function dataSub(sub){const j=sub?.toJSON?sub.toJSON():sub;return j?.endpoint&&j?.keys?.p256dh&&j?.keys?.auth?{endpoint:j.endpoint,keys:{p256dh:j.keys.p256dh,auth:j.keys.auth}}:null}
function zonaKini(){try{return Intl.DateTimeFormat().resolvedOptions().timeZone||'Asia/Jakarta'}catch(e){return'Asia/Jakarta'}}
let ingatQ=Promise.resolve(),ingatSibuk=null,ingatGagal=null,mauHut=false;
// Semua operasi langganan berurutan, juga antartab, karena satu browser hanya punya satu langganan.
function antreIngat(fn){if(navigator.locks)return navigator.locks.request('bukuUang.ingat',fn);const p=ingatQ.then(fn,fn);ingatQ=p.catch(()=>{});return p}
const akunKini=s=>s===sesi&&ls.get('bukuUang.me')?.username===s.u; // tab lama bisa masih memegang akun yang sudah keluar
function cekBukaHut(){const p=new URLSearchParams(location.search);if(p.get('buka')!=='hut')return;mauHut=true;p.delete('buka');const s=p.toString();history.replaceState(null,'',s?'/?'+s:'/')}
function bukaHut(){if(!TOKEN){mauHut=true;return}if(sesi.sedangHapus)return;mauHut=false;hutV='aku';renderHut();go('hut')}
cekBukaHut();
if(navigator.serviceWorker?.addEventListener)navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.buka==='hut')bukaHut()});
function renderIngat(){
  if(!TOKEN||!sesi.u){$('iKartu').hidden=true;$('ingatB').disabled=$('ingatUji').disabled=false;return}
  if(ios()&&!dipasang()){$('iKartu').hidden=false;$('iStatus').textContent='Pasang Cashlog ke Layar Utama lewat Safari untuk menyalakan pengingat. Caranya ada di kartu Pasang Cashlog.';$('ingatB').hidden=$('ingatUji').hidden=true;return}
  if(!bisaPush()){$('iKartu').hidden=true;return}
  $('iKartu').hidden=false;
  const izin=Notification.permission,aktif=ingatAktif(sesi.u),sibuk=ingatSibuk===sesi;
  if(izin==='denied'){
    $('iStatus').textContent='Izin notifikasi diblokir. Aktifkan izin notifikasi untuk Cashlog di setelan browser atau HP.';
    $('ingatB').hidden=false;$('ingatB').textContent=aktif?'Matikan pengingat':'Aktifkan pengingat';$('ingatB').disabled=sibuk||!aktif;$('ingatUji').hidden=true;return}
  const nyala=aktif&&izin==='granted';
  $('iStatus').textContent=nyala&&ingatGagal===sesi?'Belum tersambung ke server. Dicoba lagi saat ada internet.':nyala?'Aktif di perangkat ini. Mengingatkan tagihan yang mendekati atau lewat jatuh tempo tanpa menampilkan nama atau jumlahnya.':'Ingatkan tagihan yang mendekati atau lewat jatuh tempo di perangkat ini.';
  $('ingatB').hidden=false;$('ingatB').textContent=sibuk?'Menyiapkan…':nyala?'Matikan pengingat':'Aktifkan pengingat';$('ingatB').disabled=sibuk;
  $('ingatUji').hidden=!nyala;$('ingatUji').disabled=sibuk}
async function kirimPasang(s,baru){
  if(!akunKini(s))return false;
  const r=await api('/api/ingat',{},25000,s);if(s!==sesi)return false;
  const kunci=r?.kunci;if(!kunci)throw{pesan:'Pengingat belum siap di server'};
  const key=dariB64u(kunci);
  const reg=await swSiap();if(s!==sesi)return false;
  let sub=await reg.pushManager.getSubscription();if(s!==sesi)return false;
  const kunciLama=sub?.options?.applicationServerKey;
  if(sub&&(baru||(kunciLama&&!samaKunci(kunciLama,key)))){
    await sub.unsubscribe().catch(()=>{});if(s!==sesi)return false;sub=null}
  let buat=false;
  if(!sub){
    sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});buat=true;
    if(s!==sesi){await sub.unsubscribe().catch(()=>{});return false}}
  const data=dataSub(sub);
  if(!data){if(buat)await sub.unsubscribe().catch(()=>{});throw{pesan:'Gagal menyiapkan pengingat di perangkat ini'}}
  try{await api('/api/ingat',{method:'POST',body:JSON.stringify({mode:'pasang',sub:data,zona:zonaKini()})},25000,s)}
  catch(e){if(buat&&baru&&s===sesi)await sub.unsubscribe().catch(()=>{});throw e}
  return s===sesi}
async function matikanIngat(s){
  const reg=await swAda();if(s!==sesi)return;
  const sub=reg?await reg.pushManager.getSubscription().catch(()=>null):null;if(s!==sesi)return;
  if(sub?.endpoint){
    try{await api('/api/ingat',{method:'POST',body:JSON.stringify({mode:'lepas',endpoint:sub.endpoint})},25000,s)}
    catch(e){if(e?.code==='sesi'||e?.code==='login')return}
    if(s!==sesi)return;
    await sub.unsubscribe().catch(()=>{});if(s!==sesi)return}
  ls.del(kunciIngat(s.u));renderIngat();toast('Pengingat dimatikan')}
function sinkronIngat(){
  const s=sesi;if(!TOKEN||!s.u||s.sedangHapus||!bisaPush()||!ingatAktif(s.u)||Notification.permission!=='granted')return Promise.resolve();
  return antreIngat(async()=>{
    if(s!==sesi||s.sedangHapus||!TOKEN||!ingatAktif(s.u)||Notification.permission!=='granted')return;
    try{if(await kirimPasang(s,false))ingatGagal=null}catch(e){if(s===sesi)ingatGagal=s}
    if(s===sesi)renderIngat()})}
function ingatKeluar(lepas){renderIngat();if(!lepas||!bisaPush())return;
  // Akun lain yang sudah masuk dan menyalakan pengingat memakai langganan yang sama.
  antreIngat(async()=>{try{if(ingatAktif(ls.get('bukuUang.me')?.username))return;const reg=await swAda(),sub=reg?await reg.pushManager.getSubscription():null;if(sub)await sub.unsubscribe()}catch(e){}})}
$('ingatB').addEventListener('click',async()=>{
  const s=sesi;if(!TOKEN||!s.u||s.sedangHapus||!bisaPush()||ingatSibuk===s)return;
  const izin0=Notification.permission,aktif=ingatAktif(s.u);
  if(aktif&&(izin0==='granted'||izin0==='denied')){
    ingatSibuk=s;renderIngat();
    await antreIngat(async()=>{try{if(s===sesi&&!s.sedangHapus)await matikanIngat(s)}finally{if(ingatSibuk===s){ingatSibuk=null;renderIngat()}}});return}
  if(izin0==='denied'){renderIngat();toast('Izin notifikasi diblokir. Aktifkan di setelan browser atau HP');return}
  ingatSibuk=s;renderIngat();
  // Safari mengharuskan requestPermission dipanggil langsung di dalam klik, sebelum await jaringan.
  let izin=izin0;
  if(izin==='default'){try{izin=await Notification.requestPermission()}catch(e){izin='denied'}if(s!==sesi)return}
  if(izin!=='granted'){if(ingatSibuk===s)ingatSibuk=null;renderIngat();toast(izin==='denied'?'Izin notifikasi diblokir. Aktifkan di setelan browser atau HP':'Izin notifikasi belum diberikan');return}
  await antreIngat(async()=>{
    try{if(s!==sesi||s.sedangHapus)return;
      if(await kirimPasang(s,true)){ingatGagal=null;if(ls.set(kunciIngat(s.u),true))toast('Pengingat aktif');else toast('Penyimpanan HP penuh. Pengingat belum tersimpan')}}
    catch(e){if(s!==sesi||e?.code==='sesi'||e?.code==='login')return;toast(e?.pesan||'Gagal mengaktifkan pengingat. Cek internet, lalu coba lagi')}
    finally{if(ingatSibuk===s){ingatSibuk=null;renderIngat()}}})});
$('ingatUji').addEventListener('click',()=>{
  const s=sesi;if(!TOKEN||!s.u||s.sedangHapus||!bisaPush()||ingatSibuk===s||!ingatAktif(s.u))return;
  ingatSibuk=s;renderIngat();
  antreIngat(async()=>{
    try{if(s!==sesi||s.sedangHapus)return;
      const reg=await swAda();if(s!==sesi)return;
      const sub=reg?await reg.pushManager.getSubscription().catch(()=>null):null;if(s!==sesi)return;
      if(!sub?.endpoint){toast('Pengingat perlu dinyalakan ulang. Matikan lalu aktifkan lagi');return}
      await api('/api/ingat',{method:'POST',body:JSON.stringify({mode:'contoh',endpoint:sub.endpoint})},25000,s);if(s!==sesi)return;
      toast('Contoh pengingat dikirim')}
    catch(e){if(s!==sesi||e?.code==='sesi'||e?.code==='login')return;
      if(e?.code===404)toast('Pengingat perlu dinyalakan ulang. Matikan lalu aktifkan lagi');
      else if(e?.code===429)toast(e.pesan||'Tunggu sebentar sebelum mengirim contoh lagi');
      else toast(e?.pesan||'Gagal mengirim contoh. Cek internet, lalu coba lagi')}
    finally{if(ingatSibuk===s){ingatSibuk=null;renderIngat()}}})});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&TOKEN)renderIngat()});
addEventListener('online',()=>{if(ingatGagal&&ingatGagal===sesi)sinkronIngat()});
/* ---------- pasang aplikasi ---------- */
// Chrome memberi tahu kalau bisa dipasang. iPhone tidak punya tombolnya, jadi ditampilkan langkahnya.
const TUTUP_PASANG='bukuUang.pasangTutup',UA=navigator.userAgent||'';
// Browser di dalam aplikasi lain tidak bisa memasang apa pun.
const dalamApp=/FBAN|FBAV|Instagram|Line\/|TikTok|musical_ly|BytedanceWebview|Twitter/i.test(UA);
let tawar=null;
const caraPasang=()=>dipasang()?'':tawar?'tombol':ios()?'iphone':'';
function renderPasang(){const c=TOKEN?caraPasang():'',teks=c==='iphone'?'Supaya terbuka seperti aplikasi biasa dan pengingat bisa dipakai.':'Supaya terbuka seperti aplikasi biasa dari layar utama.',b=c==='iphone'?'Lihat caranya':'Pasang aplikasi';
  $('pasangK').hidden=!c;$('pasangK').innerHTML=c?`<b>Pasang Cashlog</b><p class="hint">${teks}</p><button type="button" class="pill more" data-pasang="1">${b}</button>`:'';
  const h=c&&!ls.get(TUTUP_PASANG,false);$('pasangH').hidden=!h;
  $('pasangH').innerHTML=h?`<div class="card"><b>Pasang Cashlog di layar utama</b><p class="hint">${teks}</p><div class="cekb"><button type="button" class="mini" data-pasangnanti="1">Nanti saja</button><button type="button" class="mini g" data-pasang="1">${b}</button></div></div>`:''}
async function pasangApp(){const c=caraPasang();if(!c)return renderPasang();
  if(c==='tombol'){const t=tawar;tawar=null; // Hanya boleh dipakai sekali; Chrome mengirim yang baru kalau dibatalkan.
    try{await t.prompt();await t.userChoice}catch(e){}return renderPasang()}
  const n=antre(sesi).length,L=dalamApp?['Buka menu di pojok layar, lalu pilih <b>Buka di Safari</b>','Setelah Cashlog terbuka di Safari, masuk, lalu ketuk <b>Lihat caranya</b> lagi']:
    ['Ketuk tombol <b>Bagikan</b> (kotak dengan panah ke atas). Kalau tidak terlihat, ketuk dulu tombol <b>•••</b>','Gulir ke bawah, lalu pilih <b>Tambah ke Layar Utama</b>','Ketuk <b>Tambah</b>','Buka Cashlog dari layar utama, lalu masuk lagi dengan akun yang sama'];
  dlg('Pasang di iPhone atau iPad',`<ol class="cara">${L.map(x=>`<li>${x}</li>`).join('')}</ol>`+(n?`<p class="lmsg">${n} perubahan belum terkirim. Sambungkan internet dulu, karena aplikasi yang dipasang tidak bisa melihat catatan yang belum terkirim.</p>`:'')+simpan('Mengerti'),()=>{})}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();tawar=e;renderPasang()});
addEventListener('appinstalled',()=>{tawar=null;renderPasang();toast('Cashlog terpasang')});
// Antrean yang belum terkirim sengaja tidak dihapus: dikirim setelah pemiliknya masuk lagi.
// Tab lain mungkin sudah masuk dengan sesi baru; sesi itu tidak ikut dihapus.
function signOut(msg,keluar){let simpan='';try{simpan=localStorage.getItem('bukuUang.token')||''}catch(e){}
  const akhir=keluar?ls.get('bukuUang.me')?.username===sesi.u:simpan===TOKEN;
  if(akhir){ls.del('bukuUang.token');ls.del('bukuUang.me');ls.del(cache(sesi))}
  clearTimeout(sesi.retry);clearTimeout(sesi.bersih);TOKEN='';ME=null;sesi=sesiBaru();akunSandi=null;S=full();
  kosongkanFoto();closeAdd();tutup();$('dX').disabled=false;$('dF').innerHTML='';setKartuGoogle(null);setKartuKeamanan(null);lepasKunci();renderPin();renderPasang();ingatKeluar(akhir);render();setMode('login');lock(msg);if(gTunda&&!keluar){gTunda=false;selesaiGoogle()}}
function bersihkanLokalAkun(u,penyimpanan=true){const s={u},p=pref(s),f=prefFoto(s),milik=k=>k?.startsWith(p)||k?.startsWith(f);
  for(const k of mem.keys())if(milik(k))mem.delete(k);
  for(const k of sudah)if(milik(k))sudah.delete(k);
  if(!penyimpanan)return;
  const kunci=new Set([lama(s),cache(s),kunciPin(u),'bukuUang.ingat.'+u,'bukuUang.akunId.'+u,...pilihanDompet.map(j=>prefDompet(j,u))]);
  try{for(let i=0;i<localStorage.length;i++){const k=localStorage.key(i);if(milik(k))kunci.add(k)}}catch(e){}
  if(ls.get('bukuUang.me')?.username===u)for(const k of[LK,...pilihanDompet.map(kunciDompet),'bukuUang.token','bukuUang.me','bukuUang.baru'])kunci.add(k);
  for(const k of kunci)ls.del(k)}
function akhiriHapus(s,siarkan){if(siarkan)bersihkanLokalAkun(s.u);gTunda=false;
  $('note').value=$('kode').value=$('q').value='';$('toast').classList.remove('show');clearTimeout(tT);undo=null;
  signOut(PESAN_HAPUS,true);
  if(siarkan){ls.set(TERHAPUS,{u:s.u,at:Date.now()});ls.del(TERHAPUS)}}
function jedaHapus(s){s.sedangHapus=true;clearTimeout(s.retry);clearTimeout(s.bersih)}
function konfirmasiHapus(aksi,lanjut){const s=sesi,akhir=aksi==='hapus',tertunda=antre(s).length;
  if(akhir)jedaHapus(s);
  const judul='Hapus akun permanen',google='Konfirmasi lewat Google',label=()=>aksi==='mulai'?google:'Hapus permanen';
  const isi=(akhir?'<p><b>Akun Google terverifikasi.</b></p>':'')+
    `<p>Akun <b>${esc(s.u)}</b> dan semua datanya akan dihapus permanen. Unduh Excel dari menu Dompet jika ingin menyimpan salinan catatan.</p>
    <ul><li>Catatan keuangan, dompet, hutang, dan paket COD</li><li>Cadangan harian dan semua foto, termasuk foto profil</li><li>Tautan Google dan sesi di semua perangkat</li></ul>`+
    (tertunda||hanyaMem()?`<p><b>${tertunda} perubahan belum terkirim akan ikut hilang.</b></p>`:'')+
    (aksi==='mulai'&&hanyaMem()?'<p><b>Membuka Google akan memuat ulang halaman dan menghilangkan catatan yang hanya ada di tab ini.</b></p>':'')+
    (aksi==='delete'?F('Password Cashlog','<input type="password" name="pw" autocomplete="current-password" maxlength="128" required>'):'')+
    `<p class="lmsg" id="hapusPesan" role="alert"></p><button class="save${aksi==='mulai'?'':' bahaya'}" id="hapusLanjut">${label()}</button><button type="button" class="del" id="hapusBatal">Batal</button>`;
  let tertahan=false;
  function batal(){s.sedangHapus=false;if(!tertahan)lanjut?.()}
  dlg(judul,isi,async v=>{
    const b=$('hapusLanjut'),m=$('hapusPesan'),c=$('hapusBatal'),x=$('dX'),mulai=aksi==='mulai';
    let pindah=false;
    b.disabled=c.disabled=x.disabled=true;b.textContent=mulai?'Menyiapkan…':'Menghapus…';m.textContent='';jedaHapus(s);
    try{await s.chain;await kunciSinkron(s,async()=>{
      aktif(s);const body=mulai?{mode:'mulai',aksi:'hapus'}:aksi==='delete'?{mode:'delete',password:v.pw}:{mode:'hapus'};
      const r=await api(aksi==='delete'?'/api/auth':'/api/google',{method:'POST',body:JSON.stringify(body),hapus:true},25000,s);
      if(mulai){if(!r.url)throw{pesan:'Gagal membuka konfirmasi Google'};location.assign(r.url);pindah=true}
      else if(r.ok)akhiriHapus(s,true);else throw{pesan:'Gagal menghapus akun. Coba lagi'}
    })}catch(e){if(s!==sesi)return;
      if(!mulai&&(e?.code===503||e?.name==='TimeoutError'))tertahan=true;
      if(akhir&&aksi==='hapus'&&e?.code===403){aksi='mulai';b.classList.remove('bahaya')}
      m.textContent=e?.pesan||(e?.code===503?'Gagal menghapus akun sepenuhnya. Coba lagi sebentar':
        e?.code===429?'Terlalu banyak percobaan. Coba lagi nanti':e?.name==='TimeoutError'?'Server belum merespons. Coba lagi':
        e?.code?'Gagal menghapus akun. Coba lagi':'Penghapusan akun memerlukan koneksi internet. Coba lagi');
      if(!akhir&&!tertahan){s.sedangHapus=false;pull()}
    }finally{if(s===sesi&&!pindah){b.disabled=c.disabled=x.disabled=false;b.textContent=tertahan&&aksi!=='mulai'?'Coba lagi':label()}}
  },batal)}
// Tombol Kembali dari halaman Google bisa menampilkan lagi halaman lama dengan dialog yang terkunci.
addEventListener('pageshow',e=>{if(e.persisted&&sesi.sedangHapus)location.reload()});
$('hapusAkun').addEventListener('click',async()=>{const s=sesi,b=$('hapusAkun');if(!TOKEN||s.sedangHapus||b.disabled)return;
  if(akunSandi===null){b.disabled=true;try{await muatGoogle()}finally{b.disabled=false}}
  if(s!==sesi)return;
  if(akunSandi===null)return toast('Penghapusan akun memerlukan koneksi internet');
  if(!akunSandi&&!gAktif)return toast('Konfirmasi Google sedang tidak aktif');
  konfirmasiHapus(akunSandi?'delete':'mulai')});
const qs=new URLSearchParams(location.search),mauCatat=qs.has('catat'),gHasil=qs.get('google');
if(gHasil!==null)history.replaceState(null,'','/');
async function masuk(awal){$('lock').hidden=true;$('lPass').value=$('lPass2').value=$('lKode').value='';sesi=sesiBaru(ME.username);
  if(awal)kunciAplikasi();renderPin();renderIngat();renderPasang();
  pindahDompet(ME.username);
  // Salinan dari versi lama tidak bernama pemilik, jadi hanya dipakai kalau sesinya memang masih yang sama.
  let d=ls.get(cache(sesi));if(!d&&awal&&(d=ls.get(LK))&&!ls.set(cache(sesi),d));else ls.del(LK);
  tampilAntre(sesi,d);showMe();
  if(awal&&gHasil==='hapus'){akunSandi=false;gAktif=true;go('akun');konfirmasiHapus('hapus',lanjutMasuk);return}
  if(mauHut)bukaHut();
  await lanjutMasuk()}
async function lanjutMasuk(){const s=sesi;
  if(mauCatat&&akunSorted().length&&!$('addOv').classList.contains('show'))openAdd();
  await pull();if(TOKEN)gTunda=false;scanCheck();
  if(mauCatat&&TOKEN&&!$('addOv').classList.contains('show')&&!masuk.sudah)openAdd();masuk.sudah=1;
  if(TOKEN&&Date.now()-ls.get('bukuUang.baru',0)>7*864e5){const awal=TOKEN;
    api('/api/auth',{},25000,s).then(r=>{if(r.token&&s===sesi&&!s.sedangHapus&&TOKEN===awal&&!tokenBaru(s,awal)){simpanToken(s,r.token);sinkronIngat()}}).catch(()=>{})}
  if(TOKEN){muatGoogle();sinkronIngat()}}
async function terimaMasuk(j,baru){
  pindahDompet(ls.get('bukuUang.me')?.username);
  TOKEN=j.token;ME={username:j.username,name:j.name||j.username};ls.set('bukuUang.me',ME);try{localStorage.setItem('bukuUang.token',TOKEN)}catch(e){}ls.set('bukuUang.baru',Date.now());
  const lupa=pinSetelahMasuk();await masuk();if(baru)toast('Akun dibuat. Selamat datang, '+ME.name.split(' ')[0]+'!');else if(lupa)toast('PIN dihapus. Pasang PIN baru di menu Dompet')}
async function selesaiGoogle(){
  $('lockGo').disabled=$('gMasuk').disabled=true;$('lockMsg').textContent='';
  try{const r=await fetch('/api/google',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'selesai'})});
    const j=await r.json().catch(()=>({}));if(!r.ok){$('lockMsg').textContent=j.error||'Gagal masuk dengan Google';return}
    if(j.token)await terimaMasuk(j,false);else if(j.baru){setMode('google');$('lUser').focus()}else $('lockMsg').textContent='Gagal masuk dengan Google';
  }catch(e){$('lockMsg').textContent='Tidak bisa tersambung ke server'}
  finally{$('lockGo').disabled=$('gMasuk').disabled=false}}
$('lseg').addEventListener('click',e=>{if($('lockGo').disabled)return;const b=e.target.closest('[data-m]');if(b)setMode(b.dataset.m)});
$('lswitch').addEventListener('click',e=>{if($('lockGo').disabled)return;const b=e.target.closest('[data-m]');if(b)setMode(b.dataset.m)});
$('lupaBtn').addEventListener('click',()=>{if(!$('lockGo').disabled)setMode('pulih')});
$('eye').addEventListener('click',()=>{const t=$('lPass').type==='password';$('lPass').type=$('lPass2').type=t?'text':'password';$('eye').textContent=t?'Tutup':'Lihat'});
$('gMasuk').addEventListener('click',async()=>{const b=$('gMasuk');if(b.disabled||$('lockGo').disabled)return;
  if([...mem.keys()].some(k=>k.startsWith('bukuUang.op.'))){$('lockMsg').textContent='Ada catatan yang hanya tersimpan di tab ini. Masuk dengan password dulu supaya tidak hilang.';return}
  b.disabled=$('lockGo').disabled=true;$('lockMsg').textContent='';
  try{const r=await fetch('/api/google',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({mode:'mulai'})});
    const j=await r.json().catch(()=>({}));if(!r.ok||!j.url){$('lockMsg').textContent=j.error||'Gagal masuk dengan Google';return}
    location.assign(j.url);
  }catch(e){$('lockMsg').textContent='Tidak bisa tersambung ke server'}
  finally{b.disabled=$('lockGo').disabled=false}});
$('gBtn').addEventListener('click',async()=>{const s=sesi,b=$('gBtn');
  if(gAksi==='hubung'){if(hanyaMem())return toast(pesanMem);
    dlg('Hubungkan Google',F('Password Cashlog','<input type="password" name="pw" autocomplete="current-password" required>')+simpan('Lanjut ke Google'),v=>{hubungGoogle(s,v.pw)})}
  else if(gAksi==='putus'){if(!confirm('Putuskan akun Google dari akun ini?'))return;b.disabled=true;
    try{await api('/api/google',{method:'POST',body:JSON.stringify({mode:'putus'})},25000,s);aktif(s);toast('Google diputus');await muatGoogle()}
    catch(e){if(e?.code!=='sesi'&&e?.code!=='login')toast('Gagal memutuskan Google')}
    finally{if(s===sesi)b.disabled=false}}});
async function hubungGoogle(s,password){const b=$('gBtn');b.disabled=true;
    try{const r=await api('/api/google',{method:'POST',body:JSON.stringify({mode:'mulai',password})},25000,s);aktif(s);if(hanyaMem())return toast(pesanMem);if(r.url)location.assign(r.url);else toast('Gagal menghubungkan Google')}
    catch(e){if(e?.code!=='sesi'&&e?.code!=='login')toast(e?.code===403?'Password salah':e?.code===429?'Terlalu banyak percobaan. Coba lagi nanti':'Gagal menghubungkan Google')}
    finally{if(s===sesi)b.disabled=false}}
$('lockF').addEventListener('submit',async e=>{e.preventDefault();if($('lockGo').disabled)return;
  const mode=lmode,username=$('lUser').value.trim().toLowerCase(),password=$('lPass').value,name=$('lName').value.trim(),kode=$('lKode').value.trim(),m=t=>void($('lockMsg').textContent=t);
  if(!/^[a-z0-9_.]{3,24}$/.test(username))return m('Username 3–24 karakter: huruf kecil, angka, titik, atau garis bawah');
  if(mode==='pulih'&&!kode)return m('Isi kode pemulihan');
  if(mode!=='google'&&password.length<8)return m('Password minimal 8 karakter');
  if(mode!=='google'&&password.length>128)return m('Password maksimal 128 karakter');
  if(mode==='signup'&&!name)return m('Isi nama kamu');
  if((mode==='signup'||mode==='pulih')&&password!==$('lPass2').value)return m('Password tidak sama');
  $('lockGo').disabled=true;m('');
  try{const body=mode==='google'?{mode:'daftar',username}:mode==='pulih'?{mode:'pulih',username,kode,baru:password}:{mode,username,password,name};
    const r=await fetch(mode==='google'?'/api/google':'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));if(!r.ok||!j.token)return m(j.error||'Gagal, coba lagi');
    // Kode hanya ada di jawaban ini, jadi ditampilkan tanpa menunggu sinkronisasi.
    const selesai=terimaMasuk(j,!j.kode&&mode!=='login');
    if(j.kode)tampilKode(j.kode,mode==='pulih'?'Kode pemulihan baru':'Simpan kode pemulihan');
    await selesai;
  }catch(e){m('Tidak bisa tersambung ke server')}
  finally{$('lockGo').disabled=false}});
function keluar(){const t=TOKEN;signOut('',true);
  if(t)fetch('/api/auth',{method:'POST',keepalive:true,headers:{'content-type':'application/json',authorization:'Bearer '+t},body:JSON.stringify({mode:'logout'})}).catch(()=>{})}
$('logout').addEventListener('click',()=>{const n=antre(sesi).length;
  if(n&&!confirm(n+' perubahan belum terkirim. Perubahan itu dikirim setelah kamu masuk lagi di '+(hanyaMem()?'tab ini. Jangan tutup tab ini':'HP ini')+'. Tetap keluar?'))return;
  keluar()});
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&TOKEN)pull()});
setType('out');$('tgl').value=today();setKartuGoogle(null);setKartuKeamanan(null);renderPin();renderIngat();renderPasang();render();
if(TOKEN&&ME){gTunda=gHasil==='masuk';if(gHasil&&!gTunda&&GPESAN[gHasil])toast(GPESAN[gHasil]);masuk(true)}
else{setMode('login');lock(gHasil==='hapus'?'Masuk kembali untuk menghapus akun':gHasil==='gagal'||gHasil==='batal'?GPESAN[gHasil]:'');if(gHasil==='masuk'){if(!TOKEN)selesaiGoogle()}else if(gHasil&&gHasil!=='gagal'&&gHasil!=='batal'&&GPESAN[gHasil])toast(GPESAN[gHasil])}
if(navigator.serviceWorker?.register)navigator.serviceWorker.register('/sw.js').catch(()=>{});
}
