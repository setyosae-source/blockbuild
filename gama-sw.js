'use strict';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let payload={};try{payload=event.data?.json()||{}}catch(_){}
 const id=/^[0-9a-f-]{36}$/i.test(payload.rfq_id||'')?payload.rfq_id:'';
 event.waitUntil(self.registration.showNotification('Gama Listrik',{body:'Ada pembaruan transaksi Anda. Buka portal untuk melihat detail.',icon:'/gama-listrik-logo.png',tag:payload.id||'gama-order-update',data:{rfq_id:id}}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 const url=new URL('/',self.location.origin);if(event.notification.data?.rfq_id)url.searchParams.set('gama_notice',event.notification.data.rfq_id);
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});for(const w of windows){if(new URL(w.url).origin===self.location.origin&&!new URL(w.url).pathname.includes('admin')){await w.navigate(url.href);return w.focus()}}return self.clients.openWindow(url.href)})());
});
