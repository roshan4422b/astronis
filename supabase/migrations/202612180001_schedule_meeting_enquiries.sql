alter table public.cms_meeting_bookings
  add column if not exists additional_requirements text not null default '';

create unique index if not exists cms_enquiries_schedule_meeting_idempotency_uidx
  on public.cms_enquiries ((data->>'idempotencyKey'))
  where form_type = 'Schedule Meeting'
    and coalesce(data->>'idempotencyKey', '') <> '';
