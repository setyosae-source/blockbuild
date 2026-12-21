-- Stage 3: document snapshots and explicit legacy quotation export. STAGING ONLY.
begin;
alter table public.gl_quotes add column customer_snapshot jsonb not null default '{}'::jsonb,
 add column first_shipped_at timestamptz;
-- Existing staging quotes checked empty before migration. Future snapshots are derived by trigger.
create function public.gl_quote_document_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 if tg_op='INSERT' then
  if not coalesce(public.gl_is_admin(),false) then raise exception 'Hanya admin'; end if;
  select pg_catalog.jsonb_build_object('company',p.company_name,'contact',p.contact_name,'phone',p.phone,'project',r.project,'delivery_address',r.delivery_address,'rfq_no',r.rfq_no,'customer_reference',r.customer_reference) into new.customer_snapshot
  from public.gl_rfqs r join public.gl_profiles p on p.user_id=r.user_id where r.id=new.rfq_id;
  if new.customer_snapshot is null then raise exception 'Profil RFQ tidak tersedia'; end if;
  new.first_shipped_at:=null;
 elsif old.status='preparing' and new.status='shipped' then
  new.first_shipped_at:=pg_catalog.clock_timestamp();
 end if;
 return new;
end; $$;
revoke all on function public.gl_quote_document_snapshot() from public,anon,authenticated;
create trigger gl_quote_document_snapshot before insert or update on public.gl_quotes for each row execute function public.gl_quote_document_snapshot();

-- The existing document types are quotation and purchase. Export ONLY approved
-- quotations, never create a purchase/sale or accounting entry automatically.
-- Explicitly match a verified existing customer master or leave customer_id null.
create function public.gl_export_approved_quote(p_quote_id uuid,p_customer_id uuid default null)
returns uuid language plpgsql security invoker set search_path='' as $$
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
 'Sumber portal Gama Listrik. RFQ: '|| coalesce(q.customer_snapshot->>'rfq_no','')|| E'\n'||q.terms,q.subtotal+q.shipping,0,q.tax,q.total,'gama_portal',q.customer_snapshot->>'project')
 returning id into did;
 insert into public.document_items(document_id,description,qty,unit,unit_price,amount,sort_order)
 select did,line->>'name',(line->>'qty')::numeric,line->>'unit',(line->>'price')::numeric,pg_catalog.round((line->>'qty')::numeric*(line->>'price')::numeric),n::integer
 from pg_catalog.jsonb_array_elements(q.items) with ordinality as x(line,n);
 if q.shipping>0 then
  insert into public.document_items(document_id,description,qty,unit,unit_price,amount,sort_order)
  values(did,'Biaya pengiriman',1,'lot',q.shipping,q.shipping,pg_catalog.jsonb_array_length(q.items)+1);
 end if;
 return did;
end; $$;
revoke all on function public.gl_export_approved_quote(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gl_export_approved_quote(uuid,uuid) to authenticated;
commit;