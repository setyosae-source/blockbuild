import { createClient } from "npm:@supabase/supabase-js@2.57.4";
import webpush from "npm:web-push@3.6.7";
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {auth:{persistSession:false,autoRefreshToken:false}});
const validEndpoint=(s:string)=>{try{const u=new URL(s);return u.protocol==="https:"&&!u.port&&!u.username&&!u.password&&( ["fcm.googleapis.com","updates.push.services.mozilla.com","web.push.apple.com"].includes(u.hostname)||/^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname))}catch{return false}};
const eq=(a:string,b:string)=>{if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0};
Deno.serve(async req=>{
 if(req.method!=="POST")return new Response("Method not allowed",{status:405});
 const hook=req.headers.get("x-gama-hook")||"";
 if(!/^[a-f0-9]{64}$/.test(hook))return new Response("Unauthorized",{status:401});
 const {data:cfg,error:cfgError}=await sb.rpc("gl_push_server_config");
 if(cfgError||!cfg?.gama_push_hook)return new Response("Unavailable",{status:503});
 if(!eq(hook,cfg.gama_push_hook))return new Response("Unauthorized",{status:401});
 let id:string;try{id=(await req.json()).id;if(!/^[0-9a-f-]{36}$/i.test(id))throw Error()}catch{return new Response("Invalid request",{status:400})}
 const {data:n,error}=await sb.from("gl_notifications").select("id,user_id,rfq_id").eq("id",id).maybeSingle();
 if(error)return new Response("Unavailable",{status:503});if(!n)return new Response("Not found",{status:404});
 const {data:subscriptions,error:subError}=await sb.from("gl_push_subscriptions").select("endpoint,p256dh,auth_key").eq("user_id",n.user_id).limit(25);
 if(subError)return new Response("Unavailable",{status:503});
 let sent=0,failed=0;
 webpush.setVapidDetails("https://gama-listrik-staging.tyonugros.chatgpt.site",cfg.gama_push_public,cfg.gama_push_private);
 for(const s of subscriptions||[]){
  if(!validEndpoint(s.endpoint))continue;
  try{
   await webpush.sendNotification({endpoint:s.endpoint,keys:{p256dh:s.p256dh,auth:s.auth_key}},JSON.stringify({title:"Gama Listrik",body:"Ada pembaruan transaksi Anda. Buka portal untuk melihat detail.",id:n.id,rfq_id:n.rfq_id}),{TTL:86400,timeout:8000});
   sent++;
  }catch(e){failed++;const status=(e as {statusCode?:number}).statusCode;if(status===404||status===410)await sb.from("gl_push_subscriptions").delete().eq("endpoint",s.endpoint).eq("user_id",n.user_id)}
 }
 return Response.json({sent,failed});
});