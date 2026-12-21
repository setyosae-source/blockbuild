-- DRAFT, NOT APPLIED. Requires the four confirmed legacy tables, 01_portal_rfq.sql,
-- provisioned admin identity, and migration of the internal app to authenticated admin login.
-- Existing anonymous browser-based legacy operations will stop until authenticated.
-- Test on staging before any production migration. Retain a schema backup.
begin;
do $$
declare
  t text;
  p text;
begin
  foreach t in array array['products','customers','documents','document_items'] loop
    if to_regclass('public.'||t) is null then
      raise exception 'Expected legacy table missing: %', t;
    end if;
    execute format('alter table public.%I enable row level security',t);
    -- Remove the one known unrestricted development policy. Do not silently remove unexpected policies.
    p := 'dev anon full access '||t;
    if exists(select 1 from pg_policies where schemaname='public' and tablename=t and policyname<>p) then
      raise exception 'Unexpected policy on %, inspect before hardening',t;
    end if;
    execute format('drop policy if exists %I on public.%I', p,t);
    execute format('revoke all on public.%I from anon, authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create policy %I on public.%I for all to authenticated using (exists (select 1 from public.gl_admins where user_id=(select auth.uid()))) with check (exists (select 1 from public.gl_admins where user_id=(select auth.uid())))','gl_legacy_admin_only_'||t,t);
  end loop;
end $$;
commit;
