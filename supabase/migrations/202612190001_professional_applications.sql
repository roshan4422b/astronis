create table if not exists public.professional_applications (
  id uuid primary key default gen_random_uuid(),
  submission_key uuid not null unique,
  application_reference text not null unique
    check (application_reference ~ '^AG-[0-9]{4}-[A-F0-9]{8}$'),
  applicant_name text not null check (length(trim(applicant_name)) between 2 and 120),
  applicant_email text not null
    check (length(applicant_email) <= 254 and applicant_email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
  category_code text not null,
  hierarchy_code text not null,
  position_code text not null,
  experience_code text not null,
  preferred_country_code text not null,
  preferred_region text not null,
  preferred_state_or_province text not null default '',
  preferred_city text not null,
  preferred_location text not null,
  status text not null default 'submitted'
    check (status in ('submitted','in_review','accepted','rejected')),
  application_data jsonb not null check (jsonb_typeof(application_data) = 'object'),
  cv_storage_path text not null,
  cv_filename text not null,
  cv_media_type text not null
    check (cv_media_type in ('application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document')),
  cv_size bigint not null check (cv_size between 1 and 20971520),
  profile_photo_storage_path text,
  profile_photo_filename text,
  profile_photo_media_type text
    check (profile_photo_media_type is null or profile_photo_media_type in ('image/jpeg','image/png','image/webp')),
  profile_photo_size bigint
    check (profile_photo_size is null or profile_photo_size between 1 and 5242880),
  created_at timestamptz not null default now(),
  check (cv_storage_path like id::text || '/cv/%'),
  check (
    (profile_photo_storage_path is null and profile_photo_filename is null and profile_photo_media_type is null and profile_photo_size is null)
    or
    (profile_photo_storage_path like id::text || '/profile-photo/%'
      and profile_photo_filename is not null
      and profile_photo_media_type is not null
      and profile_photo_size is not null)
  )
);

create index if not exists professional_applications_created_idx
  on public.professional_applications (created_at desc);
create index if not exists professional_applications_status_idx
  on public.professional_applications (status, created_at desc);

alter table public.professional_applications enable row level security;
revoke all on public.professional_applications from public, anon, authenticated;
grant select on public.professional_applications to authenticated;
grant all on public.professional_applications to service_role;

drop policy if exists "CMS admins read professional applications" on public.professional_applications;
create policy "CMS admins read professional applications" on public.professional_applications
for select to authenticated using ((select public.is_cms_admin()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'professional-applications',
  'professional-applications',
  false,
  20971520,
  array[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'image/jpeg',
    'image/png',
    'image/webp'
  ]
)
on conflict (id) do update set
  public = false,
  file_size_limit = 20971520,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "CMS admins read professional application files" on storage.objects;
create policy "CMS admins read professional application files" on storage.objects
for select to authenticated
using (bucket_id = 'professional-applications' and (select public.is_cms_admin()));
