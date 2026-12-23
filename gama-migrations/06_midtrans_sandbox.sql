create table public.gl_midtrans_payments(
 id uuid primary key default gen_random_uuid(),
 quote_id uuid not null references public.gl_quotes(id),
 order_id text unique not null,
 amount bigint not null check(amount>0),
 status text not null default 'creating' check(status in ('creating','pending','settlement','expire','cancel','deny','failure')),
 redirect_url text,
 transaction_id text,
 payment_type text,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 settled_at timestamptz
);
create unique index gl_midtrans_open_quote on public.gl_midtrans_payments(quote_id) where status in ('creating','pending','settlement');
create index gl_midtrans_quote_history on public.gl_midtrans_payments(quote_id,created_at desc);
alter table public.gl_midtrans_payments enable row level security;
revoke all on public.gl_midtrans_payments from public,anon,authenticated;
grant select,insert,update on public.gl_midtrans_payments to service_role;
create function gama_private.gl_midtrans_open_for_admin(p_quote uuid) returns boolean language sql stable security definer set search_path='' as $$
 select public.gl_is_admin() and exists (select 1 from public.gl_midtrans_payments where quote_id=p_quote and status in ('creating','pending','settlement'));
$$;
revoke all on function gama_private.gl_midtrans_open_for_admin(uuid) from public,anon;
grant execute on function gama_private.gl_midtrans_open_for_admin(uuid) to authenticated;
create function public.gl_midtrans_reserve(p_quote uuid,p_user uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare q public.gl_quotes%rowtype; t public.gl_midtrans_payments%rowtype; fresh boolean:=false;
begin
 select * into q from public.gl_quotes where id=p_quote for update;
 if not found or q.status<>'inspected' or q.payment_method<>'transfer' or q.total<=0 or not exists(select 1 from public.gl_rfqs where id=q.rfq_id and user_id=p_user) then raise exception 'Pesanan belum memenuhi syarat pembayaran';end if;
 select * into t from public.gl_midtrans_payments where quote_id=p_quote and status in ('creating','pending','settlement') order by created_at desc limit 1;
 if not found then
  insert into public.gl_midtrans_payments(quote_id,order_id,amount) values(p_quote,'GL-SB-'||gen_random_uuid()::text,q.total) returning * into t;
  fresh:=true;
 end if;
 return to_jsonb(t)||jsonb_build_object('fresh',fresh);
end $$;
revoke all on function public.gl_midtrans_reserve(uuid,uuid) from public,anon,authenticated;
grant execute on function public.gl_midtrans_reserve(uuid,uuid) to service_role;
-- Server-confirmed payment transition: separate from customer and normal admin sessions.
do $modify$
declare d text; marker text:='begin'||chr(10)||' if not coalesce(gama_private.session_is_live(),false)'; replacement text;
begin
 select pg_get_functiondef('public.gl_quote_guard()'::regprocedure) into d;
 replacement:='begin'||chr(10)||' if current_user=''service_role'' and tg_op=''UPDATE'' then'||chr(10)||
 '  if old.status=''inspected'' and new.status=''paid'' and old.payment_method=''transfer'' and exists(select 1 from public.gl_midtrans_payments p where p.quote_id=old.id and p.status=''settlement'' and p.amount=old.total) and (to_jsonb(new)-array[''status'',''payment_note'',''paid_at'',''updated_at'',''total''])=(to_jsonb(old)-array[''status'',''payment_note'',''paid_at'',''updated_at'',''total'']) then new.paid_at:=pg_catalog.clock_timestamp();new.updated_at:=pg_catalog.clock_timestamp();return new; end if;'||chr(10)||
 '  raise exception ''Transisi pembayaran server tidak diizinkan'';'||chr(10)||' end if;'||chr(10)||' if not coalesce(gama_private.session_is_live(),false)';
 if strpos(d,marker)=0 then raise exception 'Guard marker absent';end if;
 d:=replace(d,marker,replacement);
 marker:='then new.paid_at:=pg_catalog.clock_timestamp();';
 if strpos(d,marker)=0 then raise exception 'Manual payment marker absent';end if;
 d:=replace(d,'elsif admin and old.status=''inspected'' and new.status=''paid'' and pg_catalog.length(pg_catalog.btrim(new.payment_note))>0 then new.paid_at:=pg_catalog.clock_timestamp();','elsif admin and old.status=''inspected'' and new.status=''paid'' and pg_catalog.length(pg_catalog.btrim(new.payment_note))>0 then if gama_private.gl_midtrans_open_for_admin(old.id) then raise exception ''Pembayaran Midtrans masih aktif. Periksa status sebelum mencatat pembayaran manual'';end if; new.paid_at:=pg_catalog.clock_timestamp();');
 execute d;
end $modify$;
create function public.gl_midtrans_apply(p_order text,p_amount bigint,p_status text,p_tx text,p_type text) returns jsonb language plpgsql security invoker set search_path='' as $$
declare t public.gl_midtrans_payments%rowtype; q public.gl_quotes%rowtype;
begin
 select * into t from public.gl_midtrans_payments where order_id=p_order;
 if not found then raise exception 'Transaksi tidak ditemukan';end if;
 select * into q from public.gl_quotes where id=t.quote_id for update;
 select * into t from public.gl_midtrans_payments where order_id=p_order for update;
 if p_amount<>t.amount or p_amount<>q.total or p_status not in ('pending','settlement','expire','cancel','deny','failure') then raise exception 'Data pembayaran tidak cocok';end if;
 if t.status='settlement' then return jsonb_build_object('status','settlement','paid',q.status='paid'); end if;
 if t.status in ('expire','cancel','deny','failure') then return jsonb_build_object('status',t.status,'paid',false);end if;
 if p_status='settlement' and (q.status<>'inspected' or q.payment_method<>'transfer') then raise exception 'Perlu rekonsiliasi pembayaran';end if;
 update public.gl_midtrans_payments set status=p_status,transaction_id=coalesce(nullif(p_tx,''),transaction_id),payment_type=coalesce(nullif(p_type,''),payment_type),updated_at=now(),settled_at=case when p_status='settlement' then now() else settled_at end where id=t.id;
 if p_status='settlement' then update public.gl_quotes set status='paid',payment_note='MIDTRANS SANDBOX (simulasi, bukan uang sungguhan) · '||p_order||' · '||coalesce(p_tx,'') where id=q.id;end if;
 return jsonb_build_object('status',p_status,'paid',p_status='settlement');
end $$;
revoke all on function public.gl_midtrans_apply(text,bigint,text,text,text) from public,anon,authenticated;
grant execute on function public.gl_midtrans_apply(text,bigint,text,text,text) to service_role;
notify pgrst,'reload schema';