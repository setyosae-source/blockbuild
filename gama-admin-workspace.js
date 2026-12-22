'use strict';
window.GamaAdminWorkspace=(()=>{
 const nav=[['overview','▦','Dashboard'],['rfq','▤','Permintaan Customer'],['products','▧','Master Barang'],['quotes','▱','Penawaran Harga'],['sales','▣','Penjualan'],['shipping','▰','Pengiriman'],['payments','▥','Pembayaran'],['customers','♙','Customer'],['history','◷','Riwayat']];
 const money=x=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(x)||0);
 const date=x=>x?String(x).slice(0,10):'—';
 const host=$('moduleView');let active='overview',generation=0,master=[],legacy=[],portalCustomers=[];
 const table=(headers,rows)=>'<div class="table-wrap"><table><thead><tr>'+headers.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+(rows.length?'':'<tr><td colspan="'+headers.length+'" class="muted">Belum ada data.</td></tr>')+'</tbody></table></div>';
 const cell=x=>'<td>'+esc(x??'—')+'</td>';
 function clickBindings(root){root.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>show(b.dataset.go));root.querySelectorAll('[data-rfq]').forEach(b=>b.onclick=()=>{const r=requests.find(x=>x.id===b.dataset.rfq);if(!r){msg('Permintaan tidak lagi tersedia. Refresh data.',true);return}show('rfq');detail(r);$('detail').scrollIntoView({behavior:'smooth',block:'start'})})}
 function overview(){
  const pending=requests.filter(r=>r.status!=='closed'&&!allQuotes.some(q=>q.rfq_id===r.id&&!['declined','withdrawn'].includes(q.status))).length;
  const offered=allQuotes.filter(q=>q.status==='offered').length;
  const orders=allQuotes.filter(q=>q.accepted_at&&q.status!=='paid');
  const received=allQuotes.filter(q=>q.status==='paid');
  const awaiting=allQuotes.filter(q=>q.status==='inspected');
  const figures=[['rfq','Permintaan menunggu penawaran',pending,'Review kebutuhan pelanggan'],['quotes','Penawaran tersedia',offered,'Pantau tanggapan pelanggan'],['sales','Pesanan aktif',orders.length,'Proses penyiapan & pengiriman'],['shipping','Dalam pengiriman',orders.filter(q=>['preparing','shipped','inspection_issue'].includes(q.status)).length,'Pantau pengiriman & pemeriksaan'],['payments','Menunggu pembayaran',money(awaiting.reduce((a,q)=>a+Number(q.total),0)),awaiting.length+' pesanan telah diperiksa'],['history','Pembayaran diterima',money(received.reduce((a,q)=>a+Number(q.total),0)),received.length+' transaksi portal lunas']];
  $('overviewView').innerHTML='<div class="tiles">'+figures.map(([k,label,num,desc])=>'<button class="tile-btn" data-go="'+k+'"><span>'+esc(label)+'</span><b>'+esc(num)+'</b><small>'+esc(desc)+'</small></button>').join('')+'</div><div class="panel"><div class="toolbar"><h2>Permintaan terbaru</h2><button class="btn secondary" data-go="rfq">Lihat semua</button></div>'+table(['Nomor RFQ','Customer','Proyek','Status',''],requests.slice(0,8).map(r=>'<tr>'+cell(r.rfq_no)+cell(profileMap[r.user_id]?.company_name||'—')+cell(r.project)+cell(statusLabels[r.status]||r.status)+'<td><button class="btn secondary" data-rfq="'+esc(r.id)+'">Buka</button></td></tr>'))+'</div>';
  clickBindings($('overviewView'));
 }
 function navRender(){$('adminNav').innerHTML=nav.map(([k,icon,label])=>'<button type="button" data-go="'+k+'" '+(active===k?'aria-current="page"':'')+'><span class="nav-symbol" aria-hidden="true">'+icon+'</span>'+esc(label)+'</button>').join('');clickBindings($('adminNav'))}
 function show(k){
  if(!authorised)return;active=nav.some(x=>x[0]===k)?k:'overview';generation++;navRender();
  $('overviewView').classList.toggle('hidden',active!=='overview');$('rfqView').classList.toggle('hidden',active!=='rfq');host.classList.toggle('hidden',['rfq','overview'].includes(active));
  if(active==='overview')overview();else if(active==='rfq')render();else if(active==='products'||active==='customers')loadMaster(active);else loadTransactions(active);
 }
 function auth(ok){generation++;master=[];legacy=[];portalCustomers=[];host.innerHTML='';$('overviewView').innerHTML='';if(ok)show('overview');else{$('adminNav').innerHTML='';active='overview'}}
 function refresh(){if(!authorised)return;if(active==='overview')overview();else if(!['rfq','products','customers'].includes(active))loadTransactions(active)}
 function transactions(k){const accepted=q=>!!q.accepted_at;const sets={quotes:q=>true,sales:accepted,shipping:q=>accepted(q)&&['accepted','preparing','shipped','inspection_issue','inspected','paid'].includes(q.status),payments:q=>accepted(q)&&['inspected','paid'].includes(q.status),history:q=>['paid','withdrawn','declined'].includes(q.status)};return allQuotes.filter(sets[k]||(()=>false))}
 const moduleNames={quotes:'Penawaran harga',sales:'Penjualan',shipping:'Pengiriman',payments:'Pembayaran',history:'Riwayat transaksi'};
 async function loadTransactions(k){
  const token=++generation;
  host.innerHTML=(['quotes','sales'].includes(k)?'<div class="panel entry-doc-panel"><p class="muted small">Dokumen manual / internal. Untuk permintaan online, buka menu Permintaan Customer.</p><div id="entryDocHost"></div></div>':'')+'<div class="panel"><div class="toolbar"><h2>'+esc(moduleNames[k])+'</h2><button class="btn secondary" id="moduleRefresh">Refresh</button></div><div class="admin-search"><input id="transactionSearch" type="search" placeholder="Cari nomor / customer / proyek" aria-label="Cari transaksi" style="width:100%"></div><div id="onlineRecords"></div></div><div class="panel '+(['shipping','payments'].includes(k)?'hidden':'')+'"><h2>Riwayat dokumen internal</h2><div id="legacyRecords" class="legacy-view"><p class="admin-loading">Memuat arsip…</p></div><div id="legacyDetail"></div></div>';
  if(['quotes','sales'].includes(k))GamaEntry.mount(sb,$('entryDocHost'),{type:k==='quotes'?'quotation':'purchase',onSave:()=>loadTransactions(k),report:msg});
  const rows=transactions(k);
  function draw(){const search=$('transactionSearch').value.toLowerCase().trim();const filtered=rows.filter(q=>[q.quote_no,q.customer_snapshot?.company,q.customer_snapshot?.project,GamaQuotes.labels[q.status]].join(' ').toLowerCase().includes(search));
   $('onlineRecords').innerHTML=table(['Nomor penawaran','Customer / proyek','Status','Total',''],filtered.map(q=>'<tr>'+cell(q.quote_no)+cell([q.customer_snapshot?.company,q.customer_snapshot?.project].filter(Boolean).join(' · '))+'<td><span class="badge">'+esc(GamaQuotes.labels[q.status]||q.status)+'</span></td>'+cell(money(q.total))+'<td><button class="btn secondary" data-rfq="'+esc(q.rfq_id)+'">Kelola transaksi</button></td></tr>'));clickBindings($('onlineRecords'))}
  $('moduleRefresh').onclick=()=>loadRequests();$('transactionSearch').oninput=draw;draw();
  if(['shipping','payments'].includes(k))return;
  try{
   let query=sb.from('documents').select('id,doc_no,doc_type,doc_date,customer_name,project,status,total,subtotal,discount,tax,notes,lead_time,validity,payment_terms,source_sheet').order('doc_date',{ascending:false}).limit(1000);
   if(k==='quotes')query=query.eq('doc_type','quotation');if(k==='sales')query=query.eq('doc_type','purchase');
   const r=await query;if(r.error)throw r.error;if(token!==generation||!authorised)return;
   // Portal copies are represented by their live RFQ transaction instead of duplicated in the archive.
   const portalNumbers=new Set(allQuotes.map(q=>q.quote_no));
   legacy=(r.data||[]).filter(d=>!(d.source_sheet==='gama_portal'&&portalNumbers.has(d.doc_no)));
   $('legacyRecords').innerHTML=table(['Nomor','Pelanggan / proyek','Tanggal','Jenis','Total',''],legacy.map(d=>'<tr>'+cell(d.doc_no)+cell([d.customer_name,d.project].filter(Boolean).join(' · '))+cell(d.doc_date)+cell(d.doc_type==='quotation'?'Penawaran':'Bukti penjualan')+cell(money(d.total))+'<td><button class="btn secondary" data-legacy="'+esc(d.id)+'">Detail</button></td></tr>'));
   $('legacyRecords').querySelectorAll('[data-legacy]').forEach(b=>b.onclick=()=>legacyDetail(legacy.find(d=>d.id===b.dataset.legacy),token));
  }catch(e){if(token===generation)$('legacyRecords').textContent=e.message}
 }
 async function legacyDetail(d,token){
  if(!d||!authorised)return;
  const r=await sb.from('document_items').select('description,qty,unit,unit_price,amount,sort_order').eq('document_id',d.id).order('sort_order');if(token!==generation)return;
  if(r.error){msg(r.error.message,true);return}
  const items=r.data||[];
  const body='<h3>'+esc(d.doc_no)+'</h3><p>'+esc(d.customer_name)+' · '+esc(d.doc_date)+'</p>'+table(['Material','Qty','Satuan','Harga','Jumlah'],items.map(i=>'<tr>'+cell(i.description)+cell(i.qty)+cell(i.unit)+cell(money(i.unit_price))+cell(money(i.amount))+'</tr>'))+'<p>Subtotal: '+money(d.subtotal)+' · Diskon: '+money(d.discount)+' · Pajak: '+money(d.tax)+'</p><p><strong>Total: '+money(d.total)+'</strong></p><p class="details">'+esc(d.notes||'')+'</p>';
  $('legacyDetail').innerHTML='<div class="admin-editor">'+body+'<button class="btn secondary" id="printLegacy">Cetak / simpan PDF</button></div>';
  $('printLegacy').onclick=()=>{const w=window.open('','_blank','width=850,height=900');if(!w){msg('Izinkan pop-up untuk cetak dokumen.',true);return}w.opener=null;w.document.write('<!doctype html><html lang="id"><head><meta charset="utf-8"><title>'+esc(d.doc_no)+'</title><style>body{font:14px Arial;padding:30px}table{border-collapse:collapse;width:100%}th,td{border-bottom:1px solid #bbb;text-align:left;padding:8px}h1{font-size:23px}@media print{button{display:none}}</style></head><body><h1>Gama Listrik — '+(d.doc_type==='quotation'?'Penawaran Harga':'Bukti Penjualan')+'</h1>'+body+'<button id="print">Cetak / PDF</button></body></html>');w.document.close();w.document.getElementById('print').onclick=()=>w.print()};
 }
 async function loadMaster(k){
  const token=++generation,isProduct=k==='products';
  host.innerHTML='<div class="panel"><div class="toolbar"><h2>'+(isProduct?'Master Barang':'Master Customer')+'</h2><button class="btn" id="masterAdd">+ Tambah</button></div><div id="masterForm"></div><input class="admin-search" id="masterSearch" type="search" placeholder="Cari nama" aria-label="Cari data master"><div id="masterRecords"><p class="admin-loading">Memuat data…</p></div></div>'+(isProduct?'':'<div class="panel"><h2>Customer yang terdaftar di online store</h2><div id="portalCustomers"><p class="admin-loading">Memuat…</p></div></div>');
  $('masterAdd').onclick=()=>editMaster(k,null,token);
  try{
   const r=await sb.from(k).select(isProduct?'id,name,unit,last_price,last_price_date,last_doc_no,notes,is_active,updated_at':'id,name,address,contact_person,phone,email,updated_at').order('name').limit(1000);
   if(r.error)throw r.error;if(token!==generation)return;master=r.data||[];
   function draw(){const search=$('masterSearch').value.trim().toLowerCase();const found=master.filter(x=>[x.name,x.contact_person,x.phone,x.email,x.notes].join(' ').toLowerCase().includes(search));
    $('masterRecords').innerHTML=table(isProduct?['Nama barang','Satuan','Harga terakhir','Status','']:['Nama customer','PIC','Telepon','Email',''],found.map(x=>'<tr>'+cell(x.name)+(isProduct?cell(x.unit)+cell(money(x.last_price))+cell(x.is_active?'Aktif':'Nonaktif'):cell(x.contact_person)+cell(x.phone)+cell(x.email))+'<td><button class="btn secondary" data-edit="'+esc(x.id)+'">Edit</button></td></tr>'));
    $('masterRecords').querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>editMaster(k,master.find(x=>x.id===b.dataset.edit),token));}
   $('masterSearch').oninput=draw;draw();
   if(!isProduct){const p=await sb.from('gl_profiles').select('user_id,company_name,contact_name,phone').order('company_name').limit(1000);if(p.error)throw p.error;if(token!==generation)return;portalCustomers=p.data||[];
    $('portalCustomers').innerHTML=table(['Perusahaan','Nama PIC','Telepon',''],portalCustomers.map(x=>'<tr>'+cell(x.company_name)+cell(x.contact_name)+cell(x.phone)+'<td>'+(!master.some(m=>m.name.toLowerCase()===x.company_name.toLowerCase())?'<button class="btn secondary" data-profile="'+esc(x.user_id)+'">Tambah ke master</button>':'<span class="muted">Nama sudah ada di master</span>')+'</td></tr>'));
    $('portalCustomers').querySelectorAll('[data-profile]').forEach(b=>b.onclick=()=>{const x=portalCustomers.find(p=>p.user_id===b.dataset.profile);editMaster(k,null,token,{name:x.company_name,contact_person:x.contact_name,phone:x.phone});$('masterForm').scrollIntoView({behavior:'smooth'})});
   }
  }catch(e){if(token===generation){msg(e.message,true);$('masterRecords').textContent='Data tidak dapat dimuat.'}}
 }
 function editMaster(k,row,token,prefill={}){
  const isProduct=k==='products',v=row||prefill;
  $('masterForm').innerHTML='<form class="admin-editor" id="masterEdit"><h3>'+(row?'Edit data':'Tambah data')+'</h3><label>Nama<input name="name" required maxlength="300" value="'+esc(v.name||'')+'"></label>'+(isProduct?'<div class="fields"><label>Satuan<input name="unit" required maxlength="30" value="'+esc(v.unit||'pcs')+'"></label><label>Harga referensi (Rp)<input name="last_price" type="number" min="0" max="1000000000000" step="1" required value="'+esc(v.last_price??0)+'"></label></div><label>Catatan<textarea name="notes" maxlength="1000">'+esc(v.notes||'')+'</textarea></label><label><input name="is_active" type="checkbox" '+(v.is_active!==false?'checked':'')+'> Aktif</label>':'<div class="fields"><label>Nama PIC<input name="contact_person" maxlength="100" value="'+esc(v.contact_person||'')+'"></label><label>Telepon<input name="phone" type="tel" maxlength="40" value="'+esc(v.phone||'')+'"></label><label>Email<input name="email" type="email" maxlength="254" value="'+esc(v.email||'')+'"></label></div><label>Alamat<textarea name="address" maxlength="1000">'+esc(v.address||'')+'</textarea></label>')+'<div class="admin-actions"><button class="btn" type="submit">Simpan</button><button class="btn secondary" type="button" id="masterCancel">Batal</button></div></form>';
  $('masterCancel').onclick=()=>{$('masterForm').innerHTML=''};$('masterEdit').onsubmit=async e=>{e.preventDefault();if(!authorised||generation!==token)return;const f=e.target,b=f.querySelector('[type=submit]');b.disabled=true;
   const payload={name:f.elements.namedItem('name').value.trim()};if(!payload.name){msg('Nama wajib diisi.',true);b.disabled=false;return}
   if(isProduct){Object.assign(payload,{unit:f.unit.value.trim(),last_price:Number(f.last_price.value),notes:f.notes.value.trim(),is_active:f.is_active.checked});if(!payload.unit){msg('Satuan wajib diisi.',true);b.disabled=false;return}if(Number(row?.last_price)!==payload.last_price)payload.last_price_date=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date())}
   else for(const key of ['contact_person','phone','email','address'])payload[key]=f[key].value.trim();
   try{const query=row?sb.from(k).update(payload).eq('id',row.id).eq('updated_at',row.updated_at):sb.from(k).insert(payload);const r=await query.select('id').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('Data sudah berubah atau akses tidak tersedia.');msg('Data master tersimpan.');loadMaster(k)}catch(e){msg(e.message,true)}finally{b.disabled=false}
  }
 }
 if(authorised)auth(true);
 return {auth,refresh,show};
})();
