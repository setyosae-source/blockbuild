alter table public.gl_quotes add column discount bigint not null default 0 check (discount >= 0 and discount <= subtotal);
alter table public.gl_quotes alter column total set expression as (subtotal + shipping - discount + tax);
grant insert (discount) on public.gl_quotes to authenticated;
CREATE OR REPLACE FUNCTION public.gl_export_approved_quote(p_quote_id uuid, p_customer_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare q public.gl_quotes%rowtype; cid uuid; did uuid; name_on_doc text;
begin
 if not coalesce(public.gl_is_admin(),false) then raise exception 'Hanya admin';end if;
 -- Serialize repeated/concurrent exports for the same quote. No quote write.
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_quote_id::text,0));
 select * into q from public.gl_quotes where id=p_quote_id;
 if not found or q.accepted_at is null or q.status not in ('accepted','preparing','shipped','inspection_issue','inspected','paid') then raise exception 'Penawaran belum disetujui';end if;
 if coalesce(q.customer_snapshot->>'company','')='' then raise exception 'Snapshot pelanggan tidak tersedia';end if;
 select id into did from public.documents where doc_type='quotation' and doc_no=q.quote_no and source_sheet='gama_portal';
 if found then return did;end if;
 if p_customer_id is not null then
  select id into cid from public.customers where id=p_customer_id;
  if not found then raise exception 'Master pelanggan tidak ditemukan';end if;
 end if;
 name_on_doc:=q.customer_snapshot->>'company';
 insert into public.documents(doc_type,doc_no,doc_date,customer_id,customer_name,status,lead_time,validity,payment_terms,notes,subtotal,discount,tax,total,source_sheet,project)
 values ('quotation',q.quote_no,(q.created_at at time zone 'Asia/Jakarta')::date,cid,name_on_doc,'approved',q.lead_time,q.valid_until::text,
 case q.payment_method when 'cod' then 'COD setelah barang diterima dan diperiksa' else 'Transfer setelah barang diterima dan diperiksa' end,
 'Sumber portal Gama Listrik. RFQ: '|| coalesce(q.customer_snapshot->>'rfq_no','')|| E'\n'||q.terms,q.subtotal+q.shipping,q.discount,q.tax,q.total,'gama_portal',q.customer_snapshot->>'project')
 returning id into did;
 insert into public.document_items(document_id,description,qty,unit,unit_price,amount,sort_order)
 select did,line->>'name',(line->>'qty')::numeric,line->>'unit',(line->>'price')::numeric,pg_catalog.round((line->>'qty')::numeric*(line->>'price')::numeric),n::integer
 from pg_catalog.jsonb_array_elements(q.items) with ordinality as x(line,n);
 if q.shipping>0 then
  insert into public.document_items(document_id,description,qty,unit,unit_price,amount,sort_order)
  values(did,'Biaya pengiriman',1,'lot',q.shipping,q.shipping,pg_catalog.jsonb_array_length(q.items)+1);
 end if;
 return did;
end; $function$

;
create function public.gl_create_internal_doc(p_doc jsonb, p_items jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $body$
declare did uuid; cid uuid; pid uuid; typ text; no text; cname text; stat text; dt date; ln jsonb; nm text; un text; qty numeric; pr numeric; amt numeric; sub numeric:=0; disc numeric; tx numeric; ord integer:=0;
begin
 if not coalesce(public.gl_is_admin(),false) or not coalesce(gama_private.session_is_live(),false) then raise exception 'Hanya admin aktif'; end if;
 typ:=p_doc->>'doc_type'; no:=btrim(p_doc->>'doc_no'); cname:=btrim(p_doc->>'customer_name'); stat:=p_doc->>'status'; dt:=(p_doc->>'doc_date')::date; disc:=coalesce((p_doc->>'discount')::numeric,0); tx:=coalesce((p_doc->>'tax')::numeric,0);
 if typ is null or typ not in ('purchase','quotation') or no is null or length(no) not between 1 and 100 or cname is null or length(cname) not between 1 and 300 or dt is null or stat is null or (typ='quotation' and stat not in ('draft','sent','approved','rejected')) or (typ='purchase' and stat not in ('draft','sent','paid','done')) then raise exception 'Data dokumen tidak valid'; end if;
 if disc<0 or tx<0 or disc>1000000000000 or tx>1000000000000 or disc<>trunc(disc) or tx<>trunc(tx) then raise exception 'Diskon/pajak tidak valid';end if;
 if p_items is null or jsonb_typeof(p_items)<>'array' or jsonb_array_length(p_items) not between 1 and 200 then raise exception 'Isi 1-200 barang';end if;
 for ln in select value from jsonb_array_elements(p_items) loop
  nm:=btrim(ln->>'name'); un:=btrim(ln->>'unit'); qty:=(ln->>'qty')::numeric; pr:=(ln->>'price')::numeric;
  if nm is null or length(nm) not between 1 and 300 or un is null or length(un) not between 1 and 30 or qty is null or qty<=0 or qty>1000000 or qty<>trunc(qty,3) or pr is null or pr<0 or pr>1000000000000 or pr<>trunc(pr) then raise exception 'Baris barang tidak valid'; end if;
  sub:=sub+round(qty*pr);
 end loop;
 if sub<=0 or sub>1000000000000000 or disc>sub then raise exception 'Subtotal atau diskon tidak valid';end if;
 select id into cid from public.customers where lower(name)=lower(cname) order by id limit 1;
 if cid is null then insert into public.customers(name) values(cname) on conflict(name) do update set name=excluded.name returning id into cid; end if;
 insert into public.documents(doc_type,doc_no,doc_date,customer_id,customer_name,status,project,lead_time,validity,payment_terms,notes,subtotal,discount,tax,total,source_sheet)
 values(typ,no,dt,cid,cname,stat,left(p_doc->>'project',250),left(p_doc->>'lead_time',250),left(p_doc->>'validity',100),left(p_doc->>'payment_terms',250),left(p_doc->>'notes',2000),sub,disc,tx,sub-disc+tx,'app') returning id into did;
 for ln in select value from jsonb_array_elements(p_items) loop
  ord:=ord+1; nm:=btrim(ln->>'name'); un:=btrim(ln->>'unit'); qty:=(ln->>'qty')::numeric; pr:=(ln->>'price')::numeric; amt:=round(qty*pr);
  select id into pid from public.products where lower(name)=lower(nm) order by id limit 1;
  if pid is null then
   insert into public.products(name,unit,last_price,last_price_date,last_doc_no,source_sheet,is_active) values(nm,un,pr,dt,no,'app',true) on conflict(name) do nothing returning id into pid;
   if pid is null then select id into pid from public.products where name=nm;end if;
  end if;
  -- Keep a newer reference price, even when entering backdated documents.
  update public.products set unit=un,last_price=pr,last_price_date=dt,last_doc_no=no,updated_at=now() where id=pid and (last_price_date is null or last_price_date<=dt);
  insert into public.document_items(document_id,product_id,description,qty,unit,unit_price,amount,sort_order) values(did,pid,nm,qty,un,pr,amt,ord);
 end loop;
 return did;
end;
$body$;
revoke all on function public.gl_create_internal_doc(jsonb,jsonb) from public,anon;
grant execute on function public.gl_create_internal_doc(jsonb,jsonb) to authenticated;
notify pgrst, 'reload schema';