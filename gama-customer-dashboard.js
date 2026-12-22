'use strict';
window.GamaCustomerDashboard=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const money=v=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(Number(v));
 const day=v=>v?new Intl.DateTimeFormat('id-ID',{timeZone:'Asia/Jakarta',day:'2-digit',month:'short',year:'numeric'}).format(new Date(v.length===10?v+'T00:00:00+07:00':v)):'—';
 const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Jakarta'}).format(new Date());
 const sections=[['all','Dashboard','▦'],['request','Permintaan','▤'],['offer','Penawaran','▱'],['order','Pesanan','▣'],['history','Riwayat','◷']];
 const rfqLabels={received:'Permintaan diterima',reviewing:'Sedang direview',awaiting_clarification:'Perlu klarifikasi',closed:'Ditutup'};
 const isOrder=q=>!!q&&(!!q.accepted_at||['accepted','preparing','shipped','inspection_issue','inspected','paid'].includes(q.status));
 const expired=q=>q?.status==='offered'&&q.valid_until&&q.valid_until<today();
 function buildRows(data,quotes,quoteError=false){
  const groups=new Map();for(const q of quotes){if(!groups.has(q.rfq_id))groups.set(q.rfq_id,[]);groups.get(q.rfq_id).push(q)}
  return data.map(r=>{
   const related=(groups.get(r.id)||[]).slice().sort((a,b)=>String(b.created_at).localeCompare(String(a.created_at)));
   const q=related.find(q=>!['withdrawn','declined'].includes(q.status))||related[0]||null;
   let section=quoteError?'request':q?.status==='paid'?'history':isOrder(q)?'order':q?.status==='offered'&&!expired(q)?'offer':r.status==='closed'?'history':'request';
   const status=quoteError?'unknown':expired(q)?'expired':q?.status||r.status;
   const statusLabel=quoteError?'Status penawaran belum dimuat':status==='expired'?'Penawaran kedaluwarsa':window.GamaQuotes.labels[status]||rfqLabels[status]||status;
   if(quoteError&&r.status==='closed')section='history';
   return {r,q,related,section,status,statusLabel};
  });
 }
 function inSection(row,section){return section==='all'||row.section===section}
 function filterRows(rows,{section='all',query='',status='all'}={}){
  const tokens=query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return rows.filter(x=>inSection(x,section)&&(status==='all'||x.status===status)&&tokens.every(t=>[x.r.rfq_no,x.r.project,x.r.customer_reference,x.r.material_text,x.r.delivery_address,x.statusLabel,x.r.created_at,x.r.target_date,...x.related.flatMap(q=>[q.quote_no,window.GamaQuotes.labels[q.status],...(q.items||[]).map(i=>i.name)])].join(' ').toLowerCase().includes(t)));
 }
 const defaultState=()=>({section:'all',query:'',status:'all',page:1,detail:null});
 function mount(host,{data,quotes,quoteError,profile,sessionUser,state,actions,message}){
  const rows=buildRows(data,quotes,!!quoteError),pageSize=12;
  const count=k=>rows.filter(r=>inSection(r,k)).length;
  host.innerHTML='<div class="customer-shell"><aside class="customer-sidebar"><div class="customer-company"><strong>'+esc(profile?.company_name||'Customer')+'</strong><span>'+esc(profile?.contact_name||sessionUser.email||'')+'</span></div><nav aria-label="Menu customer" class="customer-nav">'+sections.map(([k,label,icon])=>'<button type="button" data-section="'+k+'"><span aria-hidden="true">'+icon+'</span>'+label+'</button>').join('')+'<button type="button" data-profile><span aria-hidden="true">♙</span>Profil saya</button></nav><div class="customer-sidebar-bottom"><button class="customer-logout" type="button" data-logout>Keluar akun</button></div></aside><main class="customer-main"><div class="gn-host" data-notifications></div><div id="customerNotice" aria-live="polite">'+(message?'<p class="notice">'+esc(message)+'</p>':'')+(quoteError?'<p class="error">Data penawaran belum dapat dimuat. Status dan total pesanan belum lengkap. Klik Muat ulang untuk mencoba kembali.</p>':'')+'</div><div id="customerView"></div></main></div>';
  const view=host.querySelector('#customerView');
  function nav(){host.querySelectorAll('[data-section]').forEach(b=>{if(b.dataset.section===state.section)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')})}
  function setSection(k){state.section=k;state.query='';state.status='all';state.page=1;state.detail=null;draw()}
  host.querySelectorAll('[data-section]').forEach(b=>b.onclick=()=>setSection(b.dataset.section));
  host.querySelector('[data-profile]').onclick=actions.profile;host.querySelector('[data-logout]').onclick=actions.logout;
  function renderTable(){
   const filtered=filterRows(rows,state),pages=Math.max(1,Math.ceil(filtered.length/pageSize));state.page=Math.min(Math.max(state.page,1),pages);
   const start=(state.page-1)*pageSize,visible=filtered.slice(start,start+pageSize);
   view.querySelector('[data-table-body]').innerHTML=visible.length?visible.map(x=>'<tr><td><button type="button" class="cu-number-link" data-open="'+esc(x.r.id)+'">'+esc(x.r.rfq_no)+'</button><small>'+esc(x.q?.quote_no||'')+'</small></td><td><b>'+esc(x.r.project)+'</b><small>'+esc(x.r.customer_reference||'')+'</small></td><td class="cu-date">'+esc(day(x.r.created_at))+'</td><td><span class="cu-status cu-'+esc(x.status)+'">'+esc(x.statusLabel)+'</span></td><td class="cu-money">'+(x.q&&!quoteError?esc(money(x.q.total)):'—')+'</td><td><button class="btn secondary cu-open" type="button" data-open="'+esc(x.r.id)+'" aria-label="Buka '+esc(x.r.rfq_no)+'">Buka detail</button></td></tr>').join(''):'<tr><td colspan="6" class="cu-empty">'+(rows.length?'Tidak ada transaksi yang sesuai pencarian atau filter.':'Belum ada permintaan. Buat permintaan baru untuk memulai.')+'</td></tr>';
   view.querySelector('[data-page-info]').textContent=filtered.length?(start+1)+'–'+Math.min(start+pageSize,filtered.length)+' dari '+filtered.length+' transaksi':'0 transaksi';
   view.querySelector('[data-prev]').disabled=state.page<=1;view.querySelector('[data-next]').disabled=state.page>=pages;
   view.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>{state.detail=b.dataset.open;draw()});
  }
  function showList(){
   const title=state.section==='all'?'Daftar permintaan & pesanan':sections.find(s=>s[0]===state.section)?.[1]||'Transaksi';
   const stats=state.section==='all'?'<div class="customer-kpis">'+[['request','Menunggu penawaran'],['offer','Penawaran tersedia'],['order','Pesanan berjalan'],['history','Riwayat']].map(([k,l])=>'<button type="button" class="customer-kpi" data-kpi="'+k+'"><span>'+l+'</span><strong>'+((quoteError&&['offer','order'].includes(k))?'—':count(k))+'</strong></button>').join('')+'</div>':'';
   const statuses=[...new Map(rows.filter(x=>inSection(x,state.section)).map(x=>[x.status,x.statusLabel]))].sort((a,b)=>a[1].localeCompare(b[1]));
   if(state.status!=='all'&&!statuses.some(x=>x[0]===state.status))state.status='all';
   view.innerHTML='<div class="customer-top"><div><h2>'+(state.section==='all'?'Dashboard customer':esc(title))+'</h2><p>Kelola kebutuhan proyek Anda.</p></div><button class="btn primary" type="button" data-new>+ Permintaan baru</button></div>'+stats+'<section class="customer-panel"><div class="customer-panel-heading"><h3>'+esc(title)+'</h3><button class="btn secondary" type="button" data-refresh>Muat ulang</button></div><div class="customer-filters"><label>Cari transaksi<input type="search" data-search placeholder="Nomor, proyek, referensi, material…" value="'+esc(state.query)+'"></label><label>Status<select data-status><option value="all">Semua status</option>'+statuses.map(([k,v])=>'<option value="'+esc(k)+'" '+(state.status===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label></div><div class="customer-table-wrap" tabindex="0" aria-label="Tabel transaksi, geser untuk melihat semua kolom"><table class="customer-table"><thead><tr><th>Nomor transaksi</th><th>Proyek / referensi</th><th>Tanggal</th><th>Status</th><th>Total</th><th>Aksi</th></tr></thead><tbody data-table-body></tbody></table></div><div class="customer-pagination"><span data-page-info aria-live="polite"></span><div><button class="btn secondary" type="button" data-prev>Sebelumnya</button><button class="btn secondary" type="button" data-next>Berikutnya</button></div></div></section>';
   view.querySelector('[data-new]').onclick=actions.newRequest;view.querySelector('[data-refresh]').onclick=actions.refresh;
   view.querySelectorAll('[data-kpi]').forEach(b=>b.onclick=()=>setSection(b.dataset.kpi));
   view.querySelector('[data-search]').oninput=e=>{state.query=e.target.value;state.page=1;renderTable()};
   view.querySelector('[data-status]').onchange=e=>{state.status=e.target.value;state.page=1;renderTable()};
   view.querySelector('[data-prev]').onclick=()=>{state.page--;renderTable()};view.querySelector('[data-next]').onclick=()=>{state.page++;renderTable()};renderTable();
  }
  function showDetail(x){
   const r=x.r;
   view.innerHTML='<div class="customer-top"><div><button class="btn secondary cu-back" type="button" data-back>Kembali ke daftar</button><h2>'+esc(r.project)+'</h2><p>'+esc(r.rfq_no)+'</p></div><span class="cu-status cu-'+esc(x.status)+'">'+esc(x.statusLabel)+'</span></div><section class="customer-panel"><div class="customer-panel-heading"><h3>Detail permintaan</h3></div><dl class="customer-details"><div><dt>Tanggal permintaan</dt><dd>'+esc(day(r.created_at))+'</dd></div><div><dt>Referensi customer</dt><dd>'+esc(r.customer_reference||'—')+'</dd></div><div><dt>Target kebutuhan</dt><dd>'+esc(day(r.target_date))+'</dd></div><div><dt>Preferensi merek</dt><dd>'+(r.brand_preference==='alternative'?'Boleh alternatif setara':'Sesuai spesifikasi')+'</dd></div></dl><h4>Daftar material</h4><p class="rfq-text">'+esc(r.material_text||'Lihat lampiran.')+'</p>'+(r.attachment_path?'<button class="btn secondary" type="button" data-attachment>Unduh lampiran · '+esc(r.attachment_name||'Daftar kebutuhan')+'</button>':'')+'<h4>Alamat pengiriman</h4><p class="rfq-text">'+esc(r.delivery_address||'—')+'</p>'+(r.customer_note?'<h4>Catatan admin</h4><p class="rfq-text cu-note">'+esc(r.customer_note)+'</p>':'')+'</section><section class="customer-panel"><div class="customer-panel-heading"><h3>Penawaran & pesanan</h3><button class="btn secondary" type="button" data-refresh>Muat ulang</button></div><div data-quote-detail></div></section>';
   view.querySelector('[data-back]').onclick=()=>{state.detail=null;draw()};view.querySelector('[data-refresh]').onclick=actions.refresh;
   const a=view.querySelector('[data-attachment]');if(a)a.onclick=()=>actions.attachment(r.attachment_path);
   const qh=view.querySelector('[data-quote-detail]');if(quoteError)qh.textContent='Penawaran belum dapat dimuat.';else actions.mountQuotes(qh,x.related);
  }
  function draw(){nav();const x=rows.find(x=>x.r.id===state.detail);if(x)showDetail(x);else{state.detail=null;showList()}}
  draw();
  actions.mountNotifications(host.querySelector('[data-notifications]'));
 }
 return {mount,defaultState,buildRows,filterRows,inSection};
})();
