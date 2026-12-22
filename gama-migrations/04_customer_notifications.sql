create table public.gl_notifications(
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 rfq_id uuid not null references public.gl_rfqs(id) on delete cascade,
 quote_id uuid references public.gl_quotes(id) on delete cascade,
 title text not null,
 message text not null,
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index gl_notifications_user_created_idx on public.gl_notifications(user_id,created_at desc);
create index gl_notifications_unread_idx on public.gl_notifications(user_id) where read_at is null;
alter table public.gl_notifications enable row level security;
revoke all on public.gl_notifications from public,anon,authenticated;
grant select on public.gl_notifications to authenticated;
grant update(read_at) on public.gl_notifications to authenticated;
create policy gl_notifications_select_own on public.gl_notifications for select to authenticated using ((select auth.uid())=user_id and (select gama_private.session_is_live()));
create policy gl_notifications_read_own on public.gl_notifications for update to authenticated using ((select auth.uid())=user_id and (select gama_private.session_is_live())) with check ((select auth.uid())=user_id and (select gama_private.session_is_live()));
create function gama_private.gl_notify_rfq() returns trigger language plpgsql security definer set search_path='' as $$
declare t text; m text;
begin
 if tg_op='UPDATE' then
  if new.status is not distinct from old.status and new.customer_note is not distinct from old.customer_note then return new; end if;
 end if;
 t:=case new.status when 'received' then 'Permintaan diterima' when 'reviewing' then 'Permintaan sedang direview' when 'awaiting_clarification' then 'Permintaan memerlukan klarifikasi' when 'closed' then 'Permintaan ditutup' else 'Pembaruan permintaan' end;
 if tg_op='UPDATE' then if new.status is not distinct from old.status then t:='Catatan baru dari admin'; end if; end if;
 m:=new.rfq_no||' · '||new.project||case when coalesce(new.customer_note,'')<>'' then '. '||new.customer_note else '' end;
 insert into public.gl_notifications(user_id,rfq_id,title,message) values(new.user_id,new.id,t,m);
 return new;
end $$;
revoke all on function gama_private.gl_notify_rfq() from public,anon,authenticated;
create trigger gl_notify_rfq after insert or update of status,customer_note on public.gl_rfqs for each row execute function gama_private.gl_notify_rfq();
create function gama_private.gl_notify_quote() returns trigger language plpgsql security definer set search_path='' as $$
declare r record; t text; m text;
begin
 if tg_op='UPDATE' then if new.status is not distinct from old.status then return new; end if; end if;
 select user_id,rfq_no,project into r from public.gl_rfqs where id=new.rfq_id;
 if not found then return new; end if;
 t:=case new.status when 'offered' then 'Penawaran harga tersedia' when 'accepted' then 'Pesanan diterima' when 'preparing' then 'Barang sedang disiapkan' when 'shipped' then 'Barang telah dikirim' when 'inspection_issue' then 'Laporan pemeriksaan diterima' when 'inspected' then 'Menunggu pembayaran' when 'paid' then 'Pembayaran diterima · Lunas' when 'declined' then 'Penawaran ditolak' when 'withdrawn' then 'Penawaran ditarik' else 'Pembaruan pesanan' end;
 m:=new.quote_no||' · '||r.project;
 if new.status='offered' then m:=m||'. Silakan periksa dan tanggapi penawaran.'; end if;
 if new.status='shipped' then m:=m||'. Silakan periksa barang setelah diterima.'; end if;
 if new.status='inspected' then m:=m||'. Silakan selesaikan pembayaran sesuai metode yang dipilih.'; end if;
 insert into public.gl_notifications(user_id,rfq_id,quote_id,title,message) values(r.user_id,new.rfq_id,new.id,t,m);
 return new;
end $$;
revoke all on function gama_private.gl_notify_quote() from public,anon,authenticated;
create trigger gl_notify_quote after insert or update of status on public.gl_quotes for each row execute function gama_private.gl_notify_quote();
notify pgrst, 'reload schema';