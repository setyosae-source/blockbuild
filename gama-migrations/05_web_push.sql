create extension if not exists pg_net with schema extensions;
create table public.gl_push_subscriptions(
 endpoint text primary key check (length(endpoint)<=2048 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/[^[:space:]]+$'),
 user_id uuid not null references auth.users(id) on delete cascade,
 p256dh text not null check (p256dh ~ '^[A-Za-z0-9_-]{87}$'),
 auth_key text not null check(auth_key ~ '^[A-Za-z0-9_-]{22}$'),
 created_at timestamptz not null default now()
);
create index gl_push_subscriptions_user_idx on public.gl_push_subscriptions(user_id);
alter table public.gl_push_subscriptions enable row level security;
revoke all on public.gl_push_subscriptions from public,anon,authenticated;
grant select,insert,delete on public.gl_push_subscriptions to authenticated;
grant select,delete on public.gl_push_subscriptions to service_role;
grant select on public.gl_notifications to service_role;
create policy gl_push_select_own on public.gl_push_subscriptions for select to authenticated using ((select auth.uid())=user_id and (select gama_private.session_is_live()));
create policy gl_push_insert_own on public.gl_push_subscriptions for insert to authenticated with check ((select auth.uid())=user_id and (select gama_private.session_is_live()));
create policy gl_push_delete_own on public.gl_push_subscriptions for delete to authenticated using ((select auth.uid())=user_id and (select gama_private.session_is_live()));
create function public.gl_push_server_config() returns jsonb language sql security invoker set search_path='' as $$
 select jsonb_object_agg(name,decrypted_secret) from vault.decrypted_secrets where name in ('gama_push_hook','gama_push_private','gama_push_public')
$$;
revoke all on function public.gl_push_server_config() from public,anon,authenticated;
grant execute on function public.gl_push_server_config() to service_role;
-- Service role must only retrieve the three named secrets. Use a private definer wrapper instead of broad Vault permissions.
create function gama_private.gl_push_config_internal() returns jsonb language sql security definer set search_path='' as $$
 select jsonb_object_agg(name,decrypted_secret) from vault.decrypted_secrets where name in ('gama_push_hook','gama_push_private','gama_push_public')
$$;
revoke all on function gama_private.gl_push_config_internal() from public,anon,authenticated;
grant usage on schema gama_private to service_role;
grant execute on function gama_private.gl_push_config_internal() to service_role;
create or replace function public.gl_push_server_config() returns jsonb language sql security invoker set search_path='' as $$ select gama_private.gl_push_config_internal() $$;
notify pgrst,'reload schema';
create function gama_private.gl_dispatch_web_push() returns trigger language plpgsql security definer set search_path='' as $$
declare hook text;
begin
 if not exists(select 1 from public.gl_push_subscriptions where user_id=new.user_id) then return new; end if;
 select decrypted_secret into hook from vault.decrypted_secrets where name='gama_push_hook';
 if hook is null then return new; end if;
 perform net.http_post(url:='https://hwproixwxkmdqlvdllpe.supabase.co/functions/v1/gama-web-push',headers:=jsonb_build_object('Content-Type','application/json','x-gama-hook',hook),body:=jsonb_build_object('id',new.id),timeout_milliseconds:=30000);
 return new;
 exception when others then
 return new;
end $$;
revoke all on function gama_private.gl_dispatch_web_push() from public,anon,authenticated;
create trigger gl_dispatch_web_push after insert on public.gl_notifications for each row execute function gama_private.gl_dispatch_web_push();
