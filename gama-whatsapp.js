'use strict';
window.GamaWhatsApp=(()=>{
 const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
 function phone(v){let n=String(v||'').trim().replace(/[\s()+.-]/g,'');if(/^0/.test(n))n='62'+n.slice(1);else if(/^8/.test(n))n='62'+n;return /^[1-9]\d{7,14}$/.test(n)?n:null}
 function mount(host,{customer,rfq,quotes,report}){
  const q=quotes.find(q=>!['withdrawn','declined'].includes(q.status))||quotes[0];
  const status=q?window.GamaQuotes.labels[q.status]:({received:'Permintaan diterima',reviewing:'Sedang direview',awaiting_clarification:'Perlu klarifikasi',closed:'Ditutup'}[rfq.status]||rfq.status);
  const number=phone(customer.phone);
  const message='Halo '+(customer.contact_name||customer.company_name||'Bapak/Ibu')+',\n\nKami dari Gama Listrik ingin menginformasikan update transaksi Anda.\n\nNomor: '+rfq.rfq_no+'\nProyek: '+rfq.project+'\n'+(q?'Penawaran: '+q.quote_no+'\n':'')+'Status: '+status+'\n\nSilakan buka dashboard customer untuk melihat detail:\n'+location.origin+'/\n\nTerima kasih.\nGama Listrik';
  host.innerHTML='<div class="admin-editor" style="margin:12px 0"><h3>Notifikasi WhatsApp</h3><p class="muted small">Pesan dikirim melalui akun WhatsApp admin yang sedang login.</p>'+(number?'<label>Nomor customer<input readonly value="'+esc('+'+number)+'"></label><label>Pesan<textarea rows="6" maxlength="2000">'+esc(message)+'</textarea></label><button type="button" class="btn" style="background:#187a51;color:white" data-send>Buka WhatsApp</button><p class="muted small">Periksa pesan, lalu tekan Kirim di WhatsApp.</p>':'<p class="muted">Nomor WhatsApp customer belum valid di profil.</p>')+'</div>';
  const b=host.querySelector('[data-send]');if(b)b.onclick=()=>{const body=host.querySelector('textarea').value.trim();if(!body){report('Isi pesan WhatsApp terlebih dahulu.',true);return}const target='https://wa.me/'+number+'?text='+encodeURIComponent(body);const a=document.createElement('a');a.href=target;a.target='_blank';a.rel='noopener noreferrer';a.click()};
 }
 return {mount,phone};
})();
