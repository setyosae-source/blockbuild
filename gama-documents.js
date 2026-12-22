'use strict';
window.GamaDocuments=(()=>{
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const rup=x=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(x));
 const date=x=>x?new Intl.DateTimeFormat('id-ID',{day:'2-digit',month:'long',year:'numeric',timeZone:'Asia/Jakarta'}).format(new Date(x)):'—';
 const types={
 quote:{title:'Penawaran Harga',prefix:'GL-Q'},
 delivery:{title:'Surat Jalan',prefix:'GL-SJ'},
 invoice:{title:'Invoice',prefix:'GL-INV'}
 };
 const allowed=(q,k)=>k==='quote'||k==='delivery'&&!!q.first_shipped_at||k==='invoice'&&!!q.inspected_at;
 function number(q,k){return k==='quote'?q.quote_no:q.quote_no.replace(/^GL-Q-/,types[k].prefix+'-')}
 function html(q,k,logo){
 if(!types[k]||!allowed(q,k))throw Error('Dokumen belum tersedia.');
 const p=q.customer_snapshot||{},isDelivery=k==='delivery',isInvoice=k==='invoice',isQuote=k==='quote';
 if(!p.company)throw Error('Snapshot pelanggan belum tersedia.');
 const dateValue=isQuote?q.created_at:isDelivery?q.first_shipped_at:q.inspected_at;
 const status=isQuote?(q.status==='withdrawn'?'DITARIK':q.status==='declined'?'DITOLAK':q.accepted_at?'DISETUJUI':q.valid_until<new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Jakarta'})?'KEDALUWARSA':'PENAWARAN'):isInvoice?(q.status==='paid'?'LUNAS':'BELUM LUNAS'):'PENGIRIMAN';
 const rows=q.items.map((i,index)=>'<tr><td>'+String(index+1)+'</td><td>'+esc(i.name)+'</td><td class="num">'+esc(i.qty)+'</td><td>'+esc(i.unit)+'</td>'+(isDelivery?'<td class="check"></td>':'<td class="num">'+rup(i.price)+'</td><td class="num">'+rup(Math.round(i.qty*i.price))+'</td>')+'</tr>').join('');
 return '<!doctype html><html lang="id"><head><meta charset="utf-8"><title>'+esc(types[k].title+' '+number(q,k))+'</title><style>@page{size:A4;margin:14mm}*{box-sizing:border-box}body{font:13px/1.5 Arial,sans-serif;color:#183747;background:#e8eef1;margin:0}main{background:#fff;max-width:210mm;min-height:270mm;margin:18px auto;padding:16mm;box-shadow:0 4px 20px #17374722}.top{display:flex;justify-content:space-between;gap:25px;align-items:flex-start;border-bottom:4px solid #f09622;padding-bottom:20px}.logo{height:56px;max-width:180px;object-fit:contain;object-position:left}.brand{font-size:11px;color:#647981;margin-top:7px}.right{text-align:right}h1{font-size:28px;line-height:1.2;margin:0 0 7px;color:#183747}.number{font-weight:bold;font-size:14px}.status{font-size:10px;font-weight:bold;letter-spacing:.06em;color:#126a9a;margin-top:7px}h2{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#547482;margin:0 0 7px}.meta{display:grid;grid-template-columns:1fr 1fr;gap:24px;margin:24px 0}.meta p{margin:2px 0;white-space:pre-wrap;overflow-wrap:anywhere}.meta strong{font-size:15px}.muted{color:#607783}table{border-collapse:collapse;width:100%;font-size:11px;table-layout:auto}th{background:#183747;color:#fff;text-align:left;padding:8px}td{padding:8px;border-bottom:1px solid #dbe5ea;vertical-align:top;overflow-wrap:anywhere}th:first-child,td:first-child{width:24px}.num{text-align:right;white-space:nowrap}.check{min-width:52px}.totals{margin:16px 0 18px auto;max-width:290px;display:grid;grid-template-columns:1fr auto;gap:6px;text-align:right}.total{font-size:15px;padding-top:6px;border-top:2px solid #183747;color:#126a9a}.note{margin:18px 0;padding:12px;background:#f5f8fa;white-space:pre-wrap;overflow-wrap:anywhere;break-inside:avoid}.sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:25px;break-inside:avoid}.sign div{border-bottom:1px solid #647981;padding-bottom:55px}.footer{border-top:1px solid #dbe5ea;margin-top:24px;padding-top:9px;color:#647981;font-size:10px}.print-control{position:fixed;right:15px;top:15px;padding:10px 16px;background:#126a9a;color:#fff;border:0;border-radius:5px;cursor:pointer}thead{display:table-header-group}tr{break-inside:avoid}@media print{body{background:white}main{margin:0;min-height:0;padding:0;box-shadow:none;max-width:none}.print-control{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}</style></head><body><button class="print-control" id="gamaPrint">Cetak / simpan PDF</button><main><header class="top"><div><img class="logo" src="'+esc(logo)+'" alt="Gama Listrik"><div class="brand">Satu tempat untuk semua kebutuhan.</div></div><div class="right"><h1>'+esc(types[k].title)+'</h1><div class="number">'+esc(number(q,k))+'</div><div>'+esc(date(dateValue))+'</div><div class="status">'+esc(status)+'</div></div></header><div class="meta"><div><h2>Kepada</h2><strong>'+esc(p.company)+'</strong><p>'+esc(p.contact||'')+' · '+esc(p.phone||'')+'</p><p>'+esc(p.delivery_address||'')+'</p></div><div><h2>Referensi proyek</h2><strong>'+esc(p.project||'')+'</strong><p>RFQ: '+esc(p.rfq_no)+'</p>'+(p.customer_reference?'<p>Ref. pelanggan: '+esc(p.customer_reference)+'</p>':'')+(!isQuote?'<p>Penawaran: '+esc(q.quote_no)+'</p>':'')+'</div></div><table><thead><tr><th>No.</th><th>Material / spesifikasi</th><th class="num">Qty</th><th>Satuan</th>'+(isDelivery?'<th>Qty diterima</th>':'<th class="num">Harga satuan</th><th class="num">Jumlah</th>')+'</tr></thead><tbody>'+rows+'</tbody></table>'+
 (!isDelivery?'<div class="totals"><span>Subtotal</span><b>'+rup(q.subtotal)+'</b><span>Pengiriman</span><b>'+rup(q.shipping)+'</b><span>Diskon</span><b>−'+rup(q.discount||0)+'</b><span>Pajak</span><b>'+rup(q.tax)+'</b><strong class="total">Total (IDR)</strong><strong class="total">'+rup(q.total)+'</strong></div>':'')+
 (isQuote?'<div class="note"><h2>Ketentuan penawaran</h2>Berlaku sampai: '+esc(q.valid_until)+'\nEstimasi: '+esc(q.lead_time)+'\nPembayaran: COD atau transfer setelah barang diterima dan diperiksa.'+(q.terms?'\n'+esc(q.terms):'')+'</div>':isDelivery?'<div class="note"><h2>Informasi pengiriman</h2>'+esc(q.shipping_note||'')+'\nJumlah di atas adalah jumlah pesanan; penerima mencatat jumlah aktual saat serah terima.</div><div class="sign"><div>Diserahkan oleh</div><div>Diterima oleh</div></div>':'<div class="note"><h2>Ketentuan pembayaran</h2>'+esc(q.payment_method==='cod'?'COD':'Transfer bank')+' · setelah barang diterima dan diperiksa.\n'+(q.paid_at?'Dikonfirmasi lunas: '+esc(date(q.paid_at)):'Belum dikonfirmasi lunas.')+'\nInvoice komersial, bukan faktur pajak.</div>')+
 '<footer class="footer">Gama Listrik · STAGING / Uji coba · Dokumen portal '+esc(number(q,k))+' · Status mengikuti data transaksi saat dokumen dicetak.</footer></main></body></html>';
 }
 function print(q,k){
 const logo=new URL('gama-listrik-logo.png',window.location.href).href,source=html(q,k,logo);
 const w=window.open('','_blank','width=900,height=900');
 if(!w)throw Error('Izinkan pop-up untuk membuka dokumen.');
 w.opener=null;w.document.open();w.document.write(source);w.document.close();
 w.document.getElementById('gamaPrint').addEventListener('click',()=>w.print());
 }
 function controls(q,isAdmin){
 return '<div class="gq-docs"><span class="gq-muted">Dokumen transaksi</span><div class="gq-doc-buttons">'+Object.keys(types).filter(k=>allowed(q,k)).map(k=>'<button type="button" class="btn secondary" data-print-doc="'+k+'">'+esc(types[k].title)+'</button>').join('')+(isAdmin&&q.accepted_at?'<button type="button" class="btn secondary" data-legacy-export>Ekspor ke sistem lama</button>':'')+'</div><div data-legacy-panel></div></div>';
 }
 function bind(sb,root,q,report){
 root.querySelectorAll('[data-print-doc]').forEach(b=>b.onclick=()=>{try{print(q,b.dataset.printDoc)}catch(e){report(e.message,true)}});
 const button=root.querySelector('[data-legacy-export]');if(!button)return;
 button.onclick=async()=>{
 const panel=root.querySelector('[data-legacy-panel]');button.disabled=true;
 try{
 const existing=await sb.from('documents').select('id,doc_no').eq('doc_type','quotation').eq('doc_no',q.quote_no).eq('source_sheet','gama_portal').maybeSingle();
 if(existing.error)throw existing.error;
 if(existing.data){panel.textContent='Sudah tersimpan di sistem lama: '+existing.data.doc_no;return}
 const customers=await sb.from('customers').select('id,name').order('name').limit(1000);if(customers.error)throw customers.error;
 panel.innerHTML='<form class="gq-actions"><label>Hubungkan ke master pelanggan<select name="customer"><option value="">Tanpa relasi master (nama snapshot tetap tersimpan)</option>'+customers.data.map(c=>'<option value="'+esc(c.id)+'">'+esc(c.name)+'</option>').join('')+'</select></label><p class="gq-muted">Ekspor sebagai penawaran approved, bukan bukti penjualan atau jurnal. Tidak mengubah master barang.</p><button type="submit" class="btn primary">Simpan ke sistem lama</button></form>';
 const f=panel.querySelector('form');f.onsubmit=async e=>{e.preventDefault();const b=f.querySelector('button');if(!window.confirm('Simpan penawaran yang telah disetujui ke riwayat sistem lama?'))return;b.disabled=true;try{const r=await sb.rpc('gl_export_approved_quote',{p_quote_id:q.id,p_customer_id:f.customer.value||null});if(r.error)throw r.error;panel.textContent='Tersimpan di sistem lama: '+q.quote_no;report('Penawaran tersimpan.')}catch(e){report(e.message,true)}finally{b.disabled=false}};
 }catch(e){report(e.message,true)}finally{button.disabled=false}
 };
 }
 return {controls,bind,html,allowed,number};
})();
