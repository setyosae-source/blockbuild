import { createClient } from "npm:@supabase/supabase-js@2.57.4";
const url=Deno.env.get("SUPABASE_URL")!, service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sb=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
const origin="https://gama-listrik-staging.tyonugros.chatgpt.site";
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,apikey,x-client-info,content-type","Access-Control-Allow-Methods":"POST,OPTIONS"};
const response=(data:unknown,status=200)=>Response.json(data,{status,headers:cors});
const uuid=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const orderPattern=/^GL-SB-[a-f0-9-]{36}$/i;
const allowed=new Set(["pending","settlement","expire","cancel","deny","failure"]);
const cfg=()=>{const key=Deno.env.get("MIDTRANS_SERVER_KEY")||"",sign=Deno.env.get("MIDTRANS_SIGNATURE_SECRET_KEY")||"";if(Deno.env.get("MIDTRANS_ENVIRONMENT")!=="sandbox"||!key||!sign)throw Error("Sandbox Midtrans belum dikonfigurasi.");return {auth:"Basic "+btoa(key+":"),sign}};
const equal=(a:string,b:string)=>{if(a.length!==b.length)return false;let v=0;for(let i=0;i<a.length;i++)v|=a.charCodeAt(i)^b.charCodeAt(i);return v===0};
const fail=(message:string,status=400)=>response({error:message},status);
function validRedirect(s:string){try{const u=new URL(s);return u.protocol==="https:"&&u.hostname==="app.sandbox.midtrans.com"&&u.pathname.startsWith("/snap/")}catch{return false}}
async function statusOf(order:string,auth:string){
 const r=await fetch("https://api.sandbox.midtrans.com/v2/"+encodeURIComponent(order)+"/status",{headers:{Authorization:auth,Accept:"application/json"},signal:AbortSignal.timeout(15000)});
 const j=await r.json();
 if(r.status===404||String(j.status_code)==="404")return null;
 if(!r.ok||typeof j.transaction_status!=="string"||j.order_id!==order)throw Error("Status Midtrans belum dapat diverifikasi.");
 return j;
}
async function sync(t:any,auth:string){
 const j=await statusOf(t.order_id,auth);
 if(!j)return {status:t.status,paid:false,redirect_url:t.redirect_url};
 const amount=Number(j.gross_amount),state=String(j.transaction_status);
 if(!Number.isSafeInteger(amount)||amount!==Number(t.amount))throw Error("Nominal pembayaran tidak sesuai.");
 if(!allowed.has(state))return {status:t.status,paid:false,redirect_url:t.redirect_url};
 if(state==="settlement"&&j.fraud_status&&j.fraud_status!=="accept")throw Error("Pembayaran memerlukan pemeriksaan.");
 const r=await sb.rpc("gl_midtrans_apply",{p_order:t.order_id,p_amount:amount,p_status:state,p_tx:String(j.transaction_id||""),p_type:String(j.payment_type||"")});
 if(r.error)throw Error("Rekonsiliasi pembayaran perlu diperiksa admin.");
 return {...r.data,redirect_url:r.data.status==="pending"?t.redirect_url:null};
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(req.method!=="POST")return fail("Method not allowed",405);
 try{
  const raw=await req.text();if(raw.length>20000)return fail("Request terlalu besar",413);
  let b:any;try{b=JSON.parse(raw)}catch{return fail("Request tidak valid")}
  if(!b||typeof b!=="object")return fail("Request tidak valid");
  const {auth,sign}=cfg();
  if(b.action==="checkout"||b.action==="check"){
   const token=req.headers.get("Authorization")||"";
   if(!token.startsWith("Bearer ")||!uuid.test(String(b.quote_id||"")))return fail("Silakan masuk kembali.",401);
   const u=await sb.auth.getUser(token.slice(7));if(u.error||!u.data.user)return fail("Sesi tidak valid.",401);
   const client=createClient(url,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:token}},auth:{persistSession:false,autoRefreshToken:false}});
   const qr=await client.from("gl_quotes").select("id,status,payment_method,total,rfq_id").eq("id",b.quote_id).maybeSingle();
   if(qr.error||!qr.data)return fail("Pesanan tidak ditemukan.",404);
   const q=qr.data;
   if(b.action==="check"){
    const p=await sb.from("gl_midtrans_payments").select("*").eq("quote_id",q.id).order("created_at",{ascending:false}).limit(1).maybeSingle();
    if(p.error)throw Error("Data pembayaran tidak dapat dimuat.");
    if(!p.data)return response({status:"none",paid:q.status==="paid"});
    if(["settlement","expire","cancel","deny","failure"].includes(p.data.status))return response({status:p.data.status,paid:q.status==="paid"});
    return response(await sync(p.data,auth));
   }
   if(q.status!=="inspected"||q.payment_method!=="transfer")return fail("Pembayaran hanya tersedia untuk transfer setelah barang diperiksa.",409);
   const r=await sb.rpc("gl_midtrans_reserve",{p_quote:q.id,p_user:u.data.user.id});
   if(r.error)return fail("Pesanan belum memenuhi syarat pembayaran.",409);
   const p=r.data;
   if(!p.fresh){
    const result=await sync(p,auth);
    if(result.paid)return response(result);
    if(result.redirect_url&&validRedirect(result.redirect_url))return response(result);
    if(["expire","cancel","deny","failure"].includes(result.status))return fail("Pembayaran sebelumnya berakhir. Klik Bayar kembali.",409);
    return fail("Pembayaran sedang disiapkan. Cek status sebelum mencoba lagi.",409);
   }
   const amount=Number(p.amount);if(!Number.isSafeInteger(amount)||amount<=0)return fail("Nominal tidak valid.",409);
   const finish=origin+"/?gama_notice="+q.rfq_id;
   const mid=await fetch("https://app.sandbox.midtrans.com/snap/v1/transactions",{method:"POST",headers:{Authorization:auth,Accept:"application/json","Content-Type":"application/json"},body:JSON.stringify({transaction_details:{order_id:p.order_id,gross_amount:amount},enabled_payments:["bca_va","bni_va","bri_va","permata_va","other_va","echannel","gopay","other_qris"],callbacks:{finish,error:finish}}),signal:AbortSignal.timeout(20000)});
   const j=await mid.json();
   if(!mid.ok||!j.redirect_url||!validRedirect(j.redirect_url)){
    // Only definitively rejected requests can release their reservation. Timeouts and ambiguous errors remain locked.
    if([400,401,403].includes(mid.status)&&!/order.?id/i.test(JSON.stringify(j.error_messages||[])))await sb.from("gl_midtrans_payments").update({status:"failure",updated_at:new Date().toISOString()}).eq("id",p.id).eq("status","creating");
    return fail("Midtrans belum dapat membuat halaman pembayaran (HTTP "+mid.status+"). Periksa konfigurasi Sandbox atau hubungi admin.",502);
   }
   const save=await sb.from("gl_midtrans_payments").update({redirect_url:j.redirect_url,status:"pending",updated_at:new Date().toISOString()}).eq("id",p.id).eq("status","creating").select("id").maybeSingle();
   if(save.error||!save.data)throw Error("Pembayaran perlu diperiksa admin sebelum diulang.");
   return response({status:"pending",paid:false,redirect_url:j.redirect_url});
  }
  // HTTP notification from Midtrans: do not trust its status or amount, verify signature and query provider again.
  const order=String(b.order_id||"");
  // Sandbox dashboard sends test/non-Gama events. Acknowledge without touching payment records.
  // Any event claiming a Gama order must still pass all verification below.
  if(!b.action&&!/^GL-SB-/i.test(order))return response({ok:true,ignored:true,message:"Sandbox test or unrelated event; no payment processed"});
  if(!orderPattern.test(order)||typeof b.signature_key!=="string"||typeof b.status_code!=="string"||typeof b.gross_amount!=="string")return fail("Notification not valid",401);
  const arr=await crypto.subtle.digest("SHA-512",new TextEncoder().encode(order+b.status_code+b.gross_amount+sign));
  const sig=Array.from(new Uint8Array(arr),v=>v.toString(16).padStart(2,"0")).join("");
  if(!equal(sig,b.signature_key.toLowerCase()))return fail("Invalid signature",401);
  const p=await sb.from("gl_midtrans_payments").select("*").eq("order_id",order).maybeSingle();
  if(p.error)throw Error("Payment unavailable");
  if(!p.data)return fail("Order not found",404);
  const result=await sync(p.data,auth);
  return response({ok:true,status:result.status});
 }catch(e){return fail(e instanceof Error&&["Sandbox Midtrans belum dikonfigurasi.","Nominal pembayaran tidak sesuai.","Pembayaran memerlukan pemeriksaan.","Rekonsiliasi pembayaran perlu diperiksa admin.","Pembayaran perlu diperiksa admin sebelum diulang."].includes(e.message)?e.message:"Layanan pembayaran belum dapat diproses. Coba cek status atau hubungi admin.",502)}
});