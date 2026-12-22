'use strict';
window.GamaPush=(()=>{
 const PUBLIC_KEY='BNrrwpFYo5q13uD3-Q8RD0Yq3C4ts23hRlEeVW7szRiGvAHr6_l-5huKPtBCVVe14nZJ5pl7li0t7xLXVNEhW_A';
 const supported=()=>('serviceWorker' in navigator)&&('PushManager' in window)&&('Notification' in window)&&window.isSecureContext;
 const key=()=>Uint8Array.from(atob(PUBLIC_KEY.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));
 async function registration(){return navigator.serviceWorker.register('/gama-sw.js',{scope:'/'})}
 async function status(sb,owner){
  if(!supported())return 'unsupported';if(Notification.permission==='denied')return 'denied';
  const reg=await registration();const sub=await reg.pushManager.getSubscription();if(!sub)return 'off';
  const r=await sb.from('gl_push_subscriptions').select('endpoint').eq('user_id',owner).eq('endpoint',sub.endpoint).maybeSingle();
  if(r.error)throw r.error;return r.data?'on':'off';
 }
 async function enable(sb,owner){
  if(!supported())throw Error('Web Push tidak didukung perangkat ini.');
  if(await Notification.requestPermission()!=='granted')throw Error('Izin notifikasi belum diberikan.');
  await registration();const reg=await navigator.serviceWorker.ready;let sub=await reg.pushManager.getSubscription();
  if(sub){const r=await sb.from('gl_push_subscriptions').select('endpoint').eq('user_id',owner).eq('endpoint',sub.endpoint).maybeSingle();if(r.error)throw r.error;if(r.data)return;await sub.unsubscribe();sub=null}
  sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key()});
  const j=sub.toJSON();try{const r=await sb.from('gl_push_subscriptions').insert({endpoint:sub.endpoint,user_id:owner,p256dh:j.keys.p256dh,auth_key:j.keys.auth});if(r.error)throw r.error}catch(e){await sub.unsubscribe();throw e}
 }
 async function disable(sb,owner){
  if(!supported())return;const reg=await navigator.serviceWorker.getRegistration('/');if(!reg)return;const sub=await reg.pushManager.getSubscription();if(!sub)return;
  try{const r=await sb.from('gl_push_subscriptions').delete().eq('user_id',owner).eq('endpoint',sub.endpoint);if(r.error)throw r.error}finally{await sub.unsubscribe()}
 }
 return {status,enable,disable,supported};
})();
