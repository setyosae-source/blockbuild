-- Phase 2: immutable RFQ quotations and post-delivery payment workflow. STAGING ONLY.
begin;
create table public.gl_quotes (
 id uuid primary key default gen_random_uuid(),
 rfq_id uuid not null references public.gl_rfqs(id) on delete restrict,
 quote_no text generated always as ('GL-Q-'||upper(substr(replace(id::text,'-',''),1,16))) stored unique,
 items jsonb not null,
 shipping bigint not null default 0 check(shipping between 0 and 1000000000000),
 tax bigint not null default 0 check(tax between 0 and 1000000000000),
 subtotal bigint not null default 0 check(subtotal>0),
 total bigint generated always as (subtotal+shipping+tax) stored,
 valid_until date not null,
 lead_time text not null check(length(btrim(lead_time)) between 1 and 250),
 terms text not null default '' check(length(terms)<=2000),
 status text not null default 'offered' check(status in ('offered','withdrawn','declined','accepted','preparing','shipped','inspection_issue','inspected','paid')),
 payment_method text check(payment_method in ('cod','transfer')),
 shipping_note text not null default '' check(length(shipping_note)<=1000),
 inspection_note text not null default '' check(length(inspection_note)<=1000),
 payment_note text not null default '' check(length(payment_note)<=1000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 accepted_at timestamptz,
 inspected_at timestamptz,
 paid_at timestamptz
);
-- One open offer or order per RFQ; withdrawn/declined revisions remain in history.
create unique index gl_quotes_single_active on public.gl_quotes(rfq_id) where status not in ('withdrawn','declined');
create index gl_quotes_rfq_created on public.gl_quotes(rfq_id,created_at desc);
alter table public.gl_quotes enable row level security;
revoke all on public.gl_quotes from public,anon,authenticated;
grant select on public.gl_quotes to authenticated;
grant insert(rfq_id,items,shipping,tax,valid_until,lead_time,terms) on public.gl_quotes to authenticated;
grant update(status,payment_method,shipping_note,inspection_note,payment_note) on public.gl_quotes to authenticated;
create policy gl_quotes_owner_read on public.gl_quotes for select to authenticated using (exists(select 1 from public.gl_rfqs r where r.id=rfq_id and r.user_id=(select auth.uid())));
create policy gl_quotes_admin_read on public.gl_quotes for select to authenticated using ((select public.gl_is_admin()));
create policy gl_quotes_admin_insert on public.gl_quotes for insert to authenticated with check ((select public.gl_is_admin()) and status='offered' and exists(select 1 from public.gl_rfqs r where r.id=rfq_id and r.status<>'closed'));
create policy gl_quotes_owner_update on public.gl_quotes for update to authenticated using (exists(select 1 from public.gl_rfqs r where r.id=rfq_id and r.user_id=(select auth.uid()))) with check (exists(select 1 from public.gl_rfqs r where r.id=rfq_id and r.user_id=(select auth.uid())));
create policy gl_quotes_admin_update on public.gl_quotes for update to authenticated using ((select public.gl_is_admin())) with check ((select public.gl_is_admin()));
create policy gl_quotes_live on public.gl_quotes as restrictive for all to authenticated using ((select gama_private.session_is_live())) with check ((select gama_private.session_is_live()));
create function public.gl_quote_guard() returns trigger language plpgsql security invoker set search_path='' as $$
declare
 ln jsonb; s numeric:=0; q numeric; p numeric;
 admin boolean; owner_ok boolean;
begin
 if not coalesce(gama_private.session_is_live(),false) then raise exception 'Sesi tidak aktif'; end if;
 admin:=coalesce(public.gl_is_admin(),false);
 if tg_op='INSERT' then
  if not admin then raise exception 'Hanya admin dapat membuat penawaran'; end if;
  if pg_catalog.jsonb_typeof(new.items)<>'array' or pg_catalog.jsonb_array_length(new.items) not between 1 and 200 then raise exception 'Daftar barang harus berisi 1-200 baris'; end if;
  for ln in select value from pg_catalog.jsonb_array_elements(new.items) loop
   if pg_catalog.jsonb_typeof(ln)<>'object' or not (ln ?& array['name','qty','unit','price']) or (ln - array['name','qty','unit','price']) <> '{}'::jsonb or pg_catalog.jsonb_typeof(ln->'name')<>'string' or pg_catalog.jsonb_typeof(ln->'unit')<>'string' or pg_catalog.jsonb_typeof(ln->'qty')<>'number' or pg_catalog.jsonb_typeof(ln->'price')<>'number' then raise exception 'Format baris tidak valid'; end if;
   if pg_catalog.length(pg_catalog.btrim(ln->>'name')) not between 1 and 300 or pg_catalog.length(pg_catalog.btrim(ln->>'unit')) not between 1 and 30 then raise exception 'Nama material atau satuan tidak valid'; end if;
   q:=(ln->>'qty')::numeric; p:=(ln->>'price')::numeric;
   if q<=0 or q>1000000 or q<>pg_catalog.trunc(q,3) or p<0 or p>1000000000000 or p<>pg_catalog.trunc(p) then raise exception 'Kuantitas/harga tidak valid'; end if;
   s:=s+pg_catalog.round(q*p);
  end loop;
  if s<=0 or s>1000000000000000 then raise exception 'Subtotal tidak valid'; end if;
  if new.valid_until<(pg_catalog.now() at time zone 'Asia/Jakarta')::date then raise exception 'Masa berlaku telah lewat'; end if;
  new.subtotal:=s::bigint; return new;
 end if;
 select exists(select 1 from public.gl_rfqs r where r.id=old.rfq_id and r.user_id=auth.uid()) into owner_ok;
 if new.status=old.status then raise exception 'Status harus berubah'; end if;
 if new.payment_method is distinct from old.payment_method and not (owner_ok and old.status='offered' and new.status='accepted') then raise exception 'Metode pembayaran tidak dapat diubah'; end if;
 if new.shipping_note is distinct from old.shipping_note and not(admin and old.status='preparing' and new.status='shipped') then raise exception 'Catatan pengiriman tidak dapat diubah'; end if;
 if new.inspection_note is distinct from old.inspection_note and not(owner_ok and old.status in ('shipped','inspection_issue') and new.status in ('inspected','inspection_issue')) then raise exception 'Catatan pemeriksaan tidak dapat diubah'; end if;
 if new.payment_note is distinct from old.payment_note and not(admin and old.status='inspected' and new.status='paid') then raise exception 'Catatan pembayaran tidak dapat diubah'; end if;
 if owner_ok and old.status='offered' and new.status='accepted' then
  if new.valid_until<(pg_catalog.now() at time zone 'Asia/Jakarta')::date or new.payment_method is null then raise exception 'Penawaran kedaluwarsa atau metode pembayaran belum dipilih'; end if;
  new.accepted_at:=pg_catalog.clock_timestamp();
 elsif owner_ok and old.status='offered' and new.status='declined' then null;
 elsif owner_ok and old.status in ('shipped','inspection_issue') and new.status='inspected' then new.inspected_at:=pg_catalog.clock_timestamp();
 elsif owner_ok and old.status='shipped' and new.status='inspection_issue' and pg_catalog.length(pg_catalog.btrim(new.inspection_note))>0 then null;
 elsif admin and old.status='offered' and new.status='withdrawn' then null;
 elsif admin and old.status='accepted' and new.status='preparing' then null;
 elsif admin and old.status='preparing' and new.status='shipped' and pg_catalog.length(pg_catalog.btrim(new.shipping_note))>0 then null;
 elsif admin and old.status='inspection_issue' and new.status='shipped' then null;
 elsif admin and old.status='inspected' and new.status='paid' and pg_catalog.length(pg_catalog.btrim(new.payment_note))>0 then new.paid_at:=pg_catalog.clock_timestamp();
 else raise exception 'Perubahan status tidak diizinkan';
 end if;
 new.updated_at:=pg_catalog.clock_timestamp();return new;
end; $$;
revoke all on function public.gl_quote_guard() from public,anon,authenticated;
create trigger gl_quote_guard before insert or update on public.gl_quotes for each row execute function public.gl_quote_guard();
commit;