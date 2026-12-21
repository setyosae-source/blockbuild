-- STAGING ONLY until verified. No changes to legacy products/customers/documents/document_items.
-- Run once on the verified staging project, in a transaction.
begin;

create table public.gl_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.gl_admins enable row level security;
revoke all on public.gl_admins from public, anon, authenticated;
grant select(user_id) on public.gl_admins to authenticated;
create policy gl_admins_self on public.gl_admins for select to authenticated
  using (user_id = (select auth.uid()));

create table public.gl_profiles (
  user_id uuid primary key references auth.users(id) on delete restrict,
  company_name text not null check (length(btrim(company_name)) between 1 and 150),
  contact_name text not null check (length(btrim(contact_name)) between 1 and 100),
  phone text not null check (length(btrim(phone)) between 1 and 40),
  created_at timestamptz not null default now()
);
alter table public.gl_profiles enable row level security;
revoke all on public.gl_profiles from public, anon, authenticated;
grant select on public.gl_profiles to authenticated;
grant insert(user_id, company_name, contact_name, phone) on public.gl_profiles to authenticated;
grant update(company_name, contact_name, phone) on public.gl_profiles to authenticated;
create policy gl_profiles_customer_read on public.gl_profiles for select to authenticated
  using (user_id = (select auth.uid()));
create policy gl_profiles_admin_read on public.gl_profiles for select to authenticated
  using (exists (select 1 from public.gl_admins where user_id=(select auth.uid())));
create policy gl_profiles_customer_insert on public.gl_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy gl_profiles_customer_update on public.gl_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

create table public.gl_rfqs (
  id uuid primary key default gen_random_uuid(),
  rfq_no text generated always as ('GL-RFQ-' || upper(replace(id::text,'-',''))) stored unique,
  user_id uuid not null references public.gl_profiles(user_id) on delete restrict,
  project text not null check(length(btrim(project)) between 1 and 150),
  customer_reference text check(length(customer_reference)<=100),
  target_date date,
  brand_preference text not null default 'specified' check(brand_preference in ('specified','alternative')),
  material_text text not null default '' check(length(material_text)<=20000),
  delivery_address text not null check(length(btrim(delivery_address)) between 1 and 1000),
  attachment_path text unique,
  attachment_name text check(length(attachment_name)<=255),
  status text not null default 'received' check(status in ('received','reviewing','awaiting_clarification','closed')),
  customer_note text not null default '' check(length(customer_note)<=1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (length(btrim(material_text))>0 or attachment_path is not null),
  check ((attachment_path is null and attachment_name is null) or
    (attachment_path is not null and attachment_name is not null and
     split_part(attachment_path, '/', 1) = user_id::text and
     split_part(attachment_path, '/', 2) = id::text and
     split_part(attachment_path,'/',3) ~ '^kebutuhan\.(xlsx|xls|csv|pdf|png|jpg|jpeg|webp)$' and
     array_length(string_to_array(attachment_path,'/'),1)=3))
);
create index gl_rfqs_customer_date on public.gl_rfqs(user_id,created_at desc);
create index gl_rfqs_status_date on public.gl_rfqs(status,created_at desc);
alter table public.gl_rfqs enable row level security;
revoke all on public.gl_rfqs from public, anon, authenticated;
grant select on public.gl_rfqs to authenticated;
grant insert(id,user_id,project,customer_reference,target_date,brand_preference,material_text,delivery_address,attachment_path,attachment_name) on public.gl_rfqs to authenticated;
grant update(status,customer_note) on public.gl_rfqs to authenticated;
create policy gl_rfqs_customer_read on public.gl_rfqs for select to authenticated
  using (user_id = (select auth.uid()));
create policy gl_rfqs_admin_read on public.gl_rfqs for select to authenticated
  using (exists (select 1 from public.gl_admins where user_id=(select auth.uid())));
create policy gl_rfqs_customer_insert on public.gl_rfqs for insert to authenticated
  with check (user_id=(select auth.uid()) and status='received' and customer_note='' and
  (attachment_path is null or exists (
    select 1 from storage.objects o where o.bucket_id='gl-rfq-attachments' and o.name=attachment_path
  )));
create policy gl_rfqs_admin_update on public.gl_rfqs for update to authenticated
  using (exists (select 1 from public.gl_admins where user_id=(select auth.uid())))
  with check (exists (select 1 from public.gl_admins where user_id=(select auth.uid())));
-- Internal trigger stamps update time; cannot be called as a normal SQL function.
create function public.gl_rfq_stamp() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.updated_at := pg_catalog.clock_timestamp();
  return new;
end; $$;
revoke all on function public.gl_rfq_stamp() from public, anon, authenticated;
create trigger gl_rfq_stamp before update on public.gl_rfqs for each row execute function public.gl_rfq_stamp();

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('gl-rfq-attachments','gl-rfq-attachments',false,10485760,array[
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet','application/vnd.ms-excel',
  'text/csv','application/pdf','image/png','image/jpeg','image/webp'
]);
create policy gl_rfq_file_customer_read on storage.objects for select to authenticated
  using (bucket_id='gl-rfq-attachments' and (storage.foldername(name))[1]=(select auth.uid())::text);
create policy gl_rfq_file_admin_read on storage.objects for select to authenticated
  using (bucket_id='gl-rfq-attachments' and exists (select 1 from public.gl_admins where user_id=(select auth.uid())));
create policy gl_rfq_file_customer_insert on storage.objects for insert to authenticated
  with check (bucket_id='gl-rfq-attachments' and (storage.foldername(name))[1]=(select auth.uid())::text
    and array_length(storage.foldername(name),1)=2
    and (storage.foldername(name))[2] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and storage.filename(name) ~ '^kebutuhan\.(xlsx|xls|csv|pdf|png|jpg|jpeg|webp)$'
    and exists (select 1 from public.gl_profiles where user_id=(select auth.uid())));
-- Only an unlinked failed upload can be removed; preserve attachments after RFQ submission.
create policy gl_rfq_file_orphan_delete on storage.objects for delete to authenticated
  using(bucket_id='gl-rfq-attachments' and (storage.foldername(name))[1]=(select auth.uid())::text
    and not exists (select 1 from public.gl_rfqs where attachment_path=name));
commit;
