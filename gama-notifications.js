'use strict';
window.GamaNotifications=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 const date=v=>new Intl.DateTimeFormat('id-ID',{dateStyle:'medium',timeStyle:'short',timeZone:'Asia/Jakarta'}).format(new Date(v));
 let timer=null,sequence=0;
 function stop(){clearInterval(timer);timer=null;sequence++}
 function mount(sb,host,{owner,onOpen,report}){
  stop();const token=sequence;
  const active=()=>token===sequence&&host.isConnected;
  let items=[],unread=0,opened=false,loading=false;
  host.innerHTML='<button type="button" class="gn-bell" aria-expanded="false"><span aria-hidden="true">🔔</span> Notifikasi <strong class="gn-count" hidden>0</strong></button><section class="gn-pop" hidden><div class="gn-heading"><strong>Notifikasi</strong><button class="gn-action" type="button" data-all>Tandai semua dibaca</button></div><div data-list class="gn-list">Memuat…</div><div class="gn-foot"><button class="gn-action" type="button" data-refresh>Muat ulang</button><button class="gn-action" type="button" data-browser>Aktifkan pemberitahuan browser</button><small data-browser-help></small></div></section>';
  const bell=host.querySelector('.gn-bell'),pop=host.querySelector('.gn-pop'),count=host.querySelector('.gn-count'),list=host.querySelector('[data-list]'),browser=host.querySelector('[data-browser]'),help=host.querySelector('[data-browser-help]');
  let pushState='off';
  async function browserState(){
   browser.disabled=true;try{pushState=await GamaPush.status(sb,owner);if(!active())return;
    browser.textContent=pushState==='on'?'Nonaktifkan Web Push':pushState==='denied'?'Izin notifikasi diblokir':pushState==='unsupported'?'Web Push belum didukung':'Aktifkan Web Push';
    browser.disabled=['denied','unsupported'].includes(pushState);help.textContent=pushState==='unsupported'?'Notifikasi tersedia di dashboard. Pada iPhone, tambahkan website ke layar utama untuk Web Push.':'Terima pemberitahuan di perangkat ini, termasuk saat portal ditutup.';
   }catch(e){if(active()){browser.disabled=false;browser.textContent='Coba aktifkan Web Push';help.textContent='Status Web Push belum dapat diperiksa.'}}
  }
  browser.onclick=async()=>{browser.disabled=true;try{if(pushState==='on')await GamaPush.disable(sb,owner);else await GamaPush.enable(sb,owner);await browserState()}catch(e){report(e.message||'Web Push belum dapat diaktifkan.',true);browser.disabled=false}};
  browserState();
  function render(){
   count.hidden=!unread;count.textContent=unread>99?'99+':String(unread);
   bell.setAttribute('aria-label','Notifikasi, '+unread+' belum dibaca');
   list.innerHTML=items.length?items.map(n=>'<button class="gn-row '+(n.read_at?'':'gn-unread')+'" type="button" data-n="'+esc(n.id)+'"><span class="gn-dot" aria-hidden="true"></span><span><strong>'+esc(n.title)+'</strong><span>'+esc(n.message)+'</span><small>'+esc(date(n.created_at))+'</small></span></button>').join(''):'<p class="gn-empty">Belum ada notifikasi.</p>';
   list.querySelectorAll('[data-n]').forEach(b=>b.onclick=async()=>{const n=items.find(x=>x.id===b.dataset.n);if(!n)return;try{if(!n.read_at){const r=await sb.from('gl_notifications').update({read_at:new Date().toISOString()}).eq('id',n.id).eq('user_id',owner);if(r.error)throw r.error}if(active())onOpen(n.rfq_id)}catch(e){report(e.message,true)}});
  }
  async function refresh(){
   if(!active()||loading)return;loading=true;
   try{
    const [a,b]=await Promise.all([sb.from('gl_notifications').select('id,rfq_id,title,message,created_at,read_at').eq('user_id',owner).order('created_at',{ascending:false}).limit(100),sb.from('gl_notifications').select('id',{count:'exact',head:true}).eq('user_id',owner).is('read_at',null)]);
    if(!active())return;if(a.error||b.error)throw(a.error||b.error);items=a.data||[];unread=b.count||0;
    render();
   }catch(e){if(active())list.textContent='Notifikasi gagal dimuat. Klik Muat ulang.'}finally{loading=false}
  }
  bell.onclick=()=>{opened=!opened;pop.hidden=!opened;bell.setAttribute('aria-expanded',String(opened));if(opened)refresh()};
  host.querySelector('[data-refresh]').onclick=refresh;
  host.querySelector('[data-all]').onclick=async()=>{try{const r=await sb.from('gl_notifications').update({read_at:new Date().toISOString()}).eq('user_id',owner).is('read_at',null);if(r.error)throw r.error;await refresh()}catch(e){report(e.message,true)}};
  refresh();timer=setInterval(()=>{if(!active()){stop();return}refresh()},20000);
 }
 return {mount,stop};
})();
