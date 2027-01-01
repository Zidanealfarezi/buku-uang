import test from 'node:test';import assert from 'node:assert/strict';
await import('../struk.js');const p=t=>globalThis.parseStruk(t,'2027-01-31');
const has=(r,o)=>{for(const k in o)assert.equal(r[k],o[k],k)};
test('Shopee rincian pesanan',()=>has(p(`Rincian Pesanan
Pesanan Selesai
No. Resi SPXID049812345678
Toko Kabel Jaya
Kabel Data Type C 2 Meter
x1 Rp25.000
Subtotal Produk Rp50.000
Subtotal Pengiriman Rp12.000
Voucher Shopee Digunakan -Rp7.000
Total Pesanan Rp55.000
Metode Pembayaran ShopeePay
No. Pesanan 270105AB3CD4EF SALIN
Waktu Pemesanan 05-01-2027 10:33
Waktu Pembayaran 05-01-2027 10:34`),{total:55000,yakin:true,kode:'270105AB3CD4EF',resi:'SPXID049812345678',sumber:'Shopee',akun:'shopeepay',tanggal:'2027-01-05',kategori:'Belanja',jenis:'out'}));
test('kode di baris bawah label, O terbaca di bagian tanggal',()=>has(p('No. Pesanan\n27O1O5QWER12TY\nTotal Pesanan\nRp 1.250.000'),{kode:'270105QWER12TY',total:1250000,tanggal:'2027-01-05'}));
test('label paket tanpa harga tidak dianggap punya total',()=>has(p('Shopee Express\nResi: SPXID012345678901\nNo. Pesanan: 270110XYZ98765\nBerat: 250 gr'),{total:0,yakin:false,kode:'270110XYZ98765',sumber:'Shopee'}));
test('ShopeePay transaksi',()=>has(p('ShopeePay\nPembayaran Berhasil\nRp23.500\nID Transaksi 1829304756102938\n12 Jan 2027 19:20'),{total:23500,yakin:true,kode:'1829304756102938',akun:'shopeepay',tanggal:'2027-01-12'}));
test('SPayLater tidak memotong ShopeePay',()=>has(p('Total Pesanan Rp99.000\nMetode Pembayaran SPayLater\nNo. Pesanan 270108AAAA1111'),{paylater:true,akun:null,total:99000}));
test('struk minimarket',()=>has(p('INDOMARET\nJL. RAYA BOGOR\n03.01.27-18:05\nAQUA 600ML 1 4.000 4,000\nROTI 12,500\nHARGA JUAL : 16,500\nTOTAL : 16,500\nTUNAI : 20,000\nKEMBALI : 3,500'),{total:16500,yakin:true,tanggal:'2027-01-03',akun:'cash',kategori:'Belanja',kode:''}));
test('DANA kirim uang',()=>has(p('Transaksi Berhasil!\nKirim Uang ke BUDI\nTotal Bayar Rp150.000\nID Transaksi 2027010911121280010100166\nID DANA 0812'),{total:150000,sumber:'DANA',akun:'dana',kode:'2027010911121280010100166'}));
test('Tokopedia',()=>has(p('Tokopedia\nNo. Invoice INV/20270109/MPL/4412345678\nTotal Belanja Rp88.000'),{kode:'INV/20270109/MPL/4412345678',total:88000,sumber:'Tokopedia'}));
test('beberapa angka Rp tanpa kata total: ragu',()=>has(p('Kopi Rp18.000\nRoti Rp12.000'),{yakin:false,total:18000}));
test('refund masuk',()=>has(p('Shopee\nPengembalian Dana\nJumlah Rp40.000'),{jenis:'in',total:40000}));
test('foto bukan struk',()=>has(p('halo dunia'),{total:0,yakin:false,kode:''}));
test('ShopeePay QRIS bahasa Inggris, harga iklan diabaikan',()=>has(p(`10.43
Rp 1.110
Skip Payment Verification
Payment Details
To @ IDCLOUDHOST
Payment Time 28 Dec 2026, 10:28AM
You Paid Rp1.110
You might also like
Token PLN Point Coffee -
Rp99.800 View more
External Information
RRN AX4U1MMQPAZJ
Merchant PAN 9360085804966886741
Customer PAN 9360091830301989854
Terminal ID A01`),{total:1110,yakin:true,kode:'AX4U1MMQPAZJ',akun:'shopeepay',sumber:'ShopeePay',toko:'IDCLOUDHOST',tanggal:'2026-12-28',kategori:'Lainnya'}));
test('pesanan COD dengan perkiraan tiba lewat bulan',()=>{const r=p('Rincian Pesanan\nPesanan sedang dikirim\nEstimasi tiba 30 Jan - 2 Feb\nCasing HP\nTotal Pesanan Rp45.000\nMetode Pembayaran COD (Bayar di Tempat)\nSubtotal Pengiriman Rp5.000\nNo. Pesanan 270129AB3CD4EF');has(r,{cod:true,diterima:false,total:45000,kode:'270129AB3CD4EF',tanggal:'2027-01-29'});assert.deepEqual(r.estimasi,['2027-01-30','2027-02-02'])});
test('perkiraan tiba lewat tahun',()=>{const q=(x,h)=>globalThis.parseStruk(x,h).estimasi;assert.deepEqual(q('Akan tiba 30 Des - 2 Jan','2026-12-28'),['2026-12-30','2027-01-02']);assert.deepEqual(q('Akan tiba 30 Des - 2 Jan 2027','2026-12-28'),['2026-12-30','2027-01-02']);assert.deepEqual(q('Garansi tiba\n3 - 6 Jan','2026-12-30'),['2027-01-03','2027-01-06'])});
test('pesanan COD yang sudah selesai',()=>has(p('Pesanan Selesai\nTotal Pesanan Rp45.000\nCOD'),{cod:true,diterima:true,estimasi:null}));
test('total bayar mendahului rincian biaya admin dan uang tunai',()=>has(p('Total Bayar Rp55.000 termasuk Biaya Admin Rp2.500\nTunai Rp60.000\nKembalian Rp5.000'),{total:55000,yakin:true}));
test('rincian biaya dan uang yang diserahkan tidak menjadi total',()=>{
  for(const t of ['Biaya Admin Rp2.500','Total Ongkir Rp12.000','Diskon Rp7.000','Subtotal Rp50.000','Tunai Rp60.000','Dibayar Tunai Rp60.000','Uang Tunai Diserahkan Rp60.000','Cash tendered Rp60.000','Kembalian Rp5.000','Tunai\nRp60.000','Total Bayar\nTunai Rp60.000'])has(p(t),{total:0,yakin:false});
});
test('status pengiriman negatif mengalahkan tulisan pengirim dan penerima',()=>{
  for(const t of ['Not delivered','Has not yet been delivered','Order not completed','Belum diterima','Belum tiba','Belum selesai','Paket tidak berhasil diterima']){
    assert.equal(p(t).diterima,false,t);
    assert.equal(p(`${t}\nPengirim: Toko Kabel Jaya\nPenerima: Budi`).diterima,false,t);
  }
  has(p('Delivered'),{diterima:true});
});
test('tanggal transaksi harus ada di kalender',()=>{
  for(const t of ['31-02-2026','2026-02-31','31 Februari 2026','29-02-2026'])assert.equal(p(`Tanggal transaksi ${t}`).tanggal,null,t);
  has(p('Tanggal transaksi 29-02-2024'),{tanggal:'2024-02-29'});
});
test('estimasi menolak tanggal mustahil pada satu tanggal dan rentang',()=>{
  for(const t of ['31-02-2026','31 Februari','28 - 31 Februari 2026','31-02-2026 - 02-03-2026'])assert.equal(p(`Estimasi tiba ${t}`).estimasi,null,t);
  assert.equal(globalThis.parseStruk('Estimasi tiba 29 Feb - 2 Mar 2027','2028-01-31').estimasi,null);
  assert.deepEqual(p('Estimasi tiba 28 - 29 Februari 2028').estimasi,['2028-02-28','2028-02-29']);
});
test('tanggal dari kode Shopee harus valid dan tidak melewati hari ini',()=>{
  for(const k of ['260231AB3CD4EF','26O229AB3CD4EF','270201AB3CD4EF'])has(p(`Shopee\nNo. Pesanan ${k}`),{tanggal:null});
  has(p('Shopee\nNo. Pesanan 260231AB3CD4EF'),{kode:'260231AB3CD4EF'});
  has(p('No. Pesanan 240229AB3CD4EF'),{tanggal:'2024-02-29'});
  has(p('Shopee\n270131AB3CD4EF'),{tanggal:'2027-01-31'});
});
