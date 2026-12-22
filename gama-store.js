'use strict';
const cfg=window.GAMA_PORTAL_CONFIG||{};
const ready=cfg.enabled===true && cfg.environment==='staging' && cfg.url==='https://hwproixwxkmdqlvdllpe.supabase.co' && /^sb_publishable_[A-Za-z0-9_-]+$/.test(cfg.publishableKey||'') && !!window.supabase;
const googleReturn=new URL(location.href).searchParams.get('gama_google')==='1';
const googleReturnError=new URL(location.href).searchParams.has('error')||new URLSearchParams(location.hash.slice(1)).has('error');
const sb=ready?window.supabase.createClient(cfg.url,cfg.publishableKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:'pkce',storageKey:'gama-store-staging-auth'}}):null;
const modal=document.getElementById('modal'),content=document.getElementById('modalContent'),title=document.getElementById('modalTitle');
let sessionUser=null,profile=null,nextMode=null,activeMode=null;
let dashboardState=GamaCustomerDashboard.defaultState(),dashboardSeq=0;
const noticeTarget=new URL(location.href).searchParams.get('gama_notice')||sessionStorage.getItem('gama-notice-target');
if(noticeTarget&&/^[0-9a-f-]{36}$/i.test(noticeTarget)){dashboardState.detail=noticeTarget;sessionStorage.setItem('gama-notice-target',noticeTarget);const u=new URL(location.href);u.searchParams.delete('gama_notice');history.replaceState(null,'',u.href)}
const labels={received:'Permintaan diterima',reviewing:'Sedang direview',awaiting_clarification:'Perlu klarifikasi',closed:'Ditutup'};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const error=e=>{let el=document.getElementById('portal-message');if(!el){el=document.createElement('div');el.id='portal-message';content.prepend(el)}el.className='error';const msg=e?.message||String(e||'Terjadi kesalahan. Coba lagi.');el.textContent=/email rate limit exceeded/i.test(msg)?'Batas pengiriman email sementara tercapai. Coba lagi nanti.':msg;};
function info(v){let el=document.getElementById('portal-message');if(!el){el=document.createElement('div');el.id='portal-message';content.prepend(el)}el.className='notice';el.textContent=v;}
function closePortal(){GamaNotifications.stop();dashboardSeq++;modal.classList.remove('customer-dashboard');modal.classList.remove('open');document.body.style.overflow='';activeMode=null;nextMode=null;}
function show(header,body,mode){GamaNotifications.stop();dashboardSeq++;modal.classList.toggle('customer-dashboard',mode==='dashboard');modal.classList.add('open');document.body.style.overflow='hidden';activeMode=mode;title.textContent=header;content.innerHTML=body;}
function bindForm(handler){const f=content.querySelector('form');f?.addEventListener('submit',async e=>{e.preventDefault();const b=f.querySelector('[type=submit]');b.disabled=true;b.classList.add('loading');try{await handler(f,new FormData(f))}catch(e){error(e)}finally{b.disabled=false;b.classList.remove('loading')}})}
function authButtons(){const login=document.getElementById('login'),register=document.getElementById('register');login.classList.toggle('customer-signed-in',!!sessionUser);login.textContent=sessionUser?'Dashboard':'Masuk';login.onclick=()=>openPortal(sessionUser?'dashboard':'login');register.textContent=sessionUser?'Permintaan baru':'Daftar';register.onclick=()=>openPortal(sessionUser?'request':'register')}
async function loadProfile(){if(!sessionUser)return null;const r=await sb.from('gl_profiles').select('user_id,company_name,contact_name,phone').eq('user_id',sessionUser.id).maybeSingle();if(r.error)throw r.error;profile=r.data;return profile}
async function openPortal(mode){
  if(!sb){show('Portal customer','<div class="notice">Portal staging sedang dalam pengujian. Registrasi dan pengiriman permintaan akan dibuka setelah koneksi database serta pengamanan selesai.</div><div class="form-actions"><button class="btn secondary" onclick="closePortal()">Tutup</button></div>',mode);return}
  if(['request','dashboard','profile'].includes(mode)&&!sessionUser){nextMode=mode;mode='login'}
  if(mode==='login'||mode==='register'){
    const reg=mode==='register';
    show(reg?'Daftar akun customer':'Masuk akun customer','<p class="hint">Masuk atau daftar menggunakan akun Google Anda, tanpa membuat password baru.</p><button type="button" class="google-auth" id="google-auth" '+(cfg.googleEnabled===true?'':'disabled')+'><span aria-hidden="true" class="google-mark">G</span> Lanjutkan dengan Google</button>'+(cfg.googleEnabled===true?'':'<p class="small-note" role="status">Login Google sedang disiapkan.</p>')+'<div class="auth-divider"><span>atau gunakan email</span></div><form><label for="email">Email *</label><input id="email" name="email" type="email" autocomplete="email" required maxlength="254"><label for="password">Password *</label><input id="password" name="password" type="password" autocomplete="'+(reg?'new-password':'current-password')+'" minlength="'+(reg?'8':'1')+'" required maxlength="128"><div class="form-actions"><button type="submit" class="btn primary">'+(reg?'Daftar':'Masuk')+'</button></div></form><div class="modal-footer"><button class="account-link" onclick="openPortal(\''+(reg?'login':'register')+'\')">'+(reg?'Sudah punya akun? Masuk':'Belum punya akun? Daftar')+'</button>'+(reg?'':'<button class="account-link" onclick="openPortal(\'reset\')">Lupa password</button>')+'</div>',mode);
    const googleButton=document.getElementById('google-auth');
    googleButton?.addEventListener('click',async()=>{
      if(cfg.googleEnabled!==true)return;
      googleButton.disabled=true;
      try{
        const redirectTo=new URL('/?gama_google=1',location.origin).href;
        sessionStorage.setItem('gama-google-next',nextMode||'dashboard');
        const r=await sb.auth.signInWithOAuth({provider:'google',options:{redirectTo,queryParams:{prompt:'select_account'}}});
        if(r.error)throw r.error;
      }catch(e){sessionStorage.removeItem('gama-google-next');error('Login Google belum tersedia. Silakan coba kembali.');googleButton.disabled=false}
    });
    bindForm(async(f,d)=>{const email=String(d.get('email')||'').trim(),password=String(d.get('password')||'');const result=reg?await sb.auth.signUp({email,password,options:{emailRedirectTo:location.origin+location.pathname}}):await sb.auth.signInWithPassword({email,password});f.password.value='';if(result.error)throw result.error;if(!result.data.session){info('Periksa email untuk konfirmasi pendaftaran, kemudian masuk.');return}sessionUser=result.data.user;profile=null;authButtons();await afterLogin()});
  }else if(mode==='reset'){
    show('Reset password','<form><label for="resetEmail">Email *</label><input id="resetEmail" name="email" type="email" required maxlength="254"><div class="form-actions"><button type="submit" class="btn primary">Kirim tautan reset</button></div></form>',mode);
    bindForm(async(f,d)=>{const r=await sb.auth.resetPasswordForEmail(String(d.get('email')).trim(),{redirectTo:location.origin+location.pathname});if(r.error)throw r.error;info('Jika akun tersedia, tautan reset akan dikirim melalui email.')});
  }else if(mode==='new-password'){
    show('Buat password baru','<form><label for="newPassword">Password baru *</label><input id="newPassword" name="password" type="password" minlength="8" required autocomplete="new-password"><div class="form-actions"><button type="submit" class="btn primary">Simpan password</button></div></form>',mode);
    bindForm(async(f,d)=>{const r=await sb.auth.updateUser({password:String(d.get('password'))});if(r.error)throw r.error;await openPortal('dashboard')});
  }else if(mode==='profile'){
    if(!profile){try{await loadProfile()}catch(e){show('Profil customer','',mode);error(e);return}}
    show('Profil customer','<form><label for="company">Nama perusahaan / usaha *</label><input id="company" name="company" required maxlength="150" value="'+esc(profile?.company_name||'')+'"><label for="contact">Nama penanggung jawab *</label><input id="contact" name="contact" required maxlength="100" value="'+esc(profile?.contact_name||sessionUser?.user_metadata?.full_name||'')+'"><label for="phone">Nomor telepon *</label><input id="phone" name="phone" required type="tel" maxlength="40" value="'+esc(profile?.phone||'')+'"><div class="form-actions"><button class="btn primary" type="submit">Simpan profil</button></div></form>',mode);
    bindForm(async(f,d)=>{if(!sessionUser)throw Error('Silakan masuk kembali.');const payload={user_id:sessionUser.id,company_name:String(d.get('company')).trim(),contact_name:String(d.get('contact')).trim(),phone:String(d.get('phone')).trim()};if(Object.values(payload).some(v=>!v))throw Error('Lengkapi profil customer.');const r=profile?await sb.from('gl_profiles').update({company_name:payload.company_name,contact_name:payload.contact_name,phone:payload.phone}).eq('user_id',sessionUser.id):await sb.from('gl_profiles').insert(payload);if(r.error)throw r.error;profile=payload;const next=nextMode||'dashboard';nextMode=null;await openPortal(next)});
  }else if(mode==='request'){
    if(!profile){try{await loadProfile()}catch(e){show('Permintaan material','',mode);error(e);return}if(!profile){nextMode='request';return openPortal('profile')}}
    show('Buat permintaan material','<p class="hint">Isi kebutuhan proyek dengan jelas. Admin akan meninjau sebelum menerbitkan penawaran.</p><form><label for="project">Nama proyek *</label><input id="project" name="project" required maxlength="150" placeholder="Contoh: Panel distribusi"><div class="form-row"><div><label for="reference">Nomor referensi</label><input id="reference" name="reference" maxlength="100" placeholder="Referensi internal"></div><div><label for="need">Target kebutuhan</label><input type="date" id="need" name="need"></div></div><label for="brand">Preferensi merek</label><select id="brand" name="brand"><option value="specified">Sesuai spesifikasi</option><option value="alternative">Boleh alternatif setara</option></select><label for="material">Daftar material</label><textarea id="material" name="material" maxlength="20000" placeholder="Contoh: MCB 1P 6A – 10 pcs"></textarea><label for="attachment">Lampiran daftar kebutuhan</label><input type="file" id="attachment" name="attachment" accept=".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg,.webp"><p class="field-note">Maks. 10 MB. Excel, CSV, PDF, atau gambar. Isi daftar atau lampirkan file.</p><label for="address">Alamat pengiriman *</label><textarea id="address" name="address" required maxlength="1000" placeholder="Alamat proyek atau gudang"></textarea><div class="form-actions"><button type="button" class="btn secondary" onclick="openPortal(\'dashboard\')">Batal</button><button type="submit" class="btn primary">Kirim permintaan</button></div></form>',mode);
    bindForm(submitRequest);
  }else if(mode==='dashboard'){
    if(!profile){try{await loadProfile()}catch(e){show('Dashboard customer','',mode);error(e);return}if(!profile){nextMode='dashboard';return openPortal('profile')}}
    await renderDashboard()
  }
}
async function afterLogin(){const n=nextMode||'dashboard';nextMode=null;try{await loadProfile();if(!profile){nextMode=n;return openPortal('profile')}await openPortal(n)}catch(e){show('Dashboard customer','',n);error(e)}}
const allowedExt=new Set(['xlsx','xls','csv','pdf','png','jpg','jpeg','webp']);
const mimeByExt={xlsx:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',xls:'application/vnd.ms-excel',csv:'text/csv',pdf:'application/pdf',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'};
async function submitRequest(f,d){
  if(!sessionUser||!profile)throw Error('Silakan masuk dan lengkapi profil.');
  const v=k=>String(d.get(k)||'').trim(),file=f.attachment.files[0],material=v('material'),project=v('project'),address=v('address');if(!project||!address||(!file&&!material))throw Error('Nama proyek, alamat, serta daftar material atau lampiran wajib diisi.');
  const id=f.dataset.rfqId||(f.dataset.rfqId=crypto.randomUUID());let path=null;
  const previous=await sb.from('gl_rfqs').select('id').eq('id',id).maybeSingle();
  if(previous.error)throw previous.error;
  if(previous.data){await renderDashboard('Permintaan berhasil dikirim.');return}
  if(f.dataset.uploadPath){const cleanup=await sb.storage.from('gl-rfq-attachments').remove([f.dataset.uploadPath]);if(cleanup.error)throw cleanup.error;delete f.dataset.uploadPath}

  if(file){const ext=file.name.split('.').pop().toLowerCase();if(!allowedExt.has(ext)||file.size===0||file.size>10*1024*1024)throw Error('Format lampiran tidak didukung atau melebihi 10 MB.');path=sessionUser.id+'/'+id+'/kebutuhan.'+ext;f.dataset.uploadPath=path;const up=await sb.storage.from('gl-rfq-attachments').upload(path,file,{contentType:mimeByExt[ext],upsert:false,cacheControl:'0'});if(up.error)throw up.error}
  const payload={id,user_id:sessionUser.id,project,customer_reference:v('reference')||null,target_date:v('need')||null,brand_preference:v('brand'),material_text:material,delivery_address:address,attachment_path:path,attachment_name:file?.name.slice(0,255)||null};
  const r=await sb.from('gl_rfqs').insert(payload);
  if(r.error){const verify=await sb.from('gl_rfqs').select('id').eq('id',id).maybeSingle();if(verify.data){await renderDashboard('Permintaan berhasil dikirim.');return}throw r.error}
  await renderDashboard('Permintaan berhasil dikirim.');
}
async function renderDashboard(message=''){
  if(!sessionUser)return;
  if(message)dashboardState=GamaCustomerDashboard.defaultState();
  const owner=sessionUser.id;
  show('Portal customer','<p class="hint">Memuat permintaan dan pesanan Anda...</p>','dashboard');
  const seq=dashboardSeq,current=()=>activeMode==='dashboard'&&dashboardSeq===seq&&sessionUser?.id===owner;
  try{
    const data=[];const pageSize=100;
    for(let start=0;;start+=pageSize){
      const r=await sb.from('gl_rfqs').select('id,rfq_no,project,status,created_at,customer_reference,target_date,brand_preference,attachment_path,attachment_name,material_text,delivery_address,customer_note').eq('user_id',owner).order('created_at',{ascending:false}).order('id').range(start,start+pageSize-1);
      if(!current())return;if(r.error)throw r.error;data.push(...(r.data||[]));if((r.data||[]).length<pageSize)break;
    }
    const quotes=[];let quoteError=null;
    try{for(let i=0;i<data.length;i+=100){quotes.push(...await GamaQuotes.list(sb,data.slice(i,i+100).map(x=>x.id)));if(!current())return}}catch(e){quoteError=e}
    if(!current())return;
    if(dashboardState.detail===noticeTarget)sessionStorage.removeItem('gama-notice-target');
    const report=(m,bad)=>{if(!current()&&activeMode!=='dashboard')return;const n=document.getElementById('customerNotice');if(n){const p=document.createElement('p');p.className=bad?'error':'notice';p.textContent=m;n.replaceChildren(p)}else bad?error(m):info(m)};
    GamaCustomerDashboard.mount(content,{data,quotes,quoteError,profile,sessionUser,state:dashboardState,message,actions:{
      newRequest:()=>openPortal('request'),profile:()=>openPortal('profile'),logout:signOutPortal,
      refresh:()=>renderDashboard(),attachment:openAttachment,
      mountNotifications:host=>GamaNotifications.mount(sb,host,{owner,onOpen:id=>{dashboardState.detail=id;renderDashboard()},report}),
      mountQuotes:(host,related)=>GamaQuotes.mount(sb,host,related,false,()=>renderDashboard(),report)
    }});
  }catch(e){if(current()){content.innerHTML='<div class="customer-shell"><div></div><section class="customer-panel"><h3>Data belum dapat dimuat</h3><p id="portal-message" class="error"></p><button class="btn secondary" type="button" id="retryCustomer">Coba lagi</button></section></div>';error(e);document.getElementById('retryCustomer').onclick=()=>renderDashboard()}}
}
async function openAttachment(path){try{const r=await sb.storage.from('gl-rfq-attachments').download(path);if(r.error)throw r.error;const a=document.createElement('a'),u=URL.createObjectURL(r.data);a.href=u;a.download=path.split('/').pop();a.click();setTimeout(()=>URL.revokeObjectURL(u),60000)}catch(e){error(e)}}
async function signOutPortal(){try{if(sessionUser)try{await GamaPush.disable(sb,sessionUser.id)}catch(_){}const r=await sb.auth.signOut();if(r.error)throw r.error;sessionUser=null;profile=null;dashboardState=GamaCustomerDashboard.defaultState();authButtons();closePortal()}catch(e){error(e)}}
if(sb){sb.auth.onAuthStateChange((event,session)=>{const previous=sessionUser?.id;sessionUser=session?.user||null;if(!sessionUser||previous&&previous!==sessionUser.id){profile=null;dashboardState=GamaCustomerDashboard.defaultState();if(activeMode==='dashboard')closePortal()}authButtons();if(event==='PASSWORD_RECOVERY')setTimeout(()=>openPortal('new-password'),0)});sb.auth.getSession().then(async({data,error:e})=>{
  if(!e){sessionUser=data.session?.user||null;authButtons()}
  if(!googleReturn&&noticeTarget){if(sessionUser)await afterLogin();else await openPortal('dashboard')}
  if(googleReturn){
    const next=sessionStorage.getItem('gama-google-next');
    sessionStorage.removeItem('gama-google-next');
    const clean=new URL(location.href);clean.searchParams.delete('gama_google');clean.searchParams.delete('code');clean.searchParams.delete('error');clean.searchParams.delete('error_code');clean.searchParams.delete('error_description');clean.hash='';history.replaceState(null,'',clean.href);
    if(!e&&!googleReturnError&&sessionUser&&next){nextMode=['request','profile','dashboard'].includes(next)?next:'dashboard';await afterLogin()}
    else if(!sessionUser||e||googleReturnError){await openPortal('login');error('Login Google tidak berhasil. Silakan coba kembali.')}
  }
})}
modal.addEventListener('click',e=>{if(e.target===modal)closePortal()});document.addEventListener('keydown',e=>{if(e.key==='Escape')closePortal()});

