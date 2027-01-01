/* Membaca teks hasil OCR struk, nota, dan layar transaksi (Shopee, DANA, Tokopedia, dll.). Tanpa DOM, supaya bisa diuji di Node. */
(function(root){
const num=s=>+s.replace(/[.,]\d{2}(?!\d)$/,'').replace(/\D/g,'')||0;
// Angka uang: "Rp 45.000", "45.000,00", "45,000". Deretan digit panjang (nomor pesanan, resi, jam) tidak dihitung.
function uang(l){
  const out=[];
  for(const m of l.matchAll(/(?:(rp\.?\s*)|(?<![\d.,A-Z]))(\d{1,3}(?:[.,]\s?\d{3})+(?:[.,]\d{2})?|\d{3,8})(?![\dA-Z]|[.,:/-]\d)/gi)){
    const rp=!!m[1],sep=/[.,]\s?\d{3}/.test(m[2]);
    if(!rp&&!sep)continue;
    const n=num(m[2].replace(/\s/g,''));if(n>=100&&n<1e9)out.push(n);
  }
  return out;
}
const POLOS=l=>(l.match(/(?<![\d.,:/A-Za-z-])\d{4,7}(?![\d.,:/A-Za-z-])/g)||[]).map(Number);
function isoTanggal(y,m,d){
  y=+y;m=+m;d=+d;if(y<100)y+=2000;
  if(!(m>=1&&m<=12&&d>=1&&d<=new Date(Date.UTC(y,m,0)).getUTCDate()))return null;
  return `${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
}
const SHOPEE_ID=/\b([2Z][0-9OIL]{5}[A-Z0-9]{8})\b/;
const rapikanShopee=k=>k.slice(0,6).replace(/O/g,'0').replace(/[IL]/g,'1').replace(/Z/g,'2')+k.slice(6);
const tglShopee=(k,hariIni)=>{const m=k.match(/^(2\d)(\d\d)(\d\d)[A-Z0-9]{8}$/),t=m&&isoTanggal(m[1],m[2],m[3]);return t&&(!hariIni||t<=hariIni)?t:null};

// Iklan di layar pembayaran ("You might also like") punya harga sendiri, jadi dibuang sampai bagian rincian berikutnya.
const IKLAN=/might also like|you may (also )?like|mungkin (kamu|anda) suka|(kamu|anda) mungkin (juga )?suka|rekomendasi (untuk|buat)|promo (untuk|spesial)|recommended for/i;
const BAGIAN=/information|informasi|payment details|rincian|detail (transaksi|pembayaran|pesanan)|\brrn\b|merchant pan|no\.? pesanan/i;
function buangIklan(lines){let iklan=false;return lines.filter(l=>{if(IKLAN.test(l))iklan=true;else if(iklan&&BAGIAN.test(l))iklan=false;return!iklan})}
// Empat digit setelah 9360 pada nomor PAN pelanggan QRIS menunjukkan aplikasi pembayarnya.
const PENERBIT={'0918':['shopeepay','ShopeePay'],'0915':['dana','DANA'],'0914':['gopay','GoPay'],'0912':['ovo','OVO']};
function penerbit(all){
  // Digit pertama sering salah baca (8360, 0360), jadi yang dicocokkan 360 + kode penerbit.
  for(const x of all.match(/(?:customer|pelanggan)[^\d]{0,12}\d?360\s?09\d\d\s?\d{5,}/g)||[]){const k=x.match(/360\s?(09\d\d)/)[1];if(PENERBIT[k])return PENERBIT[k]}
  return /skip payment verification|lewati verifikasi pembayaran/.test(all)?PENERBIT['0918']:null}
function penerima(lines){for(let i=0;i<lines.length;i++){const m=lines[i].match(/^(?:to|ke|kepada|penerima|merchant|nama merchant|dibayar ke|bayar ke)\b\s*:?\s*(.*)$/i);if(!m||/^(pan|id)\b/i.test(m[1]))continue;
  const n=m[1].replace(/[^\w &.'-]/g,' ').replace(/\s+/g,' ').replace(/^(?:\S{1,2}\s)+(?=\S{3})/,'').trim();if(/[a-z]{3}/i.test(n)&&!uang(n).length)return n.slice(0,40)}return ''}

function bacaKode(lines){
  let kode='',resi='';
  const LAB=/(?:\b(?:no|nomor|id|kode|nomer)\b\.?\s*(?:pesanan|order|transaksi|referensi|ref|pembayaran|invoice|nota|struk|trx)\b\.?|\border\s*(?:id|no)\b\.?|\binvoice\b|\bno\.?\s*ref\b\.?|\b(?:transaction|reference|payment)\s*(?:id|no|number)\b\.?|\brrn\b)\s*(?:shopee(?:pay)?)?/i;
  const ambil=(s,min=4)=>{for(const m of s.toUpperCase().matchAll(/[A-Z0-9][A-Z0-9/-]{5,39}/g)){const t=m[0].replace(/[/-]+$/,'');if((t.match(/\d/g)||[]).length>=min&&(min>3||t.length>=8)&&!/^\d{1,4}[-/]\d{1,2}[-/]\d{1,4}$/.test(t))return t}return ''};
  for(let i=0;i<lines.length;i++){
    const r=lines[i].toUpperCase().match(/\b(SPX\s?[I1L]D\s?[0-9O]{8,})\b/);
    if(r&&!resi)resi=r[1].replace(/\s/g,'').replace(/^SPX[1L]D/,'SPXID').replace(/O/g,'0');
    if(!resi&&/\bresi\b/i.test(lines[i]))resi=ambil(lines[i].replace(/^.*?\bresi\b/i,''))||(i+1<lines.length&&!LAB.test(lines[i+1])?ambil(lines[i+1]):'');
    if(kode)continue;
    const m=lines[i].match(LAB);if(!m)continue;
    const min=/rrn/i.test(m[0])?1:4;kode=ambil(lines[i].slice(m.index+m[0].length),min)||(min>3&&i+1<lines.length?ambil(lines[i+1]):'');
  }
  if(!kode)for(const l of lines){const m=l.toUpperCase().match(SHOPEE_ID);if(m&&/[A-Z]/.test(m[1].slice(6))&&tglShopee(rapikanShopee(m[1]))){kode=m[1];break}}
  if(SHOPEE_ID.test(kode)&&kode.length===14){const k=rapikanShopee(kode);if(tglShopee(k))kode=k}
  if(kode===resi)kode='';
  return {kode,resi};
}
const BL={jan:1,feb:2,peb:2,mar:3,apr:4,mei:5,may:5,jun:6,jul:7,agu:8,aug:8,agt:8,ags:8,sep:9,okt:10,oct:10,nov:11,nop:11,des:12,dec:12};
function bacaTanggal(low,hariIni){
  const iso=(y,m,d)=>{const t=isoTanggal(y,m,d);return t&&t>='2015-01-01'&&(!hariIni||t<=hariIni)?t:null};
  const satu=l=>{let m;
    if((m=l.match(/\b(20\d{2})[/\-.](\d{1,2})[/\-.](\d{1,2})\b/)))return iso(m[1],m[2],m[3]);
    if((m=l.match(/\b(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})\b(?![.,]\d)/)))return iso(m[3],m[2],m[1]);
    if((m=l.match(/\b(\d{1,2})[\s-]+([a-z]{3})[a-z]*\.?,?[\s-]+(\d{4}|\d{2})\b/))&&BL[m[2]])return iso(m[3],BL[m[2]],m[1]);
    return null};
  const prio=[/payment time|paid (at|on)|waktu pembayaran|tanggal transaksi|waktu transaksi|tanggal bayar/,/waktu pemesanan|waktu pesanan|tanggal/];
  for(const p of prio)for(let i=0;i<low.length;i++)if(p.test(low[i])){const t=satu(low[i])||(i+1<low.length&&satu(low[i+1]));if(t)return t}
  for(const l of low){const t=satu(l);if(t)return t}
  return null;
}
// Perkiraan tiba: "3 - 6 Jan", "30 Des - 2 Jan 2027", "03-01-2027 - 06-01-2027". Tahun yang tidak tertulis diambil yang paling dekat dengan hari ini.
function bacaEstimasi(low,hariIni){
  const kini=Date.parse(hariIni||new Date().toISOString().slice(0,10)),th=new Date(kini).getUTCFullYear();
  const iso=(y,m,d)=>y?isoTanggal(y,m,d):[th-1,th,th+1].map(t=>isoTanggal(t,m,d)).filter(Boolean).sort((a,b)=>Math.abs(Date.parse(a)-kini)-Math.abs(Date.parse(b)-kini))[0];
  const satu=l=>{const o=[];let m;
    if((m=l.match(/\b(\d{1,2})\s*(?:-|–|—|s\/d|sampai)\s*(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s*(20\d{2})?\b/))&&BL[m[3]]){
      const a=iso(m[4],BL[m[3]],m[1]),b=iso(m[4],BL[m[3]],m[2]);return a&&b?[a,b]:null}
    for(const x of l.matchAll(/\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b|\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?,?\s*(20\d{2})?\b/g)){
      if(!x[1]&&!BL[x[5]])continue;
      const t=x[1]?iso(x[3],x[2],x[1]):iso(x[6],BL[x[5]],x[4]);if(!t)return null;
      o.push(t);if(o.length===2)break}
    return o.length?[o[0],o[1]||o[0]]:null};
  for(let i=0;i<low.length;i++)if(/estimasi|perkiraan|diperkirakan|garansi tiba|akan (tiba|sampai|diterima)|(tiba|sampai) (pada|tanggal|antara)|estimated|guaranteed|arrive/.test(low[i])){
    const e=satu(low[i])||(i+1<low.length&&satu(low[i+1]));
    if(e){
      // "30 Des - 2 Jan 2027": tahun hanya tertulis di belakang, jadi awalnya dihitung mundur.
      if(e[0]>e[1]){const y=+e[1].slice(0,4),[,m,d]=e[0].split('-');e[0]=[y,y-1].map(t=>isoTanggal(t,m,d)).find(t=>t&&t<=e[1])}
      if(e[0])return e}}
  return null;
}
const CAT=[
  [/kredivo|akulaku|dana cicil|dana instan|angsuran|cicilan|adakami|kredifazz/,'Cicilan'],
  [/shopee\s?food|go\s?food|grab\s?food/,'Makan'],
  [/no\.? pesanan|total pesanan|shopee express|spx/,'Belanja'],
  [/gojek|go-?ride|grab(bike|car)?\b|maxim|indrive|ojek|\bkrl\b|commuter|transjakarta|\bmrt\b|\blrt\b|\btol\b|parkir|pertamina|\bshell\b|spbu|bensin|pertalite|pertamax/,'Transport'],
  [/telkomsel|indosat|\bxl\b axiata|smartfren|pulsa|paket data|kuota|by\.u/,'Pulsa & data'],
  [/kopi|coffee|starbucks|janji jiwa|kenangan|chatime|mixue|boba|es teh|snack/,'Jajan'],
  [/resto|restoran|rumah makan|warung|padang|bakso|\bmie\b|\bnasi\b|\bayam\b|geprek|\bmcd|mcdonald|\bkfc\b|burger|pizza|\bsate\b|\bsoto\b/,'Makan'],
  [/indomaret|alfamart|alfamidi|superindo|hypermart|lotte|transmart|tokopedia|shopee|lazada|blibli|tiktok shop|minimarket|toko/,'Belanja']];

function parseStruk(text,hariIni){
  const lines=buangIklan(String(text||'').split(/\n+/).map(l=>l.replace(/\s+/g,' ').trim()).filter(Boolean));
  const low=lines.map(l=>l.toLowerCase()),all=low.join(' ');
  const {kode,resi}=bacaKode(lines);
  const BAD=/diskon|\bdiscount\b|disc\b|voucher|hemat|cashback|koin|poin|point|ppn|dpp|pajak|\btax\b|npwp|telp|kembali|change|sub\s*total|total (item|qty|barang)|ongkir|ongkos|cashless|pengiriman|\bshipping\b|biaya|admin|saldo|\bamount tendered\b|^(?:(?:uang |bayar |dibayar |pembayaran )?tunai\b|cash\b(?! on delivery\b))/;
  const batas=low.map(l=>l.search(BAD));
  const nominal=lines.map((l,i)=>{
    if(batas[i]>=0){
      // Pada baris total, pakai nominal sebelum rincian biaya atau diskon.
      const awal=l.slice(0,batas[i]).split(/\b(?:termasuk|including|includes)\b/i)[0],j=awal.search(/\btotal\b/i);
      return j>=0&&(uang(awal.slice(j)).length||POLOS(awal.slice(j)).length)?awal:'';
    }
    if(i&&batas[i-1]>=0&&/^[-+]?\s*(?:rp\.?\s*)?\d[\d.,\s]*$/i.test(l)&&!uang(lines[i-1]).length&&!POLOS(lines[i-1]).length)return '';
    return l;
  });
  const bayar=penerbit(all),ke=penerima(lines);
  const KEYS=[/you paid|amount paid|total paid|total payment|total amount|(kamu|anda) (mem)?bayar/,/grand\s*total/,/total\s*(pesanan|bayar|belanja|pembayaran|tagihan|harga|transaksi|dibayar|transfer)/,/(jumlah|nominal)\s*(bayar|transfer|dibayar|pembayaran|transaksi|uang)?/,/\btotal\b/,/tagihan|dibayar|pembayaran|\bcod\b/];
  let total=0,yakin=false;
  for(const k of KEYS){
    for(let i=0;i<low.length&&!total;i++){
      if(!nominal[i]||!k.test(nominal[i].toLowerCase()))continue;
      let n=uang(nominal[i]);
      if(!n.length&&/total|jumlah|nominal/.test(low[i]))n=POLOS(nominal[i]);
      if(!n.length&&i+1<lines.length)n=uang(nominal[i+1]);
      if(n.length)total=n[n.length-1];
    }
    if(total){yakin=true;break}
  }
  if(!total){ // Tidak ada tulisan "total": pakai angka ber-"Rp" kalau cuma ada satu nilai
    const rp=[...new Set(nominal.flatMap(l=>/rp/i.test(l)?uang(l):[]))];
    if(rp.length){total=Math.max(...rp);yakin=rp.length===1}
    else{const x=nominal.flatMap(uang);if(x.length)total=Math.max(...x)}
  }
  const shopee=/shopee|\bspx|spaylater/.test(all)||/^SPXID/.test(resi)||(kode.length===14&&!!tglShopee(kode)&&/[A-Z]/.test(kode));
  const sumber=bayar?bayar[1]:shopee?'Shopee':/tokopedia|^inv\//i.test(all+' '+kode)?'Tokopedia':/tiktok/.test(all)?'TikTok Shop':/lazada/.test(all)?'Lazada':/\bdana\b/.test(all)&&/id transaksi|id dana|dana id/.test(all)?'DANA':/gopay|gojek/.test(all)?'Gojek':'';
  const paylater=/spay\s?later|paylater/.test(all);
  const cod=/\bcod\b|bayar di ?tempat|cash on delivery/.test(all);
  const belum=/\b(?:belum|tidak|tak) (?:pernah |berhasil |juga |dinyatakan )*(?:diterima|tiba|sampai|selesai)\b|\b(?:not|never|(?:has|have|was|were)n['’]t) (?:yet |been |successfully |marked as )*(?:delivered|received|completed)\b|\bundelivered\b|\bdelivery failed\b/.test(all);
  const diterima=!belum&&(/pesanan (telah |sudah )?(selesai|diterima|tiba)|paket (telah |sudah )?(diterima|tiba)|telah diterima|\bdelivered\b|order completed/.test(all)||(/penerima/.test(all)&&/\bpengirim\b/.test(all)));
  const jenis=/dana masuk|diterima dari|terima dari|uang masuk|top ?up berhasil|kamu menerima|pengembalian dana|refund/.test(all)?'in':'out';
  const akun=paylater?null:bayar?bayar[0]:/shopee\s?pay|\bspay\b/.test(all)?'shopeepay':sumber!=='Shopee'&&/\bdana\b/.test(all)&&!/dana cicil|dana instan/.test(all)?'dana':/\btunai\b|\bcash\b|\bcod\b|bayar di tempat/.test(all)?'cash':null;
  const toko=ke||(bayar?'':sumber)||(lines.find((l,i)=>/[a-z]{3,}/i.test(l)&&!uang(l).length&&!/^\d/.test(l)&&!/rincian|detail|berhasil|selesai|payment|verification|split bill/.test(low[i]))||'').replace(/[^\w &.'-]/g,'').trim().slice(0,40);
  const tanggal=bacaTanggal(low,hariIni)||(shopee&&kode.length===14?tglShopee(kode,hariIni):null);
  return {total,yakin,tanggal,toko,sumber,kode,resi,paylater,cod,diterima,estimasi:bacaEstimasi(low,hariIni),jenis,akun,kategori:jenis==='in'?'Lainnya':(CAT.find(([r])=>r.test(all))||[,'Lainnya'])[1],catatan:toko};
}
root.parseStruk=parseStruk;
if(typeof module!=='undefined'&&module.exports)module.exports={parseStruk};
})(typeof globalThis!=='undefined'?globalThis:this);
