'use strict';
window.GamaQuotes=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const rup=x=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(x));
 const labels={offered:'Penawaran tersedia',withdrawn:'Penawaran ditarik',declined:'Penawaran ditolak',accepted:'Pesanan diterima',preparing:'Barang disiapkan',shipped:'Barang dikirim',inspection_issue:'Perlu penyelesaian pemeriksaan',inspected:'Barang telah diperiksa',paid:'Lunas'};
 const today=()=>{const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jakarta',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day};
 const fields='id,rfq_id,quote_no,items,shipping,discount,tax,subtotal,total,valid_until,lead_time,terms,status,payment_method,shipping_note,inspection_note,payment_note,created_at,updated_at,accepted_at,inspected_at,paid_at,customer_snapshot,first_shipped_at';
 async function list(sb,ids){if(!ids.length)return [];const r=await sb.from('gl_quotes').select(fields).in('rfq_id',ids).order('created_at',{ascending:false});if(r.error)throw r.error;return r.data||[]}
 function info(q){
 const expired=q.status==='offered'&&q.valid_until<today();
 return '<div class="gq-head"><div><strong>'+esc(q.quote_no)+'</strong><span class="gq-chip">'+esc(expired?'Kedaluwarsa':labels[q.status])+'</span></div><b>'+rup(q.total)+'</b></div>'+
 '<p class="gq-muted">Berlaku hingga '+esc(q.valid_until)+' · Estimasi '+esc(q.lead_time)+'</p>'+
 '<div class="gq-scroll"><table class="gq-table"><thead><tr><th>Material</th><th>Jumlah</th><th>Harga satuan</th><th>Jumlah harga</th></tr></thead><tbody>'+
 q.items.map(i=>'<tr><td>'+esc(i.name)+'</td><td>'+esc(i.qty)+' '+esc(i.unit)+'</td><td>'+rup(i.price)+'</td><td>'+rup(Math.round(i.qty*i.price))+'</td></tr>').join('')+
 '</tbody></table></div><div class="gq-totals"><span>Subtotal</span><b>'+rup(q.subtotal)+'</b><span>Pengiriman</span><b>'+rup(q.shipping)+'</b><span>Diskon</span><b>−'+rup(q.discount||0)+'</b><span>Pajak</span><b>'+rup(q.tax)+'</b><strong>Total</strong><strong>'+rup(q.total)+'</strong></div>'+
 (q.terms?'<p class="gq-note">'+esc(q.terms)+'</p>':'')+
 (q.payment_method?'<p>Metode bayar: <b>'+esc(q.payment_method==='cod'?'COD':'Transfer bank / VA / QRIS')+'</b> · setelah barang diterima dan diperiksa.</p>':'')+
 (q.shipping_note?'<p class="gq-note"><b>Pengiriman:</b> '+esc(q.shipping_note)+'</p>':'')+
 (q.inspection_note?'<p class="gq-note"><b>Pemeriksaan:</b> '+esc(q.inspection_note)+'</p>':'')+
 (q.status==='paid'?'<p class="gq-note"><b>Pembayaran:</b> '+(String(q.payment_note||'').startsWith('MIDTRANS SANDBOX')?'Lunas simulasi Midtrans — bukan pembayaran uang sungguhan.':'Sudah dikonfirmasi admin.')+'</p>':'');
 }
 function customerActions(q){
 if(q.status==='offered'&&q.valid_until>=today())return '<form class="gq-actions" data-action="accepted"><label>Metode pembayaran<select name="payment_method" required><option value="">Pilih metode</option><option value="cod">COD</option><option value="transfer">Transfer bank / VA / QRIS</option></select></label><p class="gq-muted">Bayar setelah barang diterima dan diperiksa. Dengan menyetujui, Anda memesan material sesuai penawaran ini.</p><button class="btn primary" type="submit">Setujui & pesan</button></form><form class="gq-actions" data-action="declined"><button class="btn secondary" type="submit">Tolak penawaran</button></form>';
 if(['shipped','inspection_issue'].includes(q.status))return '<form class="gq-actions" data-action="inspected"><p>Konfirmasi hanya jika barang telah diterima dan diperiksa sesuai pesanan.</p><button class="btn primary" type="submit">Barang sesuai</button></form>'+(q.status==='shipped'?'<form class="gq-actions" data-action="inspection_issue"><label>Laporkan ketidaksesuaian<textarea name="inspection_note" required maxlength="1000" placeholder="Jelaskan barang yang tidak sesuai"></textarea></label><button class="btn secondary" type="submit">Laporkan masalah</button></form>':'');
 if(q.status==='inspected')return q.payment_method==='transfer'?'<section class="gq-midtrans"><h3>Pembayaran online</h3><p class="gq-muted">SANDBOX · Simulasi, bukan uang sungguhan. VA / QRIS sesuai pilihan yang tersedia di Midtrans.</p><p><b>Total tagihan: '+rup(q.total)+'</b></p><div class="gq-midtrans-actions"><button type="button" class="btn primary" data-mt="checkout">Bayar via Midtrans</button><button type="button" class="btn secondary" data-mt="check">Cek status pembayaran</button></div><p data-mt-message class="gq-muted" aria-live="polite"></p></section>':'<p class="gq-note">Pemeriksaan selesai. Silakan lakukan pembayaran COD. Admin akan mengonfirmasi penerimaan pembayaran.</p>';
 return '';
 }
 function adminActions(q){
 const map={offered:['withdrawn','Tarik penawaran'],accepted:['preparing','Mulai penyiapan'],preparing:['shipped','Konfirmasi pengiriman'],inspection_issue:['shipped','Konfirmasi tindak lanjut / kirim ulang'],inspected:['paid','Konfirmasi pembayaran diterima']};
 const a=map[q.status];if(!a)return '';
 const extra=q.status==='preparing'?'<label>Informasi pengiriman (kurir, resi, estimasi)<textarea name="shipping_note" required maxlength="1000"></textarea></label>':q.status==='inspected'?'<label>Referensi penerimaan pembayaran<textarea name="payment_note" required maxlength="1000"></textarea></label>':'';
 return (q.status==='inspected'&&q.payment_method==='transfer'?'<section class="gq-midtrans"><h3>Pembayaran Midtrans Sandbox</h3><button class="btn secondary" type="button" data-mt="check">Cek status pembayaran</button><p class="gq-muted" data-mt-message aria-live="polite"></p></section>':'')+'<form class="gq-actions" data-action="'+a[0]+'">'+extra+(q.status==='inspected'?'<p>Pastikan dana sudah diterima sebelum menandai lunas.</p>':'')+'<button class="btn '+(q.status==='offered'?'secondary':'primary')+'" type="submit">'+a[1]+'</button></form>';
 }
 async function mount(sb,host,quotes,isAdmin,reload,report){
 host.innerHTML=quotes.length?quotes.map(q=>'<details class="gq-card" '+(!['withdrawn','declined'].includes(q.status)?'open':'')+' data-quote="'+esc(q.id)+'"><summary>'+esc(q.quote_no)+' · '+esc(labels[q.status])+' · '+rup(q.total)+'</summary>'+info(q)+GamaDocuments.controls(q,isAdmin)+(isAdmin?adminActions(q):customerActions(q))+'</details>').join(''):'<p class="gq-muted">Belum ada penawaran.</p>';
 host.querySelectorAll('[data-quote]').forEach(root=>{const q=quotes.find(x=>x.id===root.dataset.quote);if(q)GamaDocuments.bind(sb,root,q,report)});
 host.querySelectorAll('[data-mt]').forEach(b=>{b.onclick=async()=>{
  const root=b.closest('[data-quote]'),q=quotes.find(x=>x.id===root?.dataset.quote),note=root?.querySelector('[data-mt-message]');if(!q)return;
  const controls=root.querySelectorAll('[data-mt]');controls.forEach(x=>x.disabled=true);
  if(note)note.textContent='Menghubungi Midtrans Sandbox…';
  try{
   const r=await sb.functions.invoke('gama-midtrans',{body:{action:b.dataset.mt,quote_id:q.id}});
   if(r.error){let m=r.error.message;try{const j=await r.error.context.json();m=j.error||m}catch(_){}throw Error(m)}
   const d=r.data;if(d?.paid){if(note)note.textContent='Pembayaran terverifikasi.';await reload();report('Pembayaran Midtrans Sandbox terverifikasi.');return}
   if(b.dataset.mt==='checkout'&&d?.redirect_url){const u=new URL(d.redirect_url);if(u.protocol!=='https:'||u.hostname!=='app.sandbox.midtrans.com'||!u.pathname.startsWith('/snap/'))throw Error('Link pembayaran tidak valid.');location.assign(u.href);return}
   const labels={none:'Belum ada pembayaran Midtrans.',creating:'Pembayaran sedang disiapkan.',pending:'Menunggu pembayaran. Gunakan halaman pembayaran yang sudah dibuat.',expire:'Pembayaran kedaluwarsa. Customer dapat mencoba lagi.',cancel:'Pembayaran dibatalkan.',deny:'Pembayaran ditolak.',failure:'Pembayaran gagal.'};
   if(note)note.textContent=labels[d?.status]||'Status belum tersedia.';
  }catch(e){if(note)note.textContent=e.message;report(e.message,true)}finally{controls.forEach(x=>x.disabled=false)}
 }});
 host.querySelectorAll('form[data-action]').forEach(f=>{f.onsubmit=async e=>{
 e.preventDefault();const q=quotes.find(x=>x.id===f.closest('[data-quote]').dataset.quote),status=f.dataset.action,btn=f.querySelector('button'),p={status};if(!q)return;
 const fd=new FormData(f);for(const key of ['payment_method','shipping_note','inspection_note','payment_note'])if(fd.has(key))p[key]=String(fd.get(key)).trim();
 if(!window.confirm('Konfirmasi tindakan: '+btn.textContent+'?'))return;
 btn.disabled=true;try{const r=await sb.from('gl_quotes').update(p).eq('id',q.id).eq('updated_at',q.updated_at).select('id').maybeSingle();if(r.error)throw r.error;if(!r.data)throw Error('Penawaran sudah berubah. Muat ulang halaman.');await reload();report('Status berhasil diperbarui.')}catch(e){report(e.message,true)}finally{btn.disabled=false}
 }});
 }
 function editor(sb,host,rfq,reload,report){
 host.innerHTML='<form class="gq-editor"><h3>Buat penawaran harga</h3><div class="gq-scroll"><table class="gq-table"><thead><tr><th>Material / spesifikasi</th><th>Qty</th><th>Satuan</th><th>Harga (Rp)</th><th></th></tr></thead><tbody></tbody></table></div><button type="button" class="btn secondary" data-add>+ Tambah baris</button><div class="gq-two"><label>Ongkir (Rp)<input name="shipping" type="number" min="0" max="1000000000000" step="1" value="0" required></label><label>Pajak (Rp)<input name="tax" type="number" min="0" max="1000000000000" step="1" value="0" required></label><label>Berlaku hingga<input name="valid_until" type="date" min="'+today()+'" required></label><label>Estimasi pengadaan / pengiriman<input name="lead_time" maxlength="250" required placeholder="Contoh: 5 hari kerja"></label></div><label>Catatan / ketentuan penawaran<textarea name="terms" maxlength="2000"></textarea></label><p class="gq-total">Total: <b data-total>Rp0</b></p><p class="gq-muted">Harga tidak bisa diubah setelah dikirim. Jika perlu revisi, tarik penawaran dan buat penawaran baru sebelum pelanggan menyetujui.</p><button class="btn primary" type="submit">Kirim penawaran</button></form>';
 const f=host.querySelector('form'),tbody=f.querySelector('tbody');
 const rows=()=>Array.from(tbody.rows).map(r=>({name:r.querySelector('[name=name]').value.trim(),qty:Number(r.querySelector('[name=qty]').value),unit:r.querySelector('[name=unit]').value.trim(),price:Number(r.querySelector('[name=price]').value)}));
 function total(){f.querySelector('[data-total]').textContent=rup(rows().reduce((s,x)=>s+Math.round(x.qty*x.price),0)+Number(f.shipping.value)+Number(f.tax.value))}
 function add(product){if(tbody.rows.length>=200)return;const tr=document.createElement('tr');tr.innerHTML='<td><input name="name" required maxlength="300" placeholder="Material"></td><td><input name="qty" type="number" min=".001" max="1000000" step=".001" value="1" required></td><td><input name="unit" maxlength="30" value="pcs" required></td><td><input name="price" type="number" min="0" max="1000000000000" step="1" required></td><td><button type="button" class="btn secondary" aria-label="Hapus baris">×</button></td>';tr.querySelector('button').onclick=()=>{if(tbody.rows.length>1)tr.remove();total()};tbody.append(tr);if(product&&product.name){tr.querySelector('[name=name]').value=product.name;tr.querySelector('[name=unit]').value=product.unit||'pcs';tr.querySelector('[name=price]').value=Number(product.last_price)||0}total()}
 add();f.querySelector('[data-add]').onclick=()=>add();f.oninput=total;
 // Admin-only master lookup; product data is protected by existing RLS.
 const picker=document.createElement('div');picker.className='master-picker';picker.innerHTML='<label>Cari dari master barang<input type="search" placeholder="Cari nama barang" aria-label="Cari master barang"></label><select aria-label="Hasil pencarian"><option value="">Pilih barang</option></select><button type="button" class="btn secondary" style="margin-top:8px">Tambah barang terpilih</button><p class="gq-muted">Harga referensi dapat disesuaikan sebelum penawaran dikirim.</p>';
 f.querySelector('.gq-scroll').before(picker);let products=[];const search=picker.querySelector('input'),select=picker.querySelector('select'),pick=picker.querySelector('button');pick.disabled=true;let timer;let seq=0;
 function drawProducts(){select.innerHTML='<option value="">Pilih barang</option>'+products.map((p,i)=>'<option value="'+i+'">'+esc(p.name)+' · '+rup(p.last_price)+' / '+esc(p.unit)+'</option>').join('');pick.disabled=true}
 search.oninput=()=>{clearTimeout(timer);const t=++seq;timer=setTimeout(async()=>{const term=search.value.trim();if(!term){products=[];drawProducts();return}try{const r=await sb.from('products').select('id,name,unit,last_price').eq('is_active',true).ilike('name','%'+term.replace(/[%_]/g,'')+'%').order('name').limit(25);if(t!==seq||!picker.isConnected)return;if(r.error)throw r.error;products=r.data||[];drawProducts()}catch(e){report('Master barang tidak dapat dimuat.',true)}},250)};
 select.onchange=()=>{pick.disabled=select.value===''};pick.onclick=()=>{if(select.value==='')return;const product=products[Number(select.value)];if(!product)return;const blank=tbody.rows.length===1&&tbody.rows[0].querySelector('[name=name]').value.trim()==='';if(blank){const row=tbody.rows[0];row.querySelector('[name=name]').value=product.name;row.querySelector('[name=unit]').value=product.unit||'pcs';row.querySelector('[name=price]').value=Number(product.last_price)||0;total()}else add(product);select.value='';pick.disabled=true};
 f.onsubmit=async e=>{e.preventDefault();const items=rows(),payload={rfq_id:rfq,items,shipping:Number(f.shipping.value),tax:Number(f.tax.value),valid_until:f.valid_until.value,lead_time:f.lead_time.value.trim(),terms:f.terms.value.trim()};
 if(items.some(i=>!i.name||!i.unit)||items.reduce((s,i)=>s+Math.round(i.qty*i.price),0)<=0){report('Isi material dan harga dengan benar.',true);return}
 if(!window.confirm('Kirim penawaran ini kepada pelanggan? Harga akan dikunci.'))return;
 const b=f.querySelector('[type=submit]');b.disabled=true;try{const r=await sb.from('gl_quotes').insert(payload);if(r.error)throw r.error;await reload();report('Penawaran berhasil dikirim.')}catch(e){report(e.message,true)}finally{b.disabled=false}};
 }
 return {list,mount,editor,labels};
})();
